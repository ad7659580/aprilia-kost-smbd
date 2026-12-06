/* ==========================================================================
   12_violation_fine_positive.sql
   Patch NON-DESTRUKTIF: nominal denda jenis pelanggaran wajib > 0
   (Rp0 dan negatif ditolak, Rp1 ke atas diterima), selaras dengan validasi
   frontend & backend.

   Constraint dipasang WITH NOCHECK agar data lama bernilai 0 (jika ada) tidak
   membuat patch gagal; INSERT/UPDATE baru tetap wajib FineAmount > 0.
   Data lama bernilai 0 sebaiknya diperbarui lewat halaman Jenis Pelanggaran.

   Jalankan sebagai sysadmin / db_owner:
     sqlcmd -S .\MSSQLSERVER25 -E -C -I -d aprilia_kost_smbd -i db\12_violation_fine_positive.sql
   ========================================================================== */
USE aprilia_kost_smbd;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_jenis_pelanggaran_Fine')
    ALTER TABLE dbo.jenis_pelanggaran DROP CONSTRAINT CK_jenis_pelanggaran_Fine;
GO
ALTER TABLE dbo.jenis_pelanggaran WITH NOCHECK
    ADD CONSTRAINT CK_jenis_pelanggaran_Fine CHECK (FineAmount > 0);
GO
SELECT Name, FineAmount FROM dbo.jenis_pelanggaran WHERE FineAmount <= 0;
GO
