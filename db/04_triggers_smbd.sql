-- ============================================================================
-- APRILIA KOST - DATABASE TRIGGERS
-- Target DBMS : Microsoft SQL Server 2025
-- Database   : aprilia_kost_smbd
-- File       : 04_triggers_smbd.sql
--
-- Catatan implementasi:
-- 1. Seluruh trigger menggunakan sintaks T-SQL.
-- 2. Trigger audit bersifat set-based dan mendukung INSERT/UPDATE multi-row.
-- 3. Actor aplikasi dibaca dari SESSION_CONTEXT:
--      app_actor_id   : UNIQUEIDENTIFIER
--      app_actor_type : SUPER_ADMIN / OWNER / RESIDENT / SYSTEM /ANONYMOUS
--      event_type     : nama event login
--      login_status   : SUCCESS / FAILED / ...
-- 4. Aplikasi/backend perlu mengisi SESSION_CONTEXT pada setiap koneksi/request.
-- 5. Perubahan harga kamar dan pencatatan pengeluaran wajib menggunakan
--    identitas akun pemilik yang valid.
-- ============================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Triggers hanya boleh dipasang pada database aprilia_kost_smbd.', 1;
GO

-- Hapus trigger lama yang merujuk tabel rent_period_exceptions (tidak dipakai).
DROP TRIGGER IF EXISTS dbo.trg_prevent_checkin_period_exception;
GO

-- ============================================================================
-- HELPER: VALIDASI IDENTITAS AKTOR SESSION_CONTEXT
-- ============================================================================
CREATE OR ALTER PROCEDURE dbo.sp_validate_session_actor_smbd
    @AllowedActorTypes NVARCHAR(200),
    @AllowSystem BIT = 0,
    @AllowAnonymous BIT = 0,
    @ActorId UNIQUEIDENTIFIER OUTPUT,
    @ActorType NVARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    SET @ActorId =
        TRY_CONVERT(
            UNIQUEIDENTIFIER,
            SESSION_CONTEXT(N'app_actor_id')
        );

    SET @ActorType =
        TRY_CONVERT(
            NVARCHAR(30),
            SESSION_CONTEXT(N'app_actor_type')
        );

    SET @ActorType = UPPER(LTRIM(RTRIM(@ActorType)));

    IF @ActorType IS NULL
       OR NOT EXISTS (
            SELECT 1
            FROM STRING_SPLIT(@AllowedActorTypes, ',')
            WHERE UPPER(LTRIM(RTRIM(value))) = @ActorType
       )
    BEGIN
        THROW 51001, 'INVALID_OR_UNAUTHORIZED_ACTOR_TYPE', 1;
    END;

    IF @ActorType = N'SYSTEM'
    BEGIN
        IF @AllowSystem <> 1 OR @ActorId IS NOT NULL
        BEGIN
            THROW 51002, 'INVALID_SYSTEM_ACTOR', 1;
        END;

        RETURN;
    END;

    IF @ActorType = N'ANONYMOUS'
    BEGIN
        IF @AllowAnonymous <> 1 OR @ActorId IS NOT NULL
        BEGIN
            THROW 51003, 'INVALID_ANONYMOUS_ACTOR', 1;
        END;

        RETURN;
    END;

    IF @ActorId IS NULL
    BEGIN
        THROW 51004, 'ACTOR_ID_REQUIRED', 1;
    END;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.aktor_sistem
        WHERE ActorId = @ActorId
          AND ActorType = @ActorType
    )
    BEGIN
        THROW 51005, 'ACTOR_NOT_FOUND_OR_TYPE_MISMATCH', 1;
    END;

    IF @ActorType = N'SUPER_ADMIN'
       AND NOT EXISTS (
            SELECT 1
            FROM dbo.akun_super_admin
            WHERE SuperAdminId = @ActorId
              AND Active = 1
       )
    BEGIN
        THROW 51006, 'SUPER_ADMIN_INACTIVE_OR_NOT_FOUND', 1;
    END;

    IF @ActorType = N'OWNER'
       AND NOT EXISTS (
            SELECT 1
            FROM dbo.akun_pemilik
            WHERE OwnerId = @ActorId
              AND Active = 1
       )
    BEGIN
        THROW 51007, 'OWNER_INACTIVE_OR_NOT_FOUND', 1;
    END;

    IF @ActorType = N'RESIDENT'
       AND NOT EXISTS (
            SELECT 1
            FROM dbo.penghuni
            WHERE ResidentId = @ActorId
              AND Active = 1
       )
    BEGIN
        THROW 51008, 'RESIDENT_INACTIVE_OR_NOT_FOUND', 1;
    END;
END;
GO
-- ============================================================================
-- 1. RIWAYAT PERUBAHAN HARGA KAMAR + AUDIT LOG
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_room_price_history
ON dbo.kamar
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT UPDATE(RentPrice)
        RETURN;

    IF NOT EXISTS
    (
        SELECT 1
        FROM inserted AS i
        INNER JOIN deleted AS d ON d.RoomId = i.RoomId
        WHERE i.RentPrice <> d.RentPrice
    )
        RETURN;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.riwayat_harga_sewa
    (
        RoomId,
        OldPrice,
        NewPrice,
        EffectiveAt,
        ChangedBy,
        ChangedByActorType
    )
    SELECT
        i.RoomId,
        d.RentPrice,
        i.RentPrice,
        @v_now,
        @v_actor_id,
        @v_actor_type
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.RoomId = i.RoomId
    WHERE i.RentPrice <> d.RentPrice;

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_KAMAR',
        N'kamar',
        i.RoomId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.RoomId = i.RoomId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT d.RentPrice AS [RentPrice]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT i.RentPrice AS [RentPrice]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details)
    WHERE i.RentPrice <> d.RentPrice;
END;
GO

-- ============================================================================
-- 2. AUDIT PEMBAYARAN
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_pembayaran_insert
ON dbo.pembayaran
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'RESIDENT,OWNER,SUPER_ADMIN,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'INSERT_PEMBAYARAN',
        N'pembayaran',
        i.PaymentId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    CROSS APPLY
    (
        SELECT
            i.VerificationStatus AS [VerificationStatus],
            i.Amount AS [Amount],
            i.Method AS [Method],
            i.InvoiceId AS [InvoiceId]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_pembayaran_update
ON dbo.pembayaran
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,RESIDENT,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    -- RESIDENT hanya boleh mengisi ProofPath (unggah bukti transfer) pada
    -- pembayaran TRANSFER miliknya yang masih MENUNGGU dan belum punya bukti.
    IF @v_actor_type = N'RESIDENT' AND EXISTS
    (
        SELECT 1
        FROM inserted AS i
        INNER JOIN deleted AS d ON d.PaymentId = i.PaymentId
        LEFT JOIN dbo.tagihan AS t ON t.InvoiceId = d.InvoiceId
        LEFT JOIN dbo.check_ins AS ci ON ci.CheckInId = t.CheckInId
        WHERE ci.ResidentId IS NULL
           OR ci.ResidentId <> @v_actor_id
           OR d.Method <> N'TRANSFER'
           OR d.VerificationStatus <> N'MENUNGGU'
           OR d.ProofPath IS NOT NULL
           OR i.ProofPath IS NULL
           OR i.InvoiceId <> d.InvoiceId
           OR i.Amount <> d.Amount
           OR i.Method <> d.Method
           OR i.Period <> d.Period
           OR i.SubmittedAt <> d.SubmittedAt
           OR i.VerificationStatus <> d.VerificationStatus
           OR i.VerifiedAt IS NOT NULL
           OR i.VerifiedBy IS NOT NULL
           OR i.VerifiedByActorType IS NOT NULL
           OR i.RejectionReason IS NOT NULL
    )
        THROW 51024, 'RESIDENT_ONLY_ALLOWED_TO_UPLOAD_PROOF', 1;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_PEMBAYARAN',
        N'pembayaran',
        i.PaymentId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.PaymentId = i.PaymentId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.VerificationStatus AS [VerificationStatus],
                        d.Amount AS [Amount],
                        d.Method AS [Method]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.VerificationStatus AS [VerificationStatus],
                        i.Amount AS [Amount],
                        i.Method AS [Method]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 3. AUDIT KUITANSI
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_kuitansi_insert
ON dbo.kuitansi
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,RESIDENT,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'INSERT_KUITANSI',
        N'kuitansi',
        i.ReceiptId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    CROSS APPLY
    (
        SELECT
            i.GenerationStatus AS [GenerationStatus],
            i.ReceiptNo AS [ReceiptNo],
            i.Type AS [Type],
            i.PaymentId AS [PaymentId],
            i.BookingId AS [BookingId]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_kuitansi_update
ON dbo.kuitansi
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,RESIDENT,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_KUITANSI',
        N'kuitansi',
        i.ReceiptId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.ReceiptId = i.ReceiptId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.GenerationStatus AS [GenerationStatus],
                        d.ReceiptNo AS [ReceiptNo],
                        d.Type AS [Type]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.GenerationStatus AS [GenerationStatus],
                        i.ReceiptNo AS [ReceiptNo],
                        i.Type AS [Type]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 4. AUDIT BOOKING
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_booking_insert
ON dbo.booking
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'INSERT_BOOKING',
        N'booking',
        i.BookingId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    CROSS APPLY
    (
        SELECT
            i.Status AS [Status],
            i.DPStatus AS [DPStatus],
            i.DPAmount AS [DPAmount],
            i.RoomId AS [RoomId],
            i.PlannedCheckin AS [PlannedCheckin]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_booking_update
ON dbo.booking
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_BOOKING',
        N'booking',
        i.BookingId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.BookingId = i.BookingId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.Status AS [Status],
                        d.DPStatus AS [DPStatus]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.Status AS [Status],
                        i.DPStatus AS [DPStatus]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 5. AUDIT TAGIHAN
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_tagihan_insert
ON dbo.tagihan
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,RESIDENT,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'INSERT_TAGIHAN',
        N'tagihan',
        i.InvoiceId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    CROSS APPLY
    (
        SELECT
            i.Status AS [Status],
            i.TotalAmount AS [TotalAmount],
            i.DPApplied AS [DPApplied],
            i.DueDate AS [DueDate],
            i.CheckInId AS [CheckInId]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_tagihan_update
ON dbo.tagihan
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN,RESIDENT,SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_TAGIHAN',
        N'tagihan',
        i.InvoiceId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.InvoiceId = i.InvoiceId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.Status AS [Status],
                        d.TotalAmount AS [TotalAmount],
                        d.DPApplied AS [DPApplied]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.Status AS [Status],
                        i.TotalAmount AS [TotalAmount],
                        i.DPApplied AS [DPApplied]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 6. AUDIT PENGELUARAN
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_pengeluaran_insert
ON dbo.pengeluaran
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    -- Pengeluaran hanya boleh dicatat oleh SUPER_ADMIN atau OWNER aktif.
    -- RecordedBy dan RecordedByActorType wajib sama dengan SESSION_CONTEXT.
    IF EXISTS
       (
           SELECT 1
           FROM inserted AS i
           WHERE i.RecordedBy <> @v_actor_id
              OR i.RecordedBy IS NULL
              OR i.RecordedByActorType <> @v_actor_type
              OR i.RecordedByActorType IS NULL
       )
    BEGIN
        THROW 51041,
            'RecordedBy pengeluaran harus sesuai dengan SESSION_CONTEXT aktor aktif yang valid.',
            1;
    END;

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'INSERT_PENGELUARAN',
        N'pengeluaran',
        i.ExpenseId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    CROSS APPLY
    (
        SELECT
            i.Amount AS [Amount],
            i.Category AS [Category],
            i.BranchId AS [BranchId],
            i.ExpenseDate AS [ExpenseDate]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_pengeluaran_update
ON dbo.pengeluaran
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        N'UPDATE_PENGELUARAN',
        N'pengeluaran',
        i.ExpenseId,
        @v_now,
        N'SUCCESS',
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.ExpenseId = i.ExpenseId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.Amount AS [Amount],
                        d.Category AS [Category]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.Amount AS [Amount],
                        i.Category AS [Category]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 7. AUDIT AKTIVITAS AKUN PEMILIK (LOGIN / STATUS AKUN)
-- Mencatat pelaku sebenarnya dari SESSION_CONTEXT (bukan target perubahan).
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_audit_owner_login
ON dbo.akun_pemilik
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT (UPDATE(Active) OR UPDATE(LockOutFields))
        RETURN;

    IF NOT EXISTS (
        SELECT 1
        FROM inserted AS i
        INNER JOIN deleted AS d ON d.OwnerId = i.OwnerId
        WHERE ISNULL(d.Active, 0) <> ISNULL(i.Active, 0)
           OR ISNULL(CONVERT(NVARCHAR(MAX), d.LockOutFields), N'')
              <> ISNULL(CONVERT(NVARCHAR(MAX), i.LockOutFields), N'')
    )
        RETURN;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'SUPER_ADMIN,OWNER,SYSTEM,ANONYMOUS',
        @AllowSystem = 1,
        @AllowAnonymous = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    DECLARE @v_event_type NVARCHAR(50) =
        COALESCE(
            TRY_CONVERT(NVARCHAR(50), SESSION_CONTEXT(N'event_type')),
            N'AUTHENTICATION'
        );

    DECLARE @v_result NVARCHAR(30) =
        COALESCE(
            TRY_CONVERT(NVARCHAR(30), SESSION_CONTEXT(N'login_status')),
            N'SUCCESS'
        );

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        @v_event_type,
        N'akun_pemilik',
        i.OwnerId,
        @v_now,
        @v_result,
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.OwnerId = i.OwnerId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.Active AS [Active],
                        d.LockOutFields AS [LockOutFields]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.Active AS [Active],
                        i.LockOutFields AS [LockOutFields]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details)
    WHERE ISNULL(d.Active, 0) <> ISNULL(i.Active, 0)
       OR ISNULL(CONVERT(NVARCHAR(MAX), d.LockOutFields), N'')
          <> ISNULL(CONVERT(NVARCHAR(MAX), i.LockOutFields), N'');
END;
GO

-- ============================================================================
-- 7B. AUDIT & PROTEKSI AKUN SUPER ADMIN
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_protect_super_admin_delete
ON dbo.akun_super_admin
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51050, 'Akun SUPER_ADMIN tidak boleh dihapus.', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_audit_super_admin_update
ON dbo.akun_super_admin
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    -- Proteksi: Akun SUPER_ADMIN tidak boleh dinonaktifkan.
    IF EXISTS (
        SELECT 1
        FROM inserted
        WHERE Active <> 1
    )
    BEGIN
        THROW 51051, 'Akun SUPER_ADMIN tidak boleh dinonaktifkan.', 1;
    END;

    DECLARE
        @v_actor_id UNIQUEIDENTIFIER,
        @v_actor_type NVARCHAR(30);

    -- Hanya SUPER_ADMIN, SYSTEM, atau ANONYMOUS (saat login/lockout) yang diizinkan.
    -- OWNER dilarang keras mengubah akun SUPER_ADMIN.
    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'SUPER_ADMIN,SYSTEM,ANONYMOUS',
        @AllowSystem = 1,
        @AllowAnonymous = 1,
        @ActorId = @v_actor_id OUTPUT,
        @ActorType = @v_actor_type OUTPUT;

    -- Jika ANONYMOUS (gagal login / lockout), dilarang mengubah kolom identitas/kredensial.
    IF @v_actor_type = N'ANONYMOUS'
       AND EXISTS (
            SELECT 1
            FROM inserted AS i
            INNER JOIN deleted AS d ON d.SuperAdminId = i.SuperAdminId
            WHERE i.Username <> d.Username
               OR i.PasswordHash <> d.PasswordHash
               OR i.FullName <> d.FullName
       )
    BEGIN
        THROW 51052, 'Aktor ANONYMOUS tidak diizinkan mengubah kredensial SUPER_ADMIN.', 1;
    END;

    IF NOT (UPDATE(Active) OR UPDATE(LockOutFields) OR UPDATE(PasswordHash) OR UPDATE(Username))
        RETURN;

    DECLARE @v_event_type NVARCHAR(50) =
        COALESCE(
            TRY_CONVERT(NVARCHAR(50), SESSION_CONTEXT(N'event_type')),
            N'AUTHENTICATION'
        );

    DECLARE @v_result NVARCHAR(30) =
        COALESCE(
            TRY_CONVERT(NVARCHAR(30), SESSION_CONTEXT(N'login_status')),
            N'SUCCESS'
        );

    DECLARE @v_now DATETIME2(3) = SYSDATETIME();

    INSERT INTO dbo.audit_logs
    (
        ActorType,
        ActorId,
        EventType,
        ResourceType,
        ResourceId,
        OccurredAt,
        Result,
        Details
    )
    SELECT
        @v_actor_type,
        @v_actor_id,
        @v_event_type,
        N'akun_super_admin',
        i.SuperAdminId,
        @v_now,
        @v_result,
        j.Details
    FROM inserted AS i
    INNER JOIN deleted AS d ON d.SuperAdminId = i.SuperAdminId
    CROSS APPLY
    (
        SELECT
            JSON_QUERY
            (
                (
                    SELECT
                        d.Username AS [Username],
                        d.Active AS [Active],
                        d.LockOutFields AS [LockOutFields]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [old],
            JSON_QUERY
            (
                (
                    SELECT
                        i.Username AS [Username],
                        i.Active AS [Active],
                        i.LockOutFields AS [LockOutFields]
                    FOR JSON PATH, WITHOUT_ARRAY_WRAPPER, INCLUDE_NULL_VALUES
                )
            ) AS [new]
        FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
    ) AS j(Details);
END;
GO

-- ============================================================================
-- 8. VALIDASI RELASI KUITANSI
-- SEWA       : PaymentId wajib, BookingId harus NULL.
-- DP_BOOKING : BookingId wajib, PaymentId harus NULL.
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_prevent_kuitansi_state_insert
ON dbo.kuitansi
AFTER INSERT
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS
    (
        SELECT 1
        FROM inserted
        WHERE (Type = N'SEWA' AND (PaymentId IS NULL OR BookingId IS NOT NULL))
           OR (Type = N'DP_BOOKING' AND (BookingId IS NULL OR PaymentId IS NOT NULL))
    )
        THROW 51020,
            'Kuitansi SEWA wajib merujuk PaymentId saja; DP_BOOKING wajib merujuk BookingId saja.',
            1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_prevent_kuitansi_state_update
ON dbo.kuitansi
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS
    (
        SELECT 1
        FROM inserted
        WHERE (Type = N'SEWA' AND (PaymentId IS NULL OR BookingId IS NOT NULL))
           OR (Type = N'DP_BOOKING' AND (BookingId IS NULL OR PaymentId IS NOT NULL))
    )
        THROW 51021,
            'Kuitansi SEWA wajib merujuk PaymentId saja; DP_BOOKING wajib merujuk BookingId saja.',
            1;
END;
GO

-- ============================================================================
-- 9. BOOKING TERMINAL STATE
-- Booking DIKONVERSI / DIBATALKAN tidak boleh berpindah status lagi.
-- Kolom lain tidak dibekukan oleh aturan ini.
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_prevent_booking_state_update
ON dbo.booking
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS
    (
        SELECT 1
        FROM inserted AS i
        INNER JOIN deleted AS d ON d.BookingId = i.BookingId
        WHERE d.Status IN (N'DIKONVERSI', N'DIBATALKAN')
          AND i.Status <> d.Status
    )
        THROW 51022,
            'Status booking DIKONVERSI atau DIBATALKAN tidak dapat diubah kembali.',
            1;
END;
GO

-- ============================================================================
-- 10. PEMBAYARAN TERVERIFIKASI BERSIFAT FINAL
-- Status TERVERIFIKASI tidak boleh diubah menjadi status lain.
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_prevent_pembayaran_state_update
ON dbo.pembayaran
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF EXISTS
    (
        SELECT 1
        FROM inserted AS i
        INNER JOIN deleted AS d ON d.PaymentId = i.PaymentId
        WHERE d.VerificationStatus = N'TERVERIFIKASI'
          AND i.VerificationStatus <> d.VerificationStatus
    )
        THROW 51023,
            'Pembayaran TERVERIFIKASI bersifat final dan statusnya tidak dapat diubah.',
            1;
END;
GO

-- ============================================================================
-- 11. APPEND-ONLY: LARANG DELETE DATA TRANSAKSI
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_block_delete_kuitansi
ON dbo.kuitansi
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51030, 'Data kuitansi tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_pembayaran
ON dbo.pembayaran
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51031, 'Data pembayaran tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_tagihan
ON dbo.tagihan
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51032, 'Data tagihan tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_booking
ON dbo.booking
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51033, 'Data booking tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_check_ins
ON dbo.check_ins
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51034, 'Data check-in tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_riwayat_harga
ON dbo.riwayat_harga_sewa
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51035, 'Riwayat perubahan harga tidak boleh dihapus (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_delete_audit_logs
ON dbo.audit_logs
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51036, 'Audit log tidak boleh dihapus (append-only).', 1;
END;
GO

-- ============================================================================
-- 12. APPEND-ONLY: LARANG UPDATE RIWAYAT HARGA DAN AUDIT LOG
-- ============================================================================
CREATE OR ALTER TRIGGER dbo.trg_block_update_riwayat_harga
ON dbo.riwayat_harga_sewa
INSTEAD OF UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51037, 'Riwayat perubahan harga tidak boleh diubah (append-only).', 1;
END;
GO

CREATE OR ALTER TRIGGER dbo.trg_block_update_audit_logs
ON dbo.audit_logs
INSTEAD OF UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    THROW 51038, 'Audit log tidak boleh diubah (append-only).', 1;
END;
GO

-- ============================================================================
-- END OF 04_triggers_smbd.sql
-- ============================================================================
PRINT N'[OK] 04_triggers_smbd.sql berhasil dipasang pada aprilia_kost_smbd.';
GO