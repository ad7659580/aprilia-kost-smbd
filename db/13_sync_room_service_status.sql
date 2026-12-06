/* ==========================================================================
   13_sync_room_service_status.sql
   Patch NON-DESTRUKTIF: menyelaraskan status kamar dengan riwayat servis.
   Mulai perbaikan ini backend otomatis memperbarui status kamar saat riwayat
   servis ditambah/diubah (rooms.service.ts syncRoomStatusWithServices):
     - Ada servis DALAM_PERBAIKAN & kamar tanpa penghuni aktif -> PERAWATAN.
     - Tidak ada servis DALAM_PERBAIKAN & kamar PERAWATAN tanpa penghuni -> KOSONG.
     - Kamar dengan penghuni aktif tetap TERISI.
   Skrip ini merapikan data lama dengan aturan yang sama.

   Jalankan sebagai sysadmin / db_owner:
     sqlcmd -S .\MSSQLSERVER25 -E -C -I -d aprilia_kost_smbd -i db\13_sync_room_service_status.sql
   ========================================================================== */
USE aprilia_kost_smbd;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO
BEGIN TRANSACTION;

UPDATE k
SET OccupancyStatus = N'PERAWATAN'
FROM dbo.kamar k
WHERE k.OccupancyStatus = N'KOSONG'
  AND EXISTS (SELECT 1 FROM dbo.riwayat_servis s WHERE s.RoomId = k.RoomId AND s.Status = N'DALAM_PERBAIKAN')
  AND NOT EXISTS (
      SELECT 1 FROM dbo.check_ins ci
      WHERE ci.RoomId = k.RoomId
        AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
  );
PRINT CONCAT('Kamar diset PERAWATAN : ', @@ROWCOUNT);

UPDATE k
SET OccupancyStatus = N'KOSONG'
FROM dbo.kamar k
WHERE k.OccupancyStatus = N'PERAWATAN'
  AND EXISTS (SELECT 1 FROM dbo.riwayat_servis s WHERE s.RoomId = k.RoomId)
  AND NOT EXISTS (SELECT 1 FROM dbo.riwayat_servis s WHERE s.RoomId = k.RoomId AND s.Status = N'DALAM_PERBAIKAN')
  AND NOT EXISTS (
      SELECT 1 FROM dbo.check_ins ci
      WHERE ci.RoomId = k.RoomId
        AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
  );
PRINT CONCAT('Kamar diset KOSONG    : ', @@ROWCOUNT);

COMMIT TRANSACTION;
GO
