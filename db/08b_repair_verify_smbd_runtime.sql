-- =============================================================================
-- Script : 08b_repair_verify_smbd_runtime.sql
-- Deskripsi : Script verifikasi & repair idempotent untuk kondisi SQL Server
--             saat script 08 sudah tereksekusi sebagian (Login, DB User, dan
--             permission Batch 3 sudah ada/COMMIT di aprilia_kost_smbd).
--
-- Prasyarat & Batasan:
--   - Dijalankan dengan Windows Authentication (sysadmin) di konteks aprilia_kost_smbd.
--   - TIDAK membuat ulang atau menghapus login aprilia_kost_smbd_runtime.
--   - TIDAK menghapus database user aprilia_kost_smbd_runtime.
--   - TIDAK menghapus atau mengulang permission Batch 3 yang sudah COMMIT.
--   - TIDAK mengubah login lama aprilia_kost_runtime.
--   - Fail-closed untuk isolasi database RSI (aprilia_kost).
-- =============================================================================

USE [aprilia_kost_smbd];
GO

SET NOCOUNT ON;

DECLARE
    @msg                    NVARCHAR(2000),
    @RsiDbState             NVARCHAR(60),
    @RuntimeSid             VARBINARY(85),
    @DbUserSid              VARBINARY(85),
    @UnexpectedSrvRole      NVARCHAR(128),
    @UnexpectedDbRole       NVARCHAR(128),
    @NoRsiMapping           INT = 0,
    @NoUnexpectedDirectSrv  INT = 0,
    @EffectiveNoRsiAccess   INT = 0,
    @Impersonated           BIT = 0,
    @HasRsiAccess           INT = NULL,
    @HasSmbdAccess          INT = NULL,
    @CanConnectAnyDb        INT = NULL,
    @HasControlServer       INT = NULL,
    @CanAlterAnyLogin       INT = NULL,
    @CanImpersonateAnyLogin INT = NULL,
    @FixedRolesSum          INT = NULL;

-- -----------------------------------------------------------------------------
-- 1. Guard dasar & SID-match SMBD
-- -----------------------------------------------------------------------------
IF CAST(SERVERPROPERTY('IsIntegratedSecurityOnly') AS INT) = 1
BEGIN
    RAISERROR(N'[08b-A] SQL Server berjalan dalam Windows-Only Authentication.', 16, 1);
    RETURN;
END;

IF DB_NAME() <> N'aprilia_kost_smbd'
BEGIN
    SET @msg = N'[08b-B] Konteks database salah: ' + DB_NAME() + N'. Harus aprilia_kost_smbd.';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.server_principals
    WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S' AND is_disabled = 0
)
BEGIN
    RAISERROR(N'[08b-C] Login aprilia_kost_smbd_runtime tidak ditemukan, bukan SQL_LOGIN, atau disabled.', 16, 1);
    RETURN;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.database_principals
    WHERE name = N'aprilia_kost_smbd_runtime' AND type = N'S'
)
BEGIN
    RAISERROR(N'[08b-D] Database user aprilia_kost_smbd_runtime tidak ditemukan di aprilia_kost_smbd.', 16, 1);
    RETURN;
END;

SET @RuntimeSid = SUSER_SID(N'aprilia_kost_smbd_runtime');
SELECT @DbUserSid = sid FROM sys.database_principals WHERE name = N'aprilia_kost_smbd_runtime';

IF @RuntimeSid IS NULL OR @DbUserSid IS NULL OR @RuntimeSid <> @DbUserSid
BEGIN
    RAISERROR(N'[08b-E] FAIL-CLOSED: SID login dan database user aprilia_kost_smbd_runtime tidak cocok atau NULL.', 16, 1);
    RETURN;
END;

-- -----------------------------------------------------------------------------
-- 2. Pembersihan idempotent HANYA jika ada role database berlebih
-- -----------------------------------------------------------------------------
IF IS_ROLEMEMBER(N'db_ddladmin', N'aprilia_kost_smbd_runtime') = 1
    ALTER ROLE [db_ddladmin] DROP MEMBER [aprilia_kost_smbd_runtime];

IF IS_ROLEMEMBER(N'db_datawriter', N'aprilia_kost_smbd_runtime') = 1
    ALTER ROLE [db_datawriter] DROP MEMBER [aprilia_kost_smbd_runtime];

IF IS_ROLEMEMBER(N'db_datareader', N'aprilia_kost_smbd_runtime') = 1
    ALTER ROLE [db_datareader] DROP MEMBER [aprilia_kost_smbd_runtime];

IF IS_ROLEMEMBER(N'db_owner', N'aprilia_kost_smbd_runtime') = 1
BEGIN
    RAISERROR(N'[08b-F] KEAMANAN: aprilia_kost_smbd_runtime adalah anggota db_owner. Cabut secara manual.', 16, 1);
    RETURN;
END;

SELECT TOP 1 @UnexpectedDbRole = dr.name
FROM   sys.database_role_members drm
JOIN   sys.database_principals   mp ON mp.principal_id = drm.member_principal_id
JOIN   sys.database_principals   dr ON dr.principal_id = drm.role_principal_id
WHERE  mp.name  = N'aprilia_kost_smbd_runtime'
  AND  dr.name <> N'public';

IF @UnexpectedDbRole IS NOT NULL
BEGIN
    SET @msg = N'[08b-G] KEAMANAN: Role database tidak diharapkan "' + @UnexpectedDbRole + N'".';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

-- -----------------------------------------------------------------------------
-- 3. Audit server role & direct server permission vs public baseline
-- -----------------------------------------------------------------------------
SELECT TOP 1 @UnexpectedSrvRole = rp.name
FROM   sys.server_role_members srm
JOIN   sys.server_principals   mp ON mp.principal_id = srm.member_principal_id
JOIN   sys.server_principals   rp ON rp.principal_id = srm.role_principal_id
WHERE  mp.name = N'aprilia_kost_smbd_runtime';

IF @UnexpectedSrvRole IS NOT NULL
BEGIN
    SET @msg = N'[08b-H] KEAMANAN: Anggota server role istimewa "' + @UnexpectedSrvRole + N'".';
    RAISERROR(N'%s', 16, 1, @msg);
    RETURN;
END;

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

-- -----------------------------------------------------------------------------
-- 4. Isolasi RSI (fail-closed) + verifikasi impersonasi
-- -----------------------------------------------------------------------------
SELECT @RsiDbState = state_desc FROM sys.databases WHERE name = N'aprilia_kost';

IF @RsiDbState = N'ONLINE'
BEGIN
    SET @NoRsiMapping = CASE
        WHEN NOT EXISTS (
            SELECT 1
            FROM   [aprilia_kost].sys.database_principals dp
            WHERE  dp.name = N'aprilia_kost_smbd_runtime'
               OR  dp.sid  = @RuntimeSid
        ) THEN 1
        ELSE 0
    END;

    BEGIN TRY
        EXECUTE AS LOGIN = N'aprilia_kost_smbd_runtime';
        SET @Impersonated = 1;

        SET @HasRsiAccess           = HAS_DBACCESS(N'aprilia_kost');
        SET @HasSmbdAccess          = HAS_DBACCESS(N'aprilia_kost_smbd');
        SET @CanConnectAnyDb        = HAS_PERMS_BY_NAME(NULL, NULL, N'CONNECT ANY DATABASE');
        SET @HasControlServer       = HAS_PERMS_BY_NAME(NULL, NULL, N'CONTROL SERVER');
        SET @CanAlterAnyLogin       = HAS_PERMS_BY_NAME(NULL, NULL, N'ALTER ANY LOGIN');
        SET @CanImpersonateAnyLogin = HAS_PERMS_BY_NAME(NULL, NULL, N'IMPERSONATE ANY LOGIN');
        SET @FixedRolesSum          =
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

        SET @EffectiveNoRsiAccess = CASE
            WHEN @HasRsiAccess           = 0
             AND @HasSmbdAccess          = 1
             AND @CanConnectAnyDb        = 0
             AND @HasControlServer       = 0
             AND @CanAlterAnyLogin       = 0
             AND @CanImpersonateAnyLogin = 0
             AND @FixedRolesSum          = 0
            THEN 1
            ELSE 0
        END;
    END TRY
    BEGIN CATCH
        IF @Impersonated = 1
        BEGIN
            REVERT;
            SET @Impersonated = 0;
        END;
        SET @EffectiveNoRsiAccess = 0;
    END CATCH;
END;

-- -----------------------------------------------------------------------------
-- 5. Audit permission Batch 3 yang sudah terpasang + ringkasan FinalStatus
-- -----------------------------------------------------------------------------
DECLARE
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
    @FinalStatus      NVARCHAR(10);

SET @FinalStatus = CASE
    WHEN @NoRsiMapping          = 1
     AND @NoUnexpectedDirectSrv = 1
     AND @EffectiveNoRsiAccess  = 1
     AND @SelectCount           = 30
     AND @InsertCount           = 15
     AND @ColUpdateCount        = 52
     AND @BroadUpdateCount      = 0
     AND @DeleteFotoOnly        = 1
     AND @ExecuteCount          = 15
    THEN N'PASS'
    ELSE N'FAIL'
END;

SELECT
    DB_NAME()                    AS DatabaseName,
    N'aprilia_kost_smbd_runtime' AS AccountName,
    @RsiDbState                  AS RsiDbState_ExpONLINE,
    @NoRsiMapping                AS NoRsiMapping_Exp1,
    @NoUnexpectedDirectSrv       AS NoUnexpectedDirectSrv_Exp1,
    @EffectiveNoRsiAccess        AS EffectiveNoRsiAccess_Exp1,
    @HasRsiAccess                AS HasRsiAccess_Exp0,
    @HasSmbdAccess               AS HasSmbdAccess_Exp1,
    @CanConnectAnyDb             AS CanConnectAnyDb_Exp0,
    @HasControlServer            AS HasControlServer_Exp0,
    @CanAlterAnyLogin            AS CanAlterAnyLogin_Exp0,
    @CanImpersonateAnyLogin      AS CanImpersonateAnyLogin_Exp0,
    @FixedRolesSum               AS FixedRolesSum_Exp0,
    @SelectCount                 AS SelectObjects_Exp30,
    @InsertCount                 AS InsertTables_Exp15,
    @ColUpdateCount              AS ColUpdateCols_Exp52,
    @BroadUpdateCount            AS BroadUpdate_Exp0,
    @DeleteFotoOnly              AS DeleteFotoOnly_Exp1,
    @ExecuteCount                AS ExecuteObjects_Exp15,
    @FinalStatus                 AS FinalStatus;

IF @FinalStatus <> N'PASS'
BEGIN
    RAISERROR(N'[08b] VERIFIKASI/REPAIR GAGAL: Periksa kolom output untuk melihat syarat yang tidak terpenuhi.', 16, 1);
END
ELSE
BEGIN
    PRINT N'[08b] PASS — Kondisi login, isolasi RSI, dan permission Batch 3 aprilia_kost_smbd_runtime terverifikasi.';
END;
GO
