-- =====================================================================
-- TEST 04: ROLE MATRIX & DATA ISOLATION (SMBD)
-- Target Database : aprilia_kost_smbd_test_v2
-- =====================================================================
-- Test #4.1 : Pengeluaran -> SUPER_ADMIN ALLOW, OWNER ALLOW, RESIDENT DENY (51001)
-- Test #4.2 : Perubahan harga kamar -> SUPER_ADMIN ALLOW, OWNER ALLOW, RESIDENT DENY (51001)
-- Test #4.3 : OWNER dilarang memodifikasi akun SUPER_ADMIN (51001)
-- Test #4.4 : View v_public_room_catalog bebas PII penghuni (kolom & definisi view)
-- =====================================================================

IF DB_NAME() <> N'aprilia_kost_smbd_test_v2'
    THROW 51099, 'Test 04 hanya boleh dijalankan pada database aprilia_kost_smbd_test_v2.', 1;
GO

SET NOCOUNT ON;
PRINT N'=== MULAI 04_role_matrix_test_smbd.sql pada ' + DB_NAME() + N' ===';

-- Validasi Fixture
DECLARE @saId UNIQUEIDENTIFIER = (SELECT TOP 1 SuperAdminId FROM dbo.akun_super_admin WHERE Active = 1);
DECLARE @ownerId UNIQUEIDENTIFIER = (SELECT TOP 1 OwnerId FROM dbo.akun_pemilik WHERE Active = 1);
DECLARE @resId UNIQUEIDENTIFIER = (SELECT TOP 1 ResidentId FROM dbo.penghuni WHERE Active = 1);
DECLARE @branchId UNIQUEIDENTIFIER = (SELECT TOP 1 BranchId FROM dbo.cabang);
DECLARE @roomId UNIQUEIDENTIFIER = (SELECT TOP 1 RoomId FROM dbo.kamar);

IF @saId IS NULL THROW 52030, 'FIXTURE FAIL: SUPER_ADMIN aktif tidak tersedia.', 1;
IF @ownerId IS NULL THROW 52030, 'FIXTURE FAIL: OWNER aktif tidak tersedia.', 1;
IF @resId IS NULL THROW 52030, 'FIXTURE FAIL: RESIDENT aktif tidak tersedia.', 1;
IF @branchId IS NULL OR @roomId IS NULL THROW 52030, 'FIXTURE FAIL: Cabang/kamar tidak tersedia.', 1;

-- ---------------------------------------------------------------------
-- Test 4.1a: Pengeluaran oleh SUPER_ADMIN (ALLOW, rolled back)
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SUPER_ADMIN';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @saId;

    INSERT INTO dbo.pengeluaran (ExpenseId, BranchId, ExpenseDate, Category, Amount, Description, RecordedBy, RecordedByActorType)
    VALUES (NEWID(), @branchId, '2026-12-01', N'TEST', 10000, N'Uji pengeluaran SUPER_ADMIN', @saId, N'SUPER_ADMIN');

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 4.1a - SUPER_ADMIN berhasil mencatat pengeluaran (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 4.1b: Pengeluaran oleh OWNER (ALLOW, rolled back)
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @ownerId;

    INSERT INTO dbo.pengeluaran (ExpenseId, BranchId, ExpenseDate, Category, Amount, Description, RecordedBy, RecordedByActorType)
    VALUES (NEWID(), @branchId, '2026-12-01', N'TEST', 10000, N'Uji pengeluaran OWNER', @ownerId, N'OWNER');

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 4.1b - OWNER berhasil mencatat pengeluaran (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 4.1c: Pengeluaran dengan SESSION_CONTEXT RESIDENT ditolak validasi role (51001)
-- Menggunakan RecordedBy=@ownerId agar bukan gagal FK, melainkan murni gagal validasi role trigger
-- ---------------------------------------------------------------------
DECLARE @t41_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'RESIDENT';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @resId;

    INSERT INTO dbo.pengeluaran (ExpenseId, BranchId, ExpenseDate, Category, Amount, Description, RecordedBy, RecordedByActorType)
    VALUES (NEWID(), @branchId, '2026-12-01', N'TEST', 10000, N'Uji pengeluaran RESIDENT', @ownerId, N'OWNER');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51001
        SET @t41_rejected = 1;
    ELSE
    BEGIN
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        THROW;
    END;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t41_rejected = 1
    PRINT N'[PASS] Test 4.1c - RESIDENT ditolak mencatat pengeluaran oleh validasi role (51001).';
ELSE
    THROW 52031, 'FAIL Test 4.1c: RESIDENT seharusnya ditolak mencatat pengeluaran.', 1;

-- ---------------------------------------------------------------------
-- Test 4.2a: Perubahan harga kamar oleh SUPER_ADMIN (ALLOW, rolled back)
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SUPER_ADMIN';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @saId;

    DECLARE @beforePriceSa INT = (
        SELECT COUNT(*) FROM dbo.riwayat_harga_sewa
        WHERE RoomId = @roomId AND ChangedBy = @saId AND ChangedByActorType = N'SUPER_ADMIN'
    );

    UPDATE dbo.kamar SET RentPrice = RentPrice + 1000 WHERE RoomId = @roomId;

    DECLARE @afterPriceSa INT = (
        SELECT COUNT(*) FROM dbo.riwayat_harga_sewa
        WHERE RoomId = @roomId AND ChangedBy = @saId AND ChangedByActorType = N'SUPER_ADMIN'
    );

    IF @afterPriceSa <> @beforePriceSa + 1
        THROW 52032, 'FAIL Test 4.2a: Catatan riwayat_harga_sewa baru untuk SUPER_ADMIN tidak bertambah tepat 1.', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 4.2a - SUPER_ADMIN berhasil ubah harga & tercatat catatan baru di riwayat_harga_sewa (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 4.2b: Perubahan harga kamar oleh OWNER (ALLOW, rolled back)
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @ownerId;

    DECLARE @beforePriceOwner INT = (
        SELECT COUNT(*) FROM dbo.riwayat_harga_sewa
        WHERE RoomId = @roomId AND ChangedBy = @ownerId AND ChangedByActorType = N'OWNER'
    );

    UPDATE dbo.kamar SET RentPrice = RentPrice + 1000 WHERE RoomId = @roomId;

    DECLARE @afterPriceOwner INT = (
        SELECT COUNT(*) FROM dbo.riwayat_harga_sewa
        WHERE RoomId = @roomId AND ChangedBy = @ownerId AND ChangedByActorType = N'OWNER'
    );

    IF @afterPriceOwner <> @beforePriceOwner + 1
        THROW 52032, 'FAIL Test 4.2b: Catatan riwayat_harga_sewa baru untuk OWNER tidak bertambah tepat 1.', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 4.2b - OWNER berhasil ubah harga & tercatat catatan baru di riwayat_harga_sewa (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 4.2c: Perubahan harga kamar oleh RESIDENT ditolak (51001)
-- ---------------------------------------------------------------------
DECLARE @t42_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'RESIDENT';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @resId;

    UPDATE dbo.kamar SET RentPrice = RentPrice + 1000 WHERE RoomId = @roomId;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51001
        SET @t42_rejected = 1;
    ELSE
    BEGIN
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        THROW;
    END;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t42_rejected = 1
    PRINT N'[PASS] Test 4.2c - RESIDENT ditolak mengubah harga kamar (51001).';
ELSE
    THROW 52032, 'FAIL Test 4.2c: RESIDENT seharusnya ditolak mengubah harga kamar.', 1;

-- ---------------------------------------------------------------------
-- Test 4.3: OWNER dilarang mengubah akun SUPER_ADMIN (51001)
-- ---------------------------------------------------------------------
DECLARE @t43_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @ownerId;

    UPDATE dbo.akun_super_admin SET FullName = N'Hijacked' WHERE SuperAdminId = @saId;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51001
        SET @t43_rejected = 1;
    ELSE
    BEGIN
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        THROW;
    END;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t43_rejected = 1
    PRINT N'[PASS] Test 4.3 - OWNER ditolak mengubah akun_super_admin (51001).';
ELSE
    THROW 52033, 'FAIL Test 4.3: OWNER seharusnya ditolak mengubah akun_super_admin.', 1;

-- ---------------------------------------------------------------------
-- Test 4.4: v_public_room_catalog bebas PII penghuni (metadata dependensi, kolom, & definisi)
-- ---------------------------------------------------------------------
BEGIN TRY
    DECLARE @viewDef NVARCHAR(MAX) = OBJECT_DEFINITION(OBJECT_ID(N'dbo.v_public_room_catalog'));

    IF EXISTS (
        SELECT 1
        FROM sys.dm_sql_referenced_entities(N'dbo.v_public_room_catalog', N'OBJECT')
        WHERE referenced_entity_name = N'penghuni'
    )
    OR EXISTS (
        SELECT 1 FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.v_public_room_catalog')
          AND name IN (N'ResidentId', N'FullName', N'ResidentName', N'WhatsApp', N'PinEncrypted', N'LockOutFields')
    )
    OR @viewDef LIKE N'%dbo.penghuni%'
    OR @viewDef LIKE N'%PinEncrypted%'
        THROW 52034, 'FAIL Test 4.4: v_public_room_catalog berpotensi membocorkan PII penghuni.', 1;

    PRINT N'[PASS] Test 4.4 - v_public_room_catalog bebas dependensi dbo.penghuni dan bebas kolom PII.';
END TRY
BEGIN CATCH
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
GO
