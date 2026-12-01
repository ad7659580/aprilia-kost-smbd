-- =====================================================================
-- SCRIPT MIGRASI DATA: RSI (aprilia_kost) -> SMBD (target staging)
-- Target eksekusi  : aprilia_kost_migration_test_v1 (BUKAN produksi)
-- Sumber data      : aprilia_kost (READ-ONLY)
-- Tanggal diperbarui: 2026-12-01
-- =====================================================================
-- URUTAN MIGRASI (berdasarkan FK dependency):
--   1. aktor_sistem          (foundation semua FK actor)
--   2. akun_pemilik          (depends: aktor_sistem OWNER)
--   3. penghuni              (depends: aktor_sistem RESIDENT)
--   4. cabang
--   5. kamar                 (depends: cabang)
--   6. fasilitas_kamar       (depends: kamar)
--   7. foto_kamar            (depends: kamar)
--   8. riwayat_harga_sewa    (depends: kamar, aktor_sistem)
--   9. booking               (depends: kamar)
--  10. check_ins             (depends: kamar, penghuni, booking)
--  11. check_outs            (depends: check_ins, aktor_sistem)
--  12. tagihan               (depends: check_ins)
--  13. pembayaran            (depends: tagihan, aktor_sistem)
--  14. kuitansi              (depends: pembayaran, booking)
--  15. receipt_seq           (depends: cabang)
--  16. pengeluaran           (depends: cabang, aktor_sistem)
--  17. pengaturan_sistem     (depends: cabang)
--  18. riwayat_servis        (depends: kamar)
--  19. keluhan_fasilitas     (depends: kamar, penghuni, fasilitas_kamar, riwayat_servis)
--  20. audit_logs            (normalisasi ActorType jika ActorId NULL)
--  21. regulasi_global & jenis_pelanggaran (default minimal jika kosong)
--  Catatan: auth_sessions (21 baris RSI) TIDAK dimigrasi agar sesi lama
--           tidak terbawa lintas arsitektur; user login ulang di sistem baru.
-- =====================================================================

USE [aprilia_kost_migration_test_v1];
GO

IF DB_NAME() <> N'aprilia_kost_migration_test_v1'
    THROW 51099, 'Script migrasi hanya boleh dijalankan pada aprilia_kost_migration_test_v1.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- =====================================================================
-- PREFLIGHT: Pastikan schema sudah dibangun di target
-- =====================================================================
IF OBJECT_ID(N'dbo.aktor_sistem', N'U') IS NULL
    THROW 51000, 'Schema belum dibangun. Jalankan 01_schema_smbd.sql terlebih dahulu.', 1;

IF OBJECT_ID(N'dbo.akun_pemilik', N'U') IS NULL
    THROW 51000, 'Tabel dbo.akun_pemilik tidak ditemukan.', 1;

PRINT N'[OK] Preflight schema lulus.';
GO

-- =====================================================================
-- PREFLIGHT: Hitung baris sumber RSI sebelum migrasi
-- =====================================================================
PRINT N'';
PRINT N'=== AUDIT BARIS SUMBER (aprilia_kost) SEBELUM MIGRASI ===';
SELECT
    'akun_pemilik'       AS Tabel, (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[akun_pemilik])       AS BarisRSI UNION ALL SELECT
    'penghuni',                    (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[penghuni])                        UNION ALL SELECT
    'cabang',                      (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[cabang])                          UNION ALL SELECT
    'kamar',                       (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[kamar])                           UNION ALL SELECT
    'fasilitas_kamar',             (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[fasilitas_kamar])                 UNION ALL SELECT
    'foto_kamar',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[foto_kamar])                      UNION ALL SELECT
    'riwayat_harga_sewa',          (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[riwayat_harga_sewa])              UNION ALL SELECT
    'booking',                     (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[booking])                         UNION ALL SELECT
    'check_ins',                   (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[check_ins])                       UNION ALL SELECT
    'check_outs',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[check_outs])                      UNION ALL SELECT
    'tagihan',                     (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[tagihan])                         UNION ALL SELECT
    'pembayaran',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pembayaran])                      UNION ALL SELECT
    'kuitansi',                    (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[kuitansi])                        UNION ALL SELECT
    'receipt_seq',                 (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[receipt_seq])                     UNION ALL SELECT
    'pengeluaran',                 (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pengeluaran])                     UNION ALL SELECT
    'pengaturan_sistem',           (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pengaturan_sistem])               UNION ALL SELECT
    'riwayat_servis',              (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[riwayat_servis])                  UNION ALL SELECT
    'keluhan_fasilitas',           (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[keluhan_fasilitas])               UNION ALL SELECT
    'audit_logs',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[audit_logs]);
GO

-- =====================================================================
-- MULAI TRANSAKSI MIGRASI DENGAN TRY/CATCH
-- =====================================================================
BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SYSTEM';
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    PRINT N'';
    PRINT N'=== LANGKAH 1: aktor_sistem ===';

    INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
    SELECT src.OwnerId, N'OWNER'
    FROM [aprilia_kost].[dbo].[akun_pemilik] src
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem t
        WHERE t.ActorId = src.OwnerId AND t.ActorType = N'OWNER'
    );
    PRINT N'  OWNER disisipkan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
    SELECT src.ResidentId, N'RESIDENT'
    FROM [aprilia_kost].[dbo].[penghuni] src
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem t
        WHERE t.ActorId = src.ResidentId AND t.ActorType = N'RESIDENT'
    );
    PRINT N'  RESIDENT disisipkan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    IF NOT EXISTS (SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN')
    BEGIN
        DECLARE @sa_id UNIQUEIDENTIFIER = '00000000-0000-4000-8000-000000000001';
        INSERT INTO dbo.aktor_sistem (ActorId, ActorType) VALUES (@sa_id, N'SUPER_ADMIN');
        INSERT INTO dbo.akun_super_admin (SuperAdminId, Username, PasswordHash, FullName, LockOutFields, Active)
        VALUES (@sa_id, N'super_admin',
                N'$2b$12$SYkWPzeoRi5/XOGsL6zKl.ctvcNh6Q7HUzU62y69sDxO96kCaMDYW',
                N'Super Administrator', NULL, 1);
        PRINT N'  SUPER_ADMIN dibuat (default password SuperAdmin@123 — WAJIB DIUBAH di produksi).';
    END
    ELSE
        PRINT N'  SUPER_ADMIN sudah ada, dilewati.';

    PRINT N'';
    PRINT N'=== LANGKAH 2: akun_pemilik ===';
    INSERT INTO dbo.akun_pemilik (OwnerId, Username, PasswordHash, FullName, LockOutFields, Active)
    SELECT src.OwnerId, src.Username, src.PasswordHash, src.FullName, src.LockOutFields, src.Active
    FROM [aprilia_kost].[dbo].[akun_pemilik] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.akun_pemilik t WHERE t.OwnerId = src.OwnerId);
    PRINT N'  akun_pemilik dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 3: penghuni ===';
    INSERT INTO dbo.penghuni (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active, LockOutFields)
    SELECT src.ResidentId, src.FullName, src.Gender, src.WhatsApp, src.PinEncrypted, src.Active, src.LockOutFields
    FROM [aprilia_kost].[dbo].[penghuni] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.penghuni t WHERE t.ResidentId = src.ResidentId);
    PRINT N'  penghuni dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 4: cabang ===';
    INSERT INTO dbo.cabang (BranchId, BranchCode, Name, Address, BoardingType)
    SELECT src.BranchId, src.BranchCode, src.Name, src.Address, src.BoardingType
    FROM [aprilia_kost].[dbo].[cabang] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.cabang t WHERE t.BranchId = src.BranchId);
    PRINT N'  cabang dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 5: kamar ===';
    INSERT INTO dbo.kamar (RoomId, BranchId, RoomNo, RentPrice, RoomType, Area, OccupancyStatus)
    SELECT src.RoomId, src.BranchId, src.RoomNo, src.RentPrice, src.RoomType, src.Area, src.OccupancyStatus
    FROM [aprilia_kost].[dbo].[kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.kamar t WHERE t.RoomId = src.RoomId);
    PRINT N'  kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 6: fasilitas_kamar ===';
    INSERT INTO dbo.fasilitas_kamar (FacilityId, RoomId, FacilityType, Quantity, Condition)
    SELECT src.FacilityId, src.RoomId, src.FacilityType, src.Quantity, src.Condition
    FROM [aprilia_kost].[dbo].[fasilitas_kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.fasilitas_kamar t WHERE t.FacilityId = src.FacilityId);
    PRINT N'  fasilitas_kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 7: foto_kamar ===';
    INSERT INTO dbo.foto_kamar (PhotoId, RoomId, PhotoPath, Caption, SortOrder, IsCover, CreatedAt)
    SELECT src.PhotoId, src.RoomId, src.PhotoPath, src.Caption, src.SortOrder, src.IsCover, src.CreatedAt
    FROM [aprilia_kost].[dbo].[foto_kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.foto_kamar t WHERE t.PhotoId = src.PhotoId);
    PRINT N'  foto_kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 8: riwayat_harga_sewa ===';
    INSERT INTO dbo.riwayat_harga_sewa (PriceHistoryId, RoomId, OldPrice, NewPrice, EffectiveAt, ChangedBy, ChangedByActorType)
    SELECT src.PriceHistoryId, src.RoomId, src.OldPrice, src.NewPrice, src.EffectiveAt, src.ChangedBy, N'OWNER'
    FROM [aprilia_kost].[dbo].[riwayat_harga_sewa] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.riwayat_harga_sewa t WHERE t.PriceHistoryId = src.PriceHistoryId);
    PRINT N'  riwayat_harga_sewa dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 9: booking ===';
    INSERT INTO dbo.booking (BookingId, RoomId, CandidateName, Contact, Gender, Period,
                             PlannedCheckin, DPAmount, DPDate, DPStatus, Status, Deadline, CancelledAt)
    SELECT src.BookingId, src.RoomId, src.CandidateName, src.Contact, src.Gender, src.Period,
           src.PlannedCheckin, src.DPAmount, src.DPDate, src.DPStatus, src.Status, src.Deadline, src.CancelledAt
    FROM [aprilia_kost].[dbo].[booking] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.booking t WHERE t.BookingId = src.BookingId);
    PRINT N'  booking dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 10: check_ins ===';
    INSERT INTO dbo.check_ins (CheckInId, RoomId, ResidentId, BookingId, StartDate, EndDate, Period, ContinuationStatus)
    SELECT src.CheckInId, src.RoomId, src.ResidentId, src.BookingId, src.StartDate, src.EndDate,
           src.Period, src.ContinuationStatus
    FROM [aprilia_kost].[dbo].[check_ins] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.check_ins t WHERE t.CheckInId = src.CheckInId);
    PRINT N'  check_ins dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 11: check_outs ===';
    INSERT INTO dbo.check_outs (CheckOutId, CheckInId, CheckOutDate, RecordedBy, RecordedByActorType, CreatedAt)
    SELECT src.CheckOutId, src.CheckInId, src.CheckOutDate, src.RecordedBy, N'OWNER', src.CreatedAt
    FROM [aprilia_kost].[dbo].[check_outs] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.check_outs t WHERE t.CheckOutId = src.CheckOutId);
    PRINT N'  check_outs dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 12: tagihan ===';
    INSERT INTO dbo.tagihan (InvoiceId, CheckInId, StartDate, EndDate, TotalAmount, Period, DPApplied, DueDate, Status)
    SELECT src.InvoiceId, src.CheckInId, src.StartDate, src.EndDate, src.TotalAmount, src.Period,
           src.DPApplied, src.DueDate, src.Status
    FROM [aprilia_kost].[dbo].[tagihan] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.tagihan t WHERE t.InvoiceId = src.InvoiceId);
    PRINT N'  tagihan dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 13: pembayaran ===';
    INSERT INTO dbo.pembayaran (PaymentId, InvoiceId, Amount, Method, SubmittedAt, Period,
                                ProofPath, RejectionReason, VerifiedAt, VerifiedBy,
                                VerifiedByActorType, VerificationStatus)
    SELECT
        src.PaymentId, src.InvoiceId, src.Amount, src.Method, src.SubmittedAt, src.Period,
        src.ProofPath, src.RejectionReason, src.VerifiedAt,
        CASE WHEN src.VerificationStatus IN (N'TERVERIFIKASI', N'DITOLAK') THEN src.VerifiedBy ELSE NULL END,
        CASE WHEN src.VerificationStatus IN (N'TERVERIFIKASI', N'DITOLAK') THEN N'OWNER' ELSE NULL END,
        src.VerificationStatus
    FROM [aprilia_kost].[dbo].[pembayaran] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.pembayaran t WHERE t.PaymentId = src.PaymentId);
    PRINT N'  pembayaran dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 14: kuitansi ===';
    INSERT INTO dbo.kuitansi (ReceiptId, PaymentId, BookingId, ReceiptNo, Type, IssuedAt, PdfPath, GenerationStatus)
    SELECT
        src.ReceiptId, src.PaymentId, src.BookingId, src.ReceiptNo, src.Type, src.IssuedAt, src.PdfPath,
        CASE src.GenerationStatus
            WHEN N'READY'   THEN N'DONE'
            WHEN N'SUCCESS' THEN N'DONE'
            WHEN N'PENDING' THEN N'PENDING'
            ELSE                 N'FAILED'
        END
    FROM [aprilia_kost].[dbo].[kuitansi] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.kuitansi t WHERE t.ReceiptId = src.ReceiptId);
    PRINT N'  kuitansi dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 15: receipt_seq ===';
    SET IDENTITY_INSERT dbo.receipt_seq ON;
    INSERT INTO dbo.receipt_seq (SeqId, BranchId, YearMonth, LastNumber)
    SELECT src.SeqId, src.BranchId, src.YearMonth, src.LastNumber
    FROM [aprilia_kost].[dbo].[receipt_seq] src
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.receipt_seq t
        WHERE t.BranchId = src.BranchId AND t.YearMonth = src.YearMonth
    );
    PRINT N'  receipt_seq dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));
    SET IDENTITY_INSERT dbo.receipt_seq OFF;

    PRINT N'';
    PRINT N'=== LANGKAH 16: pengeluaran ===';
    IF EXISTS (SELECT 1 FROM [aprilia_kost].[dbo].[pengeluaran])
    BEGIN
        -- trg_audit_pengeluaran_insert mewajibkan SESSION_CONTEXT OWNER/SUPER_ADMIN yang cocok dengan RecordedBy
        DECLARE @exp_owner UNIQUEIDENTIFIER = (SELECT TOP 1 OwnerId FROM dbo.akun_pemilik WHERE Active = 1);
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
        EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = @exp_owner;

        INSERT INTO dbo.pengeluaran (ExpenseId, BranchId, ExpenseDate, Category, Amount, Description,
                                     RecordedBy, RecordedByActorType)
        SELECT src.ExpenseId, src.BranchId, src.ExpenseDate, src.Category, src.Amount, src.Description,
               @exp_owner, N'OWNER'
        FROM [aprilia_kost].[dbo].[pengeluaran] src
        WHERE NOT EXISTS (SELECT 1 FROM dbo.pengeluaran t WHERE t.ExpenseId = src.ExpenseId);
        PRINT N'  pengeluaran dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SYSTEM';
        EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;
    END
    ELSE
        PRINT N'  pengeluaran dimigrasikan: 0 (sumber kosong).';

    PRINT N'';
    PRINT N'=== LANGKAH 17: pengaturan_sistem ===';
    INSERT INTO dbo.pengaturan_sistem (SettingId, BranchId, ConfirmationDays, CancellationDays, ReminderDays, BankAccount, OwnerWhatsApp)
    SELECT src.SettingId, src.BranchId, src.ConfirmationDays, src.CancellationDays, src.ReminderDays, src.BankAccount, src.OwnerWhatsApp
    FROM [aprilia_kost].[dbo].[pengaturan_sistem] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.pengaturan_sistem t WHERE t.SettingId = src.SettingId);
    PRINT N'  pengaturan_sistem dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 18: riwayat_servis ===';
    INSERT INTO dbo.riwayat_servis (ServiceId, RoomId, ServiceDate, Description, Cost, Status, Note)
    SELECT src.ServiceId, src.RoomId, src.ServiceDate, src.Description, src.Cost, src.Status, src.Note
    FROM [aprilia_kost].[dbo].[riwayat_servis] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.riwayat_servis t WHERE t.ServiceId = src.ServiceId);
    PRINT N'  riwayat_servis dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 19: keluhan_fasilitas ===';
    INSERT INTO dbo.keluhan_fasilitas (ComplaintId, RoomId, ResidentId, FacilityId, ServiceId,
                                       Description, PhotoPath, Status, OwnerNote,
                                       CreatedAt, UpdatedAt, ResolvedAt)
    SELECT src.ComplaintId, src.RoomId, src.ResidentId, src.FacilityId, src.ServiceId,
           src.Description, src.PhotoPath, src.Status, src.OwnerNote,
           src.CreatedAt, src.UpdatedAt, src.ResolvedAt
    FROM [aprilia_kost].[dbo].[keluhan_fasilitas] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.keluhan_fasilitas t WHERE t.ComplaintId = src.ComplaintId);
    PRINT N'  keluhan_fasilitas dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 20: audit_logs ===';
    -- Normalisasi ActorType: jika ActorId NULL namun ActorType = OWNER/RESIDENT/SUPER_ADMIN,
    -- ubah ke ANONYMOUS agar memenuhi CK_audit_logs_SystemActor.
    INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
    SELECT
        src.AuditId,
        CASE
            WHEN src.ActorId IS NULL AND src.ActorType IN (N'OWNER', N'RESIDENT', N'SUPER_ADMIN') THEN N'ANONYMOUS'
            ELSE src.ActorType
        END,
        src.ActorId,
        src.EventType,
        src.ResourceType,
        src.ResourceId,
        src.OccurredAt,
        src.Result,
        src.Details
    FROM [aprilia_kost].[dbo].[audit_logs] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.audit_logs t WHERE t.AuditId = src.AuditId);
    PRINT N'  audit_logs dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    PRINT N'';
    PRINT N'=== LANGKAH 21: regulasi_global & jenis_pelanggaran (default minimal) ===';
    DECLARE @sa_actor UNIQUEIDENTIFIER = (SELECT TOP 1 ActorId FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN');

    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'LATE_PAYMENT_FINE_PER_DAY')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES (NEWID(), N'LATE_PAYMENT_FINE_PER_DAY', N'10000',
                N'Denda per hari keterlambatan pembayaran tagihan kost', 1, @sa_actor);

    IF NOT EXISTS (SELECT 1 FROM dbo.regulasi_global WHERE RegulationKey = N'MAX_GUEST_OVERNIGHT')
        INSERT INTO dbo.regulasi_global (RegulationId, RegulationKey, RegulationValue, Description, IsActive, UpdatedBy)
        VALUES (NEWID(), N'MAX_GUEST_OVERNIGHT', N'2',
                N'Jumlah maksimum malam tamu boleh menginap per bulan', 1, @sa_actor);
    PRINT N'  regulasi_global selesai.';

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Keterlambatan Pembayaran')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES (NEWID(), N'Keterlambatan Pembayaran', N'Penghuni terlambat membayar tagihan', 50000, 1, @sa_actor);

    IF NOT EXISTS (SELECT 1 FROM dbo.jenis_pelanggaran WHERE Name = N'Kerusakan Fasilitas Kamar')
        INSERT INTO dbo.jenis_pelanggaran (ViolationTypeId, Name, Description, FineAmount, IsActive, CreatedBy)
        VALUES (NEWID(), N'Kerusakan Fasilitas Kamar', N'Kerusakan inventaris kamar akibat kelalaian penghuni', 150000, 1, @sa_actor);
    PRINT N'  jenis_pelanggaran selesai.';

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    COMMIT TRANSACTION;
    PRINT N'';
    PRINT N'[OK] Migrasi RSI -> staging berhasil di-commit.';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0
        ROLLBACK TRANSACTION;

    SET IDENTITY_INSERT dbo.receipt_seq OFF;

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    THROW;
END CATCH;
GO

-- =====================================================================
-- REKONSILIASI JUMLAH BARIS SUMBER (aprilia_kost) VS TARGET (staging)
-- =====================================================================
PRINT N'';
PRINT N'=== REKONSILIASI BARIS SUMBER VS TARGET ===';
SELECT
    v.Tabel,
    v.BarisRSI,
    v.BarisTarget,
    CASE WHEN v.BarisTarget >= v.BarisRSI THEN N'OK' ELSE N'MISMATCH' END AS Status
FROM (
    SELECT 'akun_pemilik'       AS Tabel, (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[akun_pemilik])       AS BarisRSI, (SELECT COUNT(*) FROM dbo.akun_pemilik)       AS BarisTarget UNION ALL
    SELECT 'penghuni',                    (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[penghuni]),                      (SELECT COUNT(*) FROM dbo.penghuni)                     UNION ALL
    SELECT 'cabang',                      (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[cabang]),                        (SELECT COUNT(*) FROM dbo.cabang)                       UNION ALL
    SELECT 'kamar',                       (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[kamar]),                         (SELECT COUNT(*) FROM dbo.kamar)                        UNION ALL
    SELECT 'fasilitas_kamar',             (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[fasilitas_kamar]),               (SELECT COUNT(*) FROM dbo.fasilitas_kamar)              UNION ALL
    SELECT 'foto_kamar',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[foto_kamar]),                    (SELECT COUNT(*) FROM dbo.foto_kamar)                   UNION ALL
    SELECT 'riwayat_harga_sewa',          (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[riwayat_harga_sewa]),            (SELECT COUNT(*) FROM dbo.riwayat_harga_sewa)         UNION ALL
    SELECT 'booking',                     (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[booking]),                       (SELECT COUNT(*) FROM dbo.booking)                      UNION ALL
    SELECT 'check_ins',                   (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[check_ins]),                     (SELECT COUNT(*) FROM dbo.check_ins)                    UNION ALL
    SELECT 'check_outs',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[check_outs]),                    (SELECT COUNT(*) FROM dbo.check_outs)                   UNION ALL
    SELECT 'tagihan',                     (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[tagihan]),                       (SELECT COUNT(*) FROM dbo.tagihan)                      UNION ALL
    SELECT 'pembayaran',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pembayaran]),                    (SELECT COUNT(*) FROM dbo.pembayaran)                   UNION ALL
    SELECT 'kuitansi',                    (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[kuitansi]),                      (SELECT COUNT(*) FROM dbo.kuitansi)                     UNION ALL
    SELECT 'receipt_seq',                 (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[receipt_seq]),                   (SELECT COUNT(*) FROM dbo.receipt_seq)                  UNION ALL
    SELECT 'pengeluaran',                 (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pengeluaran]),                   (SELECT COUNT(*) FROM dbo.pengeluaran)                  UNION ALL
    SELECT 'pengaturan_sistem',           (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[pengaturan_sistem]),             (SELECT COUNT(*) FROM dbo.pengaturan_sistem)            UNION ALL
    SELECT 'riwayat_servis',              (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[riwayat_servis]),                (SELECT COUNT(*) FROM dbo.riwayat_servis)               UNION ALL
    SELECT 'keluhan_fasilitas',           (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[keluhan_fasilitas]),             (SELECT COUNT(*) FROM dbo.keluhan_fasilitas)            UNION ALL
    SELECT 'audit_logs',                  (SELECT COUNT(*) FROM [aprilia_kost].[dbo].[audit_logs]),                    (SELECT COUNT(*) FROM dbo.audit_logs)
) v;
GO
