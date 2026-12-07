import fs from 'fs';
import path from 'path';
import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { saveFileToStorage, detectFileType } from '../../core/storage/fileStorage';
import { env } from '../../config/env';
import { AppError } from '../../core/errors/appError';

/**
 * Menyelaraskan OccupancyStatus kamar dengan servis DALAM_PERBAIKAN dan check-in aktif.
 * Dipakai juga oleh modul keluhan saat keluhan ditautkan ke catatan servis.
 */
export async function syncRoomStatusWithServices(tx: mssql.Transaction, roomId: string) {
  await new mssql.Request(tx)
    .input('roomId', mssql.UniqueIdentifier, roomId)
    .query(`
      DECLARE @hasOpenService BIT = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.riwayat_servis
        WHERE RoomId = @roomId AND Status = N'DALAM_PERBAIKAN'
      ) THEN 1 ELSE 0 END;

      DECLARE @hasActiveCheckin BIT = CASE WHEN EXISTS (
        SELECT 1 FROM dbo.check_ins ci
        WHERE ci.RoomId = @roomId
          AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
      ) THEN 1 ELSE 0 END;

      DECLARE @current NVARCHAR(10) = (SELECT OccupancyStatus FROM dbo.kamar WITH (UPDLOCK) WHERE RoomId = @roomId);

      DECLARE @next NVARCHAR(10) =
        CASE
          WHEN @hasActiveCheckin = 1 THEN N'TERISI'
          WHEN @hasOpenService = 1 THEN N'PERAWATAN'
          WHEN @current = N'PERAWATAN' THEN N'KOSONG'
          ELSE @current
        END;

      IF @next IS NOT NULL AND @next <> @current
        UPDATE dbo.kamar SET OccupancyStatus = @next WHERE RoomId = @roomId;
    `);
}

export class RoomsService {
  async getAllRooms(filters?: { branchId?: string; occupancyStatus?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT v.BranchId, v.BranchName, v.RoomId, v.RoomNo, v.RoomType, v.Area, v.OccupancyStatus,
             v.ActiveBookingMarker, v.RentPrice,
             CAST(CASE WHEN EXISTS (
               SELECT 1 FROM dbo.riwayat_servis rs
               WHERE rs.RoomId = v.RoomId AND rs.Status = N'DALAM_PERBAIKAN'
             ) THEN 1 ELSE 0 END AS BIT) AS HasOpenService
      FROM dbo.v_room_status v
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND v.BranchId = @branchId';
    }
    if (filters?.occupancyStatus) {
      req.input('status', mssql.NVarChar(10), filters.occupancyStatus);
      sql += ' AND v.OccupancyStatus = @status';
    }

    sql += ' ORDER BY v.BranchName, v.RoomNo';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getRoomById(id: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .query(`
        SELECT k.RoomId, k.BranchId, c.Name AS BranchName, c.BoardingType,
               k.RoomNo, k.RentPrice, k.RoomType, k.Area, k.OccupancyStatus
        FROM dbo.kamar k
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        WHERE k.RoomId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-ROOM-01', 'Kamar tidak ditemukan');
    }
    return result.recordset[0];
  }

  async createRoom(data: {
    branchId: string;
    roomNo: string;
    rentPrice: number;
    roomType: string;
    area: number;
    occupancyStatus?: string;
  }) {
    const pool = await getDbPool();

    // Pastikan cabang tersedia sebelum insert kamar
    const branchCheck = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .query('SELECT 1 FROM dbo.cabang WHERE BranchId = @branchId');

    if (branchCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-BRANCH-01', 'Cabang tidak ditemukan');
    }

    // Cek duplikasi nomor kamar dalam cabang yang sama
    const check = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .input('roomNo', mssql.NVarChar(20), data.roomNo)
      .query('SELECT 1 FROM dbo.kamar WHERE BranchId = @branchId AND RoomNo = @roomNo');

    if (check.recordset.length > 0) {
      throw new AppError(409, 'ERR-ROOM-02', 'Nomor kamar sudah ada di cabang ini');
    }

    const insertResult = await pool
      .request()
      .input('branchId', mssql.UniqueIdentifier, data.branchId)
      .input('roomNo', mssql.NVarChar(20), data.roomNo)
      .input('rentPrice', mssql.BigInt, data.rentPrice)
      .input('roomType', mssql.NVarChar(50), data.roomType)
      .input('area', mssql.Decimal(8, 2), data.area)
      .input('status', mssql.NVarChar(10), data.occupancyStatus || 'KOSONG')
      .query(`
        INSERT INTO dbo.kamar (RoomId, BranchId, RoomNo, RentPrice, RoomType, Area, OccupancyStatus)
        OUTPUT inserted.*
        VALUES (NEWID(), @branchId, @roomNo, @rentPrice, @roomType, @area, @status)
      `);

    return insertResult.recordset[0];
  }


  async updateRoom(
    id: string,
    ownerId: string,
    data: Partial<{
      roomNo: string;
      rentPrice: number;
      roomType: string;
      area: number;
      occupancyStatus: 'KOSONG' | 'TERISI' | 'PERAWATAN';
    }>,
    actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER'
  ) {
    const existing = await this.getRoomById(id);

    // Kamar yang terisi tidak boleh diubah menjadi PERAWATAN.
    if (
      data.occupancyStatus === 'PERAWATAN' &&
      existing.OccupancyStatus === 'TERISI'
    ) {
      throw new AppError(
        409,
        'ERR-OCC-01',
        'Kamar yang masih terisi tidak dapat diubah statusnya menjadi perawatan'
      );
    }

    // Status TERISI/KOSONG harus sesuai dengan check-in aktif agar kamar
    // berpenghuni tidak dapat dipakai check-in ulang (dan sebaliknya).
    if (
      data.occupancyStatus !== undefined &&
      data.occupancyStatus !== existing.OccupancyStatus
    ) {
      const pool = await getDbPool();
      const activeCheckin = await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, id)
        .query(`
          SELECT TOP 1 1 AS HasActive
          FROM dbo.check_ins ci
          WHERE ci.RoomId = @roomId
            AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
        `);
      const hasActiveCheckin = activeCheckin.recordset.length > 0;

      if (hasActiveCheckin && data.occupancyStatus !== 'TERISI') {
        throw new AppError(
          409,
          'ERR-OCC-01',
          'Kamar masih memiliki penghuni aktif. Lakukan check-out terlebih dahulu sebelum mengubah status kamar.'
        );
      }

      if (!hasActiveCheckin && data.occupancyStatus === 'TERISI') {
        throw new AppError(
          409,
          'ERR-OCC-01',
          'Status Terisi hanya dapat diberikan melalui proses check-in penghuni.'
        );
      }
    }

    // Tetap gunakan actor context untuk trigger riwayat harga sewa.
    return withActorContext(
      { actorId: ownerId, actorType },
      async (tx) => {
        const updateRequest = new mssql.Request(tx);

        updateRequest.input('id', mssql.UniqueIdentifier, id);
        updateRequest.input(
          'roomNo',
          mssql.NVarChar(20),
          data.roomNo ?? existing.RoomNo
        );
        updateRequest.input(
          'rentPrice',
          mssql.BigInt,
          data.rentPrice ?? existing.RentPrice
        );
        updateRequest.input(
          'roomType',
          mssql.NVarChar(50),
          data.roomType ?? existing.RoomType
        );
        updateRequest.input(
          'area',
          mssql.Decimal(8, 2),
          data.area ?? existing.Area
        );
        updateRequest.input(
          'status',
          mssql.NVarChar(10),
          data.occupancyStatus ?? existing.OccupancyStatus
        );

        // UPDATE tanpa OUTPUT langsung.
        await updateRequest.query(`
          SET NOCOUNT ON;

          UPDATE dbo.kamar
          SET
            RoomNo = @roomNo,
            RentPrice = @rentPrice,
            RoomType = @roomType,
            Area = @area,
            OccupancyStatus = @status
          WHERE RoomId = @id;
        `);

        // Ambil hasil UPDATE menggunakan SELECT dalam transaksi yang sama.
        const selectRequest = new mssql.Request(tx);

        const result = await selectRequest
          .input('id', mssql.UniqueIdentifier, id)
          .query(`
            SELECT *
            FROM dbo.kamar
            WHERE RoomId = @id;
          `);

        if (result.recordset.length === 0) {
          throw new AppError(
            404,
            'ERR-ROOM-01',
            'Kamar tidak ditemukan'
          );
        }

        return result.recordset[0];
      }
    );
  }


  async getPriceHistory(roomId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
      SELECT
        r.PriceHistoryId,
        r.RoomId,
        r.OldPrice,
        r.NewPrice,
        r.EffectiveAt,
        r.ChangedBy,
        COALESCE(o.FullName, sa.FullName) AS ChangedByName
      FROM dbo.riwayat_harga_sewa r
      LEFT JOIN dbo.akun_pemilik o
        ON o.OwnerId = r.ChangedBy
        AND r.ChangedByActorType = N'OWNER'
      LEFT JOIN dbo.akun_super_admin sa
        ON sa.SuperAdminId = r.ChangedBy
        AND r.ChangedByActorType = N'SUPER_ADMIN'
      WHERE r.RoomId = @roomId
      ORDER BY r.EffectiveAt DESC
    `);

    return result.recordset;
  }

  async getFacilities(roomId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT FacilityId, RoomId, FacilityType, Quantity, Condition
        FROM dbo.fasilitas_kamar
        WHERE RoomId = @roomId
        ORDER BY FacilityType
      `);
    return result.recordset;
  }

  async addFacility(roomId: string, data: { facilityType: string; quantity: number; condition: string }) {
    await this.getRoomById(roomId);
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .input('type', mssql.NVarChar(100), data.facilityType)
      .input('qty', mssql.Int, data.quantity)
      .input('cond', mssql.NVarChar(50), data.condition)
      .query(`
        INSERT INTO dbo.fasilitas_kamar (FacilityId, RoomId, FacilityType, Quantity, Condition)
        OUTPUT inserted.*
        VALUES (NEWID(), @roomId, @type, @qty, @cond)
      `);
    return result.recordset[0];
  }

  async updateFacility(facilityId: string, data: Partial<{ facilityType: string; quantity: number; condition: string }>) {
    const pool = await getDbPool();
    const existing = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, facilityId)
      .query('SELECT * FROM dbo.fasilitas_kamar WHERE FacilityId = @id');

    if (existing.recordset.length === 0) {
      throw new AppError(404, 'ERR-FAC-01', 'Fasilitas kamar tidak ditemukan');
    }
    const curr = existing.recordset[0];

    const updated = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, facilityId)
      .input('type', mssql.NVarChar(100), data.facilityType || curr.FacilityType)
      .input('qty', mssql.Int, data.quantity ?? curr.Quantity)
      .input('cond', mssql.NVarChar(50), data.condition || curr.Condition)
      .query(`
        UPDATE dbo.fasilitas_kamar
        SET FacilityType = @type, Quantity = @qty, Condition = @cond
        OUTPUT inserted.*
        WHERE FacilityId = @id
      `);
    return updated.recordset[0];
  }

  async getServices(roomId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT ServiceId, RoomId, ServiceDate, Description, Cost, Status, Note
        FROM dbo.riwayat_servis
        WHERE RoomId = @roomId
        ORDER BY ServiceDate DESC
      `);
    return result.recordset;
  }

  async addService(roomId: string, data: { serviceDate: string; description: string; cost: number; status: string; note?: string | null }) {
    await this.getRoomById(roomId);
    const pool = await getDbPool();
    const tx = new mssql.Transaction(pool);
    await tx.begin();
    try {
    const result = await new mssql.Request(tx)
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .input('date', mssql.Date, data.serviceDate)
      .input('desc', mssql.NVarChar(mssql.MAX), data.description)
      .input('cost', mssql.BigInt, data.cost)
      .input('status', mssql.NVarChar(15), data.status)
      .input('note', mssql.NVarChar(mssql.MAX), data.note || null)
      .query(`
        INSERT INTO dbo.riwayat_servis (ServiceId, RoomId, ServiceDate, Description, Cost, Status, Note)
        OUTPUT inserted.*
        VALUES (NEWID(), @roomId, @date, @desc, @cost, @status, @note)
      `);
    await this.syncRoomStatusWithServices(tx, roomId);
    await tx.commit();
    return result.recordset[0];
    } catch (err) {
      try { await tx.rollback(); } catch (_) { /* sudah di-rollback */ }
      throw err;
    }
  }

  /**
   * Menyelaraskan status kamar dengan riwayat servis:
   * - Ada servis DALAM_PERBAIKAN dan kamar tidak berpenghuni -> PERAWATAN.
   * - Tidak ada servis DALAM_PERBAIKAN -> TERISI bila ada check-in aktif,
   *   selain itu kamar berstatus PERAWATAN dikembalikan ke KOSONG.
   * Kamar yang masih berpenghuni tetap TERISI (tidak boleh menjadi PERAWATAN).
   */
  private async syncRoomStatusWithServices(tx: mssql.Transaction, roomId: string) {
    await syncRoomStatusWithServices(tx, roomId);
  }

  async updateService(serviceId: string, data: Partial<{ serviceDate: string; description: string; cost: number; status: string; note?: string | null }>) {
    const pool = await getDbPool();
    const existing = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, serviceId)
      .query('SELECT * FROM dbo.riwayat_servis WHERE ServiceId = @id');

    if (existing.recordset.length === 0) {
      throw new AppError(404, 'ERR-SRV-01', 'Catatan servis tidak ditemukan');
    }
    const curr = existing.recordset[0];

    const tx = new mssql.Transaction(pool);
    await tx.begin();
    try {
    const updated = await new mssql.Request(tx)
      .input('id', mssql.UniqueIdentifier, serviceId)
      .input('date', mssql.Date, data.serviceDate || curr.ServiceDate)
      .input('desc', mssql.NVarChar(mssql.MAX), data.description || curr.Description)
      .input('cost', mssql.BigInt, data.cost ?? curr.Cost)
      .input('status', mssql.NVarChar(15), data.status || curr.Status)
      .input('note', mssql.NVarChar(mssql.MAX), data.note !== undefined ? data.note : curr.Note)
      .query(`
        UPDATE dbo.riwayat_servis
        SET ServiceDate = @date, Description = @desc, Cost = @cost, Status = @status, Note = @note
        OUTPUT inserted.*
        WHERE ServiceId = @id
      `);
    await this.syncRoomStatusWithServices(tx, curr.RoomId);
    await tx.commit();
    return updated.recordset[0];
    } catch (err) {
      try { await tx.rollback(); } catch (_) { /* sudah di-rollback */ }
      throw err;
    }
  }

  // --- PRD Modul 13.5: Manajemen Foto Kamar ---
  async getPhotos(roomId: string) {
    await this.getRoomById(roomId);

    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT PhotoId, RoomId, Caption, SortOrder, IsCover, CreatedAt
        FROM dbo.foto_kamar
        WHERE RoomId = @roomId
        ORDER BY SortOrder ASC, CreatedAt ASC
      `);
    return result.recordset;
  }

  async uploadPhoto(
    roomId: string,
    fileBuffer: Buffer,
    options?: { caption?: string; isCover?: boolean; sortOrder?: number }
  ) {
    await this.getRoomById(roomId);

    // Cek batas maksimal 5 foto per kamar sesuai PRD
    const pool = await getDbPool();
    const countRes = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query('SELECT COUNT(*) AS total FROM dbo.foto_kamar WHERE RoomId = @roomId');

    const totalPhotos = countRes.recordset[0].total;
    if (totalPhotos >= 5) {
      throw new AppError(422, 'ERR-PHOTO-02', 'Maksimal 5 foto per kamar telah tercapai');
    }

    const detected = detectFileType(fileBuffer);
    if (!detected || (detected !== 'jpg' && detected !== 'png')) {
      throw new AppError(422, 'ERR-FILE-01', 'Berkas foto harus berformat JPG atau PNG');
    }

    const relativePath = saveFileToStorage(fileBuffer, 'rooms');

    // Jika dijadikan cover, lepas status cover lama
    const isCover = options?.isCover ? 1 : totalPhotos === 0 ? 1 : 0;
    if (isCover === 1) {
      await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .query('UPDATE dbo.foto_kamar SET IsCover = 0 WHERE RoomId = @roomId');
    }

    // SortOrder bersifat UNIQUE per kamar (UQ_foto_kamar_Room_Sort). Setelah ada foto yang dihapus,
    // urutan bisa berlubang sehingga nomor urut kiriman frontend dapat bentrok. Gunakan nomor kiriman
    // hanya jika belum dipakai; selain itu ambil urutan berikutnya.
    let sortOrder = options?.sortOrder;
    if (sortOrder) {
      const takenRes = await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .input('sortOrder', mssql.Int, sortOrder)
        .query('SELECT 1 AS taken FROM dbo.foto_kamar WHERE RoomId = @roomId AND SortOrder = @sortOrder');
      if (takenRes.recordset.length > 0) sortOrder = undefined;
    }
    if (!sortOrder) {
      const maxOrderRes = await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .query('SELECT COALESCE(MAX(SortOrder), 0) + 1 AS nextOrder FROM dbo.foto_kamar WHERE RoomId = @roomId');
      sortOrder = maxOrderRes.recordset[0].nextOrder;
    }

    let insertResult;
    try {
      insertResult = await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .input('path', mssql.NVarChar(255), relativePath)
        .input('caption', mssql.NVarChar(1500), options?.caption || null)
        .input('sortOrder', mssql.Int, sortOrder)
        .input('isCover', mssql.Bit, isCover)
        .query(`
          INSERT INTO dbo.foto_kamar (PhotoId, RoomId, PhotoPath, Caption, SortOrder, IsCover, CreatedAt)
          OUTPUT inserted.*
          VALUES (NEWID(), @roomId, @path, @caption, @sortOrder, @isCover, SYSDATETIME())
        `);
    } catch (error) {
      // Jangan tinggalkan berkas yatim di storage jika baris database gagal dibuat.
      try {
        fs.unlinkSync(path.resolve(env.STORAGE_PATH, relativePath));
      } catch (_) { }
      throw error;
    }

    return insertResult.recordset[0];
  }

  async updatePhoto(
    roomId: string,
    photoId: string,
    data: { caption?: string; isCover?: boolean; sortOrder?: number }
  ) {
    const pool = await getDbPool();
    const existing = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .input('photoId', mssql.UniqueIdentifier, photoId)
      .query('SELECT * FROM dbo.foto_kamar WHERE RoomId = @roomId AND PhotoId = @photoId');

    if (existing.recordset.length === 0) {
      throw new AppError(404, 'ERR-PHOTO-01', 'Foto kamar tidak ditemukan');
    }
    const curr = existing.recordset[0];

    if (data.isCover) {
      await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .query('UPDATE dbo.foto_kamar SET IsCover = 0 WHERE RoomId = @roomId');
    }

    const newSortOrder = data.sortOrder ?? curr.SortOrder;

    // Tukar urutan dengan foto lain yang sudah memakai SortOrder tujuan agar tidak melanggar
    // UQ_foto_kamar_Room_Sort saat pemilik mengubah urutan foto satu per satu.
    if (newSortOrder !== curr.SortOrder) {
      await pool
        .request()
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .input('photoId', mssql.UniqueIdentifier, photoId)
        .input('newOrder', mssql.Int, newSortOrder)
        .input('oldOrder', mssql.Int, curr.SortOrder)
        .query(`
          SET XACT_ABORT ON;
          BEGIN TRAN;
          DECLARE @tempOrder INT = (SELECT COALESCE(MAX(SortOrder), 0) + 1 FROM dbo.foto_kamar WHERE RoomId = @roomId);
          UPDATE dbo.foto_kamar SET SortOrder = @tempOrder WHERE PhotoId = @photoId;
          UPDATE dbo.foto_kamar SET SortOrder = @oldOrder WHERE RoomId = @roomId AND SortOrder = @newOrder;
          UPDATE dbo.foto_kamar SET SortOrder = @newOrder WHERE PhotoId = @photoId;
          COMMIT;
        `);
    }
    const newIsCover = data.isCover !== undefined ? (data.isCover ? 1 : 0) : curr.IsCover;
    const newCaption = data.caption !== undefined ? data.caption : curr.Caption;

    const updated = await pool
      .request()
      .input('photoId', mssql.UniqueIdentifier, photoId)
      .input('caption', mssql.NVarChar(1500), newCaption)
      .input('sortOrder', mssql.Int, newSortOrder)
      .input('isCover', mssql.Bit, newIsCover)
      .query(`
        UPDATE dbo.foto_kamar
        SET Caption = @caption, SortOrder = @sortOrder, IsCover = @isCover
        OUTPUT inserted.*
        WHERE PhotoId = @photoId
      `);

    return updated.recordset[0];
  }

  async deletePhoto(roomId: string, photoId: string) {
    const pool = await getDbPool();
    const existing = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .input('photoId', mssql.UniqueIdentifier, photoId)
      .query('SELECT * FROM dbo.foto_kamar WHERE RoomId = @roomId AND PhotoId = @photoId');

    if (existing.recordset.length === 0) {
      throw new AppError(404, 'ERR-PHOTO-01', 'Foto kamar tidak ditemukan');
    }
    const photo = existing.recordset[0];

    await pool
      .request()
      .input('photoId', mssql.UniqueIdentifier, photoId)
      .query('DELETE FROM dbo.foto_kamar WHERE PhotoId = @photoId');

    // Hapus berkas fisik jika ada di storage
    if (photo.PhotoPath) {
      const fullPath = path.resolve(env.STORAGE_PATH, photo.PhotoPath);
      if (fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch (_) { }
      }
    }

    return { photoId, message: 'Foto kamar berhasil dihapus' };
  }

  /**
   * Menghapus kamar hanya jika belum pernah dipakai transaksi (booking, check-in, keluhan,
   * servis, riwayat harga). Fasilitas dan foto milik kamar ikut dihapus dalam satu transaksi.
   */
  async deleteRoom(roomId: string, actorId: string) {
    const room = await this.getRoomById(roomId);
    const pool = await getDbPool();

    const usage = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT
          (SELECT COUNT(*) FROM dbo.booking WHERE RoomId = @roomId) AS Bookings,
          (SELECT COUNT(*) FROM dbo.check_ins WHERE RoomId = @roomId) AS CheckIns,
          (SELECT COUNT(*) FROM dbo.keluhan_fasilitas WHERE RoomId = @roomId) AS Complaints,
          (SELECT COUNT(*) FROM dbo.riwayat_servis WHERE RoomId = @roomId) AS Services,
          (SELECT COUNT(*) FROM dbo.riwayat_harga_sewa WHERE RoomId = @roomId) AS PriceHistory
      `);
    const u = usage.recordset[0];
    const blockers: string[] = [];
    if (u.Bookings > 0) blockers.push(`${u.Bookings} booking`);
    if (u.CheckIns > 0) blockers.push(`${u.CheckIns} riwayat check-in`);
    if (u.Complaints > 0) blockers.push(`${u.Complaints} keluhan`);
    if (u.Services > 0) blockers.push(`${u.Services} riwayat servis`);
    if (u.PriceHistory > 0) blockers.push(`${u.PriceHistory} riwayat harga`);

    if (blockers.length > 0) {
      throw new AppError(
        409,
        'ERR-ROOM-03',
        `Kamar tidak dapat dihapus karena sudah memiliki ${blockers.join(', ')}. Riwayat transaksi bersifat permanen.`,
        u
      );
    }

    const photos = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query('SELECT PhotoPath FROM dbo.foto_kamar WHERE RoomId = @roomId');

    const tx = new mssql.Transaction(pool);
    await tx.begin();
    try {
      await new mssql.Request(tx)
        .input('roomId', mssql.UniqueIdentifier, roomId)
        .query(`
          DELETE FROM dbo.foto_kamar WHERE RoomId = @roomId;
          DELETE FROM dbo.fasilitas_kamar WHERE RoomId = @roomId;
          DELETE FROM dbo.kamar WHERE RoomId = @roomId;
        `);
      // Catat penghapusan kamar ke audit log dalam transaksi yang sama.
      await new mssql.Request(tx)
        .input('actorId', mssql.UniqueIdentifier, actorId)
        .input('resId', mssql.UniqueIdentifier, roomId)
        .input('details', mssql.NVarChar(mssql.MAX), JSON.stringify({
          roomNo: (room as any)?.RoomNo ?? null,
          branchId: (room as any)?.BranchId ?? null,
          branchName: (room as any)?.BranchName ?? null,
          roomType: (room as any)?.RoomType ?? null,
        }))
        .query(`
          INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
          VALUES (NEWID(), N'SUPER_ADMIN', @actorId, N'DELETE_ROOM', N'kamar', @resId, SYSDATETIME(), N'SUCCESS', @details)
        `);
      await tx.commit();
    } catch (error) {
      try { await tx.rollback(); } catch (_) { }
      throw error;
    }

    for (const photo of photos.recordset) {
      try {
        fs.unlinkSync(path.resolve(env.STORAGE_PATH, photo.PhotoPath));
      } catch (_) { }
    }

    return { roomId, message: 'Kamar berhasil dihapus' };
  }
}

export const roomsService = new RoomsService();
