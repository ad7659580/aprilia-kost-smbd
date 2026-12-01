-- =====================================================================
-- TEST 05: AUTHENTICATION, SESSION, & AUDIT LOG INTEGRITY (SMBD)
-- Target Database : aprilia_kost_smbd_test_v2
-- =====================================================================
-- Test #5.1 : auth_sessions menolak ActorType selain 3 role login (CK_auth_sessions_ActorType, err 547)
-- Test #5.2 : audit_logs menolak ActorId NULL untuk role login (CK_audit_logs_SystemActor, err 547)
-- Test #5.3 : audit_logs append-only (DELETE ditolak err 51036, UPDATE ditolak err 51038)
-- Test #5.4 : trg_audit_owner_login mencatat pelaku sebenarnya (SUPER_ADMIN saat nonaktifkan OWNER)
-- =====================================================================

IF DB_NAME() <> N'aprilia_kost_smbd_test_v2'
    THROW 51099, 'Test 05 hanya boleh dijalankan pada database aprilia_kost_smbd_test_v2.', 1;
GO

SET NOCOUNT ON;
PRINT N'=== MULAI 05_auth_test_smbd.sql pada ' + DB_NAME() + N' ===';

-- Validasi Fixture
DECLARE @saId UNIQUEIDENTIFIER = (SELECT TOP 1 SuperAdminId FROM dbo.akun_super_admin WHERE Active = 1);
DECLARE @ownerId UNIQUEIDENTIFIER = (SELECT TOP 1 OwnerId FROM dbo.akun_pemilik WHERE Active = 1);
IF @saId IS NULL THROW 52040, 'FIXTURE FAIL: SUPER_ADMIN aktif tidak tersedia.', 1;
IF @ownerId IS NULL THROW 52040, 'FIXTURE FAIL: OWNER aktif tidak tersedia.', 1;

-- ---------------------------------------------------------------------
-- Test 5.1: auth_sessions menolak ActorType SYSTEM (CK_auth_sessions_ActorType, bukan FK lain)
-- Menggunakan @saId yang valid agar kegagalan murni berasal dari CK_auth_sessions_ActorType
-- ---------------------------------------------------------------------
DECLARE @t51_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    INSERT INTO dbo.auth_sessions (SessionId, ActorType, ActorId, JtiHash, ExpiresAt)
    VALUES (NEWID(), N'SYSTEM', @saId, N'test-jti-invalid', DATEADD(HOUR, 1, SYSDATETIME()));
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 547 AND ERROR_MESSAGE() LIKE N'%CK_auth_sessions_ActorType%'
        SET @t51_rejected = 1;
    ELSE
        THROW;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t51_rejected = 1
    PRINT N'[PASS] Test 5.1 - auth_sessions menolak ActorType SYSTEM (CK_auth_sessions_ActorType, 547).';
ELSE
    THROW 52041, 'FAIL Test 5.1: auth_sessions seharusnya menolak ActorType SYSTEM.', 1;

-- ---------------------------------------------------------------------
-- Test 5.2: audit_logs menolak OWNER dengan ActorId NULL (tanpa false PASS)
-- ---------------------------------------------------------------------
DECLARE @t52_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, Result)
    VALUES (NEWID(), N'OWNER', NULL, N'TEST', N'test', N'SUCCESS');
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 547 AND ERROR_MESSAGE() LIKE N'%CK_audit_logs_SystemActor%'
        SET @t52_rejected = 1;
    ELSE
        THROW;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t52_rejected = 1
    PRINT N'[PASS] Test 5.2 - audit_logs menolak ActorId NULL untuk role login (CK_audit_logs_SystemActor, 547).';
ELSE
    THROW 52042, 'FAIL Test 5.2: audit_logs seharusnya menolak OWNER dengan ActorId NULL.', 1;

-- ---------------------------------------------------------------------
-- Test 5.3: audit_logs append-only dengan baris fixture valid (DELETE 51036 & UPDATE 51038)
-- ---------------------------------------------------------------------
DECLARE @t53a_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    IF NOT EXISTS (SELECT 1 FROM dbo.audit_logs)
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, Result)
        VALUES (NEWID(), N'SYSTEM', NULL, N'FIXTURE_AUDIT', N'audit_logs', N'SUCCESS');

    DELETE FROM dbo.audit_logs;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51036
        SET @t53a_rejected = 1;
    ELSE
        THROW;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t53a_rejected = 1
    PRINT N'[PASS] Test 5.3a - DELETE audit_logs ditolak trigger append-only (51036).';
ELSE
    THROW 52043, 'FAIL Test 5.3a: DELETE audit_logs seharusnya ditolak.', 1;

DECLARE @t53b_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    IF NOT EXISTS (SELECT 1 FROM dbo.audit_logs)
        INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, Result)
        VALUES (NEWID(), N'SYSTEM', NULL, N'FIXTURE_AUDIT', N'audit_logs', N'SUCCESS');

    UPDATE dbo.audit_logs SET Result = N'TAMPERED';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51038
        SET @t53b_rejected = 1;
    ELSE
        THROW;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t53b_rejected = 1
    PRINT N'[PASS] Test 5.3b - UPDATE audit_logs ditolak trigger append-only (51038).';
ELSE
    THROW 52043, 'FAIL Test 5.3b: UPDATE audit_logs seharusnya ditolak.', 1;

-- ---------------------------------------------------------------------
-- Test 5.4: SUPER_ADMIN mengubah Active OWNER -> audit_logs baru tercatat dengan pelaku SUPER_ADMIN
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SUPER_ADMIN';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @saId;
    EXEC sys.sp_set_session_context @key = N'event_type', @value = N'DEACTIVATE_OWNER';

    DECLARE @beforeAuditCnt INT = (
        SELECT COUNT(*) FROM dbo.audit_logs
        WHERE ResourceType = N'akun_pemilik'
          AND ResourceId = @ownerId
          AND ActorType = N'SUPER_ADMIN'
          AND ActorId = @saId
          AND EventType = N'DEACTIVATE_OWNER'
    );

    UPDATE dbo.akun_pemilik SET Active = 0 WHERE OwnerId = @ownerId;

    IF NOT EXISTS (SELECT 1 FROM dbo.akun_pemilik WHERE OwnerId = @ownerId AND Active = 0)
        THROW 52044, 'FAIL Test 5.4: Status OWNER tidak berubah menjadi nonaktif dalam transaksi.', 1;

    DECLARE @afterAuditCnt INT = (
        SELECT COUNT(*) FROM dbo.audit_logs
        WHERE ResourceType = N'akun_pemilik'
          AND ResourceId = @ownerId
          AND ActorType = N'SUPER_ADMIN'
          AND ActorId = @saId
          AND EventType = N'DEACTIVATE_OWNER'
    );

    IF @afterAuditCnt <> @beforeAuditCnt + 1
        THROW 52044, 'FAIL Test 5.4: Audit log baru tidak tercatat untuk pelaku sebenarnya (SUPER_ADMIN).', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 5.4 - Audit log baru tercatat untuk SUPER_ADMIN & status OWNER sempat nonaktif (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'event_type', @value = NULL;
    THROW;
END CATCH;

EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
EXEC sys.sp_set_session_context @key = N'event_type', @value = NULL;
GO
