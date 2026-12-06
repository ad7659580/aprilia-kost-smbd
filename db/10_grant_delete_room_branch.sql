/* ==========================================================================
   10_grant_delete_room_branch.sql
   Patch NON-DESTRUKTIF: memberi izin DELETE kepada login runtime aplikasi
   untuk fitur hapus kamar / cabang di portal Admin (owner).

   Backend hanya menghapus kamar/cabang yang BELUM memiliki riwayat transaksi
   (booking, check-in, keluhan, servis, riwayat harga, pengeluaran,
   pelanggaran). Fasilitas & foto milik kamar, serta baris pengaturan_sistem
   milik cabang (konfigurasi, bukan transaksi), ikut dihapus.
   Tabel append-only (booking, check_ins, tagihan, kuitansi, dll.) tetap
   tidak mendapat izin DELETE.

   Jalankan sebagai sysadmin / db_owner:
     sqlcmd -S .\MSSQLSERVER25 -E -d aprilia_kost_smbd -i db\10_grant_delete_room_branch.sql
   ========================================================================== */
USE aprilia_kost_smbd;
GO
IF DATABASE_PRINCIPAL_ID(N'aprilia_kost_smbd_runtime') IS NULL
    THROW 51900, 'User database aprilia_kost_smbd_runtime belum ada. Jalankan 08_sql_auth_runtime_login.sql terlebih dahulu.', 1;
GO
GRANT DELETE ON dbo.kamar           TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts deleteRoom
GRANT DELETE ON dbo.fasilitas_kamar TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts deleteRoom
GRANT DELETE ON dbo.cabang          TO [aprilia_kost_smbd_runtime]; -- branches.service.ts deleteBranch
GRANT DELETE ON dbo.pengaturan_sistem TO [aprilia_kost_smbd_runtime]; -- branches.service.ts deleteBranch (baris konfigurasi cabang)
GO
SELECT t.name AS TableName,
       HAS_PERMS_BY_NAME(N'dbo.' + t.name, 'OBJECT', 'DELETE') AS CallerHasDelete
FROM sys.tables t WHERE t.name IN (N'kamar', N'fasilitas_kamar', N'cabang', N'pengaturan_sistem');
GO
