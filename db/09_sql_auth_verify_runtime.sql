-- =============================================================================
-- Script : 09_sql_auth_verify_runtime.sql
-- Deskripsi : Verifikasi SQL Server Authentication untuk akun aprilia_kost_smbd_runtime.
--             100% READ-ONLY: tidak mengeksekusi DML, tidak memanggil stored
--             procedure yang mengubah data, dan tidak menjalankan DDL.
--
-- Database target : aprilia_kost_smbd
-- Login           : aprilia_kost_smbd_runtime
--
-- CARA MENJALANKAN:
--   1. Di SSMS: Connect As -> SQL Server Authentication.
--   2. Login  : aprilia_kost_smbd_runtime
--   3. Password: (isi password runtime)
--   4. Jalankan script ini dengan F5 pada konteks aprilia_kost_smbd.
--
-- Cakupan:
--   [1] Identitas koneksi & keanggotaan role
--   [2] Login metadata (tipe, status, Mixed Mode, SID-match)
--   [3] Seluruh 24 tabel: SELECT, INSERT, UPDATE object-level (harus 0
--       untuk seluruh tabel karena UPDATE hanya diberikan pada tingkat kolom),
--       BroadUpdateGrant (harus 0 semua), DELETE
--   [4] Seluruh 6 view: SELECT + jumlah baris
--   [5] Seluruh 12 SP & 3 function: EXECUTE
--   [6] Column-level UPDATE pada 17 tabel (52 kolom diizinkan=1 vs 25 sensitif=0)
--   [7] Larangan DDL (expected: 0 semua)
--   [8] Ringkasan FinalStatus PASS/FAIL (gabungan seluruh Section 1-7)
-- =============================================================================

USE [aprilia_kost_smbd];
GO

SET NOCOUNT ON;

-- Guard: Pastikan konteks database benar
IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    DECLARE @CurrentDb SYSNAME = DB_NAME();
    RAISERROR(N'Script ini harus dijalankan di database aprilia_kost_smbd, bukan "%s".', 16, 1, @CurrentDb);
    RETURN;
END;
GO

-- =============================================================================
-- [1] Identitas koneksi & keanggotaan role (server-level & database-level)
-- =============================================================================
SELECT
    DB_NAME()                          AS DatabaseName,
    SUSER_SNAME()                      AS LoginName,
    USER_NAME()                        AS DatabaseUser,
    IS_SRVROLEMEMBER(N'sysadmin')      AS IsSysadmin,
    IS_SRVROLEMEMBER(N'securityadmin') AS IsSecurityAdmin,
    IS_SRVROLEMEMBER(N'serveradmin')   AS IsServerAdmin,
    IS_SRVROLEMEMBER(N'setupadmin')    AS IsSetupAdmin,
    IS_SRVROLEMEMBER(N'dbcreator')     AS IsDbCreator,
    IS_SRVROLEMEMBER(N'processadmin')  AS IsProcessAdmin,
    IS_SRVROLEMEMBER(N'diskadmin')     AS IsDiskAdmin,
    IS_SRVROLEMEMBER(N'bulkadmin')     AS IsBulkAdmin,
    IS_MEMBER(N'db_owner')             AS IsDbOwner,
    IS_MEMBER(N'db_ddladmin')          AS IsDbDdlAdmin,
    IS_MEMBER(N'db_datawriter')        AS IsDbDataWriter,
    IS_MEMBER(N'db_datareader')        AS IsDbDataReader,
    HAS_DBACCESS(N'aprilia_kost_smbd') AS CanAccessSmbdDb,
    HAS_DBACCESS(N'aprilia_kost')      AS CanAccessRsiDb,
    HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE')  AS CanConnectAnyDb,
    HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER')        AS HasControlServer,
    HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN')       AS CanAlterAnyLogin,
    HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN') AS CanImpersonateAnyLogin,
    CASE
        WHEN DB_NAME()     = N'aprilia_kost_smbd'
         AND SUSER_SNAME() = N'aprilia_kost_smbd_runtime'
         AND USER_NAME()   = N'aprilia_kost_smbd_runtime'
         AND IS_SRVROLEMEMBER(N'sysadmin')      = 0
         AND IS_SRVROLEMEMBER(N'securityadmin') = 0
         AND IS_SRVROLEMEMBER(N'serveradmin')   = 0
         AND IS_SRVROLEMEMBER(N'setupadmin')    = 0
         AND IS_SRVROLEMEMBER(N'dbcreator')     = 0
         AND IS_SRVROLEMEMBER(N'processadmin')  = 0
         AND IS_SRVROLEMEMBER(N'diskadmin')     = 0
         AND IS_SRVROLEMEMBER(N'bulkadmin')     = 0
         AND IS_MEMBER(N'db_owner')             = 0
         AND IS_MEMBER(N'db_ddladmin')          = 0
         AND IS_MEMBER(N'db_datawriter')        = 0
         AND IS_MEMBER(N'db_datareader')        = 0
         AND HAS_DBACCESS(N'aprilia_kost_smbd') = 1
         AND HAS_DBACCESS(N'aprilia_kost')      = 0
         AND HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE')  = 0
         AND HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER')        = 0
         AND HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN')       = 0
         AND HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN') = 0
        THEN N'PASS'
        ELSE N'FAIL'
    END AS Section1_Status;
GO

-- =============================================================================
-- [2] Login metadata: tipe SQL_LOGIN, status aktif, Mixed Mode, SID-match
-- =============================================================================
SELECT
    sp.name                                                                 AS LoginName,
    sp.type_desc                                                            AS LoginType,
    CASE sp.is_disabled WHEN 0 THEN N'ENABLED' ELSE N'DISABLED' END        AS LoginStatus,
    CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT)                 AS IsWindowsOnlyAuth,
    CASE
        WHEN sp.type = N'S' AND sp.is_disabled = 0
         AND CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 0
        THEN N'PASS'
        ELSE N'FAIL'
    END                                                                     AS LoginMeta_Status,
    CASE
        WHEN EXISTS (
            SELECT 1
            FROM   sys.database_principals dp
            WHERE  dp.name = N'aprilia_kost_smbd_runtime'
              AND  dp.sid  = sp.sid
        )
        THEN N'MATCH'
        ELSE N'MISMATCH'
    END                                                                     AS SIDMatch,
    CASE
        WHEN EXISTS (
            SELECT 1
            FROM   sys.database_principals dp
            WHERE  dp.name = N'aprilia_kost_smbd_runtime'
              AND  dp.sid  = sp.sid
        )
        THEN N'PASS'
        ELSE N'FAIL'
    END                                                                     AS SIDMatch_Status
FROM sys.server_principals sp
WHERE sp.name = N'aprilia_kost_smbd_runtime';
GO

-- =============================================================================
-- [3] Verifikasi permission efektif pada seluruh 24 tabel
-- UPDATE tingkat tabel harus 0 untuk seluruh tabel.
-- UPDATE kolom tertentu diuji secara terpisah pada Section 6.
-- =============================================================================

SELECT
    t.TableName,
    HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'SELECT') AS CanSelect,
    t.ExpSelect,
    HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'INSERT') AS CanInsert,
    t.ExpInsert,
    HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'UPDATE') AS CanUpdateAnyCol,
    t.ExpUpdateAnyCol,
    CASE WHEN EXISTS (
        SELECT 1
        FROM sys.database_permissions dp
        WHERE dp.type = 'UP'
          AND dp.state IN ('G', 'W')
          AND (
                dp.grantee_principal_id = DATABASE_PRINCIPAL_ID()
             OR dp.grantee_principal_id = DATABASE_PRINCIPAL_ID(N'public')
             OR dp.grantee_principal_id IN (
                    SELECT drm.role_principal_id
                    FROM sys.database_role_members drm
                    WHERE drm.member_principal_id = DATABASE_PRINCIPAL_ID()
                )
          )
          AND (
                dp.class = 0
             OR (dp.class = 3 AND dp.major_id = SCHEMA_ID(N'dbo'))
             OR (
                    dp.class = 1
                AND dp.major_id = OBJECT_ID(t.TableName)
                AND dp.minor_id = 0
             )
          )
    ) THEN 1 ELSE 0 END AS BroadUpdateGrant,
    0 AS ExpBroadUpdateGrant,
    HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'DELETE') AS CanDelete,
    t.ExpDelete,
    CASE
        WHEN HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'SELECT') IS NULL
          OR HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'INSERT') IS NULL
          OR HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'UPDATE') IS NULL
          OR HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'DELETE') IS NULL
        THEN N'ERROR_NULL'
        WHEN HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'SELECT') = t.ExpSelect
         AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'INSERT') = t.ExpInsert
         AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'UPDATE') = t.ExpUpdateAnyCol
         AND (CASE WHEN EXISTS (
                SELECT 1
                FROM sys.database_permissions dp
                WHERE dp.type = 'UP'
                  AND dp.state IN ('G', 'W')
                  AND (
                        dp.grantee_principal_id = DATABASE_PRINCIPAL_ID()
                     OR dp.grantee_principal_id = DATABASE_PRINCIPAL_ID(N'public')
                     OR dp.grantee_principal_id IN (
                            SELECT drm.role_principal_id
                            FROM sys.database_role_members drm
                            WHERE drm.member_principal_id = DATABASE_PRINCIPAL_ID()
                        )
                  )
                  AND (
                        dp.class = 0
                     OR (dp.class = 3 AND dp.major_id = SCHEMA_ID(N'dbo'))
                     OR (
                            dp.class = 1
                        AND dp.major_id = OBJECT_ID(t.TableName)
                        AND dp.minor_id = 0
                     )
                  )
             ) THEN 1 ELSE 0 END) = 0
         AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'DELETE') = t.ExpDelete
        THEN N'PASS'
        ELSE N'FAIL'
    END AS Status
FROM (VALUES
    -- TableName                       SELECT INSERT UPDATE_OBJECT DELETE
    (N'dbo.aktor_sistem',                 1,    1,     0,            0),
    (N'dbo.akun_pemilik',                 1,    1,     0,            0),
    (N'dbo.akun_super_admin',             1,    0,     0,            0),
    (N'dbo.audit_logs',                   1,    1,     0,            0),
    (N'dbo.auth_sessions',                1,    1,     0,            0),
    (N'dbo.booking',                      1,    0,     0,            0),
    (N'dbo.cabang',                       1,    1,     0,            1),
    (N'dbo.check_ins',                    1,    0,     0,            0),
    (N'dbo.check_outs',                   1,    0,     0,            0),
    (N'dbo.fasilitas_kamar',              1,    1,     0,            1),
    (N'dbo.foto_kamar',                   1,    1,     0,            1),
    (N'dbo.jenis_pelanggaran',            1,    1,     0,            0),
    (N'dbo.kamar',                        1,    1,     0,            1),
    (N'dbo.keluhan_fasilitas',            1,    0,     0,            0),
    (N'dbo.kuitansi',                     1,    0,     0,            0),
    (N'dbo.pelanggaran_penghuni',         1,    1,     0,            0),
    (N'dbo.pembayaran',                   1,    1,     0,            0),
    (N'dbo.pengaturan_sistem',            1,    1,     0,            1),
    (N'dbo.pengeluaran',                  1,    1,     0,            0),
    (N'dbo.penghuni',                     1,    0,     0,            0),
    (N'dbo.regulasi_global',              1,    1,     0,            0),
    (N'dbo.riwayat_harga_sewa',           1,    0,     0,            0),
    (N'dbo.riwayat_servis',               1,    1,     0,            0),
    (N'dbo.tagihan',                      1,    0,     0,            0)
) AS t(TableName, ExpSelect, ExpInsert, ExpUpdateAnyCol, ExpDelete);
GO

-- =============================================================================
-- [4] Verifikasi seluruh 6 view (SELECT)
-- =============================================================================
SELECT
    v.ViewName,
    HAS_PERMS_BY_NAME(v.ViewName, 'OBJECT', 'SELECT') AS CanSelect,
    CASE
        WHEN HAS_PERMS_BY_NAME(v.ViewName, 'OBJECT', 'SELECT') IS NULL THEN N'ERROR_NULL'
        WHEN HAS_PERMS_BY_NAME(v.ViewName, 'OBJECT', 'SELECT') = 1     THEN N'PASS'
        ELSE N'FAIL'
    END AS Status
FROM (VALUES
    (N'dbo.v_arrears'),
    (N'dbo.v_continuation_due'),
    (N'dbo.v_finance_by_branch'),
    (N'dbo.v_pending_verification'),
    (N'dbo.v_public_room_catalog'),
    (N'dbo.v_room_status')
) AS v(ViewName);

-- Row count dari masing-masing view (membuktikan SELECT berfungsi nyata)
SELECT N'v_arrears'              AS ViewName, COUNT(*) AS [RowCount] FROM dbo.v_arrears
UNION ALL
SELECT N'v_continuation_due',    COUNT(*) FROM dbo.v_continuation_due
UNION ALL
SELECT N'v_finance_by_branch',   COUNT(*) FROM dbo.v_finance_by_branch
UNION ALL
SELECT N'v_pending_verification',COUNT(*) FROM dbo.v_pending_verification
UNION ALL
SELECT N'v_public_room_catalog', COUNT(*) FROM dbo.v_public_room_catalog
UNION ALL
SELECT N'v_room_status',         COUNT(*) FROM dbo.v_room_status;
GO

-- =============================================================================
-- [5] Verifikasi seluruh 12 stored procedure & 3 function (EXECUTE)
-- =============================================================================
SELECT
    o.ObjectName,
    o.ObjectType,
    HAS_PERMS_BY_NAME(o.ObjectName, 'OBJECT', 'EXECUTE') AS CanExecute,
    CASE
        WHEN HAS_PERMS_BY_NAME(o.ObjectName, 'OBJECT', 'EXECUTE') IS NULL THEN N'ERROR_NULL'
        WHEN HAS_PERMS_BY_NAME(o.ObjectName, 'OBJECT', 'EXECUTE') = 1     THEN N'PASS'
        ELSE N'FAIL'
    END AS Status
FROM (VALUES
    (N'dbo.sp_cancel_booking',          N'PROCEDURE'),
    (N'dbo.sp_checkin_resident',        N'PROCEDURE'),
    (N'dbo.sp_checkout_resident',       N'PROCEDURE'),
    (N'dbo.sp_convert_booking_checkin', N'PROCEDURE'),
    (N'dbo.sp_create_booking',          N'PROCEDURE'),
    (N'dbo.sp_create_complaint',        N'PROCEDURE'),
    (N'dbo.sp_mark_overdue_invoices',   N'PROCEDURE'),
    (N'dbo.sp_record_cash_payment',     N'PROCEDURE'),
    (N'dbo.sp_resolve_lapsed_booking',  N'PROCEDURE'),
    (N'dbo.sp_set_continuation_status', N'PROCEDURE'),
    (N'dbo.sp_update_complaint',        N'PROCEDURE'),
    (N'dbo.sp_verify_payment',          N'PROCEDURE'),
    (N'dbo.fn_booking_is_eligible',     N'FUNCTION'),
    (N'dbo.fn_calculate_rent_amount',   N'FUNCTION'),
    (N'dbo.fn_is_invoice_overdue',      N'FUNCTION')
) AS o(ObjectName, ObjectType);
GO

-- =============================================================================
-- [6] Verifikasi column-level UPDATE pada 17 tabel
--     52 kolom diizinkan (ExpectedCanUpdate = 1)
--     25 kolom sensitif (ExpectedCanUpdate = 0)
-- =============================================================================
SELECT
    c.TableName,
    c.ColumnName,
    HAS_PERMS_BY_NAME(c.TableName, 'OBJECT', 'UPDATE', c.ColumnName, 'COLUMN') AS CanUpdate,
    c.ExpectedCanUpdate,
    CASE
        WHEN HAS_PERMS_BY_NAME(c.TableName, 'OBJECT', 'UPDATE', c.ColumnName, 'COLUMN') IS NULL
            THEN N'ERROR_NULL'
        WHEN HAS_PERMS_BY_NAME(c.TableName, 'OBJECT', 'UPDATE', c.ColumnName, 'COLUMN')
             = c.ExpectedCanUpdate
            THEN N'PASS'
        ELSE N'FAIL'
    END AS Status
FROM (VALUES
    -- 1. akun_pemilik
    (N'dbo.akun_pemilik',        N'LockOutFields',       1),
    (N'dbo.akun_pemilik',        N'Username',            1),
    (N'dbo.akun_pemilik',        N'FullName',            1),
    (N'dbo.akun_pemilik',        N'Active',              1),
    (N'dbo.akun_pemilik',        N'PasswordHash',        1),
    (N'dbo.akun_pemilik',        N'OwnerId',             0),
    -- 2. akun_super_admin
    (N'dbo.akun_super_admin',    N'LockOutFields',       1),
    (N'dbo.akun_super_admin',    N'PasswordHash',        0),
    (N'dbo.akun_super_admin',    N'Username',            0),
    (N'dbo.akun_super_admin',    N'SuperAdminId',        0),
    -- 3. auth_sessions
    (N'dbo.auth_sessions',       N'LastActivityAt',      1),
    (N'dbo.auth_sessions',       N'RevokedAt',           1),
    (N'dbo.auth_sessions',       N'JtiHash',             0),
    -- 4. penghuni
    (N'dbo.penghuni',            N'LockOutFields',       1),
    (N'dbo.penghuni',            N'PinEncrypted',        1),
    (N'dbo.penghuni',            N'FullName',            0),
    -- 5. kuitansi
    (N'dbo.kuitansi',            N'PdfPath',             1),
    (N'dbo.kuitansi',            N'GenerationStatus',    1),
    (N'dbo.kuitansi',            N'ReceiptNo',           0),
    (N'dbo.kuitansi',            N'PaymentId',           0),
    -- 6. pembayaran
    (N'dbo.pembayaran',          N'ProofPath',           1),
    (N'dbo.pembayaran',          N'Amount',              0),
    (N'dbo.pembayaran',          N'VerificationStatus',  0),
    -- 7. tagihan
    (N'dbo.tagihan',             N'Status',              1),
    (N'dbo.tagihan',             N'TotalAmount',         0),
    -- 8. check_ins
    (N'dbo.check_ins',           N'Period',              1),
    (N'dbo.check_ins',           N'ContinuationStatus',  1),
    (N'dbo.check_ins',           N'StartDate',           0),
    -- 9. cabang
    (N'dbo.cabang',              N'BranchCode',          1),
    (N'dbo.cabang',              N'Name',                1),
    (N'dbo.cabang',              N'Address',             1),
    (N'dbo.cabang',              N'BoardingType',        1),
    (N'dbo.cabang',              N'BranchId',            0),
    -- 10. kamar
    (N'dbo.kamar',               N'RoomNo',              1),
    (N'dbo.kamar',               N'RentPrice',           1),
    (N'dbo.kamar',               N'RoomType',            1),
    (N'dbo.kamar',               N'Area',                1),
    (N'dbo.kamar',               N'OccupancyStatus',     1),
    (N'dbo.kamar',               N'BranchId',            0),
    -- 11. fasilitas_kamar
    (N'dbo.fasilitas_kamar',     N'FacilityType',        1),
    (N'dbo.fasilitas_kamar',     N'Quantity',            1),
    (N'dbo.fasilitas_kamar',     N'Condition',           1),
    (N'dbo.fasilitas_kamar',     N'RoomId',              0),
    -- 12. foto_kamar
    (N'dbo.foto_kamar',          N'Caption',             1),
    (N'dbo.foto_kamar',          N'SortOrder',           1),
    (N'dbo.foto_kamar',          N'IsCover',             1),
    (N'dbo.foto_kamar',          N'PhotoPath',           0),
    -- 13. riwayat_servis
    (N'dbo.riwayat_servis',      N'ServiceDate',         1),
    (N'dbo.riwayat_servis',      N'Description',         1),
    (N'dbo.riwayat_servis',      N'Cost',                1),
    (N'dbo.riwayat_servis',      N'Status',              1),
    (N'dbo.riwayat_servis',      N'Note',                1),
    (N'dbo.riwayat_servis',      N'RoomId',              0),
    -- 14. pengaturan_sistem
    (N'dbo.pengaturan_sistem',   N'ConfirmationDays',    1),
    (N'dbo.pengaturan_sistem',   N'CancellationDays',    1),
    (N'dbo.pengaturan_sistem',   N'ReminderDays',        1),
    (N'dbo.pengaturan_sistem',   N'BankAccount',         1),
    (N'dbo.pengaturan_sistem',   N'OwnerWhatsApp',       1),
    (N'dbo.pengaturan_sistem',   N'BranchId',            0),
    -- 15. regulasi_global
    (N'dbo.regulasi_global',     N'RegulationValue',     1),
    (N'dbo.regulasi_global',     N'Description',         1),
    (N'dbo.regulasi_global',     N'IsActive',            1),
    (N'dbo.regulasi_global',     N'UpdatedAt',           1),
    (N'dbo.regulasi_global',     N'UpdatedBy',           1),
    (N'dbo.regulasi_global',     N'RegulationId',        0),
    (N'dbo.regulasi_global',     N'RegulationKey',       0),
    -- 16. jenis_pelanggaran
    (N'dbo.jenis_pelanggaran',   N'Name',                1),
    (N'dbo.jenis_pelanggaran',   N'Description',         1),
    (N'dbo.jenis_pelanggaran',   N'FineAmount',          1),
    (N'dbo.jenis_pelanggaran',   N'IsActive',            1),
    (N'dbo.jenis_pelanggaran',   N'ViolationTypeId',     0),
    (N'dbo.jenis_pelanggaran',   N'CreatedBy',           0),
    -- 17. pelanggaran_penghuni
    (N'dbo.pelanggaran_penghuni',N'Status',              1),
    (N'dbo.pelanggaran_penghuni',N'Notes',               1),
    (N'dbo.pelanggaran_penghuni',N'ViolationId',         0),
    (N'dbo.pelanggaran_penghuni',N'FineAmount',          0),
    (N'dbo.pelanggaran_penghuni',N'RecordedBy',          0)
) AS c(TableName, ColumnName, ExpectedCanUpdate);
GO

-- =============================================================================
-- [7] Verifikasi larangan DDL & hak tingkat tinggi (expected: 0 semua)
-- =============================================================================
SELECT
    d.PermissionName,
    d.CanPerform,
    CASE
        WHEN d.CanPerform IS NULL THEN N'ERROR_NULL'
        WHEN d.CanPerform = 0    THEN N'PASS'
        ELSE N'FAIL'
    END AS Status
FROM (VALUES
    (N'CREATE TABLE (DATABASE)',     HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE TABLE')),
    (N'CREATE PROCEDURE (DATABASE)', HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE PROCEDURE')),
    (N'CREATE VIEW (DATABASE)',      HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE VIEW')),
    (N'CREATE FUNCTION (DATABASE)',  HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CREATE FUNCTION')),
    (N'ALTER ANY SCHEMA (DATABASE)', HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'ALTER ANY SCHEMA')),
    (N'ALTER (SCHEMA dbo)',          HAS_PERMS_BY_NAME(N'dbo', 'SCHEMA', 'ALTER')),
    (N'CONTROL (DATABASE)',          HAS_PERMS_BY_NAME(DB_NAME(), 'DATABASE', 'CONTROL')),
    (N'ALTER (dbo.kamar)',           HAS_PERMS_BY_NAME(N'dbo.kamar', 'OBJECT', 'ALTER')),
    (N'CONTROL (dbo.kamar)',         HAS_PERMS_BY_NAME(N'dbo.kamar', 'OBJECT', 'CONTROL'))
) AS d(PermissionName, CanPerform);
GO

-- =============================================================================
-- [8] Ringkasan FinalStatus PASS/FAIL
--     Menggabungkan seluruh pemeriksaan wajib Section 1-7:
--       - Identitas koneksi aktual (aprilia_kost_smbd_runtime @ aprilia_kost_smbd)
--       - Login metadata, Mixed Mode, dan SID-match
--       - Role server = 0 dan role database hanya public
--       - Permission efektif (HAS_PERMS_BY_NAME) untuk 24 tabel, 6 view,
--         12 SP + 3 function, 77 cek column-level UPDATE, dan 9 cek larangan DDL
--       - Jumlah GRANT tepat di sys.database_permissions (30 SL, 15 IN, 52 UP col,
--         0 broad UP, 1 DL foto_kamar, 15 EX)
-- =============================================================================
DECLARE
    @S01_IsRuntimeConn       INT,
    @S02_LoginMetaPass       INT,
    @S03_UserSIDMatch        INT,
    @S04_NoSrvRole           INT,
    @S05_NoDbRoleExcess      INT,
    @S06_Tables24Pass        INT,
    @S07_Views6Pass          INT,
    @S08_Exec15Pass          INT,
    @S09_ColUpd77Pass        INT,
    @S10_DdlBlocked9Pass     INT,
    @S11_SelectCount         INT,
    @S12_InsertCount         INT,
    @S13_ColUpdateCount      INT,
    @S14_NoBroadUpdate       INT,
    @S15_DeleteFotoOnly      INT,
    @S16_ExecuteCount        INT,
    @S17_NoRsiAccess         INT,
    @FinalStatus             NVARCHAR(10);

-- Section 1: Koneksi aktual harus aprilia_kost_smbd_runtime di aprilia_kost_smbd
SET @S01_IsRuntimeConn = CASE
    WHEN DB_NAME()     = N'aprilia_kost_smbd'
     AND SUSER_SNAME() = N'aprilia_kost_smbd_runtime'
     AND USER_NAME()   = N'aprilia_kost_smbd_runtime'
    THEN 1 ELSE 0
END;

-- Section 2: Login metadata + Mixed Mode
SET @S02_LoginMetaPass = CASE WHEN EXISTS (
    SELECT 1 FROM sys.server_principals
    WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S' AND is_disabled = 0
) AND CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 0
THEN 1 ELSE 0 END;

-- Section 2: SID match
SET @S03_UserSIDMatch = CASE WHEN EXISTS (
    SELECT 1
    FROM   sys.database_principals dp
    JOIN   sys.server_principals   sp ON sp.sid = dp.sid
    WHERE  dp.name = N'aprilia_kost_smbd_runtime'
      AND  sp.name = N'aprilia_kost_smbd_runtime'
) THEN 1 ELSE 0 END;

-- Section 1: Tidak ada server role istimewa maupun elevated server permission
-- (CONNECT SQL & VIEW ANY DATABASE dari public adalah baseline, bukan elevated)
SET @S04_NoSrvRole = CASE WHEN
     ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),      -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'securityadmin'), -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'serveradmin'),   -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'setupadmin'),    -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'dbcreator'),     -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'processadmin'),  -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'diskadmin'),     -1) = 0
 AND ISNULL(IS_SRVROLEMEMBER(N'bulkadmin'),     -1) = 0
 AND HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE')  = 0
 AND HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER')        = 0
 AND HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN')       = 0
 AND HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN') = 0
 AND NOT EXISTS (
    SELECT 1
    FROM   sys.server_role_members srm
    JOIN   sys.server_principals   mp ON mp.principal_id = srm.member_principal_id
    WHERE  mp.name = N'aprilia_kost_smbd_runtime'
 )
THEN 1 ELSE 0 END;

-- Section 1: Tidak ada database role selain public
SET @S05_NoDbRoleExcess = CASE WHEN
     ISNULL(IS_ROLEMEMBER(N'db_owner',      N'aprilia_kost_smbd_runtime'), -1) = 0
 AND ISNULL(IS_ROLEMEMBER(N'db_ddladmin',   N'aprilia_kost_smbd_runtime'), -1) = 0
 AND ISNULL(IS_ROLEMEMBER(N'db_datawriter', N'aprilia_kost_smbd_runtime'), -1) = 0
 AND ISNULL(IS_ROLEMEMBER(N'db_datareader', N'aprilia_kost_smbd_runtime'), -1) = 0
 AND NOT EXISTS (
    SELECT 1
    FROM   sys.database_role_members drm
    JOIN   sys.database_principals   mp ON mp.principal_id = drm.member_principal_id
    JOIN   sys.database_principals   dr ON dr.principal_id = drm.role_principal_id
    WHERE  mp.name  = N'aprilia_kost_smbd_runtime'
      AND  dr.name <> N'public'
 )
THEN 1 ELSE 0 END;




-- S06: Hitung jumlah tabel yang seluruh permission-nya sesuai
-- UPDATE tingkat OBJECT harus 0 untuk seluruh 24 tabel.

SET @S06_Tables24Pass = (
    SELECT COUNT(*)
    FROM (VALUES
        (N'dbo.aktor_sistem',         1, 1, 0, 0),
        (N'dbo.akun_pemilik',         1, 1, 0, 0),
        (N'dbo.akun_super_admin',     1, 0, 0, 0),
        (N'dbo.audit_logs',           1, 1, 0, 0),
        (N'dbo.auth_sessions',        1, 1, 0, 0),
        (N'dbo.booking',              1, 0, 0, 0),
        (N'dbo.cabang',               1, 1, 0, 0),
        (N'dbo.check_ins',            1, 0, 0, 0),
        (N'dbo.check_outs',           1, 0, 0, 0),
        (N'dbo.fasilitas_kamar',      1, 1, 0, 0),
        (N'dbo.foto_kamar',           1, 1, 0, 1),
        (N'dbo.jenis_pelanggaran',    1, 1, 0, 0),
        (N'dbo.kamar',                1, 1, 0, 0),
        (N'dbo.keluhan_fasilitas',    1, 0, 0, 0),
        (N'dbo.kuitansi',             1, 0, 0, 0),
        (N'dbo.pelanggaran_penghuni', 1, 1, 0, 0),
        (N'dbo.pembayaran',           1, 1, 0, 0),
        (N'dbo.pengaturan_sistem',    1, 1, 0, 0),
        (N'dbo.pengeluaran',          1, 1, 0, 0),
        (N'dbo.penghuni',             1, 0, 0, 0),
        (N'dbo.regulasi_global',      1, 1, 0, 0),
        (N'dbo.riwayat_harga_sewa',   1, 0, 0, 0),
        (N'dbo.riwayat_servis',       1, 1, 0, 0),
        (N'dbo.tagihan',              1, 0, 0, 0)
    ) AS t(TableName, ExpSelect, ExpInsert, ExpUpdate, ExpDelete)
    WHERE HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'SELECT') = t.ExpSelect
      AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'INSERT') = t.ExpInsert
      AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'UPDATE') = t.ExpUpdate
      AND HAS_PERMS_BY_NAME(t.TableName, 'OBJECT', 'DELETE') = t.ExpDelete
);


-- Section 4: 6 view PASS efektif
SET @S07_Views6Pass = (
    SELECT COUNT(*)
    FROM (VALUES
        (N'dbo.v_arrears'),
        (N'dbo.v_continuation_due'),
        (N'dbo.v_finance_by_branch'),
        (N'dbo.v_pending_verification'),
        (N'dbo.v_public_room_catalog'),
        (N'dbo.v_room_status')
    ) AS v(ViewName)
    WHERE HAS_PERMS_BY_NAME(v.ViewName, 'OBJECT', 'SELECT') = 1
);

-- Section 5: 12 SP + 3 function PASS efektif
SET @S08_Exec15Pass = (
    SELECT COUNT(*)
    FROM (VALUES
        (N'dbo.sp_cancel_booking'),
        (N'dbo.sp_checkin_resident'),
        (N'dbo.sp_checkout_resident'),
        (N'dbo.sp_convert_booking_checkin'),
        (N'dbo.sp_create_booking'),
        (N'dbo.sp_create_complaint'),
        (N'dbo.sp_mark_overdue_invoices'),
        (N'dbo.sp_record_cash_payment'),
        (N'dbo.sp_resolve_lapsed_booking'),
        (N'dbo.sp_set_continuation_status'),
        (N'dbo.sp_update_complaint'),
        (N'dbo.sp_verify_payment'),
        (N'dbo.fn_booking_is_eligible'),
        (N'dbo.fn_calculate_rent_amount'),
        (N'dbo.fn_is_invoice_overdue')
    ) AS o(ObjectName)
    WHERE HAS_PERMS_BY_NAME(o.ObjectName, 'OBJECT', 'EXECUTE') = 1
);

-- Section 6: 77 cek column-level UPDATE (52 allowed=1, 25 sensitif=0) PASS efektif
SET @S09_ColUpd77Pass = (
    SELECT COUNT(*)
    FROM (VALUES
        (N'dbo.akun_pemilik',        N'LockOutFields',       1),
        (N'dbo.akun_pemilik',        N'Username',            1),
        (N'dbo.akun_pemilik',        N'FullName',            1),
        (N'dbo.akun_pemilik',        N'Active',              1),
        (N'dbo.akun_pemilik',        N'PasswordHash',        1),
        (N'dbo.akun_pemilik',        N'OwnerId',             0),
        (N'dbo.akun_super_admin',    N'LockOutFields',       1),
        (N'dbo.akun_super_admin',    N'PasswordHash',        0),
        (N'dbo.akun_super_admin',    N'Username',            0),
        (N'dbo.akun_super_admin',    N'SuperAdminId',        0),
        (N'dbo.auth_sessions',       N'LastActivityAt',      1),
        (N'dbo.auth_sessions',       N'RevokedAt',           1),
        (N'dbo.auth_sessions',       N'JtiHash',             0),
        (N'dbo.penghuni',            N'LockOutFields',       1),
        (N'dbo.penghuni',            N'PinEncrypted',        1),
        (N'dbo.penghuni',            N'FullName',            0),
        (N'dbo.kuitansi',            N'PdfPath',             1),
        (N'dbo.kuitansi',            N'GenerationStatus',    1),
        (N'dbo.kuitansi',            N'ReceiptNo',           0),
        (N'dbo.kuitansi',            N'PaymentId',           0),
        (N'dbo.pembayaran',          N'ProofPath',           1),
        (N'dbo.pembayaran',          N'Amount',              0),
        (N'dbo.pembayaran',          N'VerificationStatus',  0),
        (N'dbo.tagihan',             N'Status',              1),
        (N'dbo.tagihan',             N'TotalAmount',         0),
        (N'dbo.check_ins',           N'Period',              1),
        (N'dbo.check_ins',           N'ContinuationStatus',  1),
        (N'dbo.check_ins',           N'StartDate',           0),
        (N'dbo.cabang',              N'BranchCode',          1),
        (N'dbo.cabang',              N'Name',                1),
        (N'dbo.cabang',              N'Address',             1),
        (N'dbo.cabang',              N'BoardingType',        1),
        (N'dbo.cabang',              N'BranchId',            0),
        (N'dbo.kamar',               N'RoomNo',              1),
        (N'dbo.kamar',               N'RentPrice',           1),
        (N'dbo.kamar',               N'RoomType',            1),
        (N'dbo.kamar',               N'Area',                1),
        (N'dbo.kamar',               N'OccupancyStatus',     1),
        (N'dbo.kamar',               N'BranchId',            0),
        (N'dbo.fasilitas_kamar',     N'FacilityType',        1),
        (N'dbo.fasilitas_kamar',     N'Quantity',            1),
        (N'dbo.fasilitas_kamar',     N'Condition',           1),
        (N'dbo.fasilitas_kamar',     N'RoomId',              0),
        (N'dbo.foto_kamar',          N'Caption',             1),
        (N'dbo.foto_kamar',          N'SortOrder',           1),
        (N'dbo.foto_kamar',          N'IsCover',             1),
        (N'dbo.foto_kamar',          N'PhotoPath',           0),
        (N'dbo.riwayat_servis',      N'ServiceDate',         1),
        (N'dbo.riwayat_servis',      N'Description',         1),
        (N'dbo.riwayat_servis',      N'Cost',                1),
        (N'dbo.riwayat_servis',      N'Status',              1),
        (N'dbo.riwayat_servis',      N'Note',                1),
        (N'dbo.riwayat_servis',      N'RoomId',              0),
        (N'dbo.pengaturan_sistem',   N'ConfirmationDays',    1),
        (N'dbo.pengaturan_sistem',   N'CancellationDays',    1),
        (N'dbo.pengaturan_sistem',   N'ReminderDays',        1),
        (N'dbo.pengaturan_sistem',   N'BankAccount',         1),
        (N'dbo.pengaturan_sistem',   N'OwnerWhatsApp',       1),
        (N'dbo.pengaturan_sistem',   N'BranchId',            0),
        (N'dbo.regulasi_global',     N'RegulationValue',     1),
        (N'dbo.regulasi_global',     N'Description',         1),
        (N'dbo.regulasi_global',     N'IsActive',            1),
        (N'dbo.regulasi_global',     N'UpdatedAt',           1),
        (N'dbo.regulasi_global',     N'UpdatedBy',           1),
        (N'dbo.regulasi_global',     N'RegulationId',        0),
        (N'dbo.regulasi_global',     N'RegulationKey',       0),
        (N'dbo.jenis_pelanggaran',   N'Name',                1),
        (N'dbo.jenis_pelanggaran',   N'Description',         1),
        (N'dbo.jenis_pelanggaran',   N'FineAmount',          1),
        (N'dbo.jenis_pelanggaran',   N'IsActive',            1),
        (N'dbo.jenis_pelanggaran',   N'ViolationTypeId',     0),
        (N'dbo.jenis_pelanggaran',   N'CreatedBy',           0),
        (N'dbo.pelanggaran_penghuni',N'Status',              1),
        (N'dbo.pelanggaran_penghuni',N'Notes',               1),
        (N'dbo.pelanggaran_penghuni',N'ViolationId',         0),
        (N'dbo.pelanggaran_penghuni',N'FineAmount',          0),
        (N'dbo.pelanggaran_penghuni',N'RecordedBy',          0)
    ) AS c(TableName, ColumnName, ExpectedCanUpdate)
    WHERE HAS_PERMS_BY_NAME(c.TableName, 'OBJECT', 'UPDATE', c.ColumnName, 'COLUMN') = c.ExpectedCanUpdate
);

-- Section 7: 9 cek larangan DDL & hak tinggi = 0
SET @S10_DdlBlocked9Pass = (
    SELECT COUNT(*)
    FROM (VALUES
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'CREATE TABLE')),
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'CREATE PROCEDURE')),
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'CREATE VIEW')),
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'CREATE FUNCTION')),
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'ALTER ANY SCHEMA')),
        (HAS_PERMS_BY_NAME(N'dbo',      'SCHEMA',   'ALTER')),
        (HAS_PERMS_BY_NAME(DB_NAME(),   'DATABASE', 'CONTROL')),
        (HAS_PERMS_BY_NAME(N'dbo.kamar','OBJECT',   'ALTER')),
        (HAS_PERMS_BY_NAME(N'dbo.kamar','OBJECT',   'CONTROL'))
    ) AS d(CanPerform)
    WHERE d.CanPerform = 0
);

-- Metadata sys.database_permissions
SET @S11_SelectCount = (
    SELECT COUNT(DISTINCT o.name)
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    JOIN   sys.objects              o  ON o.object_id     = dp.major_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'SL' AND dp.state IN ('G', 'W')
      AND  dp.class = 1 AND dp.minor_id = 0
      AND  SCHEMA_NAME(o.schema_id) = N'dbo'
);

SET @S12_InsertCount = (
    SELECT COUNT(DISTINCT o.name)
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    JOIN   sys.objects              o  ON o.object_id     = dp.major_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'IN' AND dp.state IN ('G', 'W')
      AND  dp.class = 1 AND dp.minor_id = 0
      AND  SCHEMA_NAME(o.schema_id) = N'dbo'
);

SET @S13_ColUpdateCount = (
    SELECT COUNT(*)
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'UP' AND dp.state IN ('G', 'W')
      AND  dp.class = 1 AND dp.minor_id > 0
);

SET @S14_NoBroadUpdate = CASE WHEN NOT EXISTS (
    SELECT 1
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'UP' AND dp.state IN ('G', 'W')
      AND  (dp.class = 0 OR (dp.class = 3 AND dp.major_id = SCHEMA_ID(N'dbo')) OR (dp.class = 1 AND dp.minor_id = 0))
) THEN 1 ELSE 0 END;

SET @S15_DeleteFotoOnly = CASE WHEN (
    SELECT COUNT(DISTINCT o.name)
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    JOIN   sys.objects              o  ON o.object_id     = dp.major_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'DL' AND dp.state IN ('G', 'W')
      AND  dp.class = 1
      AND  SCHEMA_NAME(o.schema_id) = N'dbo'
) = 5  -- foto_kamar, kamar, fasilitas_kamar, cabang, pengaturan_sistem (10_grant_delete_room_branch.sql)
AND EXISTS (
    SELECT 1
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    WHERE  pr.name     = N'aprilia_kost_smbd_runtime'
      AND  dp.type     = 'DL' AND dp.state IN ('G', 'W')
      AND  dp.major_id = OBJECT_ID(N'dbo.foto_kamar')
) THEN 1 ELSE 0 END;

SET @S16_ExecuteCount = (
    SELECT COUNT(DISTINCT o.name)
    FROM   sys.database_permissions dp
    JOIN   sys.database_principals  pr ON pr.principal_id = dp.grantee_principal_id
    JOIN   sys.objects              o  ON o.object_id     = dp.major_id
    WHERE  pr.name  = N'aprilia_kost_smbd_runtime'
      AND  dp.type  = 'EX' AND dp.state IN ('G', 'W')
      AND  dp.class = 1
      AND  SCHEMA_NAME(o.schema_id) = N'dbo'
);

-- Fail-closed: harus berjalan dalam koneksi aprilia_kost_smbd_runtime, bisa akses SMBD (= 1), dan HAS_DBACCESS(aprilia_kost) harus tepat 0
SET @S17_NoRsiAccess = CASE
    WHEN @S01_IsRuntimeConn = 1
     AND HAS_DBACCESS(N'aprilia_kost_smbd') = 1
     AND HAS_DBACCESS(N'aprilia_kost')      = 0
    THEN 1
    ELSE 0
END;

SET @FinalStatus = CASE
    WHEN @S01_IsRuntimeConn   = 1
     AND @S02_LoginMetaPass   = 1
     AND @S03_UserSIDMatch    = 1
     AND @S04_NoSrvRole       = 1
     AND @S05_NoDbRoleExcess  = 1
     AND @S06_Tables24Pass    = 24
     AND @S07_Views6Pass      = 6
     AND @S08_Exec15Pass      = 15
     AND @S09_ColUpd77Pass    = 77
     AND @S10_DdlBlocked9Pass = 9
     AND @S11_SelectCount     = 30
     AND @S12_InsertCount     = 15
     AND @S13_ColUpdateCount  = 52
     AND @S14_NoBroadUpdate   = 1
     AND @S15_DeleteFotoOnly  = 1
     AND @S16_ExecuteCount    = 15
     AND @S17_NoRsiAccess     = 1
    THEN N'PASS'
    ELSE N'FAIL'
END;

SELECT
    DB_NAME()               AS DatabaseName,
    SUSER_SNAME()           AS ConnectedLogin,
    @S01_IsRuntimeConn      AS S01_RuntimeConn_Exp1,
    @S02_LoginMetaPass      AS S02_LoginMeta_Exp1,
    @S03_UserSIDMatch       AS S03_UserSIDMatch_Exp1,
    @S04_NoSrvRole          AS S04_NoSrvRole_Exp1,
    @S05_NoDbRoleExcess     AS S05_NoDbRoleExcess_Exp1,
    @S06_Tables24Pass       AS S06_Tables24Pass_Exp24,
    @S07_Views6Pass         AS S07_Views6Pass_Exp6,
    @S08_Exec15Pass         AS S08_Exec15Pass_Exp15,
    @S09_ColUpd77Pass       AS S09_ColUpd77Pass_Exp77,
    @S10_DdlBlocked9Pass    AS S10_DdlBlocked9Pass_Exp9,
    @S11_SelectCount        AS S11_SelectGrants_Exp30,
    @S12_InsertCount        AS S12_InsertGrants_Exp15,
    @S13_ColUpdateCount     AS S13_ColUpdateGrants_Exp52,
    @S14_NoBroadUpdate      AS S14_NoBroadUpdate_Exp1,
    @S15_DeleteFotoOnly     AS S15_DeleteFotoOnly_Exp1,
    @S16_ExecuteCount       AS S16_ExecuteGrants_Exp15,
    @S17_NoRsiAccess        AS S17_NoRsiAccess_Exp1,
    @FinalStatus            AS FinalStatus;

IF @FinalStatus <> N'PASS'
BEGIN
    RAISERROR(N'[Section 8] VERIFIKASI GAGAL: Salah satu atau lebih syarat aprilia_kost_smbd_runtime tidak terpenuhi. Periksa detail di tabel hasil Section 1-7.', 16, 1);
END;
GO
-- =============================================================================
-- AKHIR SCRIPT 09
-- =============================================================================
