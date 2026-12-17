-- =====================================================================
-- SISTEM INFORMASI APRILIA KOST - SMBD
-- Stored Procedures - Final Backend Source
-- Source of Truth: db/05_procedures_smbd.sql
-- Target DBMS: Microsoft SQL Server 2025
-- Target Database: aprilia_kost_smbd
-- Deployment: Execute only through the approved backend deployment process.
-- Testing: aprilia_kost_smbd (development/staging)
--
-- RBAC:
--   SUPER_ADMIN : akses penuh ke semua operasi kecuali SYSTEM-only
--   OWNER       : operasional kost (cabang, penghuni, tagihan, dll)
--                 TIDAK boleh: kelola akun SUPER_ADMIN
--   RESIDENT    : operasi milik sendiri (keluhan, dll)
--   SYSTEM      : proses otomatis scheduler (sp_mark_overdue_invoices)
--
-- CATATAN DESAIN:
--   Procedure yang sebelumnya hanya menerima @p_owner_id kini menerima
--   tambahan parameter @p_actor_type (VARCHAR(20), default 'OWNER').
--   Backend wajib mengirimkan actor_type yang sesuai dengan role JWT.
--   Procedure memvalidasi:
--     - Jika OWNER  -> cek akun_pemilik aktif
--     - Jika SUPER_ADMIN -> cek akun_super_admin aktif
--   ActorId yang dipakai di audit_logs adalah ID yang diberikan,
--   bukan ID yang diderivasi ulang.
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099,
        'Stored procedures hanya boleh dipasang pada database aprilia_kost_smbd.',
        1;
GO

/* ===================================================================
   HELPER: fn_validate_actor_id
   Memvalidasi bahwa actor_id dan actor_type konsisten.
   Return: 1 jika valid aktif, 0 jika tidak valid.
   Digunakan oleh semua procedure yang memerlukan validasi aktor.
=================================================================== */
CREATE OR ALTER FUNCTION dbo.fn_validate_actor_id(
    @actor_id   UNIQUEIDENTIFIER,
    @actor_type NVARCHAR(20)
)
RETURNS BIT
AS
BEGIN
    IF @actor_id IS NULL OR @actor_type IS NULL
        RETURN 0;

    IF @actor_type = N'OWNER'
    BEGIN
        IF EXISTS (
            SELECT 1 FROM dbo.akun_pemilik
            WHERE OwnerId = @actor_id AND Active = 1
        )
            RETURN 1;
        RETURN 0;
    END;

    IF @actor_type = N'SUPER_ADMIN'
    BEGIN
        IF EXISTS (
            SELECT 1 FROM dbo.akun_super_admin
            WHERE SuperAdminId = @actor_id AND Active = 1
        )
            RETURN 1;
        RETURN 0;
    END;

    -- RESIDENT dan tipe lain tidak boleh menggunakan procedure operasional
    RETURN 0;
END;
GO

/* ===================================================================
   1. sp_cancel_booking
   Membatalkan booking AKTIF sebelum atau tepat pada deadline.

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_cancel_booking
    @p_booking_id   CHAR(36),
    @p_actor_id     CHAR(36),
    @p_actor_type   VARCHAR(20) = 'OWNER',
    @p_decision_at  DATE,
    @p_note         NVARCHAR(MAX),
    @p_result       VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_status         VARCHAR(20);
    DECLARE @v_deadline       DATE;
    DECLARE @v_audit_details  NVARCHAR(MAX);
    DECLARE @v_actor_id       UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id  UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count  INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'cancel_booking_save';

    SET @p_result = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_booking_id IS NULL
           OR LTRIM(RTRIM(@p_booking_id)) = ''
        BEGIN
            SET @p_result = 'INVALID_BOOKING';
            RETURN;
        END;

        IF @p_decision_at IS NULL
        BEGIN
            SET @p_result = 'INVALID_CANCELLATION';
            RETURN;
        END;

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(UNIQUEIDENTIFIER, @p_actor_id);

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50014, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_status   = Status,
            @v_deadline = Deadline
        FROM dbo.booking WITH (UPDLOCK, HOLDLOCK)
        WHERE BookingId = @p_booking_id;

        IF @v_status IS NULL OR @v_status <> N'AKTIF'
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_BOOKING';
            RETURN;
        END;

        IF @v_deadline IS NULL
           OR @p_decision_at > @v_deadline
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_CANCELLATION';
            RETURN;
        END;

        UPDATE dbo.booking
        SET
            Status      = N'DIBATALKAN',
            DPStatus    = N'HANGUS',
            CancelledAt = @p_decision_at
        WHERE BookingId = @p_booking_id
          AND Status    = N'AKTIF';

        IF @@ROWCOUNT <> 1
            THROW 50015, 'Booking status changed during cancellation.', 1;

        SELECT @v_audit_details =
        (
            SELECT
                COALESCE(@p_note, N'') AS [note],
                @p_decision_at         AS [decision_at]
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        );

        INSERT INTO dbo.audit_logs
        (
            AuditId, ActorType, ActorId, EventType,
            ResourceType, ResourceId, OccurredAt, Result, Details
        )
        VALUES
        (
            NEWID(), @p_actor_type, @v_actor_id,
            N'CANCEL_BOOKING', N'booking', @p_booking_id,
            GETDATE(), N'SUCCESS', @v_audit_details
        );

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result = 'ERROR';

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   2. sp_checkin_resident
   Check-in langsung tanpa booking (kamar harus KOSONG dan
   tidak memiliki booking AKTIF).

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_checkin_resident
    @p_actor_id       CHAR(36),
    @p_actor_type     VARCHAR(20) = 'OWNER',
    @p_full_name      NVARCHAR(100),
    @p_gender         VARCHAR(10),
    @p_whatsapp       NVARCHAR(15),
    @p_room_id        CHAR(36),
    @p_start_date     DATE,
    @p_period_months  SMALLINT,
    @p_period_unit    NVARCHAR(6) = N'BULAN',
    @p_pin_encrypted  NVARCHAR(MAX),
    @p_result         VARCHAR(30) OUTPUT,
    @p_resident_id    CHAR(36) OUTPUT,
    @p_checkin_id     CHAR(36) OUTPUT,
    @p_invoice_id     CHAR(36) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_occupancy     VARCHAR(20);
    DECLARE @v_boarding_type VARCHAR(20);
    DECLARE @v_rent_price    BIGINT;
    DECLARE @v_end_date      DATE;
    DECLARE @v_total_amount  BIGINT;
    DECLARE @v_actor_id      UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_owns_transaction  BIT = 0;
    DECLARE @v_savepoint_created BIT = 0;

    SET @p_result      = NULL;
    SET @p_resident_id = NULL;
    SET @p_checkin_id  = NULL;
    SET @p_invoice_id  = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_start_date IS NULL
        BEGIN
            SET @p_result = 'INVALID_START_DATE';
            RETURN;
        END;

        IF @@TRANCOUNT = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            SAVE TRANSACTION CheckinResidentSave;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_occupancy     = k.OccupancyStatus,
            @v_rent_price    = k.RentPrice,
            @v_boarding_type = c.BoardingType
        FROM dbo.kamar k WITH (UPDLOCK, HOLDLOCK)
        INNER JOIN dbo.cabang c
            ON c.BranchId = k.BranchId
        WHERE k.RoomId = @p_room_id;

        IF @v_occupancy IS NULL
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION CheckinResidentSave;

            SET @p_result = 'ROOM_NOT_FOUND';
            RETURN;
        END;

        -- Kamar dianggap tidak kosong bila status bukan KOSONG ATAU masih ada
        -- check-in aktif (belum check-out). Mencegah dua penghuni di satu kamar
        -- meskipun kolom OccupancyStatus sempat tidak sinkron.
        IF @v_occupancy <> N'KOSONG'
           OR EXISTS
           (
                SELECT 1
                FROM dbo.check_ins ci WITH (UPDLOCK, HOLDLOCK)
                WHERE ci.RoomId = @p_room_id
                  AND NOT EXISTS
                  (
                      SELECT 1
                      FROM dbo.check_outs co
                      WHERE co.CheckInId = ci.CheckInId
                  )
           )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION CheckinResidentSave;

            SET @p_result = 'ROOM_NOT_VACANT';
            RETURN;
        END;

        -- Kamar yang masih punya booking AKTIF tidak boleh di-check-in langsung.
        IF EXISTS
        (
            SELECT 1
            FROM dbo.booking WITH (UPDLOCK, HOLDLOCK)
            WHERE RoomId = @p_room_id
              AND Status  = N'AKTIF'
        )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION CheckinResidentSave;

            SET @p_result = 'ROOM_BOOKED';
            RETURN;
        END;

        IF @v_boarding_type <> N'CAMPUR'
           AND @v_boarding_type <> @p_gender
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION CheckinResidentSave;

            SET @p_result = 'GENDER_MISMATCH';
            RETURN;
        END;

        IF dbo.fn_is_valid_rent_period(@p_period_months, @p_period_unit) = 0
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION CheckinResidentSave;

            SET @p_result = 'INVALID_PERIOD';
            RETURN;
        END;

        -- Buat baris aktor_sistem untuk RESIDENT baru terlebih dahulu
        DECLARE @v_new_resident_id UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
        VALUES (@v_new_resident_id, N'RESIDENT');

        SET @p_resident_id = @v_new_resident_id;

        INSERT INTO dbo.penghuni (
            ResidentId,
            FullName,
            Gender,
            WhatsApp,
            PinEncrypted,
            Active
        )
        VALUES (
            @p_resident_id,
            @p_full_name,
            @p_gender,
            @p_whatsapp,
            @p_pin_encrypted,
            1
        );

        SET @p_checkin_id = NEWID();

        SET @v_end_date =
            dbo.fn_calculate_rent_end_date(@p_start_date, @p_period_months, @p_period_unit);

        INSERT INTO dbo.check_ins (
            CheckInId,
            RoomId,
            ResidentId,
            BookingId,
            StartDate,
            EndDate,
            Period,
            PeriodUnit,
            ContinuationStatus
        )
        VALUES (
            @p_checkin_id,
            @p_room_id,
            @p_resident_id,
            NULL,
            @p_start_date,
            @v_end_date,
            @p_period_months,
            @p_period_unit,
            N'BELUM_MENJAWAB'
        );

        SET @p_invoice_id = NEWID();

        SET @v_total_amount =
            dbo.fn_calculate_rent_amount_by_unit(
                @v_rent_price,
                @p_period_months,
                @p_period_unit
            );

        INSERT INTO dbo.tagihan (
            InvoiceId,
            CheckInId,
            StartDate,
            EndDate,
            TotalAmount,
            Period,
            PeriodUnit,
            DPApplied,
            DueDate,
            Status
        )
        VALUES (
            @p_invoice_id,
            @p_checkin_id,
            @p_start_date,
            @v_end_date,
            @v_total_amount,
            @p_period_months,
            @p_period_unit,
            0,
            @p_start_date,
            N'BELUM_DIBAYAR'
        );

        UPDATE dbo.kamar
        SET OccupancyStatus = N'TERISI'
        WHERE RoomId = @p_room_id;

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        IF @v_owns_transaction = 1
           AND XACT_STATE() <> 0
        BEGIN
            ROLLBACK TRANSACTION;
        END
        ELSE IF @v_savepoint_created = 1
             AND XACT_STATE() = 1
        BEGIN
            ROLLBACK TRANSACTION CheckinResidentSave;
        END
        ELSE IF XACT_STATE() = -1
        BEGIN
            THROW;
        END;

        SET @p_result      = 'ERROR';
        SET @p_resident_id = NULL;
        SET @p_checkin_id  = NULL;
        SET @p_invoice_id  = NULL;
    END CATCH;
END;
GO

/* ===================================================================
   3. sp_checkout_resident
   Mencatat check-out dan menonaktifkan akun penghuni.

   Hak akses: OWNER, SUPER_ADMIN
   check_outs.RecordedBy dan RecordedByActorType diisi sesuai aktor.
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_checkout_resident
    @p_checkin_id   CHAR(36),
    @p_checkout_date DATE,
    @p_actor_id     CHAR(36),
    @p_actor_type   VARCHAR(20) = 'OWNER',
    @p_result       VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_room_id       CHAR(36);
    DECLARE @v_resident_id   CHAR(36);
    DECLARE @v_start_date    DATE;
    DECLARE @v_room_status   VARCHAR(20);
    DECLARE @v_audit_details NVARCHAR(MAX);

    DECLARE @v_checkin_id UNIQUEIDENTIFIER;
    DECLARE @v_actor_id   UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'CheckoutSavepoint';

    SET @p_result = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        SET @v_checkin_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_checkin_id)), '')
        );

        IF @v_checkin_id IS NULL
        BEGIN
            SET @p_result = 'INVALID_CHECKIN';
            RETURN;
        END;

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50011, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_room_id     = RoomId,
            @v_resident_id = ResidentId,
            @v_start_date  = StartDate
        FROM dbo.check_ins WITH (UPDLOCK, HOLDLOCK)
        WHERE CheckInId = @v_checkin_id;

        IF @v_room_id IS NULL
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_CHECKIN';
            RETURN;
        END;

        IF EXISTS (
            SELECT 1
            FROM dbo.check_outs WITH (UPDLOCK, HOLDLOCK)
            WHERE CheckInId = @v_checkin_id
        )
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'ALREADY_CHECKED_OUT';
            RETURN;
        END;

        IF @p_checkout_date IS NULL
           OR @p_checkout_date < @v_start_date
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_CHECKOUT';
            RETURN;
        END;

        SELECT @v_room_status = OccupancyStatus
        FROM dbo.kamar WITH (UPDLOCK, HOLDLOCK)
        WHERE RoomId = @v_room_id;

        -- RecordedByActorType kini adalah kolom real, bisa diisi OWNER atau SUPER_ADMIN
        INSERT INTO dbo.check_outs
        (
            CheckOutId,
            CheckInId,
            CheckOutDate,
            RecordedBy,
            RecordedByActorType,
            CreatedAt
        )
        VALUES
        (
            NEWID(),
            @v_checkin_id,
            @p_checkout_date,
            @v_actor_id,
            @p_actor_type,
            GETDATE()
        );

        UPDATE dbo.penghuni
        SET Active = 0
        WHERE ResidentId = @v_resident_id;

        UPDATE dbo.auth_sessions
        SET RevokedAt = GETDATE()
        WHERE ActorType = N'RESIDENT'
          AND ActorId   = @v_resident_id
          AND RevokedAt IS NULL;

        IF @v_room_status <> N'PERAWATAN'
        BEGIN
            UPDATE dbo.kamar
            SET OccupancyStatus = N'KOSONG'
            WHERE RoomId = @v_room_id;
        END;

        SELECT @v_audit_details =
        (
            SELECT
                @v_resident_id   AS [residentId],
                @v_room_id       AS [roomId],
                @p_checkout_date AS [checkoutDate]
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        );

        INSERT INTO dbo.audit_logs
        (
            AuditId, ActorType, ActorId, EventType,
            ResourceType, ResourceId, OccurredAt, Result, Details
        )
        VALUES
        (
            NEWID(), @p_actor_type, @v_actor_id,
            N'CHECKOUT_RESIDENT', N'check_ins', @v_checkin_id,
            GETDATE(), N'SUCCESS', @v_audit_details
        );

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result = 'ERROR';

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
            BEGIN
                ROLLBACK TRANSACTION;
            END
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
            BEGIN
                ROLLBACK TRANSACTION @v_savepoint_name;
            END;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
        BEGIN
            THROW;
        END;
    END CATCH;
END;
GO

/* ===================================================================
   4. sp_convert_booking_checkin
   Konversi booking AKTIF (dengan DP DIBAYAR) menjadi check-in.

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_convert_booking_checkin
    @p_booking_id    CHAR(36),
    @p_start_date    DATE,
    @p_pin_encrypted NVARCHAR(MAX),
    @p_actor_id      CHAR(36),
    @p_actor_type    VARCHAR(20) = 'OWNER',
    @p_result        VARCHAR(30) OUTPUT,
    @p_resident_id   CHAR(36) OUTPUT,
    @p_checkin_id    CHAR(36) OUTPUT,
    @p_invoice_id    CHAR(36) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_room_id         CHAR(36);
    DECLARE @v_candidate_name  NVARCHAR(100);
    DECLARE @v_contact         NVARCHAR(15);
    DECLARE @v_gender          VARCHAR(10);
    DECLARE @v_period          INT;
    DECLARE @v_period_unit     NVARCHAR(6);
    DECLARE @v_dp_amount       BIGINT;
    DECLARE @v_dp_status       VARCHAR(20);
    DECLARE @v_status          VARCHAR(20);
    DECLARE @v_room_status     VARCHAR(20);
    DECLARE @v_rent_price      BIGINT;
    DECLARE @v_end_date        DATE;
    DECLARE @v_total_amount    BIGINT;
    DECLARE @v_actor_id        UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id   UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'ConvertBookingSave';

    SET @p_result      = NULL;
    SET @p_resident_id = NULL;
    SET @p_checkin_id  = NULL;
    SET @p_invoice_id  = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_start_date IS NULL
        BEGIN
            SET @p_result = 'INVALID_START_DATE';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50012, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_room_id        = RoomId,
            @v_candidate_name = CandidateName,
            @v_contact        = Contact,
            @v_gender         = Gender,
            @v_period         = Period,
            @v_period_unit    = PeriodUnit,
            @v_dp_amount      = DPAmount,
            @v_dp_status      = DPStatus,
            @v_status         = Status
        FROM dbo.booking WITH (UPDLOCK, HOLDLOCK)
        WHERE BookingId = @p_booking_id;

        IF @v_status IS NULL
           OR @v_status    <> N'AKTIF'
           OR @v_dp_status <> N'DIBAYAR'
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_BOOKING';
            RETURN;
        END;

        SELECT
            @v_room_status = OccupancyStatus,
            @v_rent_price  = RentPrice
        FROM dbo.kamar WITH (UPDLOCK, HOLDLOCK)
        WHERE RoomId = @v_room_id;

        IF @v_room_status IS NULL
           OR @v_room_status <> N'KOSONG'
           OR EXISTS
           (
                SELECT 1
                FROM dbo.check_ins ci WITH (UPDLOCK, HOLDLOCK)
                WHERE ci.RoomId = @v_room_id
                  AND NOT EXISTS
                  (
                      SELECT 1
                      FROM dbo.check_outs co
                      WHERE co.CheckInId = ci.CheckInId
                  )
           )
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'ROOM_NOT_VACANT';
            RETURN;
        END;

        -- Buat baris aktor_sistem untuk RESIDENT baru
        DECLARE @v_new_resident_id UNIQUEIDENTIFIER = NEWID();

        INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
        VALUES (@v_new_resident_id, N'RESIDENT');

        SET @p_resident_id = @v_new_resident_id;

        INSERT INTO dbo.penghuni
        (
            ResidentId,
            FullName,
            Gender,
            WhatsApp,
            PinEncrypted,
            Active
        )
        VALUES
        (
            @p_resident_id,
            @v_candidate_name,
            @v_gender,
            @v_contact,
            @p_pin_encrypted,
            1
        );

        SET @p_checkin_id = NEWID();

        SET @v_end_date = dbo.fn_calculate_rent_end_date(@p_start_date, @v_period, @v_period_unit);

        INSERT INTO dbo.check_ins
        (
            CheckInId,
            RoomId,
            ResidentId,
            BookingId,
            StartDate,
            EndDate,
            Period,
            PeriodUnit,
            ContinuationStatus
        )
        VALUES
        (
            @p_checkin_id,
            @v_room_id,
            @p_resident_id,
            @p_booking_id,
            @p_start_date,
            @v_end_date,
            @v_period,
            @v_period_unit,
            N'BELUM_MENJAWAB'
        );

        SET @p_invoice_id = NEWID();

        SET @v_total_amount =
            dbo.fn_calculate_rent_amount_by_unit(
                @v_rent_price,
                @v_period,
                @v_period_unit
            );

        INSERT INTO dbo.tagihan
        (
            InvoiceId,
            CheckInId,
            StartDate,
            EndDate,
            TotalAmount,
            Period,
            PeriodUnit,
            DPApplied,
            DueDate,
            Status
        )
        VALUES
        (
            @p_invoice_id,
            @p_checkin_id,
            @p_start_date,
            @v_end_date,
            @v_total_amount,
            @v_period,
            @v_period_unit,
            @v_dp_amount,
            @p_start_date,
            -- DP 100% (durasi harian/mingguan) menutup seluruh tagihan.
            CASE WHEN @v_dp_amount >= @v_total_amount THEN N'LUNAS' ELSE N'BELUM_DIBAYAR' END
        );

        UPDATE dbo.booking
        SET
            Status   = N'DIKONVERSI',
            DPStatus = N'DIPERHITUNGKAN'
        WHERE BookingId = @p_booking_id
          AND Status    = N'AKTIF';

        IF @@ROWCOUNT <> 1
            THROW 50013, 'Booking status changed during conversion.', 1;

        UPDATE dbo.kamar
        SET OccupancyStatus = N'TERISI'
        WHERE RoomId = @v_room_id;

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result      = 'ERROR';
        SET @p_resident_id = NULL;
        SET @p_checkin_id  = NULL;
        SET @p_invoice_id  = NULL;

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
            BEGIN
                ROLLBACK TRANSACTION;
            END
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
            BEGIN
                ROLLBACK TRANSACTION @v_savepoint_name;
            END;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
        BEGIN
            THROW;
        END;
    END CATCH;
END;
GO

/* ===================================================================
   5. sp_create_booking
   Membuat booking beserta kuitansi DP dalam satu transaksi.

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_create_booking
    @p_actor_id         CHAR(36),
    @p_actor_type       VARCHAR(20) = 'OWNER',
    @p_candidate_name   NVARCHAR(100),
    @p_contact          NVARCHAR(15),
    @p_gender           VARCHAR(10),
    @p_room_id          CHAR(36),
    @p_period_months    SMALLINT,
    @p_period_unit      NVARCHAR(6) = N'BULAN',
    @p_planned_checkin  DATE,
    @p_dp_amount        BIGINT,
    @p_dp_date          DATE,
    @p_result           VARCHAR(30) OUTPUT,
    @p_booking_id       CHAR(36) OUTPUT,
    @p_receipt_no       NVARCHAR(50) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_eligible     VARCHAR(30);
    DECLARE @v_cancel_days  INT = 7;
    DECLARE @v_deadline     DATE;
    DECLARE @v_branch_code  VARCHAR(20);
    DECLARE @v_locked_room_id CHAR(36);
    DECLARE @v_actor_id     UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'create_booking_save';

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        SET @p_result     = NULL;
        SET @p_booking_id = NULL;
        SET @p_receipt_no = NULL;

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_dp_amount IS NULL OR @p_dp_amount <= 0
        BEGIN
            SET @p_result = 'DP_REQUIRED';
            RETURN;
        END;

        IF dbo.fn_is_valid_rent_period(@p_period_months, @p_period_unit) = 0
        BEGIN
            SET @p_result = 'INVALID_PERIOD';
            RETURN;
        END;

        -- DP tidak boleh melebihi total sewa periode terpilih (penting untuk durasi harian/mingguan).
        IF @p_dp_amount > (
            SELECT dbo.fn_calculate_rent_amount_by_unit(k.RentPrice, @p_period_months, @p_period_unit)
            FROM dbo.kamar k
            WHERE k.RoomId = @p_room_id
        )
        BEGIN
            SET @p_result = 'DP_EXCEEDS_RENT';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50027, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT @v_locked_room_id = RoomId
        FROM dbo.kamar WITH (UPDLOCK, HOLDLOCK, ROWLOCK)
        WHERE RoomId = @p_room_id;

        IF @v_locked_room_id IS NULL
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'ROOM_NOT_FOUND';
            RETURN;
        END;

        SET @v_eligible = dbo.fn_booking_is_eligible(
            @p_room_id,
            @p_gender,
            @p_planned_checkin
        );

        IF @v_eligible IS NULL OR @v_eligible <> N'SUCCESS'
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = COALESCE(@v_eligible, 'ERROR');
            RETURN;
        END;

        SELECT
            @v_cancel_days = COALESCE(ps.CancellationDays, 7),
            @v_branch_code = c.BranchCode
        FROM dbo.kamar AS k
        INNER JOIN dbo.cabang AS c
            ON k.BranchId = c.BranchId
        LEFT JOIN dbo.pengaturan_sistem AS ps
            ON c.BranchId = ps.BranchId
        WHERE k.RoomId = @p_room_id;

        SET @v_deadline = DATEADD(
            DAY,
            -@v_cancel_days,
            @p_planned_checkin
        );

        SET @p_booking_id = NEWID();

        INSERT INTO dbo.booking
        (
            BookingId,
            RoomId,
            CandidateName,
            Contact,
            Gender,
            Period,
            PeriodUnit,
            PlannedCheckin,
            DPAmount,
            DPDate,
            DPStatus,
            Status,
            Deadline
        )
        VALUES
        (
            @p_booking_id,
            @p_room_id,
            @p_candidate_name,
            @p_contact,
            @p_gender,
            @p_period_months,
            @p_period_unit,
            @p_planned_checkin,
            @p_dp_amount,
            @p_dp_date,
            N'DIBAYAR',
            N'AKTIF',
            @v_deadline
        );

        EXEC dbo.sp_receipt_number
            @p_type           = N'DP_BOOKING',
            @p_branch_code    = @v_branch_code,
            @p_issued_month   = @p_dp_date,
            @p_receipt_number = @p_receipt_no OUTPUT;

        INSERT INTO dbo.kuitansi
        (
            ReceiptId,
            PaymentId,
            BookingId,
            ReceiptNo,
            Type,
            IssuedAt,
            GenerationStatus
        )
        VALUES
        (
            NEWID(),
            NULL,
            @p_booking_id,
            @p_receipt_no,
            N'DP_BOOKING',
            GETDATE(),
            N'PENDING'
        );

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
            BEGIN
                ROLLBACK TRANSACTION;
            END
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
            BEGIN
                ROLLBACK TRANSACTION @v_savepoint_name;
            END;
        END;

        SET @p_result     = 'ERROR';
        SET @p_booking_id = NULL;
        SET @p_receipt_no = NULL;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
        BEGIN
            THROW;
        END;
    END CATCH;
END;
GO

/* ===================================================================
   6. sp_create_complaint
   Penghuni mengajukan keluhan fasilitas.

   Hak akses: RESIDENT saja (prosedur berbasis ResidentId)
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_create_complaint
    @p_resident_id  CHAR(36),
    @p_facility_id  CHAR(36) = NULL,
    @p_description  NVARCHAR(MAX),
    @p_photo_path   NVARCHAR(255) = NULL,
    @p_result       VARCHAR(30) OUTPUT,
    @p_complaint_id CHAR(36) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @v_resident       UNIQUEIDENTIFIER;
    DECLARE @v_facility       UNIQUEIDENTIFIER;
    DECLARE @v_facility_text  NVARCHAR(36);
    DECLARE @v_room           UNIQUEIDENTIFIER;
    DECLARE @v_new_id         UNIQUEIDENTIFIER;
    DECLARE @v_description    NVARCHAR(MAX);
    DECLARE @v_sess_actor_id  UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_owns_transaction    BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'CreateComplaintSave';

    SET @p_result       = NULL;
    SET @p_complaint_id = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'RESIDENT',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        SET @v_resident = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_resident_id)), '')
        );

        SET @v_facility_text =
            NULLIF(LTRIM(RTRIM(@p_facility_id)), '');

        SET @v_facility = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            @v_facility_text
        );

        SET @v_description = LTRIM(RTRIM(@p_description));

        IF @v_resident IS NULL OR @v_resident <> @v_sess_actor_id
        BEGIN
            SET @p_result = 'INVALID_RESIDENT';
            RETURN;
        END;

        -- Bedakan FacilityId yang memang NULL dengan GUID yang salah.
        IF @v_facility_text IS NOT NULL
           AND @v_facility IS NULL
        BEGIN
            SET @p_result = 'INVALID_FACILITY';
            RETURN;
        END;

        IF @v_description IS NULL
           OR LEN(@v_description) = 0
           OR LEN(@v_description) > 1500
        BEGIN
            SET @p_result = 'INVALID_DESCRIPTION';
            RETURN;
        END;

        IF @@TRANCOUNT = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50101,
                    'Caller transaction is not committable.',
                    1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        -- Penghuni harus aktif dan mempunyai check-in
        -- yang belum memiliki check-out.
        SELECT TOP (1)
            @v_room = ci.RoomId
        FROM dbo.check_ins AS ci WITH (UPDLOCK, HOLDLOCK)
        INNER JOIN dbo.penghuni AS p WITH (UPDLOCK, HOLDLOCK)
            ON p.ResidentId = ci.ResidentId
        WHERE ci.ResidentId = @v_resident
          AND p.Active = 1
          AND NOT EXISTS
          (
              SELECT 1
              FROM dbo.check_outs AS co WITH (UPDLOCK, HOLDLOCK)
              WHERE co.CheckInId = ci.CheckInId
          )
        ORDER BY ci.StartDate DESC;

        IF @v_room IS NULL
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'NOT_ACTIVE';
            RETURN;
        END;

        -- Fasilitas harus berasal dari kamar penghuni.
        IF @v_facility IS NOT NULL
           AND NOT EXISTS
           (
               SELECT 1
               FROM dbo.fasilitas_kamar
               WHERE FacilityId = @v_facility
                 AND RoomId     = @v_room
           )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'FACILITY_MISMATCH';
            RETURN;
        END;

        -- Pemeriksaan keluhan aktif ganda.
        IF @v_facility IS NOT NULL
           AND EXISTS
           (
               SELECT 1
               FROM dbo.keluhan_fasilitas WITH (UPDLOCK, HOLDLOCK)
               WHERE ResidentId = @v_resident
                 AND FacilityId = @v_facility
                 AND Status IN (N'BARU', N'DIPROSES')
           )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'DUPLICATE_OPEN';
            RETURN;
        END;

        SET @v_new_id = NEWID();

        INSERT INTO dbo.keluhan_fasilitas
        (
            ComplaintId,
            RoomId,
            ResidentId,
            FacilityId,
            Description,
            PhotoPath,
            Status
        )
        VALUES
        (
            @v_new_id,
            @v_room,
            @v_resident,
            @v_facility,
            @v_description,
            @p_photo_path,
            N'BARU'
        );

        INSERT INTO dbo.audit_logs
        (
            AuditId, ActorType, ActorId, EventType,
            ResourceType, ResourceId, OccurredAt, Result, Details
        )
        VALUES
        (
            NEWID(),
            N'RESIDENT',
            @v_resident,
            N'CREATE_KELUHAN',
            N'keluhan_fasilitas',
            @v_new_id,
            SYSDATETIME(),
            N'SUCCESS',
            (
                SELECT
                    @v_room     AS [roomId],
                    @v_facility AS [facilityId]
                FOR JSON PATH,
                    WITHOUT_ARRAY_WRAPPER,
                    INCLUDE_NULL_VALUES
            )
        );

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;

        SET @p_complaint_id = CONVERT(CHAR(36), @v_new_id);
        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_complaint_id = NULL;
        SET @p_result = 'ERROR';

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   7. sp_mark_overdue_invoices
   Scheduler: tandai tagihan BELUM_DIBAYAR yang sudah melewati DueDate
   menjadi TUNGGAK.

   Hak akses: SYSTEM (scheduler otomatis). Tidak ada aktor manusia.
   Backend harus memanggil ini dari job/scheduler dengan
   session context actor_type = 'SYSTEM'.
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_mark_overdue_invoices
    @p_as_of_date DATE,
    @p_updated    INT OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_owns_transaction    BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'mark_overdue_save';
    DECLARE @v_sess_actor_id       UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type     NVARCHAR(30);

    SET @p_updated = 0;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'SYSTEM',
        @AllowSystem = 1,
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50010, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        UPDATE dbo.tagihan
        SET Status = N'TUNGGAK'
        WHERE Status  = N'BELUM_DIBAYAR'
          AND DueDate < @p_as_of_date;

        SET @p_updated = @@ROWCOUNT;

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        SET @p_updated = -1;

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_owns_transaction = 1
            BEGIN
                ROLLBACK TRANSACTION;
            END
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
            BEGIN
                ROLLBACK TRANSACTION @v_savepoint_name;
            END;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
        BEGIN
            THROW;
        END;
    END CATCH;
END;
GO

/* ===================================================================
   8. sp_receipt_number
   Helper internal: generate nomor urut kuitansi.
   Dipanggil dari procedure lain. Tidak ada validasi aktor.
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_receipt_number
    @p_type           NVARCHAR(20),
    @p_branch_code    NVARCHAR(20),
    @p_issued_month   DATE,
    @p_receipt_number NVARCHAR(50) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_prefix    NVARCHAR(10);
    DECLARE @v_period    CHAR(6);
    DECLARE @v_branch_id UNIQUEIDENTIFIER;
    DECLARE @v_seq       INT;
    DECLARE @v_owns_transaction BIT = 0;

    SET @p_receipt_number = NULL;

    IF @p_type IS NULL
       OR @p_type NOT IN (N'SEWA', N'DP_BOOKING')
       OR @p_branch_code IS NULL
       OR @p_issued_month IS NULL
    BEGIN
        THROW 50001, 'Invalid receipt parameters.', 1;
    END;

    SET @v_prefix =
        CASE
            WHEN @p_type = N'DP_BOOKING' THEN N'DP'
            ELSE N'KWT'
        END;

    SET @v_period = CONVERT(CHAR(6), @p_issued_month, 112);

    BEGIN TRY
        IF @@TRANCOUNT = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
            SAVE TRANSACTION ReceiptNumberSave;

        SELECT @v_branch_id = BranchId
        FROM dbo.cabang
        WHERE BranchCode = @p_branch_code;

        IF @v_branch_id IS NULL
            THROW 50002, 'Branch not found.', 1;

        SELECT @v_seq = LastNumber
        FROM dbo.receipt_seq WITH (UPDLOCK, HOLDLOCK)
        WHERE BranchId  = @v_branch_id
          AND YearMonth = @v_period;

        IF @v_seq IS NULL
        BEGIN
            INSERT INTO dbo.receipt_seq
                (BranchId, YearMonth, LastNumber)
            VALUES
                (@v_branch_id, @v_period, 1);

            SET @v_seq = 1;
        END
        ELSE
        BEGIN
            UPDATE dbo.receipt_seq
            SET LastNumber = LastNumber + 1
            WHERE BranchId  = @v_branch_id
              AND YearMonth = @v_period;

            SET @v_seq = @v_seq + 1;
        END;

        IF @v_seq > 9999
            THROW 50003, 'Monthly receipt sequence limit reached.', 1;

        SET @p_receipt_number =
            @v_prefix + N'-' + @p_branch_code + N'-' +
            @v_period + N'-' +
            RIGHT(N'0000' + CONVERT(NVARCHAR(10), @v_seq), 4);

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @v_owns_transaction = 1 AND XACT_STATE() <> 0
            ROLLBACK TRANSACTION;
        ELSE IF @v_owns_transaction = 0 AND XACT_STATE() = 1
            ROLLBACK TRANSACTION ReceiptNumberSave;

        THROW;
    END CATCH;
END;
GO

/* ===================================================================
   9. sp_record_cash_payment
   Mencatat pembayaran CASH oleh pemilik (owner/super_admin mencatat
   penerimaan uang tunai dari penghuni).

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_record_cash_payment
    @p_invoice_id  CHAR(36),
    @p_resident_id CHAR(36),
    @p_amount      BIGINT,
    @p_paid_at     DATETIME = NULL,
    @p_actor_id    CHAR(36),
    @p_actor_type  VARCHAR(20) = 'OWNER',
    @p_result      VARCHAR(30) OUTPUT,
    @p_receipt_no  NVARCHAR(50) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_status          VARCHAR(20);
    DECLARE @v_total_amount    BIGINT;
    DECLARE @v_dp_applied      BIGINT;
    DECLARE @v_remaining       BIGINT;
    DECLARE @v_inv_resident_id CHAR(36);
    DECLARE @v_branch_code     VARCHAR(20);
    DECLARE @v_period          INT;
    DECLARE @v_period_unit     NVARCHAR(6);
    DECLARE @v_payment_id      CHAR(36);
    DECLARE @v_issued_date     DATE;
    DECLARE @v_actor_id        UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id   UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_pending_transfer_count INT = 0;

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'cashpay_save';

    SET @p_result     = NULL;
    SET @p_receipt_no = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50025, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_pending_transfer_count = COUNT(*)
        FROM dbo.pembayaran WITH (UPDLOCK, HOLDLOCK)
        WHERE InvoiceId          = @p_invoice_id
          AND VerificationStatus = N'MENUNGGU'
          AND Method             = N'TRANSFER';

        IF @v_pending_transfer_count > 0
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'PENDING_TRANSFER_EXISTS';
            RETURN;
        END;

        SELECT
            @v_status          = t.Status,
            @v_total_amount    = t.TotalAmount,
            @v_dp_applied      = t.DPApplied,
            @v_inv_resident_id = ci.ResidentId,
            @v_branch_code     = c.BranchCode,
            @v_period          = t.Period,
            @v_period_unit     = t.PeriodUnit
        FROM dbo.tagihan t WITH (UPDLOCK, HOLDLOCK)
        JOIN dbo.check_ins ci
            ON t.CheckInId = ci.CheckInId
        JOIN dbo.kamar k
            ON ci.RoomId = k.RoomId
        JOIN dbo.cabang c
            ON k.BranchId = c.BranchId
        WHERE t.InvoiceId = @p_invoice_id;

        IF @v_status IS NULL
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVOICE_NOT_FOUND';
            RETURN;
        END;

        IF @v_status = N'LUNAS'
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'NOT_PAYABLE';
            RETURN;
        END;

        IF @v_inv_resident_id <> @p_resident_id
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVOICE_MISMATCH';
            RETURN;
        END;

        SET @v_remaining = @v_total_amount - @v_dp_applied;

        IF @p_amount <> @v_remaining
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'AMOUNT_MISMATCH';
            RETURN;
        END;

        SET @v_payment_id = NEWID();

        INSERT INTO dbo.pembayaran
        (
            PaymentId,
            InvoiceId,
            Amount,
            Method,
            SubmittedAt,
            Period,
            PeriodUnit,
            ProofPath,
            VerifiedAt,
            VerifiedBy,
            VerifiedByActorType,
            VerificationStatus
        )
        VALUES
        (
            @v_payment_id,
            @p_invoice_id,
            @p_amount,
            N'CASH',
            ISNULL(@p_paid_at, GETDATE()),
            @v_period,
            @v_period_unit,
            NULL,
            ISNULL(@p_paid_at, GETDATE()),
            @v_actor_id,
            @p_actor_type,
            N'TERVERIFIKASI'
        );

        UPDATE dbo.tagihan
        SET Status = N'LUNAS'
        WHERE InvoiceId = @p_invoice_id;

        IF @@ROWCOUNT <> 1
            THROW 50026, 'Invoice payment update failed.', 1;

        -- Jika pembayaran merupakan tagihan perpanjangan,
        -- perbarui akhir masa sewa penghuni.
        UPDATE ci
        SET EndDate = t.EndDate
        FROM dbo.check_ins AS ci
        INNER JOIN dbo.tagihan AS t
            ON t.CheckInId = ci.CheckInId
        WHERE t.InvoiceId  = @p_invoice_id
          AND t.StartDate  = ci.EndDate
          AND t.EndDate    > ci.EndDate;

        SET @v_issued_date =
            CONVERT(
                DATE,
                COALESCE(
                    @p_paid_at,
                    DATEADD(HOUR, 7, GETUTCDATE())
                )
            );

        EXEC dbo.sp_receipt_number
            @p_type           = N'SEWA',
            @p_branch_code    = @v_branch_code,
            @p_issued_month   = @v_issued_date,
            @p_receipt_number = @p_receipt_no OUTPUT;

        INSERT INTO dbo.kuitansi
        (
            ReceiptId,
            PaymentId,
            BookingId,
            ReceiptNo,
            Type,
            IssuedAt,
            GenerationStatus
        )
        VALUES
        (
            NEWID(),
            @v_payment_id,
            NULL,
            @p_receipt_no,
            N'SEWA',
            GETDATE(),
            N'PENDING'
        );

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result     = 'ERROR';
        SET @p_receipt_no = NULL;

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   10. sp_resolve_lapsed_booking
   Batalkan booking yang sudah melewati tanggal rencana check-in
   tanpa dikonversi (booking "hangus").

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_resolve_lapsed_booking
    @p_booking_id    CHAR(36),
    @p_actor_id      CHAR(36),
    @p_actor_type    VARCHAR(20) = 'OWNER',
    @p_today         DATE,
    @p_decision_note NVARCHAR(MAX),
    @p_result        VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_status         VARCHAR(20);
    DECLARE @v_planned_checkin DATE;
    DECLARE @v_has_checkin    INT = 0;
    DECLARE @v_audit_details  NVARCHAR(MAX);
    DECLARE @v_actor_id       UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id  UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_owns_transaction    BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'ResolveLapsedSave';

    SET @p_result = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_decision_note IS NULL
           OR LTRIM(RTRIM(@p_decision_note)) = N''
        BEGIN
            SET @p_result = 'NOTE_REQUIRED';
            RETURN;
        END;

        IF @p_today IS NULL
        BEGIN
            SET @p_result = 'INVALID_DATE';
            RETURN;
        END;

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_booking_id IS NULL
           OR LTRIM(RTRIM(@p_booking_id)) = ''
        BEGIN
            SET @p_result = 'INVALID_BOOKING';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50016, 'Caller transaction is not committable.', 1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_status          = Status,
            @v_planned_checkin = PlannedCheckin
        FROM dbo.booking WITH (UPDLOCK, HOLDLOCK)
        WHERE BookingId = @p_booking_id;

        IF @v_status IS NULL OR @v_status <> N'AKTIF'
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_BOOKING';
            RETURN;
        END;

        IF @v_planned_checkin IS NULL
           OR @p_today <= @v_planned_checkin
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'BOOKING_NOT_LAPSED';
            RETURN;
        END;

        SELECT @v_has_checkin = COUNT(*)
        FROM dbo.check_ins WITH (UPDLOCK, HOLDLOCK)
        WHERE BookingId = @p_booking_id;

        IF @v_has_checkin > 0
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'ALREADY_CONVERTED';
            RETURN;
        END;

        UPDATE dbo.booking
        SET
            Status      = N'DIBATALKAN',
            DPStatus    = N'HANGUS',
            CancelledAt = @p_today
        WHERE BookingId = @p_booking_id
          AND Status    = N'AKTIF';

        IF @@ROWCOUNT <> 1
            THROW 50017, 'Booking status changed during resolution.', 1;

        SELECT @v_audit_details =
        (
            SELECT
                @p_decision_note AS [decisionNote],
                @p_today         AS [cancelledAt]
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        );

        INSERT INTO dbo.audit_logs
        (
            AuditId, ActorType, ActorId, EventType,
            ResourceType, ResourceId, OccurredAt, Result, Details
        )
        VALUES
        (
            NEWID(), @p_actor_type, @v_actor_id,
            N'RESOLVE_LAPSED_BOOKING', N'booking', @p_booking_id,
            GETDATE(), N'SUCCESS', @v_audit_details
        );

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result = 'ERROR';

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   11. sp_set_continuation_status
   Owner/Super Admin mencatat keputusan perpanjangan penghuni:
   LANJUT, TIDAK_LANJUT, atau BELUM_MENJAWAB.
   Jika LANJUT, akan dibuat tagihan perpanjangan baru.

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_set_continuation_status
    @p_checkin_id        VARCHAR(50),
    @p_status            VARCHAR(20),
    @p_next_period_months SMALLINT,
    @p_next_period_unit  NVARCHAR(6) = N'BULAN',
    @p_actor_id          CHAR(36),
    @p_actor_type        VARCHAR(20) = 'OWNER',
    @p_result            VARCHAR(30) OUTPUT,
    @p_invoice_id        CHAR(36) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @v_room_id       UNIQUEIDENTIFIER;
    DECLARE @v_resident_id   UNIQUEIDENTIFIER;
    DECLARE @v_end_date      DATE;
    DECLARE @v_has_checkout  INT = 0;
    DECLARE @v_has_booking   INT = 0;
    DECLARE @v_rent_price    BIGINT;
    DECLARE @v_new_start     DATE;
    DECLARE @v_new_end       DATE;
    DECLARE @v_total_amount  BIGINT;
    DECLARE @v_checkin_guid  UNIQUEIDENTIFIER;
    DECLARE @v_actor_guid    UNIQUEIDENTIFIER;
    DECLARE @v_updated_count INT = 0;
    DECLARE @v_sess_actor_id UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_started_transaction BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'ContinuationSave';

    SET @p_result     = NULL;
    SET @p_invoice_id = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        IF @p_checkin_id IS NULL
           OR LEN(LTRIM(RTRIM(@p_checkin_id))) <> 36
           OR TRY_CONVERT(
                UNIQUEIDENTIFIER,
                LTRIM(RTRIM(@p_checkin_id))
              ) IS NULL
        BEGIN
            SET @p_result = 'INVALID_CHECKIN';
            RETURN;
        END;

        SET @v_checkin_guid = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            LTRIM(RTRIM(@p_checkin_id))
        );

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_guid = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            @p_actor_id
        );

        IF @v_actor_guid IS NULL
           OR @v_actor_guid <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_guid, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_status IS NULL
           OR @p_status NOT IN
           (
               N'LANJUT',
               N'TIDAK_LANJUT',
               N'BELUM_MENJAWAB'
           )
        BEGIN
            SET @p_result = 'INVALID_STATUS';
            RETURN;
        END;

        IF @p_status = N'LANJUT'
           AND
           (
               @p_next_period_months IS NULL
               OR dbo.fn_is_valid_rent_period(@p_next_period_months, @p_next_period_unit) = 0
           )
        BEGIN
            SET @p_result = 'INVALID_PERIOD';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_started_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50021,
                    'Caller transaction is not committable.',
                    1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_room_id     = ci.RoomId,
            @v_resident_id = ci.ResidentId,
            @v_end_date    = ci.EndDate
        FROM dbo.check_ins ci WITH (UPDLOCK, HOLDLOCK)
        INNER JOIN dbo.penghuni p WITH (UPDLOCK, HOLDLOCK)
            ON p.ResidentId = ci.ResidentId
        WHERE ci.CheckInId = @v_checkin_guid;

        IF @v_room_id IS NULL
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_CHECKIN';
            RETURN;
        END;

        SELECT @v_has_checkout = COUNT(*)
        FROM dbo.check_outs WITH (UPDLOCK, HOLDLOCK)
        WHERE CheckInId = @v_checkin_guid;

        IF @v_has_checkout > 0
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'NOT_ACTIVE';
            RETURN;
        END;

        IF @p_status = N'LANJUT'
        BEGIN
            SELECT @v_has_booking = COUNT(*)
            FROM dbo.booking WITH (UPDLOCK, HOLDLOCK)
            WHERE RoomId = @v_room_id
              AND Status = N'AKTIF';

            IF @v_has_booking > 0
            BEGIN
                IF @v_started_transaction = 1
                    ROLLBACK TRANSACTION;
                ELSE
                    ROLLBACK TRANSACTION @v_savepoint_name;

                SET @p_result = 'ROOM_BOOKED';
                RETURN;
            END;

            -- Cegah tagihan perpanjangan ganda untuk periode yang sama.
            IF EXISTS
            (
                SELECT 1
                FROM dbo.tagihan WITH (UPDLOCK, HOLDLOCK)
                WHERE CheckInId = @v_checkin_guid
                  AND StartDate = @v_end_date
            )
            BEGIN
                IF @v_started_transaction = 1
                    ROLLBACK TRANSACTION;
                ELSE
                    ROLLBACK TRANSACTION @v_savepoint_name;

                SET @p_result = 'CONTINUATION_INVOICE_EXISTS';
                RETURN;
            END;
        END;

        UPDATE dbo.check_ins
        SET ContinuationStatus = @p_status
        WHERE CheckInId  = @v_checkin_guid
          AND ResidentId = @v_resident_id;

        SET @v_updated_count = @@ROWCOUNT;

        IF @v_updated_count <> 1
            THROW 50022,
                'Continuation status update failed.',
                1;

        IF @p_status = N'LANJUT'
        BEGIN
            SELECT @v_rent_price = RentPrice
            FROM dbo.kamar WITH (UPDLOCK, HOLDLOCK)
            WHERE RoomId = @v_room_id;

            IF @v_rent_price IS NULL
                THROW 50023, 'Room rent price not found.', 1;

            SET @v_new_start = @v_end_date;

            SET @v_new_end = dbo.fn_calculate_rent_end_date(
                @v_new_start,
                @p_next_period_months,
                @p_next_period_unit
            );

            SET @v_total_amount =
                dbo.fn_calculate_rent_amount_by_unit(
                    @v_rent_price,
                    @p_next_period_months,
                    @p_next_period_unit
                );

            IF @v_total_amount IS NULL
                THROW 50024, 'Rent calculation failed.', 1;

            SET @p_invoice_id = NEWID();

            INSERT INTO dbo.tagihan
            (
                InvoiceId,
                CheckInId,
                StartDate,
                EndDate,
                TotalAmount,
                Period,
                PeriodUnit,
                DPApplied,
                DueDate,
                Status
            )
            VALUES
            (
                @p_invoice_id,
                @v_checkin_guid,
                @v_new_start,
                @v_new_end,
                @v_total_amount,
                @p_next_period_months,
                @p_next_period_unit,
                0,
                @v_new_start,
                N'BELUM_DIBAYAR'
            );
        END;

        IF @v_started_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result     = 'ERROR';
        SET @p_invoice_id = NULL;

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_started_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   12. sp_update_complaint
   Owner/Super Admin memperbarui status keluhan penghuni.

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_update_complaint
    @p_complaint_id CHAR(36),
    @p_actor_id     CHAR(36),
    @p_actor_type   VARCHAR(20) = 'OWNER',
    @p_status       VARCHAR(15),
    @p_note         NVARCHAR(MAX) = NULL,
    @p_service_id   CHAR(36) = NULL,
    @p_result       VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @v_complaint     UNIQUEIDENTIFIER;
    DECLARE @v_actor         UNIQUEIDENTIFIER;
    DECLARE @v_service       UNIQUEIDENTIFIER;
    DECLARE @v_service_text  NVARCHAR(36);

    DECLARE @v_current VARCHAR(15);
    DECLARE @v_room    UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_id UNIQUEIDENTIFIER;
    DECLARE @v_sess_actor_type NVARCHAR(30);

    DECLARE @v_entry_tran_count    INT = @@TRANCOUNT;
    DECLARE @v_owns_transaction    BIT = 0;
    DECLARE @v_savepoint_created   BIT = 0;
    DECLARE @v_savepoint_name VARCHAR(32) = 'UpdateComplaintSave';

    SET @p_result = NULL;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        SET @v_complaint = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_complaint_id)), '')
        );

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor IS NULL
           OR @v_actor <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_service_text =
            NULLIF(LTRIM(RTRIM(@p_service_id)), '');

        SET @v_service = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            @v_service_text
        );

        IF @v_complaint IS NULL
        BEGIN
            SET @p_result = 'INVALID_COMPLAINT';
            RETURN;
        END;

        -- Bedakan ServiceId yang memang NULL dengan GUID yang salah.
        IF @v_service_text IS NOT NULL
           AND @v_service IS NULL
        BEGIN
            SET @p_result = 'INVALID_SERVICE';
            RETURN;
        END;

        IF @p_status IS NULL
           OR @p_status NOT IN
              (N'DIPROSES', N'SELESAI', N'DITOLAK')
        BEGIN
            SET @p_result = 'INVALID_STATUS';
            RETURN;
        END;

        IF @p_status = N'DITOLAK'
           AND LEN(LTRIM(RTRIM(COALESCE(@p_note, N'')))) = 0
        BEGIN
            SET @p_result = 'NOTE_REQUIRED';
            RETURN;
        END;

        IF @p_note IS NOT NULL
           AND LEN(LTRIM(RTRIM(@p_note))) > 500
        BEGIN
            SET @p_result = 'INVALID_NOTE';
            RETURN;
        END;

        IF @@TRANCOUNT = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
                THROW 50102,
                    'Caller transaction is not committable.',
                    1;

            SAVE TRANSACTION @v_savepoint_name;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_current = Status,
            @v_room    = RoomId
        FROM dbo.keluhan_fasilitas WITH (UPDLOCK, HOLDLOCK)
        WHERE ComplaintId = @v_complaint;

        IF @v_current IS NULL
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_COMPLAINT';
            RETURN;
        END;

        -- BARU -> DIPROSES / DITOLAK
        -- DIPROSES -> SELESAI / DITOLAK
        IF NOT
        (
            (@v_current = N'BARU'
                AND @p_status IN (N'DIPROSES', N'DITOLAK'))
            OR
            (@v_current = N'DIPROSES'
                AND @p_status IN (N'DIPROSES', N'SELESAI', N'DITOLAK'))
            -- DIPROSES -> DIPROSES diizinkan untuk memperbarui catatan
            -- pengelola atau menautkan catatan servis tanpa mengubah status.
        )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_TRANSITION';
            RETURN;
        END;

        -- Servis harus berasal dari kamar yang sama.
        IF @v_service IS NOT NULL
           AND NOT EXISTS
           (
               SELECT 1
               FROM dbo.riwayat_servis
               WHERE ServiceId = @v_service
                 AND RoomId    = @v_room
           )
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE
                ROLLBACK TRANSACTION @v_savepoint_name;

            SET @p_result = 'INVALID_SERVICE';
            RETURN;
        END;

        UPDATE dbo.keluhan_fasilitas
        SET
            Status    = @p_status,
            OwnerNote = COALESCE(@p_note, OwnerNote),
            ServiceId =
                CASE
                    WHEN @v_service_text IS NOT NULL
                    THEN @v_service
                    ELSE ServiceId
                END,
            UpdatedAt  = SYSDATETIME(),
            ResolvedAt =
                CASE
                    WHEN @p_status IN (N'SELESAI', N'DITOLAK')
                    THEN SYSDATETIME()
                    ELSE NULL
                END
        WHERE ComplaintId = @v_complaint;

        IF @@ROWCOUNT <> 1
            THROW 50103, 'Complaint update failed.', 1;

        INSERT INTO dbo.audit_logs
        (
            AuditId, ActorType, ActorId, EventType,
            ResourceType, ResourceId, OccurredAt, Result, Details
        )
        VALUES
        (
            NEWID(),
            @p_actor_type,
            @v_actor,
            N'UPDATE_KELUHAN',
            N'keluhan_fasilitas',
            @v_complaint,
            SYSDATETIME(),
            N'SUCCESS',
            (
                SELECT
                    @v_current AS [old],
                    @p_status  AS [new]
                FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
            )
        );

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        SET @p_result = 'ERROR';

        IF XACT_STATE() <> 0
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION @v_savepoint_name;
        END;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

/* ===================================================================
   13. sp_verify_payment
   Verifikasi atau tolak pembayaran TRANSFER yang menunggu
   (VerificationStatus = 'MENUNGGU').

   Hak akses: OWNER, SUPER_ADMIN
=================================================================== */
CREATE OR ALTER PROCEDURE dbo.sp_verify_payment
    @p_payment_id    CHAR(36),
    @p_actor_id      CHAR(36),
    @p_actor_type    VARCHAR(20) = 'OWNER',
    @p_decision      VARCHAR(20),
    @p_reason        NVARCHAR(MAX) = NULL,
    @p_verified_at   DATETIME = NULL,
    @p_result        VARCHAR(30) OUTPUT,
    @p_invoice_status VARCHAR(30) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;

DECLARE
    @v_curr_status   VARCHAR(20),
    @v_invoice_id    CHAR(36),
    @v_branch_code   VARCHAR(20),
    @v_receipt_no    NVARCHAR(50),
    @v_due_date      DATE,
    @v_total_amount  BIGINT,
    @v_dp_applied    BIGINT,
    @v_payment_amount BIGINT,
    @v_remaining     BIGINT,
    @v_issued_date   DATE,
    @v_actor_id      UNIQUEIDENTIFIER,
    @v_sess_actor_id UNIQUEIDENTIFIER,
    @v_sess_actor_type NVARCHAR(30),
    @v_owns_transaction   BIT = 0,
    @v_savepoint_created  BIT = 0,
    @v_entry_tran_count   INT = @@TRANCOUNT;

    EXEC dbo.sp_validate_session_actor_smbd
        @AllowedActorTypes = N'OWNER,SUPER_ADMIN',
        @ActorId = @v_sess_actor_id OUTPUT,
        @ActorType = @v_sess_actor_type OUTPUT;

    BEGIN TRY
        SET @p_result         = NULL;
        SET @p_invoice_status = NULL;

        IF @p_actor_type NOT IN (N'OWNER', N'SUPER_ADMIN')
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        SET @v_actor_id = TRY_CONVERT(
            UNIQUEIDENTIFIER,
            NULLIF(LTRIM(RTRIM(@p_actor_id)), '')
        );

        IF @v_actor_id IS NULL
           OR @v_actor_id <> @v_sess_actor_id
           OR UPPER(LTRIM(RTRIM(@p_actor_type))) <> @v_sess_actor_type
           OR dbo.fn_validate_actor_id(@v_actor_id, @p_actor_type) = 0
        BEGIN
            SET @p_result = 'INVALID_OWNER';
            RETURN;
        END;

        IF @p_decision IS NULL
           OR @p_decision NOT IN (
                N'APPROVE', N'REJECT',
                N'TERVERIFIKASI', N'DITOLAK'
           )
        BEGIN
            SET @p_result = 'INVALID_DECISION';
            RETURN;
        END;

        IF @p_decision IN (N'REJECT', N'DITOLAK')
           AND (
                @p_reason IS NULL
                OR LTRIM(RTRIM(@p_reason)) = N''
           )
        BEGIN
            SET @p_result = 'REASON_REQUIRED';
            RETURN;
        END;

        IF @v_entry_tran_count = 0
        BEGIN
            BEGIN TRANSACTION;
            SET @v_owns_transaction = 1;
        END
        ELSE
        BEGIN
            IF XACT_STATE() <> 1
            BEGIN
                SET @p_result = 'ERROR';
                RETURN;
            END;

            SAVE TRANSACTION sp_verify_payment_save;
            SET @v_savepoint_created = 1;
        END;

        SELECT
            @v_curr_status    = VerificationStatus,
            @v_invoice_id     = InvoiceId,
            @v_payment_amount = Amount
        FROM dbo.pembayaran WITH (UPDLOCK, HOLDLOCK)
        WHERE PaymentId = @p_payment_id;

        IF @v_curr_status IS NULL
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION sp_verify_payment_save;

            SET @p_result = 'PAYMENT_NOT_FOUND';
            RETURN;
        END;

        IF @v_curr_status <> N'MENUNGGU'
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION sp_verify_payment_save;

            SET @p_result = 'INVALID_PAYMENT';
            RETURN;
        END;

        SELECT
            @p_invoice_status = Status,
            @v_due_date       = DueDate,
            @v_total_amount   = TotalAmount,
            @v_dp_applied     = DPApplied
        FROM dbo.tagihan WITH (UPDLOCK, HOLDLOCK)
        WHERE InvoiceId = @v_invoice_id;

        IF @p_invoice_status IS NULL
        BEGIN
            IF @v_owns_transaction = 1
                ROLLBACK TRANSACTION;
            ELSE IF @v_savepoint_created = 1
                 AND XACT_STATE() = 1
                ROLLBACK TRANSACTION sp_verify_payment_save;

            SET @p_result = 'INVOICE_NOT_FOUND';
            RETURN;
        END;

        IF @p_decision IN (N'APPROVE', N'TERVERIFIKASI')
        BEGIN
            IF @p_invoice_status = N'LUNAS'
            BEGIN
                IF @v_owns_transaction = 1
                    ROLLBACK TRANSACTION;
                ELSE IF @v_savepoint_created = 1
                     AND XACT_STATE() = 1
                    ROLLBACK TRANSACTION sp_verify_payment_save;

                SET @p_result = 'NOT_PAYABLE';
                RETURN;
            END;

            SET @v_remaining = @v_total_amount - @v_dp_applied;

            IF @v_payment_amount <> @v_remaining
            BEGIN
                IF @v_owns_transaction = 1
                    ROLLBACK TRANSACTION;
                ELSE IF @v_savepoint_created = 1
                     AND XACT_STATE() = 1
                    ROLLBACK TRANSACTION sp_verify_payment_save;

                SET @p_result = 'AMOUNT_MISMATCH';
                RETURN;
            END;

            SELECT
                @v_branch_code = c.BranchCode
            FROM dbo.tagihan t
            JOIN dbo.check_ins ci
                ON t.CheckInId = ci.CheckInId
            JOIN dbo.kamar k
                ON ci.RoomId = k.RoomId
            JOIN dbo.cabang c
                ON k.BranchId = c.BranchId
            WHERE t.InvoiceId = @v_invoice_id;

            UPDATE dbo.pembayaran
            SET
                VerificationStatus  = N'TERVERIFIKASI',
                RejectionReason     = NULL,
                VerifiedBy          = @v_actor_id,
                VerifiedByActorType = @p_actor_type,
                VerifiedAt          = ISNULL(@p_verified_at, GETDATE())
            WHERE PaymentId = @p_payment_id;

            UPDATE dbo.tagihan
            SET Status = N'LUNAS'
            WHERE InvoiceId = @v_invoice_id;

            SET @p_invoice_status = N'LUNAS';

            -- Perbarui masa sewa hanya apabila tagihan merupakan perpanjangan.
            UPDATE ci
            SET EndDate = t.EndDate
            FROM dbo.check_ins AS ci
            INNER JOIN dbo.tagihan AS t
                ON t.CheckInId = ci.CheckInId
            WHERE t.InvoiceId = @v_invoice_id
              AND t.StartDate = ci.EndDate
              AND t.EndDate   > ci.EndDate;

            IF NOT EXISTS (
                SELECT 1
                FROM dbo.kuitansi
                WHERE PaymentId = @p_payment_id
            )
            BEGIN
                SET @v_issued_date =
                    CONVERT(
                        DATE,
                        COALESCE(
                            @p_verified_at,
                            DATEADD(HOUR, 7, GETUTCDATE())
                        )
                    );

                EXEC dbo.sp_receipt_number
                    @p_type           = N'SEWA',
                    @p_branch_code    = @v_branch_code,
                    @p_issued_month   = @v_issued_date,
                    @p_receipt_number = @v_receipt_no OUTPUT;

                INSERT INTO dbo.kuitansi (
                    ReceiptId,
                    PaymentId,
                    BookingId,
                    ReceiptNo,
                    Type,
                    IssuedAt,
                    GenerationStatus
                )
                VALUES (
                    NEWID(),
                    @p_payment_id,
                    NULL,
                    @v_receipt_no,
                    N'SEWA',
                    GETDATE(),
                    N'PENDING'
                );
            END;
        END
        ELSE
        BEGIN
            UPDATE dbo.pembayaran
            SET
                VerificationStatus  = N'DITOLAK',
                RejectionReason     = @p_reason,
                VerifiedBy          = @v_actor_id,
                VerifiedByActorType = @p_actor_type,
                VerifiedAt          = ISNULL(@p_verified_at, GETDATE())
            WHERE PaymentId = @p_payment_id;

            IF @p_invoice_status <> N'LUNAS'
            BEGIN
                IF CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE) > @v_due_date
                BEGIN
                    UPDATE dbo.tagihan
                    SET Status = N'TUNGGAK'
                    WHERE InvoiceId = @v_invoice_id;

                    SET @p_invoice_status = N'TUNGGAK';
                END
                ELSE
                BEGIN
                    UPDATE dbo.tagihan
                    SET Status = N'BELUM_DIBAYAR'
                    WHERE InvoiceId = @v_invoice_id;

                    SET @p_invoice_status = N'BELUM_DIBAYAR';
                END;
            END;
        END;

        IF @v_owns_transaction = 1
            COMMIT TRANSACTION;

        SET @p_result = 'SUCCESS';
    END TRY
    BEGIN CATCH
        IF @v_owns_transaction = 1
           AND XACT_STATE() <> 0
        BEGIN
            ROLLBACK TRANSACTION;
        END
        ELSE IF @v_savepoint_created = 1
             AND XACT_STATE() = 1
        BEGIN
            ROLLBACK TRANSACTION sp_verify_payment_save;
        END;

        SET @p_result         = 'ERROR';
        SET @p_invoice_status = NULL;

        IF @v_entry_tran_count > 0
           AND XACT_STATE() = -1
            THROW;
    END CATCH;
END;
GO

PRINT N'[OK] 05_procedures_smbd.sql berhasil dipasang pada aprilia_kost_smbd.';
GO
