-- =====================================================================
-- TEST 03: STORED PROCEDURES 3-ROLE & TRANSACTION INTEGRITY (SMBD)
-- Target Database : aprilia_kost_smbd_test_v2
-- =====================================================================
-- Test #3.1 : SESSION_CONTEXT kosong ditolak sp_create_booking (51001) + outer TX rollback
-- Test #3.2 : Parameter @p_actor_id/@p_actor_type tidak bisa memalsukan SESSION_CONTEXT (INVALID_OWNER)
-- Test #3.3 : SUPER_ADMIN berhasil sp_create_booking & sp_cancel_booking (selalu rollback)
-- Test #3.4 : SUPER_ADMIN berhasil sp_checkin_resident & sp_record_cash_payment -> VerifiedByActorType = SUPER_ADMIN (selalu rollback)
-- Test #3.5 : sp_mark_overdue_invoices menolak aktor non-SYSTEM (51001) + outer TX rollback
-- =====================================================================

IF DB_NAME() <> N'aprilia_kost_smbd_test_v2'
    THROW 51099, 'Test 03 hanya boleh dijalankan pada database aprilia_kost_smbd_test_v2.', 1;
GO

SET NOCOUNT ON;
PRINT N'=== MULAI 03_procedure_test_smbd.sql pada ' + DB_NAME() + N' ===';

-- Validasi Fixture
DECLARE @saId UNIQUEIDENTIFIER = (SELECT TOP 1 SuperAdminId FROM dbo.akun_super_admin WHERE Active = 1);
DECLARE @ownerId UNIQUEIDENTIFIER = (SELECT TOP 1 OwnerId FROM dbo.akun_pemilik WHERE Active = 1);
DECLARE @vacantRoom UNIQUEIDENTIFIER;
DECLARE @vacantRent BIGINT;

SELECT TOP 1
    @vacantRoom = k.RoomId,
    @vacantRent = k.RentPrice
FROM dbo.kamar k
INNER JOIN dbo.cabang c ON c.BranchId = k.BranchId
WHERE k.OccupancyStatus = N'KOSONG'
  AND k.RentPrice > 0
  AND c.BoardingType IN (N'PUTRI', N'CAMPUR')
  AND NOT EXISTS (
      SELECT 1 FROM dbo.booking b
      WHERE b.RoomId = k.RoomId AND b.Status = N'AKTIF'
  )
ORDER BY k.RoomNo ASC;

IF @saId IS NULL THROW 52020, 'FIXTURE FAIL: SUPER_ADMIN aktif tidak tersedia.', 1;
IF @ownerId IS NULL THROW 52020, 'FIXTURE FAIL: OWNER aktif tidak tersedia.', 1;
IF @vacantRoom IS NULL OR @vacantRent IS NULL THROW 52020, 'FIXTURE FAIL: Kamar KOSONG yang eligible untuk PUTRI tidak tersedia.', 1;

DECLARE @res VARCHAR(30), @bkg CHAR(36), @rcpt NVARCHAR(50);

-- ---------------------------------------------------------------------
-- Test 3.1: SESSION_CONTEXT kosong ditolak (51001)
-- ---------------------------------------------------------------------
DECLARE @t31_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;

    EXEC dbo.sp_create_booking
        @p_actor_id = @ownerId, @p_actor_type = 'OWNER',
        @p_candidate_name = N'Test Empty Context', @p_contact = N'08111111111',
        @p_gender = 'PUTRI', @p_room_id = @vacantRoom, @p_period_months = 3,
        @p_planned_checkin = '2026-12-20', @p_dp_amount = @vacantRent, @p_dp_date = '2026-12-01',
        @p_result = @res OUTPUT, @p_booking_id = @bkg OUTPUT, @p_receipt_no = @rcpt OUTPUT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51001
        SET @t31_rejected = 1;
    ELSE
    BEGIN
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        THROW;
    END;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @t31_rejected = 1
    PRINT N'[PASS] Test 3.1 - SESSION_CONTEXT kosong ditolak sp_create_booking (51001).';
ELSE
    THROW 52021, 'FAIL Test 3.1: sp_create_booking seharusnya menolak SESSION_CONTEXT kosong.', 1;

-- ---------------------------------------------------------------------
-- Test 3.2: Parameter ActorId/ActorType tidak dapat memalsukan SESSION_CONTEXT
-- ---------------------------------------------------------------------
SET @res = NULL; SET @bkg = NULL; SET @rcpt = NULL;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @ownerId;

    EXEC dbo.sp_create_booking
        @p_actor_id = @saId, @p_actor_type = 'SUPER_ADMIN',
        @p_candidate_name = N'Test Spoof', @p_contact = N'08111111111',
        @p_gender = 'PUTRI', @p_room_id = @vacantRoom, @p_period_months = 3,
        @p_planned_checkin = '2026-12-20', @p_dp_amount = @vacantRent, @p_dp_date = '2026-12-01',
        @p_result = @res OUTPUT, @p_booking_id = @bkg OUTPUT, @p_receipt_no = @rcpt OUTPUT;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;
IF @res = 'INVALID_OWNER' AND @bkg IS NULL
    PRINT N'[PASS] Test 3.2 - Parameter ID/Type spoofing ditolak (INVALID_OWNER, booking tidak dibuat).';
ELSE
    THROW 52022, 'FAIL Test 3.2: Spoofing parameter ActorId/ActorType tidak ditolak.', 1;

-- ---------------------------------------------------------------------
-- Test 3.3: SUPER_ADMIN menjalankan sp_create_booking + sp_cancel_booking (selalu rollback)
-- ---------------------------------------------------------------------
SET @res = NULL; SET @bkg = NULL; SET @rcpt = NULL;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SUPER_ADMIN';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @saId;

    EXEC dbo.sp_create_booking
        @p_actor_id = @saId, @p_actor_type = 'SUPER_ADMIN',
        @p_candidate_name = N'SA Booking Test', @p_contact = N'08123456789',
        @p_gender = 'PUTRI', @p_room_id = @vacantRoom, @p_period_months = 3,
        @p_planned_checkin = '2026-12-25', @p_dp_amount = @vacantRent, @p_dp_date = '2026-12-01',
        @p_result = @res OUTPUT, @p_booking_id = @bkg OUTPUT, @p_receipt_no = @rcpt OUTPUT;

    IF @res <> 'SUCCESS'
        THROW 52023, 'FAIL Test 3.3a: SUPER_ADMIN gagal membuat booking.', 1;

    EXEC dbo.sp_cancel_booking
        @p_booking_id = @bkg, @p_actor_id = @saId, @p_actor_type = 'SUPER_ADMIN',
        @p_decision_at = '2026-12-01', @p_note = N'Uji cancel oleh SUPER_ADMIN',
        @p_result = @res OUTPUT;

    IF @res <> 'SUCCESS'
        THROW 52024, 'FAIL Test 3.3b: SUPER_ADMIN gagal membatalkan booking.', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 3.3 - SUPER_ADMIN berhasil create & cancel booking (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 3.4: SUPER_ADMIN checkin + record_cash_payment -> VerifiedByActorType = SUPER_ADMIN (selalu rollback)
-- ---------------------------------------------------------------------
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @newRes CHAR(36), @newCki CHAR(36), @newInv CHAR(36);
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'SUPER_ADMIN';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @saId;

    EXEC dbo.sp_checkin_resident
        @p_actor_id = @saId, @p_actor_type = 'SUPER_ADMIN',
        @p_full_name = N'Penghuni Uji SA', @p_gender = 'PUTRI', @p_whatsapp = N'62899999999',
        @p_room_id = @vacantRoom, @p_start_date = '2026-12-01', @p_period_months = 3,
        @p_pin_encrypted = N'dummy:iv:tag',
        @p_result = @res OUTPUT, @p_resident_id = @newRes OUTPUT,
        @p_checkin_id = @newCki OUTPUT, @p_invoice_id = @newInv OUTPUT;

    IF @res <> 'SUCCESS'
        THROW 52025, 'FAIL Test 3.4a: SUPER_ADMIN gagal checkin_resident.', 1;

    DECLARE @invAmount BIGINT = (SELECT TotalAmount - DPApplied FROM dbo.tagihan WHERE InvoiceId = @newInv);
    IF @invAmount IS NULL OR @invAmount <= 0
        THROW 52025, 'FAIL Test 3.4a: Nominal tagihan tidak valid.', 1;

    EXEC dbo.sp_record_cash_payment
        @p_invoice_id = @newInv, @p_resident_id = @newRes, @p_amount = @invAmount,
        @p_paid_at = '2026-12-01T10:00:00', @p_actor_id = @saId, @p_actor_type = 'SUPER_ADMIN',
        @p_result = @res OUTPUT, @p_receipt_no = @rcpt OUTPUT;

    IF @res <> 'SUCCESS' OR NOT EXISTS (
        SELECT 1 FROM dbo.pembayaran WHERE InvoiceId = @newInv AND VerifiedBy = @saId AND VerifiedByActorType = N'SUPER_ADMIN'
    )
        THROW 52026, 'FAIL Test 3.4b: SUPER_ADMIN gagal record cash payment atau VerifiedByActorType salah.', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    PRINT N'[PASS] Test 3.4 - SUPER_ADMIN berhasil record cash payment dan VerifiedByActorType = SUPER_ADMIN (rolled back).';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
    THROW;
END CATCH;

-- ---------------------------------------------------------------------
-- Test 3.5: sp_mark_overdue_invoices menolak non-SYSTEM (51001) + outer TX rollback
-- ---------------------------------------------------------------------
DECLARE @t35_rejected BIT = 0;
BEGIN TRANSACTION;
BEGIN TRY
    EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = N'OWNER';
    EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = @ownerId;

    DECLARE @upd INT;
    EXEC dbo.sp_mark_overdue_invoices @p_as_of_date = '2026-12-01', @p_updated = @upd OUTPUT;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    IF ERROR_NUMBER() = 51001
        SET @t35_rejected = 1;
    ELSE
    BEGIN
        EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
        EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;
        THROW;
    END;
END CATCH;
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;

EXEC sys.sp_set_session_context @key = N'app_actor_type', @value = NULL;
EXEC sys.sp_set_session_context @key = N'app_actor_id', @value = NULL;

IF @t35_rejected = 1
    PRINT N'[PASS] Test 3.5 - sp_mark_overdue_invoices menolak aktor non-SYSTEM (51001).';
ELSE
    THROW 52027, 'FAIL Test 3.5: sp_mark_overdue_invoices seharusnya menolak aktor non-SYSTEM.', 1;
GO
