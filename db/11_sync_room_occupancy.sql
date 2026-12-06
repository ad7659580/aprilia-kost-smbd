/* ==========================================================================
   11_sync_room_occupancy.sql
   Patch NON-DESTRUKTIF: menyelaraskan dbo.kamar.OccupancyStatus dengan
   check-in aktif (check_ins tanpa check_outs).

   Latar belakang: status kamar sempat dapat diubah manual (TERISI -> KOSONG)
   lewat form edit kamar walaupun masih ada penghuni aktif, sehingga kamar
   tersebut bisa dipakai check-in dua kali. Mulai patch ini:
     - sp_checkin_resident & sp_convert_booking_checkin menolak kamar yang
       masih memiliki check-in aktif (jalankan ulang 05_procedures_smbd.sql),
     - backend menolak perubahan status kamar yang tidak sesuai check-in aktif.

   Skrip ini memperbaiki data lama:
     1. Kamar dengan check-in aktif  -> TERISI.
     2. Kamar TERISI tanpa check-in aktif -> KOSONG.
   Kamar PERAWATAN tanpa check-in aktif tidak diubah.

   Jalankan sebagai sysadmin / db_owner:
     sqlcmd -S .\MSSQLSERVER25 -E -C -I -d aprilia_kost_smbd -i db\11_sync_room_occupancy.sql
   ========================================================================== */
USE aprilia_kost_smbd;
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO
BEGIN TRANSACTION;

;WITH active_rooms AS
(
    SELECT DISTINCT ci.RoomId
    FROM dbo.check_ins ci
    WHERE NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
)
UPDATE k
SET OccupancyStatus = N'TERISI'
FROM dbo.kamar k
INNER JOIN active_rooms a ON a.RoomId = k.RoomId
WHERE k.OccupancyStatus <> N'TERISI';

PRINT CONCAT('Kamar diset TERISI : ', @@ROWCOUNT);

UPDATE k
SET OccupancyStatus = N'KOSONG'
FROM dbo.kamar k
WHERE k.OccupancyStatus = N'TERISI'
  AND NOT EXISTS
  (
      SELECT 1
      FROM dbo.check_ins ci
      WHERE ci.RoomId = k.RoomId
        AND NOT EXISTS (SELECT 1 FROM dbo.check_outs co WHERE co.CheckInId = ci.CheckInId)
  );

PRINT CONCAT('Kamar diset KOSONG : ', @@ROWCOUNT);

COMMIT TRANSACTION;
GO
