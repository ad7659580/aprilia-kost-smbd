-- =====================================================================
-- SISTEM INFORMASI APRILIA KOST
-- Database Views Specification
-- Target DBMS: Microsoft SQL Server 2025
-- Target Database: aprilia_kost_smbd
-- Total Views: 6
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    THROW 51099,
        'Views hanya boleh dipasang pada database aprilia_kost_smbd.',
        1;
END;
GO

IF OBJECT_ID(N'dbo.cabang', N'U') IS NULL
   OR OBJECT_ID(N'dbo.kamar', N'U') IS NULL
   OR OBJECT_ID(N'dbo.penghuni', N'U') IS NULL
   OR OBJECT_ID(N'dbo.booking', N'U') IS NULL
   OR OBJECT_ID(N'dbo.check_ins', N'U') IS NULL
   OR OBJECT_ID(N'dbo.check_outs', N'U') IS NULL
   OR OBJECT_ID(N'dbo.tagihan', N'U') IS NULL
   OR OBJECT_ID(N'dbo.pembayaran', N'U') IS NULL
   OR OBJECT_ID(N'dbo.pengeluaran', N'U') IS NULL
   OR OBJECT_ID(N'dbo.pengaturan_sistem', N'U') IS NULL
   OR OBJECT_ID(N'dbo.fasilitas_kamar', N'U') IS NULL
   OR OBJECT_ID(N'dbo.foto_kamar', N'U') IS NULL
BEGIN
    THROW 51098,
        'Schema database belum lengkap. Jalankan 01_schema_smbd.sql terlebih dahulu.',
        1;
END;
GO

-- Function prerequisite for arrears views.
IF OBJECT_ID(N'dbo.fn_is_invoice_overdue', N'FN') IS NULL
BEGIN
    THROW 51097,
        'Function fn_is_invoice_overdue belum tersedia. Jalankan 03_functions_smbd.sql terlebih dahulu.',
        1;
END;
GO

/* ------------------------------------------------------------ */
-- 1. v_room_status
-- Shows physical room status and whether an active booking exists.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_room_status', N'V') IS NOT NULL
    DROP VIEW dbo.v_room_status;
GO

CREATE VIEW dbo.v_room_status AS
SELECT
    c.BranchId,
    c.Name AS BranchName,
    k.RoomId,
    k.RoomNo,
    k.RoomType,
    k.Area,
    k.OccupancyStatus,
    CASE
        WHEN EXISTS (
            SELECT 1
            FROM dbo.booking b
            WHERE b.RoomId = k.RoomId
              AND b.Status = N'AKTIF'
              AND b.PlannedCheckin >=
                  CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
        )
        THEN 1
        ELSE 0
    END AS ActiveBookingMarker,
    k.RentPrice
FROM dbo.kamar k
JOIN dbo.cabang c
    ON c.BranchId = k.BranchId;
GO


/* ------------------------------------------------------------ */
-- 2. v_arrears
-- Outstanding invoices past due date.
-- Invoices awaiting payment verification are excluded.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_arrears', N'V') IS NOT NULL
    DROP VIEW dbo.v_arrears;
GO

CREATE VIEW dbo.v_arrears AS
SELECT
    t.InvoiceId,
    p.ResidentId,
    p.FullName AS ResidentName,
    p.WhatsApp AS ResidentWhatsApp,
    k.RoomNo,
    c.BranchId,
    c.Name AS BranchName,
    (t.TotalAmount - t.DPApplied) AS AmountDue,
    t.DueDate,
    DATEDIFF(
        DAY,
        t.DueDate,
        CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
    ) AS OverdueDays,
    t.Status AS InvoiceStatus
FROM dbo.tagihan t
JOIN dbo.check_ins ci
    ON ci.CheckInId = t.CheckInId
JOIN dbo.penghuni p
    ON p.ResidentId = ci.ResidentId
JOIN dbo.kamar k
    ON k.RoomId = ci.RoomId
JOIN dbo.cabang c
    ON c.BranchId = k.BranchId
WHERE dbo.fn_is_invoice_overdue(
    t.DueDate,
    t.Status,
    CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
) = 1;
GO


/* ------------------------------------------------------------ */
-- 3. v_pending_verification
-- Payments awaiting owner verification.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_pending_verification', N'V') IS NOT NULL
    DROP VIEW dbo.v_pending_verification;
GO

CREATE VIEW dbo.v_pending_verification AS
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


/* ------------------------------------------------------------ */
-- 4. v_finance_by_branch
-- Cumulative and monthly financial summary per branch.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_finance_by_branch', N'V') IS NOT NULL
    DROP VIEW dbo.v_finance_by_branch;
GO

CREATE VIEW dbo.v_finance_by_branch AS
WITH
MonthBounds AS (
    SELECT
        CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
            AS CurrentJakartaDate,

        DATEADD(
            DAY,
            1 - DAY(CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)),
            CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
        ) AS MonthStart,

        DATEADD(
            MONTH,
            1,
            DATEADD(
                DAY,
                1 - DAY(CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)),
                CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
            )
        ) AS MonthEnd
),

-- Verified rent payments, cumulative
RentCumulative AS (
    SELECT
        k.BranchId,
        SUM(py.Amount) AS PaidRentCum
    FROM dbo.pembayaran py
    JOIN dbo.tagihan t
        ON t.InvoiceId = py.InvoiceId
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    WHERE py.VerificationStatus = N'TERVERIFIKASI'
    GROUP BY k.BranchId
),

-- Verified rent payments in current month, based on VerifiedAt
RentMonthly AS (
    SELECT
        k.BranchId,
        SUM(py.Amount) AS PaidRentMonth
    FROM dbo.pembayaran py
    JOIN dbo.tagihan t
        ON t.InvoiceId = py.InvoiceId
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    CROSS JOIN MonthBounds mb
    WHERE py.VerificationStatus = N'TERVERIFIKASI'
      AND py.VerifiedAt >= mb.MonthStart
      AND py.VerifiedAt < mb.MonthEnd
    GROUP BY k.BranchId
),

-- DP applied to invoices, cumulative
DPAppCumulative AS (
    SELECT
        k.BranchId,
        SUM(t.DPApplied) AS DPAppliedCum
    FROM dbo.tagihan t
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    WHERE t.DPApplied > 0
    GROUP BY k.BranchId
),

-- DP applied in current month, using check-in StartDate
DPAppMonthly AS (
    SELECT
        k.BranchId,
        SUM(t.DPApplied) AS DPAppliedMonth
    FROM dbo.tagihan t
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    CROSS JOIN MonthBounds mb
    WHERE t.DPApplied > 0
      AND ci.StartDate >= mb.MonthStart
      AND ci.StartDate < mb.MonthEnd
    GROUP BY k.BranchId
),

-- DP received, regardless of its later classification status
DPReceivedCumulative AS (
    SELECT
        k.BranchId,
        SUM(b.DPAmount) AS DPReceivedCum
    FROM dbo.booking b
    JOIN dbo.kamar k
        ON k.RoomId = b.RoomId
    WHERE b.DPStatus IN (
        N'DIBAYAR',
        N'DIPERHITUNGKAN',
        N'HANGUS'
    )
      AND b.DPDate IS NOT NULL
      AND b.DPAmount > 0
    GROUP BY k.BranchId
),

-- DP received in current month, based on DPDate
DPReceivedMonthly AS (
    SELECT
        k.BranchId,
        SUM(b.DPAmount) AS DPReceivedMonth
    FROM dbo.booking b
    JOIN dbo.kamar k
        ON k.RoomId = b.RoomId
    CROSS JOIN MonthBounds mb
    WHERE b.DPStatus IN (
        N'DIBAYAR',
        N'DIPERHITUNGKAN',
        N'HANGUS'
    )
      AND b.DPDate >= mb.MonthStart
      AND b.DPDate < mb.MonthEnd
      AND b.DPAmount > 0
    GROUP BY k.BranchId
),

-- Forfeited DP, cumulative
DPForfeitCumulative AS (
    SELECT
        k.BranchId,
        SUM(b.DPAmount) AS DPForfeitedCum
    FROM dbo.booking b
    JOIN dbo.kamar k
        ON k.RoomId = b.RoomId
    WHERE b.DPStatus = N'HANGUS'
    GROUP BY k.BranchId
),

-- Forfeited DP in current month, based on CancelledAt
DPForfeitMonthly AS (
    SELECT
        k.BranchId,
        SUM(b.DPAmount) AS DPForfeitedMonth
    FROM dbo.booking b
    JOIN dbo.kamar k
        ON k.RoomId = b.RoomId
    CROSS JOIN MonthBounds mb
    WHERE b.DPStatus = N'HANGUS'
      AND b.CancelledAt >= mb.MonthStart
      AND b.CancelledAt < mb.MonthEnd
    GROUP BY k.BranchId
),

-- All overdue unpaid invoices, cumulative
-- Excludes invoices awaiting payment verification
ArrearsCumulative AS (
    SELECT
        k.BranchId,
        SUM(t.TotalAmount - t.DPApplied) AS ArrearsCum
    FROM dbo.tagihan t
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    WHERE dbo.fn_is_invoice_overdue(
        t.DueDate,
        t.Status,
        CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
    ) = 1
    GROUP BY k.BranchId
),

-- Invoices that became overdue during current month
-- Excludes invoices awaiting payment verification
ArrearsMonthly AS (
    SELECT
        k.BranchId,
        SUM(t.TotalAmount - t.DPApplied) AS ArrearsMonth
    FROM dbo.tagihan t
    JOIN dbo.check_ins ci
        ON ci.CheckInId = t.CheckInId
    JOIN dbo.kamar k
        ON k.RoomId = ci.RoomId
    CROSS JOIN MonthBounds mb
    WHERE dbo.fn_is_invoice_overdue(
        t.DueDate,
        t.Status,
        mb.CurrentJakartaDate
    ) = 1
      AND t.DueDate >= mb.MonthStart
      AND t.DueDate < mb.CurrentJakartaDate
    GROUP BY k.BranchId
),

-- Expenses, cumulative
ExpenseCumulative AS (
    SELECT
        BranchId,
        SUM(Amount) AS ExpensesCum
    FROM dbo.pengeluaran
    GROUP BY BranchId
),

-- Expenses in current month
ExpenseMonthly AS (
    SELECT
        p.BranchId,
        SUM(p.Amount) AS ExpensesMonth
    FROM dbo.pengeluaran p
    CROSS JOIN MonthBounds mb
    WHERE p.ExpenseDate >= mb.MonthStart
      AND p.ExpenseDate < mb.MonthEnd
    GROUP BY p.BranchId
)

SELECT
    c.BranchId,
    c.Name AS BranchName,

    COALESCE(RentCumulative.PaidRentCum, 0) AS PaidRent,
    COALESCE(DPAppCumulative.DPAppliedCum, 0) AS DPApplied,
    COALESCE(DPForfeitCumulative.DPForfeitedCum, 0) AS DPForfeited,
    COALESCE(ArrearsCumulative.ArrearsCum, 0) AS Arrears,
    COALESCE(ExpenseCumulative.ExpensesCum, 0) AS Expenses,

    COALESCE(RentMonthly.PaidRentMonth, 0) AS PaidRentMonth,
    COALESCE(DPAppMonthly.DPAppliedMonth, 0) AS DPAppliedMonth,
    COALESCE(DPForfeitMonthly.DPForfeitedMonth, 0) AS DPForfeitedMonth,
    COALESCE(ArrearsMonthly.ArrearsMonth, 0) AS ArrearsMonth,
    COALESCE(ExpenseMonthly.ExpensesMonth, 0) AS ExpensesMonth,

    COALESCE(DPReceivedCumulative.DPReceivedCum, 0) AS DPReceivedCum,
    COALESCE(DPReceivedMonthly.DPReceivedMonth, 0) AS DPReceivedMonth,

    mb.MonthStart,
    mb.MonthEnd

FROM dbo.cabang c
CROSS JOIN MonthBounds mb

LEFT JOIN RentCumulative
    ON RentCumulative.BranchId = c.BranchId
LEFT JOIN RentMonthly
    ON RentMonthly.BranchId = c.BranchId
LEFT JOIN DPAppCumulative
    ON DPAppCumulative.BranchId = c.BranchId
LEFT JOIN DPAppMonthly
    ON DPAppMonthly.BranchId = c.BranchId
LEFT JOIN DPReceivedCumulative
    ON DPReceivedCumulative.BranchId = c.BranchId
LEFT JOIN DPReceivedMonthly
    ON DPReceivedMonthly.BranchId = c.BranchId
LEFT JOIN DPForfeitCumulative
    ON DPForfeitCumulative.BranchId = c.BranchId
LEFT JOIN DPForfeitMonthly
    ON DPForfeitMonthly.BranchId = c.BranchId
LEFT JOIN ArrearsCumulative
    ON ArrearsCumulative.BranchId = c.BranchId
LEFT JOIN ArrearsMonthly
    ON ArrearsMonthly.BranchId = c.BranchId
LEFT JOIN ExpenseCumulative
    ON ExpenseCumulative.BranchId = c.BranchId
LEFT JOIN ExpenseMonthly
    ON ExpenseMonthly.BranchId = c.BranchId;
GO


/* ------------------------------------------------------------ */
-- 5. v_continuation_due
-- Residents with pending continuation decisions.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_continuation_due', N'V') IS NOT NULL
    DROP VIEW dbo.v_continuation_due;
GO

CREATE OR ALTER VIEW dbo.v_continuation_due AS
SELECT
    p.ResidentId,
    p.FullName AS ResidentName,
    p.WhatsApp AS ResidentWhatsApp,
    k.RoomNo,
    c.BranchId,
    c.Name AS BranchName,
    ci.CheckInId,
    ci.EndDate,
    ci.ContinuationStatus,

    COALESCE(ps.ConfirmationDays, 1) AS ConfirmationDays,
    COALESCE(ps.ReminderDays, 14) AS ReminderDays,

    CASE
        WHEN CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
             >= DATEADD(DAY, -COALESCE(ps.ReminderDays, 14), ci.EndDate)
         AND ci.ContinuationStatus = N'BELUM_MENJAWAB'
        THEN 1 ELSE 0
    END AS ReminderDue,

    CASE
        WHEN CAST(DATEADD(HOUR, 7, GETUTCDATE()) AS DATE)
             >= DATEADD(DAY, -COALESCE(ps.ConfirmationDays, 1), ci.EndDate)
         AND ci.ContinuationStatus = N'BELUM_MENJAWAB'
        THEN 1 ELSE 0
    END AS DecisionOverdue

FROM dbo.check_ins ci
JOIN dbo.penghuni p
    ON p.ResidentId = ci.ResidentId
JOIN dbo.kamar k
    ON k.RoomId = ci.RoomId
JOIN dbo.cabang c
    ON c.BranchId = k.BranchId
LEFT JOIN dbo.pengaturan_sistem ps
    ON ps.BranchId = c.BranchId

WHERE p.Active = 1
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.check_outs co
      WHERE co.CheckInId = ci.CheckInId
  );
GO

/* ------------------------------------------------------------ */
-- 6. v_public_room_catalog
-- Kamar yang boleh tampil ke calon penghuni (tanpa data penghuni).
-- TERSEDIA      : kamar KOSONG tanpa booking aktif.
-- SEGERA_KOSONG : kamar TERISI dengan penghuni TIDAK_LANJUT, tanpa booking aktif.
/* ------------------------------------------------------------ */

IF OBJECT_ID(N'dbo.v_public_room_catalog', N'V') IS NOT NULL
    DROP VIEW dbo.v_public_room_catalog;
GO

CREATE VIEW dbo.v_public_room_catalog AS
SELECT
    k.RoomId,
    c.BranchId,
    c.Name AS BranchName,
    c.Address AS BranchAddress,
    c.BoardingType,
    k.RoomNo,
    k.RoomType,
    k.Area,
    k.RentPrice,
    CASE
        WHEN k.OccupancyStatus = N'KOSONG' THEN N'TERSEDIA'
        ELSE N'SEGERA_KOSONG'
    END AS AvailabilityStatus,
    CASE
        WHEN k.OccupancyStatus = N'TERISI' THEN cur.EndDate
        ELSE NULL
    END AS AvailableFrom,
    cover.PhotoId AS CoverPhotoId,
    (
        SELECT STRING_AGG(
                   CONCAT(f.FacilityType, N' x', f.Quantity),
                   N', ')
        FROM dbo.fasilitas_kamar AS f
        WHERE f.RoomId = k.RoomId
    ) AS FacilitySummary,
    ps.OwnerWhatsApp
FROM dbo.kamar AS k
INNER JOIN dbo.cabang AS c
    ON c.BranchId = k.BranchId
LEFT JOIN dbo.pengaturan_sistem AS ps
    ON ps.BranchId = c.BranchId
OUTER APPLY
(
    SELECT TOP (1)
        ci.EndDate,
        ci.ContinuationStatus
    FROM dbo.check_ins AS ci
    WHERE ci.RoomId = k.RoomId
      AND NOT EXISTS
      (
          SELECT 1
          FROM dbo.check_outs AS co
          WHERE co.CheckInId = ci.CheckInId
      )
    ORDER BY ci.StartDate DESC
) AS cur
OUTER APPLY
(
    SELECT TOP (1) fk.PhotoId
    FROM dbo.foto_kamar AS fk
    WHERE fk.RoomId = k.RoomId
    ORDER BY fk.IsCover DESC, fk.SortOrder ASC
) AS cover
WHERE NOT EXISTS
      (
          SELECT 1
          FROM dbo.booking AS b
          WHERE b.RoomId = k.RoomId
            AND b.Status = N'AKTIF'
      )
  AND (
        k.OccupancyStatus = N'KOSONG'
        OR (k.OccupancyStatus = N'TERISI'
            AND cur.ContinuationStatus = N'TIDAK_LANJUT')
      );
GO


-- =====================================================================
-- END OF VIEWS
-- Total views: 6
-- =====================================================================

PRINT '02_views_smbd.sql berhasil dipasang pada database aprilia_kost_smbd.';
GO