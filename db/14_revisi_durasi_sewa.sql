/* ==============================================================
   14_revisi_durasi_sewa.sql
   Revisi pilihan durasi sewa: HARI (1-6), MINGGU (1-3), BULAN (1, 3, 6).

   - Menambah kolom PeriodUnit (default 'BULAN') pada booking, check_ins,
     tagihan, pembayaran. Data lama otomatis bernilai 'BULAN' sehingga
     Period 3/6 tetap berarti 3/6 bulan.
   - Mengganti CHECK Period IN (3,6) dengan kombinasi durasi yang sah.
   - Menambah fungsi validasi, tanggal berakhir, dan harga prorata.
   - Memperbarui prosedur yang membuat booking/check-in/tagihan/pembayaran.
   - Menambah kolom PeriodUnit pada view v_pending_verification.
   - Aturan DP: DP = MIN(harga 1 bulan, total sewa). Tagihan hasil konversi
     booking yang DP-nya menutup total langsung berstatus LUNAS.

   Script ini TIDAK menghapus data. Jalankan manual sekali pada database
   yang sudah memakai 01-13. Aman dijalankan ulang (idempotent).
   ============================================================== */
SET XACT_ABORT ON;
GO

IF COL_LENGTH(N'dbo.booking', N'PeriodUnit') IS NULL
    ALTER TABLE dbo.booking
        ADD PeriodUnit NVARCHAR(6) NOT NULL
            CONSTRAINT DF_booking_PeriodUnit DEFAULT N'BULAN';
GO

IF OBJECT_ID(N'dbo.CK_booking_Period', N'C') IS NOT NULL
    ALTER TABLE dbo.booking DROP CONSTRAINT CK_booking_Period;
GO

ALTER TABLE dbo.booking WITH CHECK
    ADD CONSTRAINT CK_booking_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    );
GO

IF COL_LENGTH(N'dbo.check_ins', N'PeriodUnit') IS NULL
    ALTER TABLE dbo.check_ins
        ADD PeriodUnit NVARCHAR(6) NOT NULL
            CONSTRAINT DF_check_ins_PeriodUnit DEFAULT N'BULAN';
GO

IF OBJECT_ID(N'dbo.CK_check_ins_Period', N'C') IS NOT NULL
    ALTER TABLE dbo.check_ins DROP CONSTRAINT CK_check_ins_Period;
GO

ALTER TABLE dbo.check_ins WITH CHECK
    ADD CONSTRAINT CK_check_ins_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    );
GO

IF COL_LENGTH(N'dbo.tagihan', N'PeriodUnit') IS NULL
    ALTER TABLE dbo.tagihan
        ADD PeriodUnit NVARCHAR(6) NOT NULL
            CONSTRAINT DF_tagihan_PeriodUnit DEFAULT N'BULAN';
GO

IF OBJECT_ID(N'dbo.CK_tagihan_Period', N'C') IS NOT NULL
    ALTER TABLE dbo.tagihan DROP CONSTRAINT CK_tagihan_Period;
GO

ALTER TABLE dbo.tagihan WITH CHECK
    ADD CONSTRAINT CK_tagihan_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    );
GO

IF COL_LENGTH(N'dbo.pembayaran', N'PeriodUnit') IS NULL
    ALTER TABLE dbo.pembayaran
        ADD PeriodUnit NVARCHAR(6) NOT NULL
            CONSTRAINT DF_pembayaran_PeriodUnit DEFAULT N'BULAN';
GO

IF OBJECT_ID(N'dbo.CK_pembayaran_Period', N'C') IS NOT NULL
    ALTER TABLE dbo.pembayaran DROP CONSTRAINT CK_pembayaran_Period;
GO

ALTER TABLE dbo.pembayaran WITH CHECK
    ADD CONSTRAINT CK_pembayaran_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    );
GO

/* ------------------------------------------------------------ */
-- 2a. Durasi sewa (revisi): HARI 1-6, MINGGU 1-3, BULAN 1/3/6.
-- Harga harian/mingguan = prorata harga bulanan (RentPrice / 30 per hari),
-- dibulatkan ke rupiah terdekat. Harga bulanan tetap RentPrice x bulan.
/* ------------------------------------------------------------ */

CREATE OR ALTER FUNCTION dbo.fn_is_valid_rent_period(
    @p_period INT,
    @p_period_unit NVARCHAR(6)
)
RETURNS BIT
AS
BEGIN
    RETURN CASE
        WHEN @p_period_unit = N'HARI'   AND @p_period BETWEEN 1 AND 6 THEN 1
        WHEN @p_period_unit = N'MINGGU' AND @p_period BETWEEN 1 AND 3 THEN 1
        WHEN @p_period_unit = N'BULAN'  AND @p_period IN (1, 3, 6)    THEN 1
        ELSE 0
    END;
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_calculate_rent_end_date(
    @p_start_date DATE,
    @p_period INT,
    @p_period_unit NVARCHAR(6)
)
RETURNS DATE
AS
BEGIN
    RETURN CASE @p_period_unit
        WHEN N'HARI'   THEN DATEADD(DAY, @p_period, @p_start_date)
        WHEN N'MINGGU' THEN DATEADD(DAY, 7 * @p_period, @p_start_date)
        WHEN N'BULAN'  THEN DATEADD(MONTH, @p_period, @p_start_date)
        ELSE NULL
    END;
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_calculate_rent_amount_by_unit(
    @p_rent_price BIGINT,
    @p_period INT,
    @p_period_unit NVARCHAR(6)
)
RETURNS BIGINT
AS
BEGIN
    RETURN CASE @p_period_unit
        WHEN N'BULAN'  THEN dbo.fn_calculate_rent_amount(@p_rent_price, @p_period)
        WHEN N'HARI'   THEN CAST(ROUND(@p_rent_price * CAST(@p_period AS DECIMAL(19, 4)) / 30, 0) AS BIGINT)
        WHEN N'MINGGU' THEN CAST(ROUND(@p_rent_price * CAST(7 * @p_period AS DECIMAL(19, 4)) / 30, 0) AS BIGINT)
        ELSE NULL
    END;
END;
GO

-- CREATE OR ALTER dipakai agar GRANT SELECT pada view tetap terjaga.
CREATE OR ALTER VIEW dbo.v_pending_verification AS
SELECT
    py.PaymentId,
    t.InvoiceId,
    p.ResidentId,
    p.FullName AS ResidentName,
    k.RoomNo,
    c.BranchId,
    c.Name AS BranchName,
    py.Amount,
    py.Method,
    py.SubmittedAt,
    py.ProofPath,
    py.Period,
    py.PeriodUnit,
    t.DueDate
FROM dbo.pembayaran py
JOIN dbo.tagihan t
    ON t.InvoiceId = py.InvoiceId
JOIN dbo.check_ins ci
    ON ci.CheckInId = t.CheckInId
JOIN dbo.penghuni p
    ON p.ResidentId = ci.ResidentId
JOIN dbo.kamar k
    ON k.RoomId = ci.RoomId
JOIN dbo.cabang c
    ON c.BranchId = k.BranchId
WHERE py.VerificationStatus = N'MENUNGGU';
GO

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
