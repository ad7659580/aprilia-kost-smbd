import { getDbPool, mssql } from '../../core/database/pool';
import { getFileStreamFromStorage } from '../../core/storage/fileStorage';
import { AppError } from '../../core/errors/appError';

export class PublicCatalogService {
  async getPublicRooms(filters?: {
    branchId?: string;
    boardingType?: string;
    roomType?: string;
    minPrice?: number;
    maxPrice?: number;
    availability?: string;
  }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT RoomId, BranchId, BranchName, BranchAddress, BoardingType,
             RoomNo, RoomType, Area, RentPrice, AvailabilityStatus, AvailableFrom,
             CoverPhotoId, FacilitySummary, OwnerWhatsApp
      FROM dbo.v_public_room_catalog
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND BranchId = @branchId';
    }
    if (filters?.boardingType) {
      req.input('boardingType', mssql.NVarChar(10), filters.boardingType);
      sql += ' AND BoardingType = @boardingType';
    }
    if (filters?.roomType) {
      req.input('roomType', mssql.NVarChar(50), filters.roomType);
      sql += ' AND RoomType = @roomType';
    }
    if (filters?.minPrice !== undefined) {
      req.input('minPrice', mssql.BigInt, filters.minPrice);
      sql += ' AND RentPrice >= @minPrice';
    }
    if (filters?.maxPrice !== undefined) {
      req.input('maxPrice', mssql.BigInt, filters.maxPrice);
      sql += ' AND RentPrice <= @maxPrice';
    }
    if (filters?.availability && filters.availability !== 'ALL') {
      req.input('availability', mssql.NVarChar(20), filters.availability);
      sql += ' AND AvailabilityStatus = @availability';
    }

    sql += ' ORDER BY BranchName, RentPrice ASC, RoomNo';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getPublicRoomById(roomId: string) {
    const pool = await getDbPool();
    const roomResult = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT RoomId, BranchId, BranchName, BranchAddress, BoardingType,
               RoomNo, RoomType, Area, RentPrice, AvailabilityStatus, AvailableFrom,
               CoverPhotoId, FacilitySummary, OwnerWhatsApp
        FROM dbo.v_public_room_catalog
        WHERE RoomId = @roomId
      `);

    if (roomResult.recordset.length === 0) {
      throw new AppError(404, 'ERR-ROOM-01', 'Kamar tidak ditemukan dalam katalog publik');
    }

    const room = roomResult.recordset[0];

    // Ambil galeri foto kamar
    const photosResult = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT PhotoId, RoomId, PhotoPath, Caption, SortOrder, IsCover, CreatedAt
        FROM dbo.foto_kamar
        WHERE RoomId = @roomId
        ORDER BY SortOrder ASC
      `);

    // Ambil rincian fasilitas kamar
    const facilitiesResult = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .query(`
        SELECT FacilityId, FacilityType, Quantity, Condition
        FROM dbo.fasilitas_kamar
        WHERE RoomId = @roomId
        ORDER BY FacilityType
      `);

    return {
      ...room,
      photos: photosResult.recordset,
      facilities: facilitiesResult.recordset
    };
  }

  async getPublicPhotoStream(roomId: string, photoId: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, roomId)
      .input('photoId', mssql.UniqueIdentifier, photoId)
      .query(`
        SELECT PhotoPath
        FROM dbo.foto_kamar
        WHERE RoomId = @roomId AND PhotoId = @photoId
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-PHOTO-01', 'Foto kamar tidak ditemukan');
    }

    const photoPath = result.recordset[0].PhotoPath;
    return getFileStreamFromStorage(photoPath);
  }

  async getWhatsAppLink(roomId: string) {
    const room = await this.getPublicRoomById(roomId);

    let phone = (room.OwnerWhatsApp || '081234567890').replace(/\D/g, '');
    if (phone.startsWith('0')) {
      phone = '62' + phone.slice(1);
    } else if (!phone.startsWith('62')) {
      phone = '62' + phone;
    }

    const price = Number(room.RentPrice).toLocaleString('id-ID');
    const message = `Halo Pengelola Aprilia Kost (${room.BranchName}), saya tertarik untuk menanyakan ketersediaan kamar nomor ${room.RoomNo} (Tipe ${room.RoomType}, Rp ${price}/bulan). Apakah kamar masih bisa dibooking?`;
    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    return {
      phone,
      branchName: room.BranchName,
      roomNo: room.RoomNo,
      whatsappUrl,
      message
    };
  }
}

export const publicCatalogService = new PublicCatalogService();
