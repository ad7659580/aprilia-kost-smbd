import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import {
  saveFileToStorage,
  getFileStreamFromStorage
} from '../../core/storage/fileStorage';
import { mapProcedureResult } from '../../core/errors/resultCodeMapper';
import { AppError } from '../../core/errors/appError';
import { syncRoomStatusWithServices } from '../rooms/rooms.service';

export class ComplaintsService {
  async createComplaint(residentId: string, data: {
    facilityId?: string | null;
    description: string;
    photoBuffer?: Buffer;
  }) {
    let photoPath: string | null = null;
    if (data.photoBuffer) {
      photoPath = saveFileToStorage(data.photoBuffer, 'complaints');
    }

    return withActorContext({ actorId: residentId, actorType: 'RESIDENT' }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_resident_id', mssql.Char(36), residentId);
      req.input('p_facility_id', mssql.Char(36), data.facilityId || null);
      req.input('p_description', mssql.NVarChar(1500), data.description);
      req.input('p_photo_path', mssql.NVarChar(255), photoPath);
      req.output('p_result', mssql.VarChar(30));
      req.output('p_complaint_id', mssql.Char(36));

      const result = await req.execute('dbo.sp_create_complaint');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return {
        complaintId: result.output.p_complaint_id,
        description: data.description,
        photoPath,
        status: 'BARU',
        message: 'Keluhan fasilitas berhasil diajukan'
      };
    });
  }

  async getMyComplaints(residentId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('residentId', mssql.UniqueIdentifier, residentId)
      .query(`
        SELECT kf.ComplaintId, kf.RoomId, kf.ResidentId, kf.FacilityId, kf.ServiceId,
               kf.Description, kf.PhotoPath, kf.Status, kf.OwnerNote,
               kf.CreatedAt, kf.UpdatedAt, kf.ResolvedAt,
               f.FacilityType, km.RoomNo, c.Name AS BranchName
        FROM dbo.keluhan_fasilitas kf
        JOIN dbo.kamar km ON km.RoomId = kf.RoomId
        JOIN dbo.cabang c ON c.BranchId = km.BranchId
        LEFT JOIN dbo.fasilitas_kamar f ON f.FacilityId = kf.FacilityId
        WHERE kf.ResidentId = @residentId
        ORDER BY kf.CreatedAt DESC
      `);
    return result.recordset;
  }

  async getAllComplaints(filters?: { branchId?: string; roomId?: string; status?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT kf.ComplaintId, kf.RoomId, kf.ResidentId, kf.FacilityId, kf.ServiceId,
             kf.Description, kf.PhotoPath, kf.Status, kf.OwnerNote,
             kf.CreatedAt, kf.UpdatedAt, kf.ResolvedAt,
             p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
             f.FacilityType, km.RoomNo, c.BranchId, c.Name AS BranchName
      FROM dbo.keluhan_fasilitas kf
      JOIN dbo.penghuni p ON p.ResidentId = kf.ResidentId
      JOIN dbo.kamar km ON km.RoomId = kf.RoomId
      JOIN dbo.cabang c ON c.BranchId = km.BranchId
      LEFT JOIN dbo.fasilitas_kamar f ON f.FacilityId = kf.FacilityId
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND c.BranchId = @branchId';
    }
    if (filters?.roomId) {
      req.input('roomId', mssql.UniqueIdentifier, filters.roomId);
      sql += ' AND km.RoomId = @roomId';
    }
    if (filters?.status) {
      req.input('status', mssql.NVarChar(15), filters.status);
      sql += ' AND kf.Status = @status';
    }

    sql += ' ORDER BY kf.CreatedAt DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getComplaintById(complaintId: string, user: { sub: string; role: 'SUPER_ADMIN' | 'OWNER' | 'RESIDENT' }) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, complaintId)
      .query(`
        SELECT kf.ComplaintId, kf.RoomId, kf.ResidentId, kf.FacilityId, kf.ServiceId,
               kf.Description, kf.PhotoPath, kf.Status, kf.OwnerNote,
               kf.CreatedAt, kf.UpdatedAt, kf.ResolvedAt,
               p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
               f.FacilityType, km.RoomNo, c.BranchId, c.Name AS BranchName,
               s.Description AS ServiceDescription, s.Status AS ServiceStatus
        FROM dbo.keluhan_fasilitas kf
        JOIN dbo.penghuni p ON p.ResidentId = kf.ResidentId
        JOIN dbo.kamar km ON km.RoomId = kf.RoomId
        JOIN dbo.cabang c ON c.BranchId = km.BranchId
        LEFT JOIN dbo.fasilitas_kamar f ON f.FacilityId = kf.FacilityId
        LEFT JOIN dbo.riwayat_servis s ON s.ServiceId = kf.ServiceId
        WHERE kf.ComplaintId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-COMPLAINT-01', 'Keluhan tidak ditemukan');
    }

    const row = result.recordset[0];
    if (user.role === 'RESIDENT' && row.ResidentId !== user.sub) {
      throw new AppError(403, 'ERR-AUTHZ-02', 'Akses ditolak. Keluhan ini bukan milik Anda.');
    }

    return row;
  }

  async updateComplaint(
    ownerId: string,
    complaintId: string,
    data: {
      status: 'DIPROSES' | 'SELESAI' | 'DITOLAK';
      note?: string | null;
      serviceId?: string | null;
    },
    actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER'
  ) {
    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_complaint_id', mssql.Char(36), complaintId);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_status', mssql.VarChar(15), data.status);
      req.input('p_note', mssql.NVarChar(mssql.MAX), data.note || null);
      req.input('p_service_id', mssql.Char(36), data.serviceId || null);
      req.output('p_result', mssql.VarChar(30));

      const result = await req.execute('dbo.sp_update_complaint');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      // Selaraskan status kamar (PERAWATAN) dengan servis yang ditautkan.
      if (data.serviceId) {
        const roomRes = await new mssql.Request(tx)
          .input('id', mssql.UniqueIdentifier, complaintId)
          .query('SELECT RoomId FROM dbo.keluhan_fasilitas WHERE ComplaintId = @id');
        const roomId = roomRes.recordset[0]?.RoomId as string | undefined;
        if (roomId) {
          await syncRoomStatusWithServices(tx, roomId);
        }
      }

      return {
        complaintId,
        status: data.status,
        ownerNote: data.note || null,
        message: 'Status keluhan berhasil diperbarui'
      };
    });
  }

  /**
   * Mengambil berkas foto keluhan. Jika residentId diberikan, hanya keluhan
   * milik penghuni tersebut yang dapat diakses (selain itu dianggap tidak ada).
   */
  async getComplaintPhotoFile(complaintId: string, residentId?: string) {
    const pool = await getDbPool();

    const request = pool
      .request()
      .input('id', mssql.UniqueIdentifier, complaintId);

    let sql = `
        SELECT PhotoPath
        FROM dbo.keluhan_fasilitas
        WHERE ComplaintId = @id
      `;

    if (residentId) {
      request.input('residentId', mssql.UniqueIdentifier, residentId);
      sql += ' AND ResidentId = @residentId';
    }

    const result = await request.query(sql);

    if (result.recordset.length === 0) {
      throw new AppError(
        404,
        'ERR-COMPLAINT-01',
        'Keluhan tidak ditemukan'
      );
    }

    const photoPath = result.recordset[0].PhotoPath as string | null;

    if (!photoPath) {
      throw new AppError(
        404,
        'ERR-FILE-01',
        'Dokumentasi foto keluhan tidak tersedia'
      );
    }

    return getFileStreamFromStorage(photoPath);
  }

  async getWhatsAppLink(complaintId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, complaintId)
      .query(`
        SELECT kf.ComplaintId, kf.Description, kf.Status, kf.OwnerNote,
               p.FullName AS ResidentName, p.WhatsApp AS ResidentWhatsApp,
               km.RoomNo, c.Name AS BranchName
        FROM dbo.keluhan_fasilitas kf
        JOIN dbo.penghuni p ON p.ResidentId = kf.ResidentId
        JOIN dbo.kamar km ON km.RoomId = kf.RoomId
        JOIN dbo.cabang c ON c.BranchId = km.BranchId
        WHERE kf.ComplaintId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-COMPLAINT-01', 'Keluhan tidak ditemukan');
    }

    const row = result.recordset[0];
    let phone = row.ResidentWhatsApp.replace(/\D/g, '');
    if (phone.startsWith('0')) {
      phone = '62' + phone.slice(1);
    } else if (!phone.startsWith('62')) {
      phone = '62' + phone;
    }

    const message = `Halo ${row.ResidentName} (Kamar ${row.RoomNo}, ${row.BranchName}), mengenai keluhan Anda: "${row.Description.slice(0, 80)}...", status keluhan saat ini adalah *${row.Status}*${row.OwnerNote ? `. Catatan: ${row.OwnerNote}` : ''}.`;
    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    return {
      phone,
      residentName: row.ResidentName,
      whatsappUrl,
      message
    };
  }
}

export const complaintsService = new ComplaintsService();
