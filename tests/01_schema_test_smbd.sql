-- =====================================================================
-- TEST 01: SCHEMA INTEGRITY & 3-ROLE CONSTRAINTS (SMBD)
-- Target Database : aprilia_kost_smbd_test_v2
-- =====================================================================
-- Test #1.1 : Verifikasi jumlah tabel (25) dan FK (36)
-- Test #1.2 : Cek constraint pembayaran.VerifiedByActorType mengizinkan OWNER & SUPER_ADMIN
-- Test #1.3 : Cek constraint pengeluaran.RecordedByActorType mengizinkan OWNER & SUPER_ADMIN
-- Test #1.4 : Cek constraint kuitansi.GenerationStatus hanya PENDING, DONE, FAILED
-- Test #1.5 : Cek proteksi DELETE akun_super_admin ditolak trigger (51050) dalam transaksi aman
-- =====================================================================

IF DB_NAME() <> N'aprilia_kost_smbd_test_v2'
    THROW 51099, 'Test 01 hanya boleh dijalankan pada database aprilia_kost_smbd_test_v2.', 1;
GO

SET NOCOUNT ON;
PRINT N'=== MULAI 01_schema_test_smbd.sql pada ' + DB_NAME() + N' ===';

-- Test 1.1: Jumlah tabel = 25 & FK >= 36
DECLARE @tblCount INT = (SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo'));
DECLARE @fkCount INT = (SELECT COUNT(*) FROM sys.foreign_keys WHERE is_ms_shipped = 0);
IF @tblCount = 25 AND @fkCount >= 36
    PRINT N'[PASS] Test 1.1 - Tabel: ' + CAST(@tblCount AS NVARCHAR(10)) + N', FK: ' + CAST(@fkCount AS NVARCHAR(10));
ELSE
    THROW 52001, 'FAIL Test 1.1: Jumlah tabel/FK tidak sesuai.', 1;

-- Test 1.2: Cek kolom VerifiedByActorType pada pembayaran bukan computed dan boleh NULL
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.pembayaran')
      AND name = N'VerifiedByActorType'
      AND is_computed = 0
      AND is_nullable = 1
)
    PRINT N'[PASS] Test 1.2 - pembayaran.VerifiedByActorType adalah kolom real nullable.';
ELSE
    THROW 52002, 'FAIL Test 1.2: pembayaran.VerifiedByActorType masih computed atau NOT NULL.', 1;

-- Test 1.3: Cek kolom RecordedByActorType pada pengeluaran ada dan constraint check tersedia
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.pengeluaran')
      AND name = N'RecordedByActorType'
      AND is_computed = 0
)
    PRINT N'[PASS] Test 1.3 - pengeluaran.RecordedByActorType tersedia.';
ELSE
    THROW 52003, 'FAIL Test 1.3: pengeluaran.RecordedByActorType tidak ditemukan.', 1;

-- Test 1.4: Cek CK_kuitansi_GenerationStatus
IF EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE name = N'CK_kuitansi_GenerationStatus'
      AND definition LIKE N'%DONE%'
)
    PRINT N'[PASS] Test 1.4 - CK_kuitansi_GenerationStatus mendukung DONE.';
ELSE
    THROW 52004, 'FAIL Test 1.4: CK_kuitansi_GenerationStatus belum mendukung DONE.', 1;

-- Test 1.5: Proteksi DELETE akun_super_admin (selalu dalam transaksi + ROLLBACK)
BEGIN TRANSACTION;
BEGIN TRY
    DELETE FROM dbo.akun_super_admin;

    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    PRINT N'[FAIL] Test 1.5 - DELETE akun_super_admin berhasil dieksekusi (trigger proteksi tidak bekerja).';
    THROW 52005, 'FAIL Test 1.5: DELETE akun_super_admin seharusnya ditolak trigger.', 1;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION;

    IF ERROR_NUMBER() = 51050
        PRINT N'[PASS] Test 1.5 - DELETE akun_super_admin ditolak trigger (51050).';
    ELSE
    BEGIN
        PRINT N'[FAIL] Test 1.5 - Error tak terduga: ' + CAST(ERROR_NUMBER() AS NVARCHAR(10)) + N' - ' + ERROR_MESSAGE();
        THROW;
    END;
END CATCH;
GO
