
import { getDbPool, mssql } from '../../core/database/pool';

export class DashboardService {
  async getDashboardData(branchId?: string) {
    const pool = await getDbPool();

    // 1. Rekap status kamar
    const roomReq = pool.request();
    let roomSql = `
      SELECT OccupancyStatus, COUNT(*) AS Total
      FROM dbo.v_room_status
      WHERE 1=1
    `;
    if (branchId) {
      roomReq.input('branchId', mssql.UniqueIdentifier, branchId);
      roomSql += ' AND BranchId = @branchId';
    }
    roomSql += ' GROUP BY OccupancyStatus';
    const roomRes = await roomReq.query(roomSql);

    const roomCounts = { KOSONG: 0, TERISI: 0, PERAWATAN: 0 };
    roomRes.recordset.forEach((r) => {
      if (r.OccupancyStatus in roomCounts) {
        roomCounts[r.OccupancyStatus as keyof typeof roomCounts] = Number(r.Total);
      }
    });

    // 2. Pending pembayaran
    const pendingReq = pool.request();
    let pendingSql = 'SELECT COUNT(*) AS PendingCount FROM dbo.v_pending_verification WHERE 1=1';
    if (branchId) {
      pendingReq.input('branchId', mssql.UniqueIdentifier, branchId);
      pendingSql += ' AND BranchId = @branchId';
    }
    const pendingRes = await pendingReq.query(pendingSql);

    // 3. Tunggakan
    const arrearsReq = pool.request();
    let arrearsSql = 'SELECT COUNT(*) AS ArrearsCount, COALESCE(SUM(AmountDue), 0) AS TotalArrearsAmount FROM dbo.v_arrears WHERE 1=1';
    if (branchId) {
      arrearsReq.input('branchId', mssql.UniqueIdentifier, branchId);
      arrearsSql += ' AND BranchId = @branchId';
    }
    const arrearsRes = await arrearsReq.query(arrearsSql);

    // 4. Kelanjutan sewa yang mendekati jatuh tempo
    const contReq = pool.request();
    let contSql = 'SELECT COUNT(*) AS ContinuationDueCount FROM dbo.v_continuation_due WHERE 1=1';
    if (branchId) {
      contReq.input('branchId', mssql.UniqueIdentifier, branchId);
      contSql += ' AND BranchId = @branchId';
    }
    const contRes = await contReq.query(contSql);

    // 5. Keluhan baru
    const complaintReq = pool.request();
    let complaintSql = `
      SELECT COUNT(*) AS NewComplaintsCount
      FROM dbo.keluhan_fasilitas kf
      INNER JOIN dbo.kamar km ON km.RoomId = kf.RoomId
      WHERE kf.Status = 'BARU'
    `;

    if (branchId) {
      complaintReq.input('branchId', mssql.UniqueIdentifier, branchId);
      complaintSql += ' AND km.BranchId = @branchId';
    }

    const complaintRes = await complaintReq.query(complaintSql);

    return {
      rooms: {
        ...roomCounts,
        TOTAL: roomCounts.KOSONG + roomCounts.TERISI + roomCounts.PERAWATAN
      },
      pendingVerificationsCount: Number(pendingRes.recordset[0]?.PendingCount || 0),
      arrears: {
        count: Number(arrearsRes.recordset[0]?.ArrearsCount || 0),
        totalAmount: Number(arrearsRes.recordset[0]?.TotalArrearsAmount || 0)
      },
      continuationDueCount: Number(contRes.recordset[0]?.ContinuationDueCount || 0),
      newComplaintsCount: Number(complaintRes.recordset[0]?.NewComplaintsCount || 0)
    };
  }
}

export const dashboardService = new DashboardService();
