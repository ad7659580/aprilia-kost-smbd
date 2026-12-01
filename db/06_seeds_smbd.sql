-- =====================================================================
-- APRILIA KOST - SEED DATA (SMBD)
-- Target DBMS: Microsoft SQL Server 2025
-- Target Database: aprilia_kost_smbd
-- DEV / TEST ONLY
-- Idempotent untuk fixed sample dataset + akun SUPER_ADMIN
--
-- PENTING:
--   PasswordHash Super Admin default: "SuperAdmin@123"
--   PasswordHash Owner default: lihat backend/src/core/security/password.ts
--   Saat seed dijalankan ulang, PasswordHash & PinEncrypted akun yang
--   sudah ada TIDAK ditimpa.
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Seed hanya boleh dijalankan pada database aprilia_kost_smbd.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- =====================================================================
-- PREFLIGHT SCHEMA
-- =====================================================================
IF OBJECT_ID(N'dbo.aktor_sistem', N'U') IS NULL
    THROW 51000, 'Table dbo.aktor_sistem tidak ditemukan. Jalankan 01_schema_smbd.sql terlebih dahulu.', 1;

IF OBJECT_ID(N'dbo.akun_super_admin', N'U') IS NULL
    THROW 51000, 'Table dbo.akun_super_admin tidak ditemukan.', 1;

IF OBJECT_ID(N'dbo.receipt_seq', N'U') IS NULL
    THROW 51000, 'Table dbo.receipt_seq tidak ditemukan.', 1;

IF COL_LENGTH(N'dbo.receipt_seq', N'BranchId') IS NULL
   OR COL_LENGTH(N'dbo.receipt_seq', N'YearMonth') IS NULL
   OR COL_LENGTH(N'dbo.receipt_seq', N'LastNumber') IS NULL
    THROW 51001, 'Struktur dbo.receipt_seq tidak sesuai schema final.', 1;

IF OBJECT_ID(N'dbo.check_ins', N'U') IS NULL
    THROW 51002, 'Table dbo.check_ins tidak ditemukan.', 1;
GO

-- =====================================================================
-- 1. SEED DATA
-- =====================================================================

DECLARE @super_admin_id UNIQUEIDENTIFIER =
    '00000000-0000-4000-8000-000000000001';

DECLARE @owner_id UNIQUEIDENTIFIER =
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

DECLARE @branch_kost1 UNIQUEIDENTIFIER =
    '11111111-1111-4111-8111-000000000001';
DECLARE @branch_kost2 UNIQUEIDENTIFIER =
    '11111111-1111-4111-8111-000000000002';
DECLARE @branch_kost3 UNIQUEIDENTIFIER =
    '11111111-1111-4111-8111-000000000003';

DECLARE @res_afni UNIQUEIDENTIFIER =
    'c2000008-0000-0000-0000-000000000001';
DECLARE @cki_afni UNIQUEIDENTIFIER =
    'd2000008-0000-0000-0000-000000000001';
DECLARE @inv_afni UNIQUEIDENTIFIER =
    'e2000008-0000-0000-0000-000000000001';
DECLARE @pay_afni UNIQUEIDENTIFIER =
    'f2000008-0000-0000-0000-000000000001';

DECLARE @res_fera UNIQUEIDENTIFIER =
    'c1000005-0000-0000-0000-000000000099';
DECLARE @cki_fera UNIQUEIDENTIFIER =
    'd1000005-0000-0000-0000-000000000099';
DECLARE @cko_fera UNIQUEIDENTIFIER =
    'e1000005-0000-0000-0000-000000000099';

DECLARE @res_aisah UNIQUEIDENTIFIER =
    'c1000005-0000-0000-0000-000000000001';
DECLARE @cki_aisah UNIQUEIDENTIFIER =
    'd1000005-0000-0000-0000-000000000001';
DECLARE @inv_aisah UNIQUEIDENTIFIER =
    'e1000005-0000-0000-0000-000000000001';
DECLARE @pay_aisah UNIQUEIDENTIFIER =
    'f1000005-0000-0000-0000-000000000001';

DECLARE @bkg_yuli UNIQUEIDENTIFIER =
    '92000007-0000-0000-0000-000000000001';
DECLARE @res_yuli UNIQUEIDENTIFIER =
    'c2000007-0000-0000-0000-000000000001';
DECLARE @cki_yuli UNIQUEIDENTIFIER =
    'd2000007-0000-0000-0000-000000000001';
DECLARE @inv_yuli UNIQUEIDENTIFIER =
    'e2000007-0000-0000-0000-000000000001';
DECLARE @pay_yuli UNIQUEIDENTIFIER =
    'f2000007-0000-0000-0000-000000000001';

BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_set_session_context
        @key = N'app_actor_type', @value = N'SYSTEM';
    EXEC sys.sp_set_session_context
        @key = N'app_actor_id', @value = NULL;

    -- -------------------------------------------------------------
    -- 0. AKUN SUPER ADMIN (Terintegrasi, Idempotent, Max 1 via UX_aktor_sistem_OneSuperAdmin)
    -- -------------------------------------------------------------
    IF NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN'
    )
    BEGIN
        INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
        VALUES (@super_admin_id, N'SUPER_ADMIN');
    END
    ELSE
    BEGIN
        SELECT TOP (1) @super_admin_id = ActorId
        FROM dbo.aktor_sistem
        WHERE ActorType = N'SUPER_ADMIN';
    END;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.akun_super_admin WHERE SuperAdminId = @super_admin_id
    )
    BEGIN
        -- Password default: SuperAdmin@123
        -- PasswordHash tidak akan ditimpa saat seed dijalankan ulang.
        INSERT INTO dbo.akun_super_admin
            (SuperAdminId, Username, PasswordHash, FullName, LockOutFields, Active)
        VALUES (
            @super_admin_id,
            N'super_admin',
            N'$2b$12$SYkWPzeoRi5/XOGsL6zKl.ctvcNh6Q7HUzU62y69sDxO96kCaMDYW',
            N'Super Administrator',
            NULL,
            1
        );
    END
    ELSE
    BEGIN
        -- Pertahankan PasswordHash dan LockOutFields yang sudah ada
        UPDATE dbo.akun_super_admin
        SET FullName = N'Super Administrator',
            Active = 1
        WHERE SuperAdminId = @super_admin_id;
    END;

    -- -------------------------------------------------------------
    -- 1. AKUN PEMILIK (OWNER)
    -- -------------------------------------------------------------
    IF NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'OWNER'
    )
    BEGIN
        INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
        VALUES (@owner_id, N'OWNER');
    END
    ELSE
    BEGIN
        SELECT TOP (1) @owner_id = ActorId
        FROM dbo.aktor_sistem
        WHERE ActorType = N'OWNER';
    END;

    IF EXISTS (
        SELECT 1 FROM dbo.akun_pemilik
        WHERE OwnerId = @owner_id
    )
    BEGIN
        -- Pertahankan PasswordHash lama saat seed dijalankan ulang
        UPDATE dbo.akun_pemilik
        SET Username = N'owner_aprilia',
            FullName = N'Hj. Aprilia Dian Kristiani',
            LockOutFields = N'{"failed_count":0,"locked_until":null}',
            Active = 1
        WHERE OwnerId = @owner_id;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.akun_pemilik
            (OwnerId, Username, PasswordHash, FullName,
             LockOutFields, Active)
        VALUES
            (@owner_id, N'owner_aprilia',
             N'$2b$12$wK9gQz0k0k1H4Mv2Zz7Uke9a4b3c2d1e0f9g8h7i6j5k4l3m2n1o0',
             N'Hj. Aprilia Dian Kristiani',
             N'{"failed_count":0,"locked_until":null}', 1);
    END;

    -- Gunakan identitas pemilik yang valid untuk trigger riwayat harga & operasional.
    EXEC sys.sp_set_session_context
        @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context
        @key = N'app_actor_id', @value = @owner_id;

    -- -------------------------------------------------------------
    -- 2. CABANG
    -- -------------------------------------------------------------
    DECLARE @Branches TABLE (
        BranchId UNIQUEIDENTIFIER PRIMARY KEY,
        BranchCode NVARCHAR(20) NOT NULL,
        Name NVARCHAR(100) NOT NULL,
        Address NVARCHAR(MAX) NOT NULL,
        BoardingType NVARCHAR(10) NOT NULL
    );

    INSERT INTO @Branches
        (BranchId, BranchCode, Name, Address, BoardingType)
    VALUES
    (@branch_kost1, N'CB0001', N'Aprilia Kost 1',
     N'Jl. Tentara Genie Pelajar, Dumpoh, Kel. Potrobangsan, Magelang Utara', N'PUTRI'),
    (@branch_kost2, N'CB0002', N'Aprilia Kost 2',
     N'Sanden, RT 8 RW 4, Kramat Selatan, Magelang Utara', N'PUTRI'),
    (@branch_kost3, N'CB0003', N'Aprilia Kost 3',
     N'Cemara Asri, RT 2 RW 4, Kedungsari, Magelang Utara', N'PUTRI');

    UPDATE c
    SET c.BranchCode = s.BranchCode,
        c.Name = s.Name,
        c.Address = s.Address,
        c.BoardingType = s.BoardingType
    FROM dbo.cabang AS c
    INNER JOIN @Branches AS s
        ON s.BranchId = c.BranchId;

    INSERT INTO dbo.cabang
        (BranchId, BranchCode, Name, Address, BoardingType)
    SELECT s.BranchId, s.BranchCode, s.Name, s.Address, s.BoardingType
    FROM @Branches AS s
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.cabang AS c
        WHERE c.BranchId = s.BranchId
    );

    -- -------------------------------------------------------------
    -- 3. PENGATURAN SISTEM
    -- -------------------------------------------------------------
    DECLARE @Settings TABLE (
        SettingId UNIQUEIDENTIFIER NOT NULL,
        BranchId UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        ConfirmationDays INT NOT NULL,
        CancellationDays INT NOT NULL,
        ReminderDays INT NOT NULL,
        BankAccount NVARCHAR(50) NOT NULL
    );

    INSERT INTO @Settings
        (SettingId, BranchId, ConfirmationDays,
         CancellationDays, ReminderDays, BankAccount)
    VALUES
    ('a1111111-0000-0000-0000-000000000001',
     @branch_kost1, 1, 7, 14, N'BELUM DIKONFIGURASI'),
    ('a2222222-0000-0000-0000-000000000002',
     @branch_kost2, 1, 7, 14, N'BELUM DIKONFIGURASI'),
    ('a3333333-0000-0000-0000-000000000003',
     @branch_kost3, 1, 7, 14, N'BELUM DIKONFIGURASI');

    UPDATE ps
    SET ps.ConfirmationDays = s.ConfirmationDays,
        ps.CancellationDays = s.CancellationDays,
        ps.ReminderDays = s.ReminderDays,
        ps.BankAccount = s.BankAccount
    FROM dbo.pengaturan_sistem AS ps
    INNER JOIN @Settings AS s
        ON s.BranchId = ps.BranchId;

    INSERT INTO dbo.pengaturan_sistem
        (SettingId, BranchId, ConfirmationDays,
         CancellationDays, ReminderDays, BankAccount)
    SELECT s.SettingId, s.BranchId, s.ConfirmationDays,
           s.CancellationDays, s.ReminderDays, s.BankAccount
    FROM @Settings AS s
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.pengaturan_sistem AS ps
        WHERE ps.BranchId = s.BranchId
    );

    -- -------------------------------------------------------------
    -- 4. 45 KAMAR
    -- -------------------------------------------------------------
    DECLARE @Rooms TABLE (
        RoomId UNIQUEIDENTIFIER PRIMARY KEY,
        BranchId UNIQUEIDENTIFIER NOT NULL,
        RoomNo NVARCHAR(20) NOT NULL,
        RentPrice BIGINT NOT NULL,
        RoomType NVARCHAR(50) NOT NULL,
        Area DECIMAL(8,2) NOT NULL,
        OccupancyStatus NVARCHAR(10) NOT NULL
    );

    INSERT INTO @Rooms
        (RoomId, BranchId, RoomNo, RentPrice,
         RoomType, Area, OccupancyStatus)
    VALUES
    -- KOST 1
    ('b1000001-0000-0000-0000-000000000001', @branch_kost1, N'B1', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000002-0000-0000-0000-000000000002', @branch_kost1, N'B2', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000003-0000-0000-0000-000000000003', @branch_kost1, N'T1', 375000, N'Standard', 5.06, N'KOSONG'),
    ('b1000004-0000-0000-0000-000000000004', @branch_kost1, N'T2', 400000, N'Standard', 5.04, N'KOSONG'),
    ('b1000005-0000-0000-0000-000000000005', @branch_kost1, N'T3', 425000, N'Standard', 5.06, N'KOSONG'),
    ('b1000006-0000-0000-0000-000000000006', @branch_kost1, N'T4', 425000, N'Standard', 6.19, N'KOSONG'),
    ('b1000007-0000-0000-0000-000000000007', @branch_kost1, N'T5', 425000, N'Standard', 6.19, N'KOSONG'),
    ('b1000008-0000-0000-0000-000000000008', @branch_kost1, N'T6', 400000, N'Standard', 5.06, N'KOSONG'),
    ('b1000009-0000-0000-0000-000000000009', @branch_kost1, N'T7', 425000, N'Standard', 5.06, N'KOSONG'),
    ('b1000010-0000-0000-0000-000000000010', @branch_kost1, N'T8', 425000, N'Standard', 5.06, N'KOSONG'),
    ('b1000011-0000-0000-0000-000000000011', @branch_kost1, N'T9', 425000, N'Standard', 5.06, N'KOSONG'),
    ('b1000012-0000-0000-0000-000000000012', @branch_kost1, N'T10', 400000, N'Standard', 5.06, N'KOSONG'),
    ('b1000013-0000-0000-0000-000000000013', @branch_kost1, N'T11', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000014-0000-0000-0000-000000000014', @branch_kost1, N'T12', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000015-0000-0000-0000-000000000015', @branch_kost1, N'T14', 425000, N'Standard', 5.06, N'KOSONG'),
    ('b1000016-0000-0000-0000-000000000016', @branch_kost1, N'A1', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000017-0000-0000-0000-000000000017', @branch_kost1, N'A2', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000018-0000-0000-0000-000000000018', @branch_kost1, N'A3', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000019-0000-0000-0000-000000000019', @branch_kost1, N'A4', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000020-0000-0000-0000-000000000020', @branch_kost1, N'A5', 450000, N'Standard', 6.19, N'KOSONG'),
    ('b1000021-0000-0000-0000-000000000021', @branch_kost1, N'A6', 450000, N'Standard', 6.19, N'KOSONG'),

    -- KOST 2
    ('b2000001-0000-0000-0000-000000000001', @branch_kost2, N'B1', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000002-0000-0000-0000-000000000002', @branch_kost2, N'B2', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000003-0000-0000-0000-000000000003', @branch_kost2, N'B3', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000004-0000-0000-0000-000000000004', @branch_kost2, N'B4', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000005-0000-0000-0000-000000000005', @branch_kost2, N'B5', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000006-0000-0000-0000-000000000006', @branch_kost2, N'A1', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000007-0000-0000-0000-000000000007', @branch_kost2, N'A2', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000008-0000-0000-0000-000000000008', @branch_kost2, N'A3', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000009-0000-0000-0000-000000000009', @branch_kost2, N'A4', 425000, N'Standard', 6.88, N'KOSONG'),
    ('b2000010-0000-0000-0000-000000000010', @branch_kost2, N'A5', 450000, N'Standard', 6.88, N'KOSONG'),
    ('b2000011-0000-0000-0000-000000000011', @branch_kost2, N'A6', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000012-0000-0000-0000-000000000012', @branch_kost2, N'A7', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b2000013-0000-0000-0000-000000000013', @branch_kost2, N'A8', 425000, N'Standard', 6.25, N'KOSONG'),

    -- KOST 3
    ('b3000001-0000-0000-0000-000000000001', @branch_kost3, N'B1', 650000, N'Lux', 21.00, N'KOSONG'),
    ('b3000002-0000-0000-0000-000000000002', @branch_kost3, N'B2', 650000, N'Lux', 21.00, N'KOSONG'),
    ('b3000003-0000-0000-0000-000000000003', @branch_kost3, N'A1', 450000, N'Standard', 6.25, N'KOSONG'),
    ('b3000004-0000-0000-0000-000000000004', @branch_kost3, N'A2', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b3000005-0000-0000-0000-000000000005', @branch_kost3, N'A3', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b3000006-0000-0000-0000-000000000006', @branch_kost3, N'A4', 425000, N'Standard', 6.25, N'KOSONG'),
    ('b3000007-0000-0000-0000-000000000007', @branch_kost3, N'A5', 450000, N'Standard', 6.25, N'KOSONG'),
    ('b3000008-0000-0000-0000-000000000008', @branch_kost3, N'A6', 450000, N'Standard', 6.25, N'KOSONG'),
    ('b3000009-0000-0000-0000-000000000009', @branch_kost3, N'A7', 450000, N'Standard', 6.25, N'KOSONG'),
    ('b3000010-0000-0000-0000-000000000010', @branch_kost3, N'A8', 450000, N'Standard', 6.25, N'KOSONG'),
    ('b3000011-0000-0000-0000-000000000011', @branch_kost3, N'A9', 450000, N'Standard', 6.25, N'KOSONG');

    UPDATE @Rooms
    SET OccupancyStatus = N'TERISI'
    WHERE RoomId IN (
        'b2000008-0000-0000-0000-000000000008',
        'b1000005-0000-0000-0000-000000000005',
        'b2000007-0000-0000-0000-000000000007'
    );

    UPDATE k
    SET k.BranchId = s.BranchId,
        k.RoomNo = s.RoomNo,
        k.RentPrice = s.RentPrice,
        k.RoomType = s.RoomType,
        k.Area = s.Area,
        k.OccupancyStatus = s.OccupancyStatus
    FROM dbo.kamar AS k
    INNER JOIN @Rooms AS s ON s.RoomId = k.RoomId;

    INSERT INTO dbo.kamar
        (RoomId, BranchId, RoomNo, RentPrice, RoomType, Area, OccupancyStatus)
    SELECT s.RoomId, s.BranchId, s.RoomNo, s.RentPrice,
           s.RoomType, s.Area, s.OccupancyStatus
    FROM @Rooms AS s
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.kamar AS k WHERE k.RoomId = s.RoomId
    );

    -- -------------------------------------------------------------
    -- 5. FASILITAS KAMAR
    -- -------------------------------------------------------------
    INSERT INTO dbo.fasilitas_kamar
        (FacilityId, RoomId, FacilityType, Quantity, [Condition])
    SELECT NEWID(), k.RoomId, f.FacilityType, 1, N'BAGUS'
    FROM dbo.kamar AS k
    CROSS JOIN (VALUES
        (N'Kasur'), (N'Lemari'), (N'Meja'), (N'Bantal')
    ) AS f(FacilityType)
    WHERE EXISTS (
        SELECT 1 FROM @Rooms AS r WHERE r.RoomId = k.RoomId
    )
    AND NOT EXISTS (
        SELECT 1
        FROM dbo.fasilitas_kamar AS fk
        WHERE fk.RoomId = k.RoomId
          AND fk.FacilityType = f.FacilityType
    );

    INSERT INTO dbo.fasilitas_kamar
        (FacilityId, RoomId, FacilityType, Quantity, [Condition])
    SELECT NEWID(), k.RoomId, f.FacilityType, 1, N'BAGUS'
    FROM dbo.kamar AS k
    CROSS JOIN (VALUES
        (N'Kulkas'),
        (N'Mesin cuci'),
        (N'Dapur mini'),
        (N'Rak gantung'),
        (N'Parkir motor pribadi'),
        (N'Rak sepatu'),
        (N'Kamar mandi dalam')
    ) AS f(FacilityType)
    WHERE k.BranchId = @branch_kost3
      AND k.RoomNo IN (N'B1', N'B2')
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.fasilitas_kamar AS fk
          WHERE fk.RoomId = k.RoomId
            AND fk.FacilityType = f.FacilityType
      );

    -- -------------------------------------------------------------
    -- 6. AKTOR PENGHUNI (dibuat di aktor_sistem sebelum penghuni)
    -- -------------------------------------------------------------
    INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
    SELECT v.ActorId, N'RESIDENT'
    FROM (VALUES
        (@res_afni),
        (@res_fera),
        (@res_aisah),
        (@res_yuli)
    ) AS v(ActorId)
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem AS a
        WHERE a.ActorId = v.ActorId
    );

    -- -------------------------------------------------------------
    -- 6A. AFNI
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.penghuni WHERE ResidentId = @res_afni)
        UPDATE dbo.penghuni
        SET FullName = N'Afni', Gender = N'PUTRI',
            WhatsApp = N'6281200000001',
            Active = 1
        WHERE ResidentId = @res_afni;
    ELSE
        INSERT INTO dbo.penghuni
            (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active)
        VALUES
            (@res_afni, N'Afni', N'PUTRI', N'6281200000001',
             N'15b9f723f28f7646921bac84:ae8aa2b1da970fcacff563c58bb8a4ab:9927e5b317ca', 1);

    IF EXISTS (SELECT 1 FROM dbo.check_ins WHERE CheckInId = @cki_afni)
        UPDATE dbo.check_ins
        SET RoomId = 'b2000008-0000-0000-0000-000000000008',
            ResidentId = @res_afni, BookingId = NULL,
            StartDate = '2026-11-01', EndDate = '2027-05-01',
            Period = 6, ContinuationStatus = N'BELUM_MENJAWAB'
        WHERE CheckInId = @cki_afni;
    ELSE
        INSERT INTO dbo.check_ins
            (CheckInId, RoomId, ResidentId, BookingId, StartDate,
             EndDate, Period, ContinuationStatus)
        VALUES
            (@cki_afni, 'b2000008-0000-0000-0000-000000000008',
             @res_afni, NULL, '2026-11-01', '2027-05-01',
             6, N'BELUM_MENJAWAB');

    -- -------------------------------------------------------------
    -- 6B. FERA - RIWAYAT CHECK-OUT
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.penghuni WHERE ResidentId = @res_fera)
        UPDATE dbo.penghuni
        SET FullName = N'Fera', Gender = N'PUTRI',
            WhatsApp = N'6281200000099',
            Active = 0
        WHERE ResidentId = @res_fera;
    ELSE
        INSERT INTO dbo.penghuni
            (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active)
        VALUES
            (@res_fera, N'Fera', N'PUTRI', N'6281200000099',
             N'631df57941589925557a184d:e2edd9f7968646dadc91c654fcde3ffc:95841c7cfc98', 0);

    IF EXISTS (SELECT 1 FROM dbo.check_ins WHERE CheckInId = @cki_fera)
        UPDATE dbo.check_ins
        SET RoomId = 'b1000005-0000-0000-0000-000000000005',
            ResidentId = @res_fera, BookingId = NULL,
            StartDate = '2026-06-29', EndDate = '2026-09-29',
            Period = 3, ContinuationStatus = N'TIDAK_LANJUT'
        WHERE CheckInId = @cki_fera;
    ELSE
        INSERT INTO dbo.check_ins
            (CheckInId, RoomId, ResidentId, BookingId, StartDate,
             EndDate, Period, ContinuationStatus)
        VALUES
            (@cki_fera, 'b1000005-0000-0000-0000-000000000005',
             @res_fera, NULL, '2026-06-29', '2026-09-29',
             3, N'TIDAK_LANJUT');

    IF EXISTS (SELECT 1 FROM dbo.check_outs WHERE CheckInId = @cki_fera)
        UPDATE dbo.check_outs
        SET CheckOutDate = '2026-09-29',
            RecordedBy = @owner_id,
            RecordedByActorType = N'OWNER',
            CreatedAt = '2026-09-29T12:00:00'
        WHERE CheckInId = @cki_fera;
    ELSE
        INSERT INTO dbo.check_outs
            (CheckOutId, CheckInId, CheckOutDate, RecordedBy, RecordedByActorType, CreatedAt)
        VALUES
            (@cko_fera, @cki_fera, '2026-09-29',
             @owner_id, N'OWNER', '2026-09-29T12:00:00');

    -- -------------------------------------------------------------
    -- 6C. AISAH
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.penghuni WHERE ResidentId = @res_aisah)
        UPDATE dbo.penghuni
        SET FullName = N'Aisah', Gender = N'PUTRI',
            WhatsApp = N'6281200000002',
            Active = 1
        WHERE ResidentId = @res_aisah;
    ELSE
        INSERT INTO dbo.penghuni
            (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active)
        VALUES
            (@res_aisah, N'Aisah', N'PUTRI', N'6281200000002',
             N'a00d52d560c18afb0ad310a6:0b46765cb51192295d148d0c3c0ed68e:fbb35109d35d', 1);

    IF EXISTS (SELECT 1 FROM dbo.check_ins WHERE CheckInId = @cki_aisah)
        UPDATE dbo.check_ins
        SET RoomId = 'b1000005-0000-0000-0000-000000000005',
            ResidentId = @res_aisah, BookingId = NULL,
            StartDate = '2026-10-01', EndDate = '2027-01-01',
            Period = 3, ContinuationStatus = N'BELUM_MENJAWAB'
        WHERE CheckInId = @cki_aisah;
    ELSE
        INSERT INTO dbo.check_ins
            (CheckInId, RoomId, ResidentId, BookingId, StartDate,
             EndDate, Period, ContinuationStatus)
        VALUES
            (@cki_aisah, 'b1000005-0000-0000-0000-000000000005',
             @res_aisah, NULL, '2026-10-01', '2027-01-01',
             3, N'BELUM_MENJAWAB');

    -- -------------------------------------------------------------
    -- 6D. YULI
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.booking WHERE BookingId = @bkg_yuli)
        UPDATE dbo.booking
        SET RoomId = 'b2000007-0000-0000-0000-000000000007',
            CandidateName = N'Yuli', Contact = N'6281200000003',
            Gender = N'PUTRI', Period = 3,
            PlannedCheckin = '2026-10-01', DPAmount = 425000,
            DPDate = '2026-09-24', DPStatus = N'DIPERHITUNGKAN',
            Status = N'DIKONVERSI', Deadline = '2026-09-24'
        WHERE BookingId = @bkg_yuli;
    ELSE
        INSERT INTO dbo.booking
            (BookingId, RoomId, CandidateName, Contact, Gender, Period,
             PlannedCheckin, DPAmount, DPDate, DPStatus, Status, Deadline)
        VALUES
            (@bkg_yuli, 'b2000007-0000-0000-0000-000000000007',
             N'Yuli', N'6281200000003', N'PUTRI', 3,
             '2026-10-01', 425000, '2026-09-24',
             N'DIPERHITUNGKAN', N'DIKONVERSI', '2026-09-24');

    IF EXISTS (SELECT 1 FROM dbo.penghuni WHERE ResidentId = @res_yuli)
        UPDATE dbo.penghuni
        SET FullName = N'Yuli', Gender = N'PUTRI',
            WhatsApp = N'6281200000003',
            Active = 1
        WHERE ResidentId = @res_yuli;
    ELSE
        INSERT INTO dbo.penghuni
            (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active)
        VALUES
            (@res_yuli, N'Yuli', N'PUTRI', N'6281200000003',
             N'17a23bc91bdb4acf8daa68d7:1581be443463e50147a1e485d5b28f2c:2b3ebb3c8e96', 1);

    IF EXISTS (SELECT 1 FROM dbo.check_ins WHERE CheckInId = @cki_yuli)
        UPDATE dbo.check_ins
        SET RoomId = 'b2000007-0000-0000-0000-000000000007',
            ResidentId = @res_yuli, BookingId = @bkg_yuli,
            StartDate = '2026-10-01', EndDate = '2027-01-01',
            Period = 3, ContinuationStatus = N'BELUM_MENJAWAB'
        WHERE CheckInId = @cki_yuli;
    ELSE
        INSERT INTO dbo.check_ins
            (CheckInId, RoomId, ResidentId, BookingId, StartDate,
             EndDate, Period, ContinuationStatus)
        VALUES
            (@cki_yuli, 'b2000007-0000-0000-0000-000000000007',
             @res_yuli, @bkg_yuli, '2026-10-01', '2027-01-01',
             3, N'BELUM_MENJAWAB');

    -- -------------------------------------------------------------
    -- 7. TAGIHAN AFNI
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.tagihan WHERE InvoiceId = @inv_afni)
        UPDATE dbo.tagihan
        SET CheckInId = @cki_afni, StartDate = '2026-11-01',
            EndDate = '2027-05-01', TotalAmount = 2550000,
            Period = 6, DPApplied = 0, DueDate = '2026-11-01',
            Status = N'LUNAS'
        WHERE InvoiceId = @inv_afni;
    ELSE
        INSERT INTO dbo.tagihan
            (InvoiceId, CheckInId, StartDate, EndDate, TotalAmount,
             Period, DPApplied, DueDate, Status)
        VALUES
            (@inv_afni, @cki_afni, '2026-11-01', '2027-05-01',
             2550000, 6, 0, '2026-11-01', N'LUNAS');

    -- PEMBAYARAN AFNI
    IF EXISTS (SELECT 1 FROM dbo.pembayaran WHERE PaymentId = @pay_afni)
        UPDATE dbo.pembayaran
        SET InvoiceId = @inv_afni, Amount = 2550000,
            Method = N'TRANSFER', SubmittedAt = '2026-11-01T09:15:00',
            Period = 6,
            ProofPath = N'storage/privat/proofs/proof_afni_20261101.jpg',
            VerifiedAt = '2026-11-01T10:00:00',
            VerifiedBy = @owner_id,
            VerifiedByActorType = N'OWNER',
            VerificationStatus = N'TERVERIFIKASI',
            RejectionReason = NULL
        WHERE PaymentId = @pay_afni;
    ELSE
        INSERT INTO dbo.pembayaran
            (PaymentId, InvoiceId, Amount, Method, SubmittedAt,
             Period, ProofPath, VerifiedAt, VerifiedBy, VerifiedByActorType, VerificationStatus)
        VALUES
            (@pay_afni, @inv_afni, 2550000, N'TRANSFER',
             '2026-11-01T09:15:00', 6,
             N'storage/privat/proofs/proof_afni_20261101.jpg',
             '2026-11-01T10:00:00', @owner_id, N'OWNER', N'TERVERIFIKASI');

    -- KUITANSI AFNI
    IF EXISTS (
        SELECT 1 FROM dbo.kuitansi
        WHERE ReceiptId = 'a2000008-0000-0000-0000-000000000001'
    )
        UPDATE dbo.kuitansi
        SET PaymentId = @pay_afni, BookingId = NULL,
            ReceiptNo = N'KWT-CB0002-202611-0001',
            Type = N'SEWA', IssuedAt = '2026-11-01T10:05:00',
            GenerationStatus = N'DONE'
        WHERE ReceiptId = 'a2000008-0000-0000-0000-000000000001';
    ELSE
        INSERT INTO dbo.kuitansi
            (ReceiptId, PaymentId, BookingId, ReceiptNo,
             Type, IssuedAt, GenerationStatus)
        VALUES
            ('a2000008-0000-0000-0000-000000000001',
             @pay_afni, NULL, N'KWT-CB0002-202611-0001',
             N'SEWA', '2026-11-01T10:05:00', N'DONE');

    -- -------------------------------------------------------------
    -- 8. TAGIHAN, PEMBAYARAN, KUITANSI AISAH
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.tagihan WHERE InvoiceId = @inv_aisah)
        UPDATE dbo.tagihan
        SET CheckInId = @cki_aisah, StartDate = '2026-10-01',
            EndDate = '2027-01-01', TotalAmount = 1275000,
            Period = 3, DPApplied = 0, DueDate = '2026-10-01',
            Status = N'LUNAS'
        WHERE InvoiceId = @inv_aisah;
    ELSE
        INSERT INTO dbo.tagihan
            (InvoiceId, CheckInId, StartDate, EndDate, TotalAmount,
             Period, DPApplied, DueDate, Status)
        VALUES
            (@inv_aisah, @cki_aisah, '2026-10-01', '2027-01-01',
             1275000, 3, 0, '2026-10-01', N'LUNAS');

    IF EXISTS (SELECT 1 FROM dbo.pembayaran WHERE PaymentId = @pay_aisah)
        UPDATE dbo.pembayaran
        SET InvoiceId = @inv_aisah, Amount = 1275000,
            Method = N'TRANSFER', SubmittedAt = '2026-10-01T08:30:00',
            Period = 3,
            ProofPath = N'storage/privat/proofs/proof_aisah_20261001.jpg',
            VerifiedAt = '2026-10-01T09:00:00',
            VerifiedBy = @owner_id,
            VerifiedByActorType = N'OWNER',
            VerificationStatus = N'TERVERIFIKASI',
            RejectionReason = NULL
        WHERE PaymentId = @pay_aisah;
    ELSE
        INSERT INTO dbo.pembayaran
            (PaymentId, InvoiceId, Amount, Method, SubmittedAt,
             Period, ProofPath, VerifiedAt, VerifiedBy, VerifiedByActorType, VerificationStatus)
        VALUES
            (@pay_aisah, @inv_aisah, 1275000, N'TRANSFER',
             '2026-10-01T08:30:00', 3,
             N'storage/privat/proofs/proof_aisah_20261001.jpg',
             '2026-10-01T09:00:00', @owner_id, N'OWNER', N'TERVERIFIKASI');

    IF EXISTS (
        SELECT 1 FROM dbo.kuitansi
        WHERE ReceiptId = 'a1000005-0000-0000-0000-000000000001'
    )
        UPDATE dbo.kuitansi
        SET PaymentId = @pay_aisah, BookingId = NULL,
            ReceiptNo = N'KWT-CB0001-202610-0001',
            Type = N'SEWA', IssuedAt = '2026-10-01T09:05:00',
            GenerationStatus = N'DONE'
        WHERE ReceiptId = 'a1000005-0000-0000-0000-000000000001';
    ELSE
        INSERT INTO dbo.kuitansi
            (ReceiptId, PaymentId, BookingId, ReceiptNo,
             Type, IssuedAt, GenerationStatus)
        VALUES
            ('a1000005-0000-0000-0000-000000000001',
             @pay_aisah, NULL, N'KWT-CB0001-202610-0001',
             N'SEWA', '2026-10-01T09:05:00', N'DONE');

    -- -------------------------------------------------------------
    -- 9. DATA YULI
    -- -------------------------------------------------------------
    IF EXISTS (SELECT 1 FROM dbo.kuitansi
               WHERE ReceiptId = '82000007-0000-0000-0000-000000000001')
        UPDATE dbo.kuitansi
        SET PaymentId = NULL, BookingId = @bkg_yuli,
            ReceiptNo = N'DP-CB0002-202609-0001',
            Type = N'DP_BOOKING', IssuedAt = '2026-09-24T14:00:00',
            GenerationStatus = N'DONE'
        WHERE ReceiptId = '82000007-0000-0000-0000-000000000001';
    ELSE
        INSERT INTO dbo.kuitansi
            (ReceiptId, PaymentId, BookingId, ReceiptNo,
             Type, IssuedAt, GenerationStatus)
        VALUES
            ('82000007-0000-0000-0000-000000000001',
             NULL, @bkg_yuli, N'DP-CB0002-202609-0001',
             N'DP_BOOKING', '2026-09-24T14:00:00', N'DONE');

    IF EXISTS (SELECT 1 FROM dbo.tagihan WHERE InvoiceId = @inv_yuli)
        UPDATE dbo.tagihan
        SET CheckInId = @cki_yuli, StartDate = '2026-10-01',
            EndDate = '2027-01-01', TotalAmount = 1275000,
            Period = 3, DPApplied = 425000,
            DueDate = '2026-10-01', Status = N'LUNAS'
        WHERE InvoiceId = @inv_yuli;
    ELSE
        INSERT INTO dbo.tagihan
            (InvoiceId, CheckInId, StartDate, EndDate, TotalAmount,
             Period, DPApplied, DueDate, Status)
        VALUES
            (@inv_yuli, @cki_yuli, '2026-10-01', '2027-01-01',
             1275000, 3, 425000, '2026-10-01', N'LUNAS');

    IF EXISTS (SELECT 1 FROM dbo.pembayaran WHERE PaymentId = @pay_yuli)
        UPDATE dbo.pembayaran
        SET InvoiceId = @inv_yuli, Amount = 850000,
            Method = N'TRANSFER', SubmittedAt = '2026-10-01T11:00:00',
            Period = 3,
            ProofPath = N'storage/privat/proofs/proof_yuli_20261001.jpg',
            VerifiedAt = '2026-10-01T11:30:00',
            VerifiedBy = @owner_id,
            VerifiedByActorType = N'OWNER',
            VerificationStatus = N'TERVERIFIKASI',
            RejectionReason = NULL
        WHERE PaymentId = @pay_yuli;
    ELSE
        INSERT INTO dbo.pembayaran
            (PaymentId, InvoiceId, Amount, Method, SubmittedAt,
             Period, ProofPath, VerifiedAt, VerifiedBy, VerifiedByActorType, VerificationStatus)
        VALUES
            (@pay_yuli, @inv_yuli, 850000, N'TRANSFER',
             '2026-10-01T11:00:00', 3,
             N'storage/privat/proofs/proof_yuli_20261001.jpg',
             '2026-10-01T11:30:00', @owner_id, N'OWNER', N'TERVERIFIKASI');

    IF EXISTS (
        SELECT 1 FROM dbo.kuitansi
        WHERE ReceiptId = 'a2000007-0000-0000-0000-000000000001'
    )
        UPDATE dbo.kuitansi
        SET PaymentId = @pay_yuli, BookingId = NULL,
            ReceiptNo = N'KWT-CB0002-202610-0001',
            Type = N'SEWA', IssuedAt = '2026-10-01T11:35:00',
            GenerationStatus = N'DONE'
        WHERE ReceiptId = 'a2000007-0000-0000-0000-000000000001';
    ELSE
        INSERT INTO dbo.kuitansi
            (ReceiptId, PaymentId, BookingId, ReceiptNo,
             Type, IssuedAt, GenerationStatus)
        VALUES
            ('a2000007-0000-0000-0000-000000000001',
             @pay_yuli, NULL, N'KWT-CB0002-202610-0001',
             N'SEWA', '2026-10-01T11:35:00', N'DONE');

    -- -------------------------------------------------------------
    -- 10. SINKRONISASI NOMOR URUT KUITANSI
    -- -------------------------------------------------------------
    DECLARE @ReceiptSeeds TABLE (
        BranchId UNIQUEIDENTIFIER NOT NULL,
        YearMonth CHAR(6) NOT NULL,
        LastNumber INT NOT NULL,
        PRIMARY KEY (BranchId, YearMonth)
    );

    INSERT INTO @ReceiptSeeds (BranchId, YearMonth, LastNumber)
    VALUES
        (@branch_kost2, '202609', 1),
        (@branch_kost1, '202610', 1),
        (@branch_kost2, '202610', 1),
        (@branch_kost2, '202611', 1);

    UPDATE rs
    SET rs.LastNumber =
        CASE
            WHEN rs.LastNumber < s.LastNumber THEN s.LastNumber
            ELSE rs.LastNumber
        END
    FROM dbo.receipt_seq AS rs
    INNER JOIN @ReceiptSeeds AS s
        ON s.BranchId = rs.BranchId
       AND s.YearMonth = rs.YearMonth;

    INSERT INTO dbo.receipt_seq (BranchId, YearMonth, LastNumber)
    SELECT s.BranchId, s.YearMonth, s.LastNumber
    FROM @ReceiptSeeds AS s
    WHERE NOT EXISTS (
        SELECT 1
        FROM dbo.receipt_seq AS rs
        WHERE rs.BranchId = s.BranchId
          AND rs.YearMonth = s.YearMonth
    );

    -- -------------------------------------------------------------
    -- 11. REGULASI GLOBAL & JENIS PELANGGARAN DEFAULT (SMBD)
    -- -------------------------------------------------------------
    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'JAM_MALAM')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES ('e0000001-0000-4000-8000-000000000001', N'JAM_MALAM', N'22:00 WIB', N'Batas jam berkunjung tamu dan ketenangan kost', 1, @super_admin_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'LARANGAN_TAMU_MENGINAP')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES ('e0000001-0000-4000-8000-000000000002', N'LARANGAN_TAMU_MENGINAP', N'Wajib lapor & dilarang menginap tanpa izin pemilik', N'Aturan keamanan dan ketertiban seluruh cabang', 1, @super_admin_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Terlambat Bayar Sewa')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES ('f0000001-0000-4000-8000-000000000001', N'Terlambat Bayar Sewa', N'Keterlambatan pembayaran melewati batas jatuh tempo', 50000, 1, @super_admin_id);

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Kerusakan Fasilitas Kamar')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES ('f0000001-0000-4000-8000-000000000002', N'Kerusakan Fasilitas Kamar', N'Kerusakan inventaris kamar akibat kelalaian penghuni', 150000, 1, @super_admin_id);

    COMMIT TRANSACTION;

    EXEC sys.sp_set_session_context
        @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context
        @key = N'app_actor_id', @value = NULL;

    PRINT N'[OK] 06_seeds_smbd.sql berhasil diterapkan pada aprilia_kost_smbd.';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;

    EXEC sys.sp_set_session_context
        @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context
        @key = N'app_actor_id', @value = NULL;

    THROW;
END CATCH;
GO
