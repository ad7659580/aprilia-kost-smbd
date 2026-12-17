import crypto from 'crypto';
import { getDbPool, mssql } from '../../core/database/pool';
import { withActorContext } from '../../core/database/sessionContext';
import { calculateBookingDp } from '../../core/utils/rentPeriod';
import { encryptPin } from '../../core/security/cryptoPin';
import { mapProcedureResult } from '../../core/errors/resultCodeMapper';
import { AppError } from '../../core/errors/appError';
import { generateUniqueResidentPin } from '../../core/security/residentPin';

export class BookingsService {
  async getAllBookings(filters?: { branchId?: string; status?: string; roomId?: string }) {
    const pool = await getDbPool();
    const req = pool.request();

    let sql = `
      SELECT b.BookingId, b.RoomId, k.RoomNo, c.BranchId, c.Name AS BranchName,
             b.CandidateName, b.Contact, b.Gender, b.Period, b.PeriodUnit, b.PlannedCheckin,
             b.DPAmount, b.DPDate, b.DPStatus, b.Status, b.Deadline, b.CancelledAt,
             kt.ReceiptNo AS DpReceiptNo, kt.PdfPath AS DpPdfPath
      FROM dbo.booking b
      JOIN dbo.kamar k ON k.RoomId = b.RoomId
      JOIN dbo.cabang c ON c.BranchId = k.BranchId
      LEFT JOIN dbo.kuitansi kt ON kt.BookingId = b.BookingId
      WHERE 1=1
    `;

    if (filters?.branchId) {
      req.input('branchId', mssql.UniqueIdentifier, filters.branchId);
      sql += ' AND k.BranchId = @branchId';
    }
    if (filters?.status) {
      req.input('status', mssql.NVarChar(12), filters.status);
      sql += ' AND b.Status = @status';
    }
    if (filters?.roomId) {
      req.input('roomId', mssql.UniqueIdentifier, filters.roomId);
      sql += ' AND b.RoomId = @roomId';
    }

    sql += ' ORDER BY b.PlannedCheckin DESC';
    const result = await req.query(sql);
    return result.recordset;
  }

  async getBookingById(id: string) {
    const pool = await getDbPool();
    const result = await pool
      .request()
      .input('id', mssql.UniqueIdentifier, id)
      .query(`
        SELECT b.BookingId, b.RoomId, k.RoomNo, k.RentPrice, c.BranchId, c.Name AS BranchName, c.BranchCode,
               b.CandidateName, b.Contact, b.Gender, b.Period, b.PeriodUnit, b.PlannedCheckin,
               b.DPAmount, b.DPDate, b.DPStatus, b.Status, b.Deadline, b.CancelledAt,
               kt.ReceiptNo AS DpReceiptNo, kt.PdfPath AS DpPdfPath
        FROM dbo.booking b
        JOIN dbo.kamar k ON k.RoomId = b.RoomId
        JOIN dbo.cabang c ON c.BranchId = k.BranchId
        LEFT JOIN dbo.kuitansi kt ON kt.BookingId = b.BookingId
        WHERE b.BookingId = @id
      `);

    if (result.recordset.length === 0) {
      throw new AppError(404, 'ERR-BOOK-04', 'Data booking tidak ditemukan');
    }
    return result.recordset[0];
  }

  async createBooking(ownerId: string, data: {
    candidateName: string;
    contact: string;
    gender: 'PUTRA' | 'PUTRI';
    roomId: string;
    period: number;
    periodUnit?: string;
    plannedCheckin: string;
    dpAmount: number;
    dpDate: string;
  }, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const pool = await getDbPool();

    // Validasi aturan bisnis PRD Bab 6.4 (revisi durasi): DP = MIN(harga sewa 1 bulan, total sewa).
    // Bulanan (1/3/6 bulan) tetap 1 bulan; harian/mingguan = 100% total sewa.
    const roomCheck = await pool
      .request()
      .input('roomId', mssql.UniqueIdentifier, data.roomId)
      .query('SELECT RentPrice FROM dbo.kamar WHERE RoomId = @roomId');

    if (roomCheck.recordset.length === 0) {
      throw new AppError(404, 'ERR-ROOM-01', 'Kamar tidak ditemukan');
    }

    const roomPrice = Number(roomCheck.recordset[0].RentPrice);
    const expectedDp = calculateBookingDp(roomPrice, data.period, data.periodUnit ?? 'BULAN');
    if (data.dpAmount !== expectedDp) {
      throw new AppError(
        422,
        'ERR-PAY-02',
        `Nominal DP harus tepat Rp ${expectedDp.toLocaleString('id-ID')} (nilai terkecil antara sewa 1 bulan dan total sewa)`,
        { expectedAmount: expectedDp, receivedAmount: data.dpAmount }
      );
    }

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_candidate_name', mssql.NVarChar(100), data.candidateName);
      req.input('p_contact', mssql.NVarChar(15), data.contact);
      req.input('p_gender', mssql.VarChar(10), data.gender);
      req.input('p_room_id', mssql.Char(36), data.roomId);
      req.input('p_period_months', mssql.SmallInt, data.period);
      req.input('p_period_unit', mssql.NVarChar(6), data.periodUnit ?? 'BULAN');
      req.input('p_planned_checkin', mssql.Date, data.plannedCheckin);
      req.input('p_dp_amount', mssql.BigInt, data.dpAmount);
      req.input('p_dp_date', mssql.Date, data.dpDate);

      req.output('p_result', mssql.VarChar(30));
      req.output('p_booking_id', mssql.Char(36));
      req.output('p_receipt_no', mssql.NVarChar(50));

      const result = await req.execute('dbo.sp_create_booking');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return {
        bookingId: result.output.p_booking_id,
        receiptNo: result.output.p_receipt_no,
        message: 'Booking kamar dan kuitansi DP berhasil dibuat'
      };
    });
  }

  async cancelBooking(ownerId: string, bookingId: string, decisionAt?: string, note?: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const today = decisionAt || new Date().toISOString().slice(0, 10);
    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_booking_id', mssql.Char(36), bookingId);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_decision_at', mssql.Date, today);
      req.input('p_note', mssql.NVarChar(mssql.MAX), note || null);
      req.output('p_result', mssql.VarChar(30));

      const result = await req.execute('dbo.sp_cancel_booking');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return { success: true, message: 'Booking berhasil dibatalkan dan DP dinyatakan hangus' };
    });
  }

  async convertBookingToCheckin(ownerId: string, bookingId: string, startDate: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    // PIN unik di antara penghuni aktif bernomor kamar sama (lintas cabang).
    const pool = await getDbPool();
    const bookingRoom = await pool
      .request()
      .input('bookingId', mssql.UniqueIdentifier, bookingId)
      .query('SELECT RoomId FROM dbo.booking WHERE BookingId = @bookingId');
    const plainPin = bookingRoom.recordset.length > 0
      ? await generateUniqueResidentPin({ roomId: bookingRoom.recordset[0].RoomId })
      : crypto.randomInt(100000, 1000000).toString();
    const encryptedPin = encryptPin(plainPin);

    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_booking_id', mssql.Char(36), bookingId);
      req.input('p_start_date', mssql.Date, startDate);
      req.input('p_pin_encrypted', mssql.NVarChar(mssql.MAX), encryptedPin);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);

      req.output('p_result', mssql.VarChar(30));
      req.output('p_resident_id', mssql.Char(36));
      req.output('p_checkin_id', mssql.Char(36));
      req.output('p_invoice_id', mssql.Char(36));

      const result = await req.execute('dbo.sp_convert_booking_checkin');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return {
        residentId: result.output.p_resident_id,
        checkinId: result.output.p_checkin_id,
        invoiceId: result.output.p_invoice_id,
        pin: plainPin
      };
    });
  }

  async resolveLapsedBooking(ownerId: string, bookingId: string, decisionNote: string, today?: string, actorType: 'OWNER' | 'SUPER_ADMIN' = 'OWNER') {
    const evalDate = today || new Date().toISOString().slice(0, 10);
    return withActorContext({ actorId: ownerId, actorType }, async (tx) => {
      const req = new mssql.Request(tx);

      req.input('p_booking_id', mssql.Char(36), bookingId);
      req.input('p_actor_id', mssql.Char(36), ownerId);
      req.input('p_actor_type', mssql.VarChar(20), actorType);
      req.input('p_today', mssql.Date, evalDate);
      req.input('p_decision_note', mssql.NVarChar(mssql.MAX), decisionNote);
      req.output('p_result', mssql.VarChar(30));

      const result = await req.execute('dbo.sp_resolve_lapsed_booking');
      const resultCode = result.output.p_result;

      if (resultCode !== 'SUCCESS') {
        mapProcedureResult(resultCode);
      }

      return { success: true, message: 'Booking kedaluwarsa berhasil diselesaikan' };
    });
  }

  async getWhatsAppLink(bookingId: string) {
    const booking = await this.getBookingById(bookingId);

    // Normalisasi nomor wa
    let phone = booking.Contact.replace(/\D/g, '');
    if (phone.startsWith('0')) {
      phone = '62' + phone.slice(1);
    } else if (!phone.startsWith('62')) {
      phone = '62' + phone;
    }

    const receiptNo = booking.DpReceiptNo || '-';
    const amount = Number(booking.DPAmount).toLocaleString('id-ID');
    const message = `Halo ${booking.CandidateName}, terima kasih telah melakukan booking kamar ${booking.RoomNo} di Aprilia Kost (${booking.BranchName}). Pembayaran uang muka (DP) sebesar Rp ${amount} telah kami terima dengan nomor kuitansi resmi: ${receiptNo}. Silakan simpan pesan ini sebagai bukti pembayaran.`;

    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    return {
      phone,
      candidateName: booking.CandidateName,
      whatsappUrl,
      message
    };
  }
}

export const bookingsService = new BookingsService();
