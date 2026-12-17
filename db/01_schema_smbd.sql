-- ==============================================================
-- APRILIA KOST - DATABASE SCHEMA
-- DBMS       : Microsoft SQL Server 2025
-- Database   : aprilia_kost_smbd
-- File       : 01_schema_smbd.sql
--
-- Final baseline schema untuk database BARU / KOSONG.
--
-- Total:
--   25 application tables (target awal)
--   Foreign key count diverifikasi pada akhir script
--
-- PENTING:
-- 1. Script membuat database aprilia_kost_smbd jika belum tersedia.
-- 2. Schema hanya boleh dipasang pada database kosong.
-- 3. Jalankan menggunakan SSMS dalam SQLCMD Mode.
-- 4. Jika pemeriksaan gagal, seluruh script harus berhenti.
-- ==============================================================


SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF DB_ID(N'aprilia_kost_smbd') IS NULL
BEGIN
    EXEC(N'CREATE DATABASE [aprilia_kost_smbd]');
END;
GO

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    THROW 51099,
        'Schema hanya boleh dibuat pada database aprilia_kost_smbd.',
        1;
END;
GO

IF EXISTS
(
    SELECT 1
    FROM sys.objects
    WHERE is_ms_shipped = 0
      AND type IN (N'U', N'V', N'P', N'FN', N'IF', N'TF', N'TR')
)
BEGIN
    THROW 51000,
        'Database aprilia_kost_smbd sudah memiliki objek pengguna. Eksekusi schema dibatalkan.',
        1;
END;
GO

-- --------------------------------------------------------------
-- 0. aktor_sistem
-- Identitas terpusat untuk seluruh akun yang dapat bertindak.
-- Buat aktor terlebih dahulu sebelum membuat akun turunannya.
-- --------------------------------------------------------------
CREATE TABLE dbo.aktor_sistem
(
    ActorId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_aktor_sistem_ActorId DEFAULT NEWID(),
    ActorType NVARCHAR(20) NOT NULL,
    CreatedAt DATETIME2(3) NOT NULL
        CONSTRAINT DF_aktor_sistem_CreatedAt DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_aktor_sistem PRIMARY KEY (ActorId),
    CONSTRAINT UQ_aktor_sistem_ActorId_Type UNIQUE (ActorId, ActorType),
    CONSTRAINT CK_aktor_sistem_ActorType
        CHECK (ActorType IN (N'SUPER_ADMIN', N'OWNER', N'RESIDENT'))
);
GO

-- Maksimal satu identitas Super Admin dan satu Owner.
CREATE UNIQUE INDEX UX_aktor_sistem_OneSuperAdmin
    ON dbo.aktor_sistem (ActorType)
    WHERE ActorType = N'SUPER_ADMIN';
CREATE UNIQUE INDEX UX_aktor_sistem_OneOwner
    ON dbo.aktor_sistem (ActorType)
    WHERE ActorType = N'OWNER';
GO

-- --------------------------------------------------------------
-- 1. cabang
-- --------------------------------------------------------------
CREATE TABLE dbo.cabang
(
    BranchId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_cabang_BranchId DEFAULT NEWID(),
    BranchCode NVARCHAR(20) NOT NULL,
    Name NVARCHAR(100) NOT NULL,
    Address NVARCHAR(MAX) NOT NULL,
    BoardingType NVARCHAR(10) NOT NULL,

    CONSTRAINT PK_cabang PRIMARY KEY (BranchId),
    CONSTRAINT UQ_cabang_BranchCode UNIQUE (BranchCode),
    CONSTRAINT CK_cabang_BoardingType
        CHECK (BoardingType IN (N'PUTRA', N'PUTRI', N'CAMPUR'))
);

-- --------------------------------------------------------------
-- 2. kamar
-- --------------------------------------------------------------
CREATE TABLE dbo.kamar
(
    RoomId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_kamar_RoomId DEFAULT NEWID(),
    BranchId UNIQUEIDENTIFIER NOT NULL,
    RoomNo NVARCHAR(20) NOT NULL,
    RentPrice BIGINT NOT NULL,
    RoomType NVARCHAR(50) NOT NULL,
    Area DECIMAL(8,2) NOT NULL,
    OccupancyStatus NVARCHAR(10) NOT NULL
        CONSTRAINT DF_kamar_OccupancyStatus DEFAULT N'KOSONG',

    CONSTRAINT PK_kamar PRIMARY KEY (RoomId),
    CONSTRAINT UQ_kamar_Branch_Room UNIQUE (BranchId, RoomNo),
    CONSTRAINT CK_kamar_RentPrice CHECK (RentPrice > 0),
    CONSTRAINT CK_kamar_Area CHECK (Area > 0),
    CONSTRAINT CK_kamar_OccupancyStatus
        CHECK (OccupancyStatus IN (N'KOSONG', N'TERISI', N'PERAWATAN')),
    CONSTRAINT FK_kamar_cabang
        FOREIGN KEY (BranchId) REFERENCES dbo.cabang(BranchId)
        ON DELETE NO ACTION ON UPDATE CASCADE
);

-- --------------------------------------------------------------
-- 3. penghuni
-- --------------------------------------------------------------
CREATE TABLE dbo.penghuni
(
    ResidentId UNIQUEIDENTIFIER NOT NULL,
    ActorType AS (CONVERT(NVARCHAR(20), N'RESIDENT')) PERSISTED,
    FullName NVARCHAR(100) NOT NULL,
    Gender NVARCHAR(6) NOT NULL,
    WhatsApp NVARCHAR(15) NOT NULL,
    PinEncrypted NVARCHAR(MAX) NOT NULL,
    Active BIT NOT NULL
        CONSTRAINT DF_penghuni_Active DEFAULT 1,
    LockOutFields NVARCHAR(MAX) NULL,

    CONSTRAINT PK_penghuni PRIMARY KEY (ResidentId),
    CONSTRAINT FK_penghuni_aktor
        FOREIGN KEY (ResidentId, ActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_penghuni_Gender
        CHECK (Gender IN (N'PUTRA', N'PUTRI')),
    CONSTRAINT CK_penghuni_LockOutFields
        CHECK (LockOutFields IS NULL OR ISJSON(LockOutFields) = 1)
);
GO

-- --------------------------------------------------------------
-- 4. akun_pemilik
-- --------------------------------------------------------------
CREATE TABLE dbo.akun_pemilik
(
    OwnerId UNIQUEIDENTIFIER NOT NULL,
    ActorType AS (CONVERT(NVARCHAR(20), N'OWNER')) PERSISTED,
    Username NVARCHAR(50) NOT NULL,
    PasswordHash NVARCHAR(MAX) NOT NULL,
    FullName NVARCHAR(100) NOT NULL,
    LockOutFields NVARCHAR(MAX) NULL,
    Active BIT NOT NULL
        CONSTRAINT DF_akun_pemilik_Active DEFAULT 1,

    CONSTRAINT PK_akun_pemilik PRIMARY KEY (OwnerId),
    CONSTRAINT FK_akun_pemilik_aktor
        FOREIGN KEY (OwnerId, ActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT UQ_akun_pemilik_Username UNIQUE (Username),
    CONSTRAINT CK_akun_pemilik_LockOutFields
        CHECK (LockOutFields IS NULL OR ISJSON(LockOutFields) = 1)
);
GO

-- --------------------------------------------------------------
-- 5. akun_super_admin
-- Satu akun; tidak boleh dinonaktifkan/dihapus melalui aplikasi.
-- Proteksi database akan dibuat pada 04_triggers_smbd.sql.
-- --------------------------------------------------------------
CREATE TABLE dbo.akun_super_admin
(
    SuperAdminId UNIQUEIDENTIFIER NOT NULL,
    ActorType AS (CONVERT(NVARCHAR(20), N'SUPER_ADMIN')) PERSISTED,
    Username NVARCHAR(50) NOT NULL,
    PasswordHash NVARCHAR(MAX) NOT NULL,
    FullName NVARCHAR(100) NOT NULL,
    LockOutFields NVARCHAR(MAX) NULL,
    Active BIT NOT NULL
        CONSTRAINT DF_akun_super_admin_Active DEFAULT 1,

    CONSTRAINT PK_akun_super_admin PRIMARY KEY (SuperAdminId),
    CONSTRAINT UQ_akun_super_admin_Username UNIQUE (Username),
    CONSTRAINT FK_akun_super_admin_aktor
        FOREIGN KEY (SuperAdminId, ActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_akun_super_admin_Active CHECK (Active = 1),
    CONSTRAINT CK_akun_super_admin_LockOutFields
        CHECK (LockOutFields IS NULL OR ISJSON(LockOutFields) = 1)
);
GO
-- --------------------------------------------------------------
-- 6. booking
-- --------------------------------------------------------------
CREATE TABLE dbo.booking
(
    BookingId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_booking_BookingId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    CandidateName NVARCHAR(100) NOT NULL,
    Contact NVARCHAR(15) NOT NULL,
    Gender NVARCHAR(6) NOT NULL,
    Period INT NOT NULL,
    PeriodUnit NVARCHAR(6) NOT NULL
        CONSTRAINT DF_booking_PeriodUnit DEFAULT N'BULAN',
    PlannedCheckin DATE NOT NULL,
    DPAmount BIGINT NOT NULL,
    DPDate DATE NOT NULL,
    DPStatus NVARCHAR(20) NOT NULL
        CONSTRAINT DF_booking_DPStatus DEFAULT N'DIBAYAR',
    Status NVARCHAR(12) NOT NULL
        CONSTRAINT DF_booking_Status DEFAULT N'AKTIF',
    Deadline DATE NOT NULL,
    CancelledAt DATETIME2 NULL,

    CONSTRAINT PK_booking PRIMARY KEY (BookingId),
    CONSTRAINT FK_booking_kamar
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId)
        ON DELETE NO ACTION ON UPDATE CASCADE,
    CONSTRAINT CK_booking_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    ),
    CONSTRAINT CK_booking_DPAmount CHECK (DPAmount > 0),
    CONSTRAINT CK_booking_Deadline CHECK (Deadline <= PlannedCheckin),
    CONSTRAINT CK_booking_Gender CHECK (Gender IN (N'PUTRA', N'PUTRI')),
    CONSTRAINT CK_booking_DPStatus
        CHECK (DPStatus IN (N'DIBAYAR', N'DIPERHITUNGKAN', N'HANGUS')),
    CONSTRAINT CK_booking_Status
        CHECK (Status IN (N'AKTIF', N'DIKONVERSI', N'DIBATALKAN'))
);

-- --------------------------------------------------------------
-- 6. check_ins
-- --------------------------------------------------------------
CREATE TABLE dbo.check_ins
(
    CheckInId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_check_ins_CheckInId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    ResidentId UNIQUEIDENTIFIER NOT NULL,
    BookingId UNIQUEIDENTIFIER NULL,
    StartDate DATE NOT NULL,
    EndDate DATE NOT NULL,
    Period INT NOT NULL,
    PeriodUnit NVARCHAR(6) NOT NULL
        CONSTRAINT DF_check_ins_PeriodUnit DEFAULT N'BULAN',
    ContinuationStatus NVARCHAR(15) NOT NULL
        CONSTRAINT DF_check_ins_ContinuationStatus DEFAULT N'BELUM_MENJAWAB',

    CONSTRAINT PK_check_ins PRIMARY KEY (CheckInId),
    CONSTRAINT FK_check_ins_kamar
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT FK_check_ins_penghuni
        FOREIGN KEY (ResidentId) REFERENCES dbo.penghuni(ResidentId),
    CONSTRAINT FK_check_ins_booking
        FOREIGN KEY (BookingId) REFERENCES dbo.booking(BookingId),
    CONSTRAINT CK_check_ins_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    ),
    CONSTRAINT CK_check_ins_ContinuationStatus
        CHECK (ContinuationStatus IN (N'BELUM_MENJAWAB', N'LANJUT', N'TIDAK_LANJUT'))   
);
GO

CREATE UNIQUE INDEX UX_check_ins_Booking
    ON dbo.check_ins (BookingId)
    WHERE BookingId IS NOT NULL;
GO

-- --------------------------------------------------------------
-- 7. check_outs
-- --------------------------------------------------------------
CREATE TABLE dbo.check_outs
(
    CheckOutId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_check_outs_CheckOutId DEFAULT NEWID(),
    CheckInId UNIQUEIDENTIFIER NOT NULL,
    CheckOutDate DATE NOT NULL,
    RecordedBy UNIQUEIDENTIFIER NOT NULL,
    RecordedByActorType NVARCHAR(20) NOT NULL
        CONSTRAINT DF_check_outs_RecordedByActorType DEFAULT N'OWNER',
    CreatedAt DATETIME2 NOT NULL
    CONSTRAINT DF_check_outs_CreatedAt DEFAULT SYSDATETIME(),
    CONSTRAINT PK_check_outs PRIMARY KEY (CheckOutId),
    CONSTRAINT UQ_check_outs_CheckIn UNIQUE (CheckInId),
    CONSTRAINT FK_check_outs_checkin
        FOREIGN KEY (CheckInId) REFERENCES dbo.check_ins(CheckInId),
    CONSTRAINT FK_check_outs_recordedby
        FOREIGN KEY (RecordedBy, RecordedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_check_outs_RecordedByActorType
        CHECK (RecordedByActorType IN (N'OWNER', N'SUPER_ADMIN'))
);

-- --------------------------------------------------------------
-- 8. tagihan
-- --------------------------------------------------------------
CREATE TABLE dbo.tagihan
(
    InvoiceId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_tagihan_InvoiceId DEFAULT NEWID(),
    CheckInId UNIQUEIDENTIFIER NOT NULL,
    StartDate DATE NOT NULL,
    EndDate DATE NOT NULL,
    TotalAmount BIGINT NOT NULL,
    Period INT NOT NULL,
    PeriodUnit NVARCHAR(6) NOT NULL
        CONSTRAINT DF_tagihan_PeriodUnit DEFAULT N'BULAN',
    DPApplied BIGINT NOT NULL
        CONSTRAINT DF_tagihan_DPApplied DEFAULT 0,
    DueDate DATE NOT NULL,
    Status NVARCHAR(20) NOT NULL
        CONSTRAINT DF_tagihan_Status DEFAULT N'BELUM_DIBAYAR',

    CONSTRAINT PK_tagihan PRIMARY KEY (InvoiceId),
    CONSTRAINT FK_tagihan_checkins
        FOREIGN KEY (CheckInId) REFERENCES dbo.check_ins(CheckInId),
    CONSTRAINT CK_tagihan_TotalAmount CHECK (TotalAmount >= 0),
    CONSTRAINT CK_tagihan_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    ),
    CONSTRAINT CK_tagihan_DPApplied
        CHECK (DPApplied >= 0 AND DPApplied <= TotalAmount),
    CONSTRAINT CK_tagihan_Status
        CHECK (Status IN (N'BELUM_DIBAYAR', N'TUNGGAK', N'MENUNGGU_VERIFIKASI', N'LUNAS'))
);

-- --------------------------------------------------------------
-- 9. pembayaran
-- --------------------------------------------------------------
CREATE TABLE dbo.pembayaran
(
    PaymentId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_pembayaran_PaymentId DEFAULT NEWID(),
    InvoiceId UNIQUEIDENTIFIER NOT NULL,
    Amount BIGINT NOT NULL,
    Method NVARCHAR(10) NOT NULL,
    SubmittedAt DATETIME2 NOT NULL
        CONSTRAINT DF_pembayaran_SubmittedAt DEFAULT SYSDATETIME(),
    Period INT NOT NULL,
    PeriodUnit NVARCHAR(6) NOT NULL
        CONSTRAINT DF_pembayaran_PeriodUnit DEFAULT N'BULAN',
    ProofPath NVARCHAR(MAX) NULL,
    RejectionReason NVARCHAR(MAX) NULL,
    VerifiedAt DATETIME2 NULL,
    VerifiedBy UNIQUEIDENTIFIER NULL,
    VerifiedByActorType NVARCHAR(20) NULL,
    VerificationStatus NVARCHAR(20) NOT NULL
        CONSTRAINT DF_pembayaran_VerificationStatus DEFAULT N'MENUNGGU',
    CONSTRAINT PK_pembayaran PRIMARY KEY (PaymentId),
    CONSTRAINT FK_pembayaran_tagihan
        FOREIGN KEY (InvoiceId) REFERENCES dbo.tagihan(InvoiceId),
    CONSTRAINT FK_pembayaran_verifiedby
        FOREIGN KEY (VerifiedBy, VerifiedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_pembayaran_Amount CHECK (Amount > 0),
    CONSTRAINT CK_pembayaran_Period CHECK (
        (PeriodUnit = N'HARI'   AND Period BETWEEN 1 AND 6)
        OR (PeriodUnit = N'MINGGU' AND Period BETWEEN 1 AND 3)
        OR (PeriodUnit = N'BULAN'  AND Period IN (1, 3, 6))
    ),
    CONSTRAINT CK_pembayaran_Method
        CHECK (Method IN (N'CASH', N'TRANSFER')),
    CONSTRAINT CK_pembayaran_ProofPath
        CHECK (Method = N'TRANSFER' OR ProofPath IS NULL),
    CONSTRAINT CK_pembayaran_VerificationStatus
    CHECK (VerificationStatus IN
        (N'MENUNGGU', N'TERVERIFIKASI', N'DITOLAK')),

    CONSTRAINT CK_pembayaran_VerificationActor
        CHECK
        (
            (VerificationStatus = N'MENUNGGU'
                AND VerifiedAt IS NULL
                AND VerifiedBy IS NULL
                AND VerifiedByActorType IS NULL)
            OR
            (VerificationStatus IN (N'TERVERIFIKASI', N'DITOLAK')
                AND VerifiedAt IS NOT NULL
                AND VerifiedBy IS NOT NULL
                AND VerifiedByActorType IN (N'OWNER', N'SUPER_ADMIN'))
        )
);

-- --------------------------------------------------------------
-- 10. kuitansi
-- --------------------------------------------------------------
CREATE TABLE dbo.kuitansi
(
    ReceiptId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_kuitansi_ReceiptId DEFAULT NEWID(),
    PaymentId UNIQUEIDENTIFIER NULL,
    BookingId UNIQUEIDENTIFIER NULL,
    ReceiptNo NVARCHAR(50) NOT NULL,
    Type NVARCHAR(12) NOT NULL,
    IssuedAt DATETIME2 NOT NULL
        CONSTRAINT DF_kuitansi_IssuedAt DEFAULT SYSDATETIME(),
    PdfPath NVARCHAR(MAX) NULL,
    GenerationStatus NVARCHAR(10) NOT NULL
        CONSTRAINT DF_kuitansi_GenerationStatus DEFAULT N'PENDING',

    CONSTRAINT PK_kuitansi PRIMARY KEY (ReceiptId),
    CONSTRAINT UQ_kuitansi_ReceiptNo UNIQUE (ReceiptNo),
    CONSTRAINT CK_kuitansi_Type
        CHECK (Type IN (N'SEWA', N'DP_BOOKING')),
    CONSTRAINT CK_kuitansi_ExclusiveArc CHECK
    (
        (Type = N'SEWA' AND PaymentId IS NOT NULL AND BookingId IS NULL)
        OR
        (Type = N'DP_BOOKING' AND BookingId IS NOT NULL AND PaymentId IS NULL)
    ),
    CONSTRAINT FK_kuitansi_pembayaran
        FOREIGN KEY (PaymentId) REFERENCES dbo.pembayaran(PaymentId),
    CONSTRAINT FK_kuitansi_booking
        FOREIGN KEY (BookingId) REFERENCES dbo.booking(BookingId),
    CONSTRAINT CK_kuitansi_GenerationStatus
        CHECK (GenerationStatus IN (N'PENDING', N'DONE', N'FAILED'))
);
GO

CREATE UNIQUE INDEX UX_kuitansi_Payment
    ON dbo.kuitansi (PaymentId)
    WHERE PaymentId IS NOT NULL;

CREATE UNIQUE INDEX UX_kuitansi_Booking
    ON dbo.kuitansi (BookingId)
    WHERE BookingId IS NOT NULL;
GO

-- --------------------------------------------------------------
-- 11. fasilitas_kamar
-- --------------------------------------------------------------
CREATE TABLE dbo.fasilitas_kamar
(
    FacilityId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_fasilitas_kamar_FacilityId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    FacilityType NVARCHAR(100) NOT NULL,
    Quantity INT NOT NULL
        CONSTRAINT DF_fasilitas_kamar_Quantity DEFAULT 1,
    [Condition] NVARCHAR(50) NOT NULL,

    CONSTRAINT PK_fasilitas_kamar PRIMARY KEY (FacilityId),
    CONSTRAINT FK_fasilitas_kamar_room
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT CK_fasilitas_Quantity CHECK (Quantity >= 1)
);

-- --------------------------------------------------------------
-- 12. riwayat_servis
-- --------------------------------------------------------------
CREATE TABLE dbo.riwayat_servis
(
    ServiceId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_riwayat_servis_ServiceId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    ServiceDate DATE NOT NULL,
    Description NVARCHAR(MAX) NOT NULL,
    Cost BIGINT NOT NULL
        CONSTRAINT DF_riwayat_servis_Cost DEFAULT 0,
    Status NVARCHAR(15) NOT NULL
        CONSTRAINT DF_riwayat_servis_Status DEFAULT N'DALAM_PERBAIKAN',
    Note NVARCHAR(MAX) NULL,

    CONSTRAINT PK_riwayat_servis PRIMARY KEY (ServiceId),
    CONSTRAINT FK_riwayat_servis_room
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT CK_riwayat_servis_Cost CHECK (Cost >= 0),
    CONSTRAINT CK_riwayat_servis_Status
        CHECK (Status IN (N'DALAM_PERBAIKAN', N'SELESAI'))
);

-- --------------------------------------------------------------
-- 13. pengeluaran
-- --------------------------------------------------------------
CREATE TABLE dbo.pengeluaran
(
    ExpenseId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_pengeluaran_ExpenseId DEFAULT NEWID(),
    BranchId UNIQUEIDENTIFIER NOT NULL,
    ExpenseDate DATE NOT NULL,
    Category NVARCHAR(50) NOT NULL,
    Amount BIGINT NOT NULL,
    Description NVARCHAR(MAX) NOT NULL,

    -- RecordedBy wajib berisi ActorId Super Admin atau Owner yang valid.
    RecordedBy UNIQUEIDENTIFIER NOT NULL,
    RecordedByActorType NVARCHAR(20) NOT NULL
        CONSTRAINT DF_pengeluaran_RecordedByActorType DEFAULT N'OWNER',
    CONSTRAINT PK_pengeluaran PRIMARY KEY (ExpenseId),
    CONSTRAINT FK_pengeluaran_cabang
        FOREIGN KEY (BranchId) REFERENCES dbo.cabang(BranchId),
    CONSTRAINT FK_pengeluaran_aktor
        FOREIGN KEY (RecordedBy, RecordedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_pengeluaran_RecordedByActorType
        CHECK (RecordedByActorType IN (N'OWNER', N'SUPER_ADMIN')),
    CONSTRAINT CK_pengeluaran_Amount CHECK (Amount > 0),
    CONSTRAINT CK_pengeluaran_Description
        CHECK (LEN(LTRIM(RTRIM(Description))) > 0)
);

-- --------------------------------------------------------------
-- 14. pengaturan_sistem
-- --------------------------------------------------------------
CREATE TABLE dbo.pengaturan_sistem
(
    SettingId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_pengaturan_sistem_SettingId DEFAULT NEWID(),
    BranchId UNIQUEIDENTIFIER NOT NULL,
    ConfirmationDays INT NOT NULL
        CONSTRAINT DF_pengaturan_sistem_ConfirmationDays DEFAULT 1,
    CancellationDays INT NOT NULL
        CONSTRAINT DF_pengaturan_sistem_CancellationDays DEFAULT 7,
    ReminderDays INT NOT NULL
        CONSTRAINT DF_pengaturan_sistem_ReminderDays DEFAULT 14,
    BankAccount NVARCHAR(50) NOT NULL,
    OwnerWhatsApp NVARCHAR(15) NULL,

    CONSTRAINT PK_pengaturan_sistem PRIMARY KEY (SettingId),
    CONSTRAINT UQ_pengaturan_sistem_Branch UNIQUE (BranchId),
    CONSTRAINT FK_pengaturan_sistem_cabang
        FOREIGN KEY (BranchId) REFERENCES dbo.cabang(BranchId),
    CONSTRAINT CK_pengaturan_ConfirmationDays CHECK (ConfirmationDays > 0),
    CONSTRAINT CK_pengaturan_CancellationDays CHECK (CancellationDays > 0),
    CONSTRAINT CK_pengaturan_ReminderDays CHECK (ReminderDays > 0)
);

-- --------------------------------------------------------------
-- 15. regulasi_global
-- Aturan yang berlaku untuk seluruh cabang.
-- --------------------------------------------------------------
CREATE TABLE dbo.regulasi_global
(
    RegulationId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_regulasi_global_Id DEFAULT NEWID(),
    RegulationKey NVARCHAR(100) NOT NULL,
    RegulationValue NVARCHAR(MAX) NOT NULL,
    Description NVARCHAR(1000) NULL,
    IsActive BIT NOT NULL CONSTRAINT DF_regulasi_global_Active DEFAULT 1,
    EffectiveAt DATETIME2(3) NOT NULL CONSTRAINT DF_regulasi_global_EffectiveAt DEFAULT SYSUTCDATETIME(),
    UpdatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_regulasi_global_UpdatedAt DEFAULT SYSUTCDATETIME(),
    UpdatedBy UNIQUEIDENTIFIER NULL,
    UpdatedByActorType AS (CONVERT(NVARCHAR(20), N'SUPER_ADMIN')) PERSISTED,
    CONSTRAINT PK_regulasi_global PRIMARY KEY (RegulationId),
    CONSTRAINT UQ_regulasi_global_Key UNIQUE (RegulationKey),
    CONSTRAINT FK_regulasi_global_aktor
        FOREIGN KEY (UpdatedBy, UpdatedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_regulasi_global_Key CHECK (LEN(LTRIM(RTRIM(RegulationKey))) > 0)
);

-- --------------------------------------------------------------
-- 16. jenis_pelanggaran
-- --------------------------------------------------------------
CREATE TABLE dbo.jenis_pelanggaran
(
    ViolationTypeId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_jenis_pelanggaran_Id DEFAULT NEWID(),
    Name NVARCHAR(100) NOT NULL,
    Description NVARCHAR(1000) NULL,
    FineAmount BIGINT NOT NULL CONSTRAINT DF_jenis_pelanggaran_Fine DEFAULT 0,
    IsActive BIT NOT NULL CONSTRAINT DF_jenis_pelanggaran_Active DEFAULT 1,
    CreatedAt DATETIME2(3) NOT NULL CONSTRAINT DF_jenis_pelanggaran_CreatedAt DEFAULT SYSUTCDATETIME(),
    CreatedBy UNIQUEIDENTIFIER NULL,
    CreatedByActorType AS (CONVERT(NVARCHAR(20), N'SUPER_ADMIN')) PERSISTED,
    CONSTRAINT PK_jenis_pelanggaran PRIMARY KEY (ViolationTypeId),
    CONSTRAINT UQ_jenis_pelanggaran_Name UNIQUE (Name),
    CONSTRAINT FK_jenis_pelanggaran_aktor
        FOREIGN KEY (CreatedBy, CreatedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),    
    CONSTRAINT CK_jenis_pelanggaran_Fine CHECK (FineAmount > 0)
);

-- --------------------------------------------------------------
-- 17. pelanggaran_penghuni
-- --------------------------------------------------------------
CREATE TABLE dbo.pelanggaran_penghuni
(
    ViolationId UNIQUEIDENTIFIER NOT NULL CONSTRAINT DF_pelanggaran_penghuni_Id DEFAULT NEWID(),
    ResidentId UNIQUEIDENTIFIER NOT NULL,
    BranchId UNIQUEIDENTIFIER NOT NULL,
    ViolationTypeId UNIQUEIDENTIFIER NOT NULL,
    OccurredAt DATETIME2(3) NOT NULL CONSTRAINT DF_pelanggaran_penghuni_OccurredAt DEFAULT SYSUTCDATETIME(),
    FineAmount BIGINT NOT NULL,
    Notes NVARCHAR(1500) NULL,
    Status NVARCHAR(20) NOT NULL CONSTRAINT DF_pelanggaran_penghuni_Status DEFAULT N'DICATAT',
    RecordedBy UNIQUEIDENTIFIER NOT NULL,
    RecordedByActorType NVARCHAR(20) NOT NULL
        CONSTRAINT DF_pelanggaran_penghuni_RecordedByActorType DEFAULT N'OWNER',
    CONSTRAINT PK_pelanggaran_penghuni PRIMARY KEY (ViolationId),
    CONSTRAINT FK_pelanggaran_penghuni_resident FOREIGN KEY (ResidentId) REFERENCES dbo.penghuni(ResidentId),
    CONSTRAINT FK_pelanggaran_penghuni_branch FOREIGN KEY (BranchId) REFERENCES dbo.cabang(BranchId),
    CONSTRAINT FK_pelanggaran_penghuni_type FOREIGN KEY (ViolationTypeId) REFERENCES dbo.jenis_pelanggaran(ViolationTypeId),
    CONSTRAINT FK_pelanggaran_penghuni_recordedby
        FOREIGN KEY (RecordedBy, RecordedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_pelanggaran_penghuni_RecordedByActorType
        CHECK (RecordedByActorType IN (N'OWNER', N'SUPER_ADMIN')),
    CONSTRAINT CK_pelanggaran_penghuni_Fine CHECK (FineAmount >= 0),
    CONSTRAINT CK_pelanggaran_penghuni_Status CHECK (Status IN (N'DICATAT', N'DIBAYAR', N'DIBATALKAN'))
);
GO

CREATE INDEX IX_pelanggaran_penghuni_ResidentTime ON dbo.pelanggaran_penghuni (ResidentId, OccurredAt DESC);
CREATE INDEX IX_pelanggaran_penghuni_BranchStatus ON dbo.pelanggaran_penghuni (BranchId, Status, OccurredAt DESC);
GO

-- --------------------------------------------------------------
-- 18. riwayat_harga_sewa
-- --------------------------------------------------------------
CREATE TABLE dbo.riwayat_harga_sewa
(
    PriceHistoryId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_riwayat_harga_sewa_PriceHistoryId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    OldPrice BIGINT NOT NULL,
    NewPrice BIGINT NOT NULL,
    EffectiveAt DATETIME2 NOT NULL
        CONSTRAINT DF_riwayat_harga_sewa_EffectiveAt DEFAULT SYSDATETIME(),
    ChangedBy UNIQUEIDENTIFIER NOT NULL,
    ChangedByActorType NVARCHAR(20) NOT NULL
        CONSTRAINT DF_riwayat_harga_sewa_ChangedByActorType DEFAULT N'OWNER',

    CONSTRAINT PK_riwayat_harga_sewa PRIMARY KEY (PriceHistoryId),
    CONSTRAINT FK_riwayat_harga_sewa_room
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT FK_riwayat_harga_sewa_aktor
        FOREIGN KEY (ChangedBy, ChangedByActorType)
        REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_riwayat_harga_sewa_ChangedByActorType
        CHECK (ChangedByActorType IN (N'OWNER', N'SUPER_ADMIN')),
    CONSTRAINT CK_riwayat_harga_NewPrice CHECK (NewPrice > 0)
);

-- --------------------------------------------------------------
-- 16. audit_logs
-- --------------------------------------------------------------
CREATE TABLE dbo.audit_logs
(
    AuditId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_audit_logs_AuditId DEFAULT NEWID(),
    ActorType NVARCHAR(20) NOT NULL,
    ActorId UNIQUEIDENTIFIER NULL,
    EventType NVARCHAR(50) NOT NULL,
    ResourceType NVARCHAR(50) NOT NULL,
    ResourceId UNIQUEIDENTIFIER NULL,
    OccurredAt DATETIME2(3) NOT NULL
        CONSTRAINT DF_audit_logs_OccurredAt DEFAULT SYSDATETIME(),
    Result NVARCHAR(30) NOT NULL,
    Details NVARCHAR(MAX) NULL,

    CONSTRAINT PK_audit_logs PRIMARY KEY (AuditId),
    CONSTRAINT FK_audit_logs_aktor FOREIGN KEY (ActorId, ActorType) REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_audit_logs_ActorType CHECK (ActorType IN (N'SUPER_ADMIN', N'OWNER', N'RESIDENT', N'SYSTEM', N'ANONYMOUS')),
    CONSTRAINT CK_audit_logs_SystemActor CHECK
      ((ActorType IN (N'SYSTEM', N'ANONYMOUS') AND ActorId IS NULL)
       OR (ActorType IN (N'SUPER_ADMIN', N'OWNER', N'RESIDENT') AND ActorId IS NOT NULL))
);
GO

CREATE INDEX IX_audit_logs_ActorTime
    ON dbo.audit_logs (ActorId, OccurredAt);

CREATE INDEX IX_audit_logs_ResourceTime
    ON dbo.audit_logs (ResourceType, ResourceId, OccurredAt);
GO

-- --------------------------------------------------------------
-- 17. auth_sessions
-- --------------------------------------------------------------
CREATE TABLE dbo.auth_sessions
(
    SessionId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_auth_sessions_SessionId DEFAULT NEWID(),
    ActorType NVARCHAR(20) NOT NULL,
    ActorId UNIQUEIDENTIFIER NOT NULL,
    JtiHash NVARCHAR(255) NOT NULL,
    IssuedAt DATETIME2 NOT NULL
        CONSTRAINT DF_auth_sessions_IssuedAt DEFAULT SYSDATETIME(),
    LastActivityAt DATETIME2 NOT NULL
        CONSTRAINT DF_auth_sessions_LastActivityAt DEFAULT SYSDATETIME(),
    ExpiresAt DATETIME2 NOT NULL,
    RevokedAt DATETIME2 NULL,

    CONSTRAINT PK_auth_sessions PRIMARY KEY (SessionId),
    CONSTRAINT UQ_auth_sessions_JtiHash UNIQUE (JtiHash),
    CONSTRAINT FK_auth_sessions_aktor FOREIGN KEY (ActorId, ActorType) REFERENCES dbo.aktor_sistem(ActorId, ActorType),
    CONSTRAINT CK_auth_sessions_ActorType CHECK (ActorType IN (N'SUPER_ADMIN', N'OWNER', N'RESIDENT'))
);
GO

CREATE INDEX IX_auth_sessions_lookup
    ON dbo.auth_sessions (ActorType, ActorId, RevokedAt, ExpiresAt);
GO

-- --------------------------------------------------------------
-- 18. receipt_seq
-- --------------------------------------------------------------
CREATE TABLE dbo.receipt_seq
(
    SeqId BIGINT IDENTITY(1,1) NOT NULL,
    BranchId UNIQUEIDENTIFIER NOT NULL,
    YearMonth CHAR(6) NOT NULL,
    LastNumber INT NOT NULL
        CONSTRAINT DF_receipt_seq_LastNumber DEFAULT (0),

    CONSTRAINT PK_receipt_seq PRIMARY KEY (SeqId),
    CONSTRAINT UQ_receipt_seq_BranchMonth
        UNIQUE (BranchId, YearMonth),
    CONSTRAINT FK_receipt_seq_cabang
        FOREIGN KEY (BranchId) REFERENCES dbo.cabang(BranchId),

    CONSTRAINT CK_receipt_seq_YearMonth
        CHECK
        (
            YearMonth NOT LIKE '%[^0-9]%'
            AND SUBSTRING(YearMonth, 5, 2) BETWEEN '01' AND '12'
        ),
    CONSTRAINT CK_receipt_seq_LastNumber
        CHECK (LastNumber >= 0)
);
GO

-- --------------------------------------------------------------
-- 19. foto_kamar
-- --------------------------------------------------------------
CREATE TABLE dbo.foto_kamar
(
    PhotoId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_foto_kamar_PhotoId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    PhotoPath NVARCHAR(255) NOT NULL,
    Caption NVARCHAR(1500) NULL,
    SortOrder INT NOT NULL
        CONSTRAINT DF_foto_kamar_SortOrder DEFAULT 1,
    IsCover BIT NOT NULL
        CONSTRAINT DF_foto_kamar_IsCover DEFAULT 0,
    CreatedAt DATETIME2 NOT NULL
        CONSTRAINT DF_foto_kamar_CreatedAt DEFAULT SYSDATETIME(),

    CONSTRAINT PK_foto_kamar PRIMARY KEY (PhotoId),
    CONSTRAINT FK_foto_kamar_kamar
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT UQ_foto_kamar_Room_Sort UNIQUE (RoomId, SortOrder),
    CONSTRAINT CK_foto_kamar_SortOrder CHECK (SortOrder >= 1),
    CONSTRAINT CK_foto_kamar_PhotoPath
        CHECK (LEN(LTRIM(RTRIM(PhotoPath))) > 0)
);
GO

-- Satu foto sampul per kamar.
CREATE UNIQUE INDEX UX_foto_kamar_Cover
    ON dbo.foto_kamar (RoomId)
    WHERE IsCover = 1;
GO

-- --------------------------------------------------------------
-- 20. keluhan_fasilitas
-- --------------------------------------------------------------
CREATE TABLE dbo.keluhan_fasilitas
(
    ComplaintId UNIQUEIDENTIFIER NOT NULL
        CONSTRAINT DF_keluhan_fasilitas_ComplaintId DEFAULT NEWID(),
    RoomId UNIQUEIDENTIFIER NOT NULL,
    ResidentId UNIQUEIDENTIFIER NOT NULL,
    FacilityId UNIQUEIDENTIFIER NULL,
    ServiceId UNIQUEIDENTIFIER NULL,
    Description NVARCHAR(1500) NOT NULL,
    PhotoPath NVARCHAR(255) NULL,
    Status NVARCHAR(15) NOT NULL
        CONSTRAINT DF_keluhan_fasilitas_Status DEFAULT N'BARU',
    OwnerNote NVARCHAR(500) NULL,
    CreatedAt DATETIME2 NOT NULL
        CONSTRAINT DF_keluhan_fasilitas_CreatedAt DEFAULT SYSDATETIME(),
    UpdatedAt DATETIME2 NOT NULL
        CONSTRAINT DF_keluhan_fasilitas_UpdatedAt DEFAULT SYSDATETIME(),
    ResolvedAt DATETIME2 NULL,

    CONSTRAINT PK_keluhan_fasilitas PRIMARY KEY (ComplaintId),
    CONSTRAINT FK_keluhan_fasilitas_kamar
        FOREIGN KEY (RoomId) REFERENCES dbo.kamar(RoomId),
    CONSTRAINT FK_keluhan_fasilitas_penghuni
        FOREIGN KEY (ResidentId) REFERENCES dbo.penghuni(ResidentId),
    CONSTRAINT FK_keluhan_fasilitas_fasilitas
        FOREIGN KEY (FacilityId) REFERENCES dbo.fasilitas_kamar(FacilityId),
    CONSTRAINT FK_keluhan_fasilitas_servis
        FOREIGN KEY (ServiceId) REFERENCES dbo.riwayat_servis(ServiceId),
    CONSTRAINT CK_keluhan_Status
        CHECK (Status IN (N'BARU', N'DIPROSES', N'SELESAI', N'DITOLAK')),
    CONSTRAINT CK_keluhan_Description
        CHECK (LEN(LTRIM(RTRIM(Description))) > 0),
    -- Penolakan wajib alasan.
    CONSTRAINT CK_keluhan_RejectNote
        CHECK (Status <> N'DITOLAK'
               OR LEN(LTRIM(RTRIM(COALESCE(OwnerNote, N'')))) > 0),
    -- ResolvedAt terisi tepat saat status akhir.
    CONSTRAINT CK_keluhan_ResolvedAt
        CHECK ((Status IN (N'SELESAI', N'DITOLAK') AND ResolvedAt IS NOT NULL)
               OR (Status IN (N'BARU', N'DIPROSES') AND ResolvedAt IS NULL))
);
GO

-- Satu keluhan terbuka per fasilitas per penghuni.
CREATE UNIQUE INDEX UX_keluhan_OpenPerFacility
    ON dbo.keluhan_fasilitas (ResidentId, FacilityId)
    WHERE FacilityId IS NOT NULL
      AND Status IN (N'BARU', N'DIPROSES');

CREATE INDEX IX_keluhan_Room_Status
    ON dbo.keluhan_fasilitas (RoomId, Status, CreatedAt);
GO

-- ==============================================================
-- VERIFIKASI STRUKTUR
-- ==============================================================

SELECT
    DB_NAME() AS DatabaseName,
    COUNT(*) AS TotalApplicationTables
FROM sys.tables
WHERE schema_id = SCHEMA_ID(N'dbo');

SELECT
    COUNT(*) AS TotalForeignKeys
FROM sys.foreign_keys
WHERE is_ms_shipped = 0;

IF (SELECT COUNT(*) FROM sys.foreign_keys WHERE is_ms_shipped = 0) <> 36
    THROW 51106, 'Jumlah foreign key tidak sesuai target 36.', 1;

IF (SELECT COUNT(*) FROM sys.tables WHERE schema_id = SCHEMA_ID(N'dbo')) <> 25
    THROW 51105, 'Jumlah tabel tidak sesuai target 25 tabel.', 1;

PRINT '01_schema_smbd.sql selesai dibuat pada database aprilia_kost_smbd.';
GO