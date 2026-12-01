-- =====================================================================
-- BOOTSTRAP SEED PRODUKSI — SUPER_ADMIN ONLY (TANPA PASSWORD DEFAULT)
-- File   : db/07_bootstrap_prod_superadmin.sql
-- Target : aprilia_kost_smbd
-- Tujuan : Menyisipkan HANYA akun SUPER_ADMIN, regulasi, dan jenis
--          pelanggaran default sebelum migrasi data RSI.
-- =====================================================================
-- CARA GENERATE HASH PRODUKSI (jalankan di terminal, JANGAN simpan ke Git):
--   cd D:\aprilia-kost-smbd\backend
--   node -e "const b=require('bcryptjs'); console.log(b.hashSync('<PASSWORD_KUAT_UNIK>', 10));"
-- Lalu ganti placeholder <<REPLACE_WITH_PROD_BCRYPT_HASH>> di bawah sebelum eksekusi.
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Bootstrap seed hanya boleh dijalankan pada aprilia_kost_smbd.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

IF OBJECT_ID(N'dbo.aktor_sistem', N'U') IS NULL
    THROW 51000, 'Schema belum dibangun. Jalankan 01_schema_smbd.sql terlebih dahulu.', 1;
GO

DECLARE @prod_sa_hash NVARCHAR(255) = N'<<REPLACE_WITH_PROD_BCRYPT_HASH>>';

IF @prod_sa_hash IS NULL
   OR LEN(LTRIM(RTRIM(@prod_sa_hash))) < 50
   OR @prod_sa_hash LIKE N'%<<%'
   OR @prod_sa_hash = N'$2b$12$SYkWPzeoRi5/XOGsL6zKl.ctvcNh6Q7HUzU62y69sDxO96kCaMDYW'
BEGIN
    THROW 51098,
        'PasswordHash produksi SUPER_ADMIN wajib diisi dengan hash bcrypt unik (bukan placeholder dan bukan password default).',
        1;
END;

PRINT N'=== BOOTSTRAP PRODUKSI: SUPER_ADMIN + regulasi default ===';

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SYSTEM';
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    DECLARE @sa_id UNIQUEIDENTIFIER = '00000000-0000-4000-8000-000000000001';

    IF NOT EXISTS (SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN')
    BEGIN
        INSERT INTO dbo.aktor_sistem (ActorId, ActorType) VALUES (@sa_id, N'SUPER_ADMIN');
        INSERT INTO dbo.akun_super_admin (SuperAdminId, Username, PasswordHash, FullName, LockOutFields, Active)
        VALUES (@sa_id, N'super_admin', @prod_sa_hash, N'Owner Sistem', NULL, 1);
        PRINT N'[OK] Akun SUPER_ADMIN (OWNER) produksi berhasil dibuat.';
    END
    ELSE
    BEGIN
        SELECT @sa_id = ActorId FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN';
        PRINT N'[OK] Akun SUPER_ADMIN sudah ada, dilewati (kredensial lama tidak ditimpa).';
    END;

    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'LATE_PAYMENT_FINE_PER_DAY')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES (NEWID(), N'LATE_PAYMENT_FINE_PER_DAY', N'10000',
                N'Denda per hari keterlambatan pembayaran tagihan kost', 1, @sa_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'MAX_GUEST_OVERNIGHT')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES (NEWID(), N'MAX_GUEST_OVERNIGHT', N'2',
                N'Jumlah maksimum malam tamu boleh menginap per bulan', 1, @sa_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Keterlambatan Pembayaran')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES (NEWID(), N'Keterlambatan Pembayaran',
                N'Penghuni terlambat membayar tagihan', 50000, 1, @sa_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Kerusakan Fasilitas Kamar')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES (NEWID(), N'Kerusakan Fasilitas Kamar',
                N'Kerusakan inventaris kamar akibat kelalaian penghuni', 150000, 1, @sa_id);

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    COMMIT TRANSACTION;
    PRINT N'[OK] Bootstrap produksi selesai.';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;
    THROW;
END CATCH;
GO
