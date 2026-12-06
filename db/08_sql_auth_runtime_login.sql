-- =============================================================================
-- Script : 08_sql_auth_runtime_login.sql
-- Deskripsi : Membuat SQL Server Login dan Database User untuk RUNTIME BACKEND.
--             Prinsip least-privilege:
--               - UPDATE hanya pada level kolom (column-level GRANT).
--               - Tidak ada db_owner, db_ddladmin, db_datawriter, db_datareader.
--               - Tidak ada server role istimewa.
--             Mekanisme keamanan:
--               - 4 self-guarding batches (tidak ada SET NOEXEC ON).
--               - Setiap batch memvalidasi prasyarat sendiri.
--               - RETURN hanya menghentikan batch saat ini; batch berikutnya
--                 memeriksa ulang kondisi sebelum melakukan perubahan apa pun.
--               - Batch 3 (pemberian permission) dibungkus dalam satu transaksi.
--               - THROW; di semua CATCH block.
--
-- Database target : aprilia_kost_smbd
-- Login runtime   : aprilia_kost_smbd_runtime
--
-- CARA MENJALANKAN:
--   1. Buka script ini di SSMS dengan Windows Authentication.
--   2. Ganti <<RUNTIME_PASSWORD_HERE>> dengan password yang kuat (>= 12 karakter).
--   3. Tekan F5. Jangan aktifkan SQLCMD Mode.
--   4. Periksa tab Messages dan Results untuk memastikan FinalStatus = PASS.
-- =============================================================================


-- =============================================================================
-- BATCH 1 (konteks: master)
-- Tujuan:
--   a. Validasi Mixed Mode Authentication aktif.
--   b. Validasi password placeholder sudah diganti dan panjang >= 12 karakter.
--   c. Buat Login [aprilia_kost_smbd_runtime] jika belum ada.
--   d. Verifikasi login berhasil dibuat / sudah ada (bertipe SQL_LOGIN, aktif).
--   e. Guard: login tidak boleh menjadi anggota server role istimewa.
-- =============================================================================
USE [master];
GO

SET NOCOUNT ON;

DECLARE
    @RuntimePassword    NVARCHAR(128) = N'<<RUNTIME_PASSWORD_HERE>>',
    @CreateLoginSQL     NVARCHAR(MAX),
    @msg                NVARCHAR(2000),
    @UnexpectedSrvRole  NVARCHAR(128);

-- Guard A: Mixed Mode
IF CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 1
BEGIN
    RAISERROR(N'[Batch1-A] SQL Server berjalan dalam Windows-Only Authentication. Aktifkan Mixed Mode Authentication lalu restart SQL Server.', 16, 1);
    RETURN;
END;

-- Guard A2: Database target aprilia_kost_smbd harus sudah tersedia
IF DB_ID(N'aprilia_kost_smbd') IS NULL
BEGIN
    RAISERROR(N'[Batch1-A2] Database aprilia_kost_smbd tidak ditemukan. Buat dan jalankan schema/migrasi database terlebih dahulu.', 16, 1);
    RETURN;
END;

-- Guard B: Password placeholder (hanya jika login belum ada)
IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'aprilia_kost_smbd_runtime')
BEGIN
    IF @RuntimePassword = N'<<RUNTIME_PASSWORD_HERE>>'
       OR LEN(LTRIM(RTRIM(@RuntimePassword))) < 12
    BEGIN
        RAISERROR(N'[Batch1-B] Password <<RUNTIME_PASSWORD_HERE>> belum diganti atau terlalu pendek (minimal 12 karakter). Ganti placeholder di baris DECLARE sebelum menjalankan script.', 16, 1);
        RETURN;
    END;

    -- Buat Login
    BEGIN TRY
        SET @CreateLoginSQL =
            N'CREATE LOGIN [aprilia_kost_smbd_runtime] '
            + N'WITH PASSWORD = N''' + REPLACE(@RuntimePassword, N'''', N'''''') + N''', '
            + N'DEFAULT_DATABASE = [aprilia_kost_smbd], '
            + N'CHECK_EXPIRATION = OFF, CHECK_POLICY = ON;';
        EXEC sp_executesql @CreateLoginSQL;
    END TRY
    BEGIN CATCH
        THROW;
    END CATCH;

    IF NOT EXISTS (SELECT 1 FROM sys.server_principals WHERE name = N'aprilia_kost_smbd_runtime')
    BEGIN
        RAISERROR(N'[Batch1-C] Login aprilia_kost_smbd_runtime tidak ditemukan di sys.server_principals setelah proses pembuatan.', 16, 1);
        RETURN;
    END;

    PRINT N'[Batch1] Login aprilia_kost_smbd_runtime berhasil dibuat.';
END
ELSE
BEGIN
    PRINT N'[Batch1] Login aprilia_kost_smbd_runtime sudah ada, dilewati (password tidak diubah).';
END;

-- Verifikasi login bertipe SQL_LOGIN dan aktif
IF NOT EXISTS (
    SELECT 1 FROM sys.server_principals
    WHERE name        = N'aprilia_kost_smbd_runtime'
      AND type        = N'S'
      AND is_disabled = 0
)
BEGIN
    RAISERROR(N'[Batch1-D] Login aprilia_kost_smbd_runtime tidak ditemukan, bukan SQL_LOGIN, atau disabled. Periksa sys.server_principals.', 16, 1);
    RETURN;
END;

-- Guard E: Tidak ada server role istimewa
SELECT TOP 1 @UnexpectedSrvRole = rp.name
FROM   sys.server_role_members  srm
JOIN   sys.server_principals    mp ON mp.principal_id = srm.member_principal_id
JOIN   sys.server_principals    rp ON rp.principal_id = srm.role_principal_id
WHERE  mp.name = N'aprilia_kost_smbd_runtime'
ORDER BY rp.name;

IF @UnexpectedSrvRole IS NOT NULL
BEGIN
    SET @msg = N'[Batch1-E] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota server role "'
             + @UnexpectedSrvRole
             + N'". Eksekusi dihentikan. Cabut membership tersebut secara manual.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Guard F: Database RSI (aprilia_kost) harus tersedia & ONLINE, dan login SMBD tidak boleh memiliki mapping user/SID di RSI
DECLARE
    @RsiDbState             NVARCHAR(60),
    @RuntimeSid             VARBINARY(85),
    @Impersonated           BIT = 0,
    @HasRsiAccess           INT = NULL,
    @HasSmbdAccess          INT = NULL,
    @CanConnectAnyDb        INT = NULL,
    @HasControlServer       INT = NULL,
    @CanAlterAnyLogin       INT = NULL,
    @CanImpersonateAnyLogin INT = NULL,
    @ImpersonatedFixedRoles INT = NULL,
    @UnexpectedDirectSrvPerm INT = NULL;

SELECT @RsiDbState = state_desc
FROM   sys.databases
WHERE  name = N'aprilia_kost';

IF @RsiDbState IS NULL OR @RsiDbState <> N'ONLINE'
BEGIN
    SET @msg = N'[Batch1-F] FAIL-CLOSED: Database RSI (aprilia_kost) tidak ditemukan atau tidak ONLINE (state='
             + ISNULL(@RsiDbState, N'NULL') + N'). Verifikasi isolasi tidak dapat dilakukan.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

SET @RuntimeSid = SUSER_SID(N'aprilia_kost_smbd_runtime');
IF @RuntimeSid IS NULL
BEGIN
    RAISERROR(N'[Batch1-F] FAIL-CLOSED: SUSER_SID(aprilia_kost_smbd_runtime) bernilai NULL.', 16, 1);
    RETURN;
END;

IF EXISTS (
    SELECT 1
    FROM   [aprilia_kost].sys.database_principals dp
    WHERE  dp.name = N'aprilia_kost_smbd_runtime'
       OR  dp.sid  = @RuntimeSid
)
BEGIN
    RAISERROR(N'[Batch1-F] KEAMANAN: aprilia_kost_smbd_runtime ditemukan sebagai user atau SID-mapped principal di database RSI (aprilia_kost). Cabut mapping tersebut terlebih dahulu.', 16, 1);
    RETURN;
END;

-- Guard F2: Explicit server-level permissions pada login (hanya CONNECT SQL yang diperbolehkan;
-- VIEW ANY DATABASE adalah baseline inherited dari fixed server role public, bukan grant eksplisit).
SELECT @UnexpectedDirectSrvPerm = COUNT(*)
FROM   sys.server_permissions spm
JOIN   sys.server_principals  sp ON sp.principal_id = spm.grantee_principal_id
WHERE  sp.name = N'aprilia_kost_smbd_runtime'
  AND  spm.state IN ('G', 'W')
  AND  spm.permission_name <> N'CONNECT SQL';

IF @UnexpectedDirectSrvPerm IS NULL OR @UnexpectedDirectSrvPerm > 0
BEGIN
    SET @msg = N'[Batch1-F2] FAIL-CLOSED: Ditemukan explicit server permission selain CONNECT SQL pada aprilia_kost_smbd_runtime (count='
             + ISNULL(CAST(@UnexpectedDirectSrvPerm AS NVARCHAR(10)), N'NULL') + N').';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Guard G: Verifikasi efektif isolasi RSI & hak server melalui impersonasi
-- Catatan: CONNECT SQL dan VIEW ANY DATABASE (dari public) adalah baseline yang sah.
BEGIN TRY
    EXECUTE AS LOGIN = N'aprilia_kost_smbd_runtime';
    SET @Impersonated = 1;

    SET @HasRsiAccess           = HAS_DBACCESS(N'aprilia_kost');
    SET @CanConnectAnyDb        = HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE');
    SET @HasControlServer       = HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER');
    SET @CanAlterAnyLogin       = HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN');
    SET @CanImpersonateAnyLogin = HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN');
    SET @ImpersonatedFixedRoles =
          ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),      -1)
        + ISNULL(IS_SRVROLEMEMBER(N'securityadmin'), -1)
        + ISNULL(IS_SRVROLEMEMBER(N'serveradmin'),   -1)
        + ISNULL(IS_SRVROLEMEMBER(N'setupadmin'),    -1)
        + ISNULL(IS_SRVROLEMEMBER(N'processadmin'),  -1)
        + ISNULL(IS_SRVROLEMEMBER(N'diskadmin'),     -1)
        + ISNULL(IS_SRVROLEMEMBER(N'dbcreator'),     -1)
        + ISNULL(IS_SRVROLEMEMBER(N'bulkadmin'),     -1);

    REVERT;
    SET @Impersonated = 0;
END TRY
BEGIN CATCH
    IF @Impersonated = 1
    BEGIN
        REVERT;
        SET @Impersonated = 0;
    END;
    THROW;
END CATCH;

IF @HasRsiAccess IS NULL OR @HasRsiAccess <> 0
BEGIN
    SET @msg = N'[Batch1-G] FAIL-CLOSED: Hasil HAS_DBACCESS(aprilia_kost) saat impersonasi aprilia_kost_smbd_runtime harus 0, aktual='
             + ISNULL(CAST(@HasRsiAccess AS NVARCHAR(10)), N'NULL') + N' (periksa mapping/guest/permission).';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

IF @CanConnectAnyDb        IS NULL OR @CanConnectAnyDb        <> 0
   OR @HasControlServer    IS NULL OR @HasControlServer       <> 0
   OR @CanAlterAnyLogin    IS NULL OR @CanAlterAnyLogin       <> 0
   OR @CanImpersonateAnyLogin IS NULL OR @CanImpersonateAnyLogin <> 0
   OR @ImpersonatedFixedRoles IS NULL OR @ImpersonatedFixedRoles <> 0
BEGIN
    SET @msg = N'[Batch1-G] FAIL-CLOSED: aprilia_kost_smbd_runtime memiliki hak server-level yang tidak diizinkan atau gagal diverifikasi '
             + N'(ConnectAnyDb=' + ISNULL(CAST(@CanConnectAnyDb AS NVARCHAR(10)), N'NULL')
             + N', ControlServer=' + ISNULL(CAST(@HasControlServer AS NVARCHAR(10)), N'NULL')
             + N', AlterAnyLogin=' + ISNULL(CAST(@CanAlterAnyLogin AS NVARCHAR(10)), N'NULL')
             + N', ImpersonateAnyLogin=' + ISNULL(CAST(@CanImpersonateAnyLogin AS NVARCHAR(10)), N'NULL')
             + N', FixedRolesSum=' + ISNULL(CAST(@ImpersonatedFixedRoles AS NVARCHAR(10)), N'NULL') + N').';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

PRINT N'[Batch1] PASS — Login aprilia_kost_smbd_runtime terverifikasi, tidak ada server role istimewa, dan isolasi RSI (aprilia_kost) PASS.';
GO
-- =============================================================================


-- =============================================================================
-- BATCH 2 (konteks: aprilia_kost_smbd)
-- Tujuan:
--   a. Self-guard: Mixed Mode, DB_NAME(), login ada + SQL_LOGIN + aktif,
--      tidak ada server role.
--   b. Buat Database User [aprilia_kost_smbd_runtime] jika belum ada.
--   c. Verifikasi user berhasil dibuat / sudah ada.
--   d. Guard: user tidak boleh menjadi anggota db_owner.
-- =============================================================================
USE [aprilia_kost_smbd];
GO

SET NOCOUNT ON;

DECLARE
    @msg               NVARCHAR(2000),
    @UnexpectedSrvRole NVARCHAR(128);

-- Self-guard: Mixed Mode
IF CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 1
BEGIN
    RAISERROR(N'[Batch2-A] SQL Server tidak dalam Mixed Mode. Batalkan eksekusi.', 16, 1);
    RETURN;
END;

-- Self-guard: DB_NAME
IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    SET @msg = N'[Batch2-B] Konteks database salah: ' + DB_NAME()
             + N'. Harus aprilia_kost_smbd.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Self-guard: Login harus sudah ada + SQL_LOGIN + aktif
IF NOT EXISTS (
    SELECT 1 FROM sys.server_principals
    WHERE name        = N'aprilia_kost_smbd_runtime'
      AND type        = N'S'
      AND is_disabled = 0
)
BEGIN
    RAISERROR(N'[Batch2-C] Login aprilia_kost_smbd_runtime tidak ditemukan, bukan SQL_LOGIN, atau disabled. Jalankan Batch 1 dahulu.', 16, 1);
    RETURN;
END;

-- Self-guard: Tidak ada server role istimewa
SELECT TOP 1 @UnexpectedSrvRole = rp.name
FROM   sys.server_role_members  srm
JOIN   sys.server_principals    mp ON mp.principal_id = srm.member_principal_id
JOIN   sys.server_principals    rp ON rp.principal_id = srm.role_principal_id
WHERE  mp.name = N'aprilia_kost_smbd_runtime'
ORDER BY rp.name;

IF @UnexpectedSrvRole IS NOT NULL
BEGIN
    SET @msg = N'[Batch2-D] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota server role "'
             + @UnexpectedSrvRole + N'". Hentikan eksekusi.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Buat Database User
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime')
BEGIN
    BEGIN TRY
        CREATE USER [aprilia_kost_smbd_runtime] FOR LOGIN [aprilia_kost_smbd_runtime];
    END TRY
    BEGIN CATCH
        THROW;
    END CATCH;

    IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S')
    BEGIN
        RAISERROR(N'[Batch2-E] Database user aprilia_kost_smbd_runtime tidak ditemukan setelah proses pembuatan.', 16, 1);
        RETURN;
    END;

    PRINT N'[Batch2] Database user aprilia_kost_smbd_runtime berhasil dibuat di aprilia_kost_smbd.';
END
ELSE
BEGIN
    PRINT N'[Batch2] Database user aprilia_kost_smbd_runtime sudah ada di aprilia_kost_smbd, dilewati.';
END;

-- Verifikasi user ada + bertipe SQL_USER
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S')
BEGIN
    RAISERROR(N'[Batch2-E] Database user aprilia_kost_smbd_runtime tidak ditemukan atau bukan SQL_USER.', 16, 1);
    RETURN;
END;

-- Guard: db_owner harus 0
IF IS_ROLEMEMBER(N'db_owner', N'aprilia_kost_smbd_runtime') = 1
BEGIN
    RAISERROR(N'[Batch2-F] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota db_owner. Cabut membership tersebut secara manual sebelum melanjutkan.', 16, 1);
    RETURN;
END;

PRINT N'[Batch2] PASS — Database user aprilia_kost_smbd_runtime terverifikasi di aprilia_kost_smbd.';
GO
-- =============================================================================


-- =============================================================================
-- BATCH 3 (konteks: aprilia_kost_smbd) — TRANSACTIONAL
-- Tujuan:
--   a. Self-guard lengkap (Mixed Mode, DB_NAME, login, user, SID-match,
--      tidak ada server role, tidak ada db_owner).
--   b. Pre-flight: validasi keberadaan semua objek (24 tabel, 6 view,
--      12 SP, 3 function) dan 52 kolom UPDATE SEBELUM transaksi dimulai.
--   c. BEGIN TRANSACTION:
--      - Drop db_ddladmin / db_datawriter / db_datareader jika ada.
--      - Guard: tidak ada role database lain yang tidak diharapkan.
--      - REVOKE UPDATE tingkat tabel pada 17 tabel.
--      - GRANT SELECT  : 24 tabel.
--      - GRANT SELECT  : 6 view.
--      - GRANT INSERT  : 15 tabel.
--      - GRANT UPDATE  : column-level pada 17 tabel (52 kolom).
--      - GRANT DELETE  : dbo.foto_kamar, dbo.kamar, dbo.fasilitas_kamar, dbo.cabang, dbo.pengaturan_sistem.
--      - GRANT EXECUTE : 12 SP + 3 function.
--   d. COMMIT jika semua berhasil; ROLLBACK + THROW jika ada yang gagal.
-- =============================================================================
SET NOCOUNT ON;

DECLARE
    @msg               NVARCHAR(2000),
    @MissingObjects    NVARCHAR(MAX) = N'',
    @MissingColumns    NVARCHAR(MAX),
    @UnexpectedRole    NVARCHAR(128),
    @UnexpectedSrvRole NVARCHAR(128),
    @RuntimeSID_sp     VARBINARY(85),
    @RuntimeSID_dp     VARBINARY(85);

-- ----------------------------------------------------------------------------
-- SELF-GUARDS (sebelum transaksi dimulai)
-- ----------------------------------------------------------------------------

-- Guard: Mixed Mode
IF CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 1
BEGIN
    RAISERROR(N'[Batch3-A] SQL Server tidak dalam Mixed Mode. Batalkan eksekusi.', 16, 1);
    RETURN;
END;

-- Guard: DB_NAME
IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    SET @msg = N'[Batch3-B] Konteks database salah: ' + DB_NAME()
             + N'. Harus aprilia_kost_smbd.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Guard: Login harus ada + SQL_LOGIN + aktif
IF NOT EXISTS (
    SELECT 1 FROM sys.server_principals
    WHERE name        = N'aprilia_kost_smbd_runtime'
      AND type        = N'S'
      AND is_disabled = 0
)
BEGIN
    RAISERROR(N'[Batch3-C] Login aprilia_kost_smbd_runtime tidak ada, bukan SQL_LOGIN, atau disabled. Jalankan Batch 1 dahulu.', 16, 1);
    RETURN;
END;

-- Guard: User harus ada
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S')
BEGIN
    RAISERROR(N'[Batch3-D] Database user aprilia_kost_smbd_runtime tidak ada. Jalankan Batch 2 dahulu.', 16, 1);
    RETURN;
END;

-- Guard: SID login dan SID database user harus cocok
SELECT @RuntimeSID_sp = sid FROM sys.server_principals   WHERE name = N'aprilia_kost_smbd_runtime';
SELECT @RuntimeSID_dp = sid FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime';

IF @RuntimeSID_sp IS NULL OR @RuntimeSID_dp IS NULL OR @RuntimeSID_sp <> @RuntimeSID_dp
BEGIN
    RAISERROR(N'[Batch3-E] KEAMANAN: SID login dan database user aprilia_kost_smbd_runtime tidak cocok. Mungkin ada orphaned user. Periksa dan perbaiki secara manual.', 16, 1);
    RETURN;
END;

-- Guard: Tidak ada server role istimewa
SELECT TOP 1 @UnexpectedSrvRole = rp.name
FROM   sys.server_role_members  srm
JOIN   sys.server_principals    mp ON mp.principal_id = srm.member_principal_id
JOIN   sys.server_principals    rp ON rp.principal_id = srm.role_principal_id
WHERE  mp.name = N'aprilia_kost_smbd_runtime'
ORDER BY rp.name;

IF @UnexpectedSrvRole IS NOT NULL
BEGIN
    SET @msg = N'[Batch3-F] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota server role "'
             + @UnexpectedSrvRole + N'". Eksekusi dihentikan.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Guard: db_owner harus 0
IF IS_ROLEMEMBER(N'db_owner', N'aprilia_kost_smbd_runtime') = 1
BEGIN
    RAISERROR(N'[Batch3-G] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota db_owner. Eksekusi dihentikan.', 16, 1);
    RETURN;
END;

-- ----------------------------------------------------------------------------
-- PRE-FLIGHT: Validasi keberadaan semua objek & kolom SEBELUM transaksi
-- ----------------------------------------------------------------------------

-- 24 Tabel
IF OBJECT_ID(N'dbo.aktor_sistem',        N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.aktor_sistem | ';
IF OBJECT_ID(N'dbo.akun_pemilik',        N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.akun_pemilik | ';
IF OBJECT_ID(N'dbo.akun_super_admin',    N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.akun_super_admin | ';
IF OBJECT_ID(N'dbo.audit_logs',          N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.audit_logs | ';
IF OBJECT_ID(N'dbo.auth_sessions',       N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.auth_sessions | ';
IF OBJECT_ID(N'dbo.booking',             N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.booking | ';
IF OBJECT_ID(N'dbo.cabang',              N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.cabang | ';
IF OBJECT_ID(N'dbo.check_ins',           N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.check_ins | ';
IF OBJECT_ID(N'dbo.check_outs',          N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.check_outs | ';
IF OBJECT_ID(N'dbo.fasilitas_kamar',     N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.fasilitas_kamar | ';
IF OBJECT_ID(N'dbo.foto_kamar',          N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.foto_kamar | ';
IF OBJECT_ID(N'dbo.jenis_pelanggaran',   N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.jenis_pelanggaran | ';
IF OBJECT_ID(N'dbo.kamar',               N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.kamar | ';
IF OBJECT_ID(N'dbo.keluhan_fasilitas',   N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.keluhan_fasilitas | ';
IF OBJECT_ID(N'dbo.kuitansi',            N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.kuitansi | ';
IF OBJECT_ID(N'dbo.pelanggaran_penghuni',N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.pelanggaran_penghuni | ';
IF OBJECT_ID(N'dbo.pembayaran',          N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.pembayaran | ';
IF OBJECT_ID(N'dbo.pengaturan_sistem',   N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.pengaturan_sistem | ';
IF OBJECT_ID(N'dbo.pengeluaran',         N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.pengeluaran | ';
IF OBJECT_ID(N'dbo.penghuni',            N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.penghuni | ';
IF OBJECT_ID(N'dbo.regulasi_global',     N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.regulasi_global | ';
IF OBJECT_ID(N'dbo.riwayat_harga_sewa',  N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.riwayat_harga_sewa | ';
IF OBJECT_ID(N'dbo.riwayat_servis',      N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.riwayat_servis | ';
IF OBJECT_ID(N'dbo.tagihan',             N'U') IS NULL SET @MissingObjects += N'TABLE: dbo.tagihan | ';

-- 6 View
IF OBJECT_ID(N'dbo.v_arrears',              N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_arrears | ';
IF OBJECT_ID(N'dbo.v_continuation_due',     N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_continuation_due | ';
IF OBJECT_ID(N'dbo.v_finance_by_branch',    N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_finance_by_branch | ';
IF OBJECT_ID(N'dbo.v_pending_verification', N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_pending_verification | ';
IF OBJECT_ID(N'dbo.v_public_room_catalog',  N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_public_room_catalog | ';
IF OBJECT_ID(N'dbo.v_room_status',          N'V') IS NULL SET @MissingObjects += N'VIEW: dbo.v_room_status | ';

-- 12 Stored Procedure
IF OBJECT_ID(N'dbo.sp_cancel_booking',          N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_cancel_booking | ';
IF OBJECT_ID(N'dbo.sp_checkin_resident',        N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_checkin_resident | ';
IF OBJECT_ID(N'dbo.sp_checkout_resident',       N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_checkout_resident | ';
IF OBJECT_ID(N'dbo.sp_convert_booking_checkin', N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_convert_booking_checkin | ';
IF OBJECT_ID(N'dbo.sp_create_booking',          N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_create_booking | ';
IF OBJECT_ID(N'dbo.sp_create_complaint',        N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_create_complaint | ';
IF OBJECT_ID(N'dbo.sp_mark_overdue_invoices',   N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_mark_overdue_invoices | ';
IF OBJECT_ID(N'dbo.sp_record_cash_payment',     N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_record_cash_payment | ';
IF OBJECT_ID(N'dbo.sp_resolve_lapsed_booking',  N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_resolve_lapsed_booking | ';
IF OBJECT_ID(N'dbo.sp_set_continuation_status', N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_set_continuation_status | ';
IF OBJECT_ID(N'dbo.sp_update_complaint',        N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_update_complaint | ';
IF OBJECT_ID(N'dbo.sp_verify_payment',          N'P') IS NULL SET @MissingObjects += N'SP: dbo.sp_verify_payment | ';

-- 3 Function
IF OBJECT_ID(N'dbo.fn_booking_is_eligible',   N'FN') IS NULL SET @MissingObjects += N'FN: dbo.fn_booking_is_eligible | ';
IF OBJECT_ID(N'dbo.fn_calculate_rent_amount', N'FN') IS NULL SET @MissingObjects += N'FN: dbo.fn_calculate_rent_amount | ';
IF OBJECT_ID(N'dbo.fn_is_invoice_overdue',    N'FN') IS NULL SET @MissingObjects += N'FN: dbo.fn_is_invoice_overdue | ';

IF LEN(@MissingObjects) > 0
BEGIN
    SET @msg = N'[Batch3-H] Objek berikut tidak ditemukan di aprilia_kost_smbd; eksekusi dihentikan: '
             + @MissingObjects;
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- Validasi 52 kolom untuk column-level UPDATE sebelum transaksi
SELECT @MissingColumns = STRING_AGG(c.TableName + N'.' + c.ColumnName, N', ')
FROM (VALUES
    (N'dbo.akun_pemilik',        N'LockOutFields'),
    (N'dbo.akun_pemilik',        N'Username'),
    (N'dbo.akun_pemilik',        N'FullName'),
    (N'dbo.akun_pemilik',        N'Active'),
    (N'dbo.akun_pemilik',        N'PasswordHash'),
    (N'dbo.akun_super_admin',    N'LockOutFields'),
    (N'dbo.auth_sessions',       N'LastActivityAt'),
    (N'dbo.auth_sessions',       N'RevokedAt'),
    (N'dbo.penghuni',            N'LockOutFields'),
    (N'dbo.penghuni',            N'PinEncrypted'),
    (N'dbo.kuitansi',            N'PdfPath'),
    (N'dbo.kuitansi',            N'GenerationStatus'),
    (N'dbo.pembayaran',          N'ProofPath'),
    (N'dbo.tagihan',             N'Status'),
    (N'dbo.check_ins',           N'Period'),
    (N'dbo.check_ins',           N'ContinuationStatus'),
    (N'dbo.cabang',              N'BranchCode'),
    (N'dbo.cabang',              N'Name'),
    (N'dbo.cabang',              N'Address'),
    (N'dbo.cabang',              N'BoardingType'),
    (N'dbo.kamar',               N'RoomNo'),
    (N'dbo.kamar',               N'RentPrice'),
    (N'dbo.kamar',               N'RoomType'),
    (N'dbo.kamar',               N'Area'),
    (N'dbo.kamar',               N'OccupancyStatus'),
    (N'dbo.fasilitas_kamar',     N'FacilityType'),
    (N'dbo.fasilitas_kamar',     N'Quantity'),
    (N'dbo.fasilitas_kamar',     N'Condition'),
    (N'dbo.foto_kamar',          N'Caption'),
    (N'dbo.foto_kamar',          N'SortOrder'),
    (N'dbo.foto_kamar',          N'IsCover'),
    (N'dbo.riwayat_servis',      N'ServiceDate'),
    (N'dbo.riwayat_servis',      N'Description'),
    (N'dbo.riwayat_servis',      N'Cost'),
    (N'dbo.riwayat_servis',      N'Status'),
    (N'dbo.riwayat_servis',      N'Note'),
    (N'dbo.pengaturan_sistem',   N'ConfirmationDays'),
    (N'dbo.pengaturan_sistem',   N'CancellationDays'),
    (N'dbo.pengaturan_sistem',   N'ReminderDays'),
    (N'dbo.pengaturan_sistem',   N'BankAccount'),
    (N'dbo.pengaturan_sistem',   N'OwnerWhatsApp'),
    (N'dbo.regulasi_global',     N'RegulationValue'),
    (N'dbo.regulasi_global',     N'Description'),
    (N'dbo.regulasi_global',     N'IsActive'),
    (N'dbo.regulasi_global',     N'UpdatedAt'),
    (N'dbo.regulasi_global',     N'UpdatedBy'),
    (N'dbo.jenis_pelanggaran',   N'Name'),
    (N'dbo.jenis_pelanggaran',   N'Description'),
    (N'dbo.jenis_pelanggaran',   N'FineAmount'),
    (N'dbo.jenis_pelanggaran',   N'IsActive'),
    (N'dbo.pelanggaran_penghuni',N'Status'),
    (N'dbo.pelanggaran_penghuni',N'Notes')
) AS c(TableName, ColumnName)
WHERE COL_LENGTH(c.TableName, c.ColumnName) IS NULL;

IF @MissingColumns IS NOT NULL
BEGIN
    SET @msg = N'[Batch3-H2] Kolom berikut tidak ditemukan di aprilia_kost_smbd; eksekusi dihentikan: '
             + @MissingColumns;
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

PRINT N'[Batch3] Pre-flight PASS — semua 45 objek dan 52 kolom ditemukan di aprilia_kost_smbd. Memulai transaksi...';

-- ----------------------------------------------------------------------------
-- TRANSAKSI: Pemberian role-drop dan permission
-- ----------------------------------------------------------------------------
BEGIN TRY
    BEGIN TRANSACTION;

    -- Bersihkan role database yang terlalu luas
    IF IS_ROLEMEMBER(N'db_ddladmin',   N'aprilia_kost_smbd_runtime') = 1
        ALTER ROLE [db_ddladmin]   DROP MEMBER [aprilia_kost_smbd_runtime];

    IF IS_ROLEMEMBER(N'db_datawriter', N'aprilia_kost_smbd_runtime') = 1
        ALTER ROLE [db_datawriter] DROP MEMBER [aprilia_kost_smbd_runtime];

    IF IS_ROLEMEMBER(N'db_datareader', N'aprilia_kost_smbd_runtime') = 1
        ALTER ROLE [db_datareader] DROP MEMBER [aprilia_kost_smbd_runtime];

    -- Guard: Tidak ada role database lain yang tidak diharapkan
    SELECT TOP 1 @UnexpectedRole = dr.name
    FROM   sys.database_role_members drm
    JOIN   sys.database_principals   mp ON mp.principal_id = drm.member_principal_id
    JOIN   sys.database_principals   dr ON dr.principal_id = drm.role_principal_id
    WHERE  mp.name  = N'aprilia_kost_smbd_runtime'
      AND  dr.name <> N'public'
    ORDER BY dr.name;

    IF @UnexpectedRole IS NOT NULL
    BEGIN
        SET @msg = N'[Batch3-I] KEAMANAN: aprilia_kost_smbd_runtime masih memiliki role database "'
                 + @UnexpectedRole + N'" yang tidak diharapkan. Transaksi dibatalkan.';
        RAISERROR(N'%s', 16, 1, @msg);
    END;

    -- =======================================================================
    -- BAGIAN 1/6 — GRANT SELECT pada 24 tabel
    -- =======================================================================
    GRANT SELECT ON dbo.aktor_sistem         TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.akun_pemilik         TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.akun_super_admin     TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.audit_logs           TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.auth_sessions        TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.booking              TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.cabang               TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.check_ins            TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.check_outs           TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.fasilitas_kamar      TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.foto_kamar           TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.jenis_pelanggaran    TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.kamar                TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.keluhan_fasilitas    TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.kuitansi             TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.pelanggaran_penghuni TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.pembayaran           TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.pengaturan_sistem    TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.pengeluaran          TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.penghuni             TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.regulasi_global      TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.riwayat_harga_sewa   TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.riwayat_servis       TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.tagihan              TO [aprilia_kost_smbd_runtime];

    -- =======================================================================
    -- BAGIAN 2/6 — GRANT SELECT pada 6 view
    -- =======================================================================
    GRANT SELECT ON dbo.v_arrears               TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.v_continuation_due      TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.v_finance_by_branch     TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.v_pending_verification  TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.v_public_room_catalog   TO [aprilia_kost_smbd_runtime];
    GRANT SELECT ON dbo.v_room_status           TO [aprilia_kost_smbd_runtime];

    -- =======================================================================
    -- BAGIAN 3/6 — GRANT INSERT pada 15 tabel
    -- =======================================================================
    GRANT INSERT ON dbo.aktor_sistem         TO [aprilia_kost_smbd_runtime]; -- owners.service.ts
    GRANT INSERT ON dbo.akun_pemilik         TO [aprilia_kost_smbd_runtime]; -- owners.service.ts
    GRANT INSERT ON dbo.audit_logs           TO [aprilia_kost_smbd_runtime]; -- residents, owners, regulations, violations, authSessions
    GRANT INSERT ON dbo.auth_sessions        TO [aprilia_kost_smbd_runtime]; -- auth.service.ts
    GRANT INSERT ON dbo.cabang               TO [aprilia_kost_smbd_runtime]; -- branches.service.ts
    GRANT INSERT ON dbo.fasilitas_kamar      TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT INSERT ON dbo.foto_kamar           TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT INSERT ON dbo.jenis_pelanggaran    TO [aprilia_kost_smbd_runtime]; -- violations.service.ts
    GRANT INSERT ON dbo.kamar                TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT INSERT ON dbo.pelanggaran_penghuni TO [aprilia_kost_smbd_runtime]; -- violations.service.ts
    GRANT INSERT ON dbo.pembayaran           TO [aprilia_kost_smbd_runtime]; -- payments.service.ts
    GRANT INSERT ON dbo.pengaturan_sistem    TO [aprilia_kost_smbd_runtime]; -- branches.service.ts
    GRANT INSERT ON dbo.pengeluaran          TO [aprilia_kost_smbd_runtime]; -- expenses.service.ts
    GRANT INSERT ON dbo.regulasi_global      TO [aprilia_kost_smbd_runtime]; -- regulations.service.ts
    GRANT INSERT ON dbo.riwayat_servis       TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts

    -- =======================================================================
    -- BAGIAN 4/6 — REVOKE UPDATE tingkat tabel, lalu GRANT UPDATE kolom-level
    --              pada 17 tabel (column-level least-privilege)
    --
    -- Urutan wajib: REVOKE tingkat-tabel DULU agar column-level grant
    -- tidak tertimpa oleh sisa permission luas yang lebih luas.
    -- =======================================================================

    -- Cabut UPDATE tingkat tabel (tidak ada efek jika belum pernah diberikan)
    REVOKE UPDATE ON dbo.akun_pemilik         FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.akun_super_admin     FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.auth_sessions        FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.cabang               FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.check_ins            FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.fasilitas_kamar      FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.foto_kamar           FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.jenis_pelanggaran    FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.kamar                FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.kuitansi             FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.pelanggaran_penghuni FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.pembayaran           FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.pengaturan_sistem    FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.penghuni             FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.regulasi_global      FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.riwayat_servis       FROM [aprilia_kost_smbd_runtime];
    REVOKE UPDATE ON dbo.tagihan              FROM [aprilia_kost_smbd_runtime];

    -- Autentikasi, akun & sesi
    GRANT UPDATE (LockOutFields, Username, FullName, Active, PasswordHash)
        ON dbo.akun_pemilik      TO [aprilia_kost_smbd_runtime];    -- auth.service.ts, owners.service.ts
    GRANT UPDATE (LockOutFields)
        ON dbo.akun_super_admin  TO [aprilia_kost_smbd_runtime];    -- auth.service.ts lockout
    GRANT UPDATE (LastActivityAt, RevokedAt)
        ON dbo.auth_sessions     TO [aprilia_kost_smbd_runtime];    -- authGuard, auth.service.ts, owners.service.ts
    GRANT UPDATE (LockOutFields, PinEncrypted)
        ON dbo.penghuni          TO [aprilia_kost_smbd_runtime];    -- residents.service.ts PIN, auth lockout

    -- Keuangan & kontrak
    GRANT UPDATE (PdfPath, GenerationStatus)
        ON dbo.kuitansi      TO [aprilia_kost_smbd_runtime];        -- receipts.service.ts
    GRANT UPDATE (ProofPath)
        ON dbo.pembayaran    TO [aprilia_kost_smbd_runtime];        -- payments.service.ts uploadProof
    GRANT UPDATE (Status)
        ON dbo.tagihan       TO [aprilia_kost_smbd_runtime];        -- payments.service.ts
    GRANT UPDATE (Period, ContinuationStatus)
        ON dbo.check_ins     TO [aprilia_kost_smbd_runtime];        -- payments.service.ts

    -- Master, regulasi, pelanggaran & operasional properti
    GRANT UPDATE (BranchCode, Name, Address, BoardingType)
        ON dbo.cabang               TO [aprilia_kost_smbd_runtime]; -- branches.service.ts
    GRANT UPDATE (RoomNo, RentPrice, RoomType, Area, OccupancyStatus)
        ON dbo.kamar                TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT UPDATE (FacilityType, Quantity, Condition)
        ON dbo.fasilitas_kamar      TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT UPDATE (Caption, SortOrder, IsCover)
        ON dbo.foto_kamar           TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts updatePhoto
    GRANT UPDATE (ServiceDate, Description, Cost, Status, Note)
        ON dbo.riwayat_servis       TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts
    GRANT UPDATE (ConfirmationDays, CancellationDays, ReminderDays, BankAccount, OwnerWhatsApp)
        ON dbo.pengaturan_sistem    TO [aprilia_kost_smbd_runtime]; -- settings.service.ts
    GRANT UPDATE (RegulationValue, Description, IsActive, UpdatedAt, UpdatedBy)
        ON dbo.regulasi_global      TO [aprilia_kost_smbd_runtime]; -- regulations.service.ts
    GRANT UPDATE (Name, Description, FineAmount, IsActive)
        ON dbo.jenis_pelanggaran    TO [aprilia_kost_smbd_runtime]; -- violations.service.ts
    GRANT UPDATE (Status, Notes)
        ON dbo.pelanggaran_penghuni TO [aprilia_kost_smbd_runtime]; -- violations.service.ts

    -- =======================================================================
    -- BAGIAN 5/6 — GRANT DELETE pada dbo.foto_kamar saja
    -- =======================================================================
    GRANT DELETE ON dbo.foto_kamar TO [aprilia_kost_smbd_runtime];  -- rooms.service.ts deletePhoto
    -- Hapus kamar/cabang tanpa riwayat transaksi (lihat 10_grant_delete_room_branch.sql)
    GRANT DELETE ON dbo.kamar           TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts deleteRoom
    GRANT DELETE ON dbo.fasilitas_kamar TO [aprilia_kost_smbd_runtime]; -- rooms.service.ts deleteRoom
    GRANT DELETE ON dbo.cabang          TO [aprilia_kost_smbd_runtime]; -- branches.service.ts deleteBranch
    GRANT DELETE ON dbo.pengaturan_sistem TO [aprilia_kost_smbd_runtime]; -- branches.service.ts deleteBranch (konfigurasi cabang)

    -- =======================================================================
    -- BAGIAN 6/6 — GRANT EXECUTE pada 12 Stored Procedure + 3 Function
    -- =======================================================================
    GRANT EXECUTE ON dbo.sp_cancel_booking          TO [aprilia_kost_smbd_runtime]; -- bookings.service.ts
    GRANT EXECUTE ON dbo.sp_checkin_resident        TO [aprilia_kost_smbd_runtime]; -- residents.service.ts
    GRANT EXECUTE ON dbo.sp_checkout_resident       TO [aprilia_kost_smbd_runtime]; -- residents.service.ts
    GRANT EXECUTE ON dbo.sp_convert_booking_checkin TO [aprilia_kost_smbd_runtime]; -- bookings.service.ts
    GRANT EXECUTE ON dbo.sp_create_booking          TO [aprilia_kost_smbd_runtime]; -- bookings.service.ts
    GRANT EXECUTE ON dbo.sp_create_complaint        TO [aprilia_kost_smbd_runtime]; -- complaints.service.ts
    GRANT EXECUTE ON dbo.sp_mark_overdue_invoices   TO [aprilia_kost_smbd_runtime]; -- scheduler.ts
    GRANT EXECUTE ON dbo.sp_record_cash_payment     TO [aprilia_kost_smbd_runtime]; -- payments.service.ts
    GRANT EXECUTE ON dbo.sp_resolve_lapsed_booking  TO [aprilia_kost_smbd_runtime]; -- bookings.service.ts
    GRANT EXECUTE ON dbo.sp_set_continuation_status TO [aprilia_kost_smbd_runtime]; -- continuations.service.ts
    GRANT EXECUTE ON dbo.sp_update_complaint        TO [aprilia_kost_smbd_runtime]; -- complaints.service.ts
    GRANT EXECUTE ON dbo.sp_verify_payment          TO [aprilia_kost_smbd_runtime]; -- payments.service.ts
    GRANT EXECUTE ON dbo.fn_booking_is_eligible     TO [aprilia_kost_smbd_runtime]; -- bookings.service.ts
    GRANT EXECUTE ON dbo.fn_calculate_rent_amount   TO [aprilia_kost_smbd_runtime]; -- various services
    GRANT EXECUTE ON dbo.fn_is_invoice_overdue      TO [aprilia_kost_smbd_runtime]; -- scheduler.ts

    COMMIT TRANSACTION;
    PRINT N'[Batch3] PASS — Semua permission berhasil diberikan di aprilia_kost_smbd dan COMMIT berhasil.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
-- =============================================================================


-- =============================================================================
-- BATCH 4 (konteks: aprilia_kost_smbd) — READ-ONLY VERIFICATION
-- Tujuan:
--   Verifikasi akhir kondisi login, user, role, dan permission.
--   Tidak ada perubahan database. Hanya SELECT dan IS_ROLEMEMBER.
--   Menghitung FinalStatus PASS/FAIL berdasarkan seluruh kriteria wajib.
-- =============================================================================
SET NOCOUNT ON;

IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    RAISERROR(N'[Batch4] Konteks database salah. Harus aprilia_kost_smbd.', 16, 1);
    RETURN;
END;

-- 1. Ringkasan login dan user
SELECT
    DB_NAME()                                                       AS DatabaseName,
    sp.name                                                         AS LoginName,
    sp.type_desc                                                    AS LoginType,
    CASE sp.is_disabled WHEN 0 THEN N'ENABLED' ELSE N'DISABLED' END AS LoginStatus,
    dp.name                                                         AS DatabaseUser,
    dp.type_desc                                                    AS UserType,
    CASE WHEN dp.sid = sp.sid THEN N'MATCH' ELSE N'MISMATCH' END    AS SIDMatch
FROM sys.server_principals   sp
LEFT JOIN sys.database_principals dp
    ON dp.sid  = sp.sid
   AND dp.name = N'aprilia_kost_smbd_runtime'
WHERE sp.name = N'aprilia_kost_smbd_runtime';

-- 2. Pemeriksaan server role istimewa
SELECT
    N'SERVER_ROLE_CHECK'                                            AS CheckType,
    rp.name                                                         AS RoleName,
    N'UNEXPECTED — harus segera dicabut!'                           AS Status
FROM sys.server_role_members  srm
JOIN sys.server_principals    mp ON mp.principal_id = srm.member_principal_id
JOIN sys.server_principals    rp ON rp.principal_id = srm.role_principal_id
WHERE mp.name = N'aprilia_kost_smbd_runtime';

-- 3. Pemeriksaan database role (hanya public yang diperbolehkan)
SELECT
    N'DB_ROLE_CHECK'                                                AS CheckType,
    dr.name                                                         AS RoleName,
    CASE dr.name
        WHEN N'public' THEN N'OK — normal'
        ELSE                N'UNEXPECTED — periksa!'
    END                                                             AS Status
FROM sys.database_role_members drm
JOIN sys.database_principals   mp ON mp.principal_id = drm.member_principal_id
JOIN sys.database_principals   dr ON dr.principal_id = drm.role_principal_id
WHERE mp.name = N'aprilia_kost_smbd_runtime'
ORDER BY dr.name;

-- 4. Pemeriksaan IS_ROLEMEMBER
SELECT
    N'IS_ROLEMEMBER'                                                AS CheckType,
    chk.RoleName,
    chk.Expected,
    CAST(IS_ROLEMEMBER(chk.RoleName, N'aprilia_kost_smbd_runtime') AS NVARCHAR(5)) AS Actual,
    CASE
        WHEN IS_ROLEMEMBER(chk.RoleName, N'aprilia_kost_smbd_runtime') = chk.Expected THEN N'PASS'
        ELSE N'FAIL'
    END                                                             AS Result
FROM (VALUES
    (N'db_owner',      0),
    (N'db_ddladmin',   0),
    (N'db_datawriter', 0),
    (N'db_datareader', 0)
) AS chk(RoleName, Expected)
ORDER BY chk.RoleName;

-- 5. Pemeriksaan permission yang diberikan
SELECT
    obj.name                                                        AS ObjectName,
    perm.class_desc                                                 AS PermClass,
    COALESCE(col.name, N'(table-level)')                            AS ColumnName,
    perm.permission_name                                                  AS PermType,
    perm.state_desc                                                 AS State
FROM sys.database_permissions perm
JOIN sys.objects               obj ON obj.object_id  = perm.major_id
JOIN sys.database_principals   dp  ON dp.principal_id = perm.grantee_principal_id
LEFT JOIN sys.columns          col ON col.object_id  = perm.major_id
                                   AND col.column_id  = perm.minor_id
WHERE dp.name = N'aprilia_kost_smbd_runtime'
ORDER BY obj.name, perm.permission_name, col.name;

-- 6. Ringkasan IS_SRVROLEMEMBER
SELECT
    N'IS_SRVROLEMEMBER'                                             AS CheckType,
    srvchk.RoleName,
    0                                                               AS Expected,
    IS_SRVROLEMEMBER(srvchk.RoleName, N'aprilia_kost_smbd_runtime')      AS Actual,
    CASE
        WHEN IS_SRVROLEMEMBER(srvchk.RoleName, N'aprilia_kost_smbd_runtime') = 0 THEN N'PASS'
        ELSE N'FAIL'
    END                                                             AS Result
FROM (VALUES
    (N'sysadmin'),
    (N'securityadmin'),
    (N'serveradmin'),
    (N'dbcreator'),
    (N'processadmin'),
    (N'diskadmin'),
    (N'bulkadmin'),
    (N'setupadmin')
) AS srvchk(RoleName)
ORDER BY srvchk.RoleName;

-- 7. Ringkasan FinalStatus PASS / FAIL
DECLARE
    @LoginFound       INT = CASE WHEN EXISTS (
        SELECT 1 FROM sys.server_principals
        WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S' AND is_disabled = 0
    ) THEN 1 ELSE 0 END,
    @UserSIDMatch     INT = CASE WHEN EXISTS (
        SELECT 1 FROM sys.database_principals dp
        JOIN sys.server_principals sp ON sp.sid = dp.sid
        WHERE dp.name = N'aprilia_kost_smbd_runtime' AND sp.name = N'aprilia_kost_smbd_runtime'
    ) THEN 1 ELSE 0 END,
    @AnySrvRole       INT = (
        SELECT COUNT(*) FROM sys.server_role_members srm
        JOIN sys.server_principals mp ON mp.principal_id = srm.member_principal_id
        WHERE mp.name = N'aprilia_kost_smbd_runtime'
    ),
    @UnexpectedDbRole INT = (
        SELECT COUNT(*) FROM sys.database_role_members drm
        JOIN sys.database_principals mp ON mp.principal_id = drm.member_principal_id
        JOIN sys.database_principals dr ON dr.principal_id = drm.role_principal_id
        WHERE mp.name = N'aprilia_kost_smbd_runtime' AND dr.name <> N'public'
    ),
    @IsDbOwner        INT = ISNULL(IS_ROLEMEMBER(N'db_owner',      N'aprilia_kost_smbd_runtime'), -1),
    @IsDbDdlAdmin     INT = ISNULL(IS_ROLEMEMBER(N'db_ddladmin',   N'aprilia_kost_smbd_runtime'), -1),
    @IsDbDataWriter   INT = ISNULL(IS_ROLEMEMBER(N'db_datawriter', N'aprilia_kost_smbd_runtime'), -1),
    @IsDbDataReader   INT = ISNULL(IS_ROLEMEMBER(N'db_datareader', N'aprilia_kost_smbd_runtime'), -1),
    @SelectCount      INT = (
        SELECT COUNT(DISTINCT o.name)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        JOIN sys.objects o ON o.object_id = dp.major_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'SL' AND dp.state IN ('G','W')
          AND dp.class = 1 AND dp.minor_id = 0 AND SCHEMA_NAME(o.schema_id) = N'dbo'
    ),
    @InsertCount      INT = (
        SELECT COUNT(DISTINCT o.name)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        JOIN sys.objects o ON o.object_id = dp.major_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'IN' AND dp.state IN ('G','W')
          AND dp.class = 1 AND dp.minor_id = 0 AND SCHEMA_NAME(o.schema_id) = N'dbo'
    ),
    @ColUpdateCount   INT = (
        SELECT COUNT(*)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'UP' AND dp.state IN ('G','W')
          AND dp.class = 1 AND dp.minor_id > 0
    ),
    @BroadUpdateCount INT = (
        SELECT COUNT(*)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'UP' AND dp.state IN ('G','W')
          AND (dp.class = 0 OR (dp.class = 3 AND dp.major_id = SCHEMA_ID(N'dbo')) OR (dp.class = 1 AND dp.minor_id = 0))
    ),
    @DeleteFotoOnly   INT = CASE WHEN (
        SELECT COUNT(DISTINCT o.name)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        JOIN sys.objects o ON o.object_id = dp.major_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'DL' AND dp.state IN ('G','W')
          AND dp.class = 1 AND SCHEMA_NAME(o.schema_id) = N'dbo'
    ) = 5 AND EXISTS (  -- foto_kamar, kamar, fasilitas_kamar, cabang, pengaturan_sistem
        SELECT 1 FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'DL' AND dp.state IN ('G','W')
          AND dp.major_id = OBJECT_ID(N'dbo.foto_kamar')
    ) THEN 1 ELSE 0 END,
    @ExecuteCount     INT = (
        SELECT COUNT(DISTINCT o.name)
        FROM sys.database_permissions dp
        JOIN sys.database_principals pr ON pr.principal_id = dp.grantee_principal_id
        JOIN sys.objects o ON o.object_id = dp.major_id
        WHERE pr.name = N'aprilia_kost_smbd_runtime' AND dp.type = 'EX' AND dp.state IN ('G','W')
          AND dp.class = 1 AND SCHEMA_NAME(o.schema_id) = N'dbo'
    ),
    @B4_RsiDbState       NVARCHAR(60) = (SELECT state_desc FROM sys.databases WHERE name = N'aprilia_kost'),
    @B4_RuntimeSid       VARBINARY(85) = SUSER_SID(N'aprilia_kost_smbd_runtime'),
    @NoRsiMapping        INT = 0,
    @NoUnexpectedDirectSrv INT = 0,
    @EffectiveNoRsiAccess INT = 0,
    @B4_Impersonated     BIT = 0,
    @B4_HasRsiAccess     INT = NULL,
    @B4_HasSmbdAccess    INT = NULL,
    @B4_CanConnectAnyDb  INT = NULL,
    @B4_HasControlServer INT = NULL,
    @B4_CanAlterAnyLogin INT = NULL,
    @B4_CanImpersonateAny INT = NULL,
    @B4_FixedRolesSum    INT = NULL,
    @FinalStatus         NVARCHAR(10);

-- Direct server permissions (hanya CONNECT SQL; VIEW ANY DATABASE dari public adalah baseline)
SET @NoUnexpectedDirectSrv = CASE
    WHEN NOT EXISTS (
        SELECT 1
        FROM   sys.server_permissions spm
        JOIN   sys.server_principals  sp ON sp.principal_id = spm.grantee_principal_id
        WHERE  sp.name = N'aprilia_kost_smbd_runtime'
          AND  spm.state IN ('G', 'W')
          AND  spm.permission_name <> N'CONNECT SQL'
    ) THEN 1
    ELSE 0
END;

-- Fail-closed check mapping principal & SID di database RSI (aprilia_kost harus ONLINE)
IF @B4_RsiDbState = N'ONLINE' AND @B4_RuntimeSid IS NOT NULL
BEGIN
    SET @NoRsiMapping = CASE
        WHEN NOT EXISTS (
            SELECT 1
            FROM [aprilia_kost].sys.database_principals dp
            WHERE dp.name = N'aprilia_kost_smbd_runtime'
               OR dp.sid  = @B4_RuntimeSid
        ) THEN 1
        ELSE 0
    END;

    BEGIN TRY
        EXECUTE AS LOGIN = N'aprilia_kost_smbd_runtime';
        SET @B4_Impersonated = 1;

        SET @B4_HasRsiAccess      = HAS_DBACCESS(N'aprilia_kost');
        SET @B4_HasSmbdAccess     = HAS_DBACCESS(N'aprilia_kost_smbd');
        SET @B4_CanConnectAnyDb   = HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE');
        SET @B4_HasControlServer  = HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER');
        SET @B4_CanAlterAnyLogin  = HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN');
        SET @B4_CanImpersonateAny = HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN');
        SET @B4_FixedRolesSum     =
              ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),      -1)
            + ISNULL(IS_SRVROLEMEMBER(N'securityadmin'), -1)
            + ISNULL(IS_SRVROLEMEMBER(N'serveradmin'),   -1)
            + ISNULL(IS_SRVROLEMEMBER(N'setupadmin'),    -1)
            + ISNULL(IS_SRVROLEMEMBER(N'processadmin'),  -1)
            + ISNULL(IS_SRVROLEMEMBER(N'diskadmin'),     -1)
            + ISNULL(IS_SRVROLEMEMBER(N'dbcreator'),     -1)
            + ISNULL(IS_SRVROLEMEMBER(N'bulkadmin'),     -1);

        REVERT;
        SET @B4_Impersonated = 0;

        SET @EffectiveNoRsiAccess = CASE
            WHEN @B4_HasRsiAccess      = 0
             AND @B4_HasSmbdAccess     = 1
             AND @B4_CanConnectAnyDb   = 0
             AND @B4_HasControlServer  = 0
             AND @B4_CanAlterAnyLogin  = 0
             AND @B4_CanImpersonateAny = 0
             AND @B4_FixedRolesSum     = 0
            THEN 1
            ELSE 0
        END;
    END TRY
    BEGIN CATCH
        IF @B4_Impersonated = 1
        BEGIN
            REVERT;
            SET @B4_Impersonated = 0;
        END;
        SET @EffectiveNoRsiAccess = 0;
    END CATCH;
END;

SET @FinalStatus = CASE
    WHEN @LoginFound            = 1
     AND @UserSIDMatch          = 1
     AND @AnySrvRole            = 0
     AND @UnexpectedDbRole      = 0
     AND @IsDbOwner             = 0
     AND @IsDbDdlAdmin          = 0
     AND @IsDbDataWriter        = 0
     AND @IsDbDataReader        = 0
     AND @SelectCount           = 30
     AND @InsertCount           = 15
     AND @ColUpdateCount        = 52
     AND @BroadUpdateCount      = 0
     AND @DeleteFotoOnly        = 1
     AND @ExecuteCount          = 15
     AND @NoRsiMapping          = 1
     AND @NoUnexpectedDirectSrv = 1
     AND @EffectiveNoRsiAccess  = 1
    THEN N'PASS'
    ELSE N'FAIL'
END;

SELECT
    DB_NAME()               AS DatabaseName,
    N'aprilia_kost_smbd_runtime' AS AccountName,
    @LoginFound             AS LoginFound_Exp1,
    @UserSIDMatch           AS UserSIDMatch_Exp1,
    @AnySrvRole             AS AnySrvRole_Exp0,
    @UnexpectedDbRole       AS UnexpectedDbRole_Exp0,
    @IsDbOwner              AS IsDbOwner_Exp0,
    @IsDbDdlAdmin           AS IsDbDdlAdmin_Exp0,
    @IsDbDataWriter         AS IsDbDataWriter_Exp0,
    @IsDbDataReader         AS IsDbDataReader_Exp0,
    @SelectCount            AS SelectObjects_Exp30,
    @InsertCount            AS InsertTables_Exp15,
    @ColUpdateCount         AS ColUpdateCols_Exp52,
    @BroadUpdateCount       AS BroadUpdate_Exp0,
    @DeleteFotoOnly         AS DeleteFotoOnly_Exp1,
    @ExecuteCount           AS ExecuteObjects_Exp15,
    @NoRsiMapping           AS NoRsiMapping_Exp1,
    @NoUnexpectedDirectSrv  AS NoUnexpectedDirectSrv_Exp1,
    @EffectiveNoRsiAccess   AS EffectiveNoRsiAccess_Exp1,
    @B4_HasRsiAccess        AS HasRsiAccess_Exp0,
    @B4_HasSmbdAccess       AS HasSmbdAccess_Exp1,
    @FinalStatus            AS FinalStatus;

IF @FinalStatus <> N'PASS'
BEGIN
    RAISERROR(N'[Batch4] VERIFIKASI AKHIR GAGAL: Salah satu syarat akun aprilia_kost_smbd_runtime di aprilia_kost_smbd tidak terpenuhi.', 16, 1);
END
ELSE
BEGIN
    PRINT N'[Batch4] PASS — Verifikasi akhir aprilia_kost_smbd_runtime di aprilia_kost_smbd selesai dengan FinalStatus = PASS.';
END;
GO
-- =============================================================================
-- AKHIR SCRIPT 08
-- =============================================================================
