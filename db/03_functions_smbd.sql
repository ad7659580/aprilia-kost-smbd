
-- =====================================================================
-- SISTEM INFORMASI APRILIA KOST
-- Database Functions Specification
-- Target DBMS: Microsoft SQL Server 2025
-- Timezone: Asia/Jakarta (UTC+7)
-- Target Database: aprilia_kost_smbd
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Function hanya boleh dipasang pada database aprilia_kost_smbd.', 1;
GO


/* ------------------------------------------------------------ */
-- 1. fn_booking_is_eligible
-- Validates whether a room can accept a booking.
/* ------------------------------------------------------------ */

CREATE OR ALTER FUNCTION dbo.fn_booking_is_eligible(
    @p_room_id UNIQUEIDENTIFIER,
    @p_gender NVARCHAR(12),
    @p_planned_checkin DATE
)
RETURNS NVARCHAR(30)
AS
BEGIN
    DECLARE @v_occupancy_status NVARCHAR(20);
    DECLARE @v_boarding_type NVARCHAR(20);
    DECLARE @v_active_booking INT = 0;
    DECLARE @v_continuation_status NVARCHAR(30);
    DECLARE @v_current_end_date DATE;
    DECLARE @v_has_current_resident BIT = 0;
    DECLARE @v_today DATE;

    -- Gunakan tanggal Jakarta.
    SET @v_today = CONVERT(
        DATE,
        SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time'
    );

    -- Validasi parameter.
    IF @p_room_id IS NULL
        RETURN N'ROOM_NOT_FOUND';

    IF @p_gender IS NULL
       OR @p_gender NOT IN (N'PUTRA', N'PUTRI')
        RETURN N'INVALID_GENDER';

    IF @p_planned_checkin IS NULL
        RETURN N'INVALID_PLANNED_CHECKIN';

    -- Ambil status kamar dan jenis kost.
    SELECT
        @v_occupancy_status = k.OccupancyStatus,
        @v_boarding_type = c.BoardingType
    FROM dbo.kamar k
    INNER JOIN dbo.cabang c
        ON k.BranchId = c.BranchId
    WHERE k.RoomId = @p_room_id;

    IF @v_occupancy_status IS NULL
        RETURN N'ROOM_NOT_FOUND';

    -- Validasi jenis kost dengan gender calon penghuni.
    IF @v_boarding_type IS NULL
        RETURN N'INVALID_BOARDING_TYPE';

    IF @v_boarding_type <> N'CAMPUR'
       AND @v_boarding_type <> @p_gender
        RETURN N'GENDER_MISMATCH';

    -- Tanggal check-in tidak boleh sebelum hari ini.
    IF @p_planned_checkin < @v_today
        RETURN N'INVALID_PLANNED_CHECKIN';

    -- Tolak jika masih ada booking aktif pada kamar tersebut.
    SELECT
        @v_active_booking = COUNT(*)
    FROM dbo.booking
    WHERE RoomId = @p_room_id
      AND Status = N'AKTIF';

    IF @v_active_booking > 0
        RETURN N'ACTIVE_BOOKING_CONFLICT';

    -- Jika kamar sedang terisi, periksa status kelanjutan sewa.
    IF @v_occupancy_status = N'TERISI'
    BEGIN
        SELECT TOP (1)
            @v_has_current_resident = 1,
            @v_continuation_status = ci.ContinuationStatus,
            @v_current_end_date = ci.EndDate
        FROM dbo.check_ins ci
        WHERE ci.RoomId = @p_room_id
          AND NOT EXISTS (
              SELECT 1
              FROM dbo.check_outs co
              WHERE co.CheckInId = ci.CheckInId
          )
        ORDER BY ci.StartDate DESC;

        -- Status kamar TERISI tetapi tidak ditemukan check-in aktif.
        IF @v_has_current_resident = 0
            RETURN N'ROOM_OCCUPIED';

        -- Penghuni belum memberikan keputusan kelanjutan.
        IF @v_continuation_status IS NULL
           OR @v_continuation_status = N'BELUM_MENJAWAB'
            RETURN N'CONTINUATION_UNKNOWN';

        -- Penghuni memutuskan melanjutkan sewa.
        IF @v_continuation_status = N'LANJUT'
            RETURN N'ROOM_OCCUPIED';

        -- Penghuni tidak melanjutkan.
        -- Check-in baru harus setelah akhir masa sewa saat ini.
        IF @v_continuation_status = N'TIDAK_LANJUT'
        BEGIN
            IF @v_current_end_date IS NULL
                RETURN N'CONTINUATION_UNKNOWN';

            IF @p_planned_checkin <= @v_current_end_date
                RETURN N'ROOM_OCCUPIED';
        END
        ELSE
            RETURN N'CONTINUATION_UNKNOWN';
    END
    ELSE IF @v_occupancy_status <> N'KOSONG'
    BEGIN
        -- Kamar PERAWATAN tidak dapat dibooking.
        RETURN N'ROOM_OCCUPIED';
    END;

    RETURN N'SUCCESS';
END;
GO

/* ------------------------------------------------------------ */
-- 2. fn_calculate_rent_amount
-- Calculates total rent based on monthly room price and period.
/* ------------------------------------------------------------ */

CREATE OR ALTER FUNCTION dbo.fn_calculate_rent_amount(
    @p_rent_price BIGINT,
    @p_period_months SMALLINT
)
RETURNS BIGINT
AS
BEGIN
    RETURN @p_rent_price * @p_period_months;
END;
GO

/* ------------------------------------------------------------ */
-- 3. fn_is_invoice_overdue
-- Checks whether an invoice has passed its due date.
/* ------------------------------------------------------------ */

CREATE OR ALTER FUNCTION dbo.fn_is_invoice_overdue(
    @p_due_date DATE,
    @p_invoice_status NVARCHAR(30),
    @p_as_of_date DATE
)
RETURNS BIT
AS
BEGIN
    IF @p_due_date IS NULL
       OR @p_invoice_status IS NULL
       OR @p_as_of_date IS NULL
        RETURN 0;

    IF @p_as_of_date > @p_due_date
       AND @p_invoice_status NOT IN (
           N'LUNAS',
           N'MENUNGGU_VERIFIKASI'
       )
        RETURN 1;

    RETURN 0;
END;
GO



-- =====================================================================
-- END OF FUNCTIONS
-- Total functions: 3
-- =====================================================================

PRINT '03_functions_smbd.sql berhasil dipasang pada database aprilia_kost_smbd.';
GO