-- =====================================================================
-- SCRIPT MIGRASI DATA PRODUKSI: RSI (aprilia_kost) -> SMBD (aprilia_kost_smbd)
-- Target eksekusi  : aprilia_kost_smbd (DATABASE FINAL PRODUKSI)
-- Sumber data      : aprilia_kost (READ-ONLY)
-- Prasyarat wajib  : Jalankan 01..05_smbd.sql + 07_bootstrap_prod_superadmin.sql
--                    TERLEBIH DAHULU sebelum script ini.
--                    Script ini TIDAK membuat akun SUPER_ADMIN baru.
-- =====================================================================

USE [aprilia_kost_smbd];
GO

IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Script migrasi produksi hanya boleh dijalankan pada aprilia_kost_smbd.', 1;
GO

SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

-- =====================================================================
-- PREFLIGHT: Schema & akun SUPER_ADMIN wajib sudah ada dari 07_bootstrap
-- =====================================================================
IF OBJECT_ID(N'dbo.aktor_sistem', N'U') IS NULL
    THROW 51000, 'Schema belum dibangun. Jalankan 01..05_smbd.sql terlebih dahulu.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN')
   OR NOT EXISTS (SELECT 1 FROM dbo.akun_super_admin)
    THROW 51097, 'Akun SUPER_ADMIN belum tersedia. Jalankan db/07_bootstrap_prod_superadmin.sql terlebih dahulu.', 1;

PRINT N'[OK] Preflight schema & bootstrap SUPER_ADMIN lulus.';
GO

-- =====================================================================
-- MULAI TRANSAKSI MIGRASI PRODUKSI DENGAN TRY/CATCH
-- =====================================================================
BEGIN TRY
    BEGIN TRANSACTION;

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SYSTEM';
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    -- 1. aktor_sistem (OWNER & RESIDENT dari RSI; SUPER_ADMIN sudah ada dari 07_bootstrap)
    INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
    SELECT src.OwnerId, N'OWNER'
    FROM [aprilia_kost].[dbo].[akun_pemilik] src
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem t
        WHERE t.ActorId = src.OwnerId AND t.ActorType = N'OWNER'
    );
    PRINT N'  OWNER disisipkan ke aktor_sistem: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    INSERT INTO dbo.aktor_sistem (ActorId, ActorType)
    SELECT src.ResidentId, N'RESIDENT'
    FROM [aprilia_kost].[dbo].[penghuni] src
    WHERE NOT EXISTS (
        SELECT 1 FROM dbo.aktor_sistem t
        WHERE t.ActorId = src.ResidentId AND t.ActorType = N'RESIDENT'
    );
    PRINT N'  RESIDENT disisipkan ke aktor_sistem: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 2. akun_pemilik
    INSERT INTO dbo.akun_pemilik (OwnerId, Username, PasswordHash, FullName, LockOutFields, Active)
    SELECT src.OwnerId, src.Username, src.PasswordHash, src.FullName, src.LockOutFields, src.Active
    FROM [aprilia_kost].[dbo].[akun_pemilik] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.akun_pemilik t WHERE t.OwnerId = src.OwnerId);
    PRINT N'  akun_pemilik dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 3. penghuni
    INSERT INTO dbo.penghuni (ResidentId, FullName, Gender, WhatsApp, PinEncrypted, Active, LockOutFields)
    SELECT src.ResidentId, src.FullName, src.Gender, src.WhatsApp, src.PinEncrypted, src.Active, src.LockOutFields
    FROM [aprilia_kost].[dbo].[penghuni] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.penghuni t WHERE t.ResidentId = src.ResidentId);
    PRINT N'  penghuni dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 4. cabang
    INSERT INTO dbo.cabang (BranchId, BranchCode, Name, Address, BoardingType)
    SELECT src.BranchId, src.BranchCode, src.Name, src.Address, src.BoardingType
    FROM [aprilia_kost].[dbo].[cabang] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.cabang t WHERE t.BranchId = src.BranchId);
    PRINT N'  cabang dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 5. kamar
    INSERT INTO dbo.kamar (RoomId, BranchId, RoomNo, RentPrice, RoomType, Area, OccupancyStatus)
    SELECT src.RoomId, src.BranchId, src.RoomNo, src.RentPrice, src.RoomType, src.Area, src.OccupancyStatus
    FROM [aprilia_kost].[dbo].[kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.kamar t WHERE t.RoomId = src.RoomId);
    PRINT N'  kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 6. fasilitas_kamar
    INSERT INTO dbo.fasilitas_kamar (FacilityId, RoomId, FacilityType, Quantity, Condition)
    SELECT src.FacilityId, src.RoomId, src.FacilityType, src.Quantity, src.Condition
    FROM [aprilia_kost].[dbo].[fasilitas_kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.fasilitas_kamar t WHERE t.FacilityId = src.FacilityId);
    PRINT N'  fasilitas_kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 7. foto_kamar
    INSERT INTO dbo.foto_kamar (PhotoId, RoomId, PhotoPath, Caption, SortOrder, IsCover, CreatedAt)
    SELECT src.PhotoId, src.RoomId, src.PhotoPath, src.Caption, src.SortOrder, src.IsCover, src.CreatedAt
    FROM [aprilia_kost].[dbo].[foto_kamar] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.foto_kamar t WHERE t.PhotoId = src.PhotoId);
    PRINT N'  foto_kamar dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 8. riwayat_harga_sewa
    INSERT INTO dbo.riwayat_harga_sewa (PriceHistoryId, RoomId, OldPrice, NewPrice, EffectiveAt, ChangedBy, ChangedByActorType)
    SELECT src.PriceHistoryId, src.RoomId, src.OldPrice, src.NewPrice, src.EffectiveAt, src.ChangedBy, N'OWNER'
    FROM [aprilia_kost].[dbo].[riwayat_harga_sewa] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.riwayat_harga_sewa t WHERE t.PriceHistoryId = src.PriceHistoryId);
    PRINT N'  riwayat_harga_sewa dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 9. booking
    INSERT INTO dbo.booking (BookingId, RoomId, CandidateName, Contact, Gender, Period,
                             PlannedCheckin, DPAmount, DPDate, DPStatus, Status, Deadline, CancelledAt)
    SELECT src.BookingId, src.RoomId, src.CandidateName, src.Contact, src.Gender, src.Period,
           src.PlannedCheckin, src.DPAmount, src.DPDate, src.DPStatus, src.Status, src.Deadline, src.CancelledAt
    FROM [aprilia_kost].[dbo].[booking] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.booking t WHERE t.BookingId = src.BookingId);
    PRINT N'  booking dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 10. check_ins
    INSERT INTO dbo.check_ins (CheckInId, RoomId, ResidentId, BookingId, StartDate, EndDate, Period, ContinuationStatus)
    SELECT src.CheckInId, src.RoomId, src.ResidentId, src.BookingId, src.StartDate, src.EndDate,
           src.Period, src.ContinuationStatus
    FROM [aprilia_kost].[dbo].[check_ins] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.check_ins t WHERE t.CheckInId = src.CheckInId);
    PRINT N'  check_ins dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 11. check_outs
    INSERT INTO dbo.check_outs (CheckOutId, CheckInId, CheckOutDate, RecordedBy, RecordedByActorType, CreatedAt)
    SELECT src.CheckOutId, src.CheckInId, src.CheckOutDate, src.RecordedBy, N'OWNER', src.CreatedAt
    FROM [aprilia_kost].[dbo].[check_outs] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.check_outs t WHERE t.CheckOutId = src.CheckOutId);
    PRINT N'  check_outs dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 12. tagihan
    INSERT INTO dbo.tagihan (InvoiceId, CheckInId, StartDate, EndDate, TotalAmount, Period, DPApplied, DueDate, Status)
    SELECT src.InvoiceId, src.CheckInId, src.StartDate, src.EndDate, src.TotalAmount, src.Period,
           src.DPApplied, src.DueDate, src.Status
    FROM [aprilia_kost].[dbo].[tagihan] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.tagihan t WHERE t.InvoiceId = src.InvoiceId);
    PRINT N'  tagihan dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 13. pembayaran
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

    -- 14. kuitansi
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

    -- 15. receipt_seq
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

    -- 16. pengeluaran
    IF EXISTS (SELECT 1 FROM [aprilia_kost].[dbo].[pengeluaran])
    BEGIN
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

    -- 17. pengaturan_sistem
    INSERT INTO dbo.pengaturan_sistem (SettingId, BranchId, ConfirmationDays, CancellationDays, ReminderDays, BankAccount, OwnerWhatsApp)
    SELECT src.SettingId, src.BranchId, src.ConfirmationDays, src.CancellationDays, src.ReminderDays, src.BankAccount, src.OwnerWhatsApp
    FROM [aprilia_kost].[dbo].[pengaturan_sistem] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.pengaturan_sistem t WHERE t.SettingId = src.SettingId);
    PRINT N'  pengaturan_sistem dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 18. riwayat_servis
    INSERT INTO dbo.riwayat_servis (ServiceId, RoomId, ServiceDate, Description, Cost, Status, Note)
    SELECT src.ServiceId, src.RoomId, src.ServiceDate, src.Description, src.Cost, src.Status, src.Note
    FROM [aprilia_kost].[dbo].[riwayat_servis] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.riwayat_servis t WHERE t.ServiceId = src.ServiceId);
    PRINT N'  riwayat_servis dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 19. keluhan_fasilitas
    INSERT INTO dbo.keluhan_fasilitas (ComplaintId, RoomId, ResidentId, FacilityId, ServiceId,
                                       Description, PhotoPath, Status, OwnerNote,
                                       CreatedAt, UpdatedAt, ResolvedAt)
    SELECT src.ComplaintId, src.RoomId, src.ResidentId, src.FacilityId, src.ServiceId,
           src.Description, src.PhotoPath, src.Status, src.OwnerNote,
           src.CreatedAt, src.UpdatedAt, src.ResolvedAt
    FROM [aprilia_kost].[dbo].[keluhan_fasilitas] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.keluhan_fasilitas t WHERE t.ComplaintId = src.ComplaintId);
    PRINT N'  keluhan_fasilitas dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    -- 20. audit_logs
    INSERT INTO dbo.audit_logs (AuditId, ActorType, ActorId, EventType, ResourceType, ResourceId, OccurredAt, Result, Details)
    SELECT
        src.AuditId,
        CASE
            WHEN src.ActorId IS NULL AND src.ActorType IN (N'OWNER', N'RESIDENT', N'SUPER_ADMIN') THEN N'ANONYMOUS'
            ELSE src.ActorType
        END,
        src.ActorId, src.EventType, src.ResourceType, src.ResourceId, src.OccurredAt, src.Result, src.Details
    FROM [aprilia_kost].[dbo].[audit_logs] src
    WHERE NOT EXISTS (SELECT 1 FROM dbo.audit_logs t WHERE t.AuditId = src.AuditId);
    PRINT N'  audit_logs dimigrasikan: ' + CAST(@@ROWCOUNT AS NVARCHAR(10));

    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id',   @value = NULL;

    COMMIT TRANSACTION;
    PRINT N'[OK] Migrasi RSI -> aprilia_kost_smbd berhasil di-commit.';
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
