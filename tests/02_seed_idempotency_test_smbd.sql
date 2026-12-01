-- =====================================================================
-- TEST 02: SEED IDEMPOTENCY & ACTOR CONSISTENCY (SMBD)
-- Target Database : aprilia_kost_smbd_test_v2
-- =====================================================================
-- Test #2.1 : Tidak ada duplikasi SUPER_ADMIN, OWNER, regulasi_global, jenis_pelanggaran
-- Test #2.2 : Seluruh akun SUPER_ADMIN, OWNER, RESIDENT terhubung valid ke dbo.aktor_sistem
-- Test #2.3 : Jumlah baris seed operasional sesuai canonical (Cabang=3, Kamar=45)
-- Test #2.4 : PasswordHash SUPER_ADMIN & OWNER tidak tertimpa setelah 2x seed
--             (jika berjalan dalam runner #Snap: bandingkan T0 vs T1 vs T2)
-- Test #2.5 : GenerationStatus kuitansi hanya PENDING/DONE/FAILED
-- =====================================================================

IF DB_NAME() <> N'aprilia_kost_smbd_test_v2'
    THROW 51099, 'Test 02 hanya boleh dijalankan pada database aprilia_kost_smbd_test_v2.', 1;
GO

SET NOCOUNT ON;
PRINT N'=== MULAI 02_seed_idempotency_test_smbd.sql pada ' + DB_NAME() + N' ===';

-- =====================================================================
-- TEST 2.1: Tidak ada duplikasi akun SUPER_ADMIN, OWNER, regulasi_global, jenis_pelanggaran
-- =====================================================================
DECLARE @saCount  INT = (SELECT COUNT(*) FROM dbo.akun_super_admin);
DECLARE @ownCount INT = (SELECT COUNT(*) FROM dbo.akun_pemilik);
DECLARE @dupReg   INT = (SELECT COUNT(*) FROM (
    SELECT RegulationKey FROM dbo.regulasi_global
    GROUP BY RegulationKey HAVING COUNT(*) > 1) x);
DECLARE @dupViol  INT = (SELECT COUNT(*) FROM (
    SELECT Name FROM dbo.jenis_pelanggaran
    GROUP BY Name HAVING COUNT(*) > 1) x);

IF @saCount = 1 AND @ownCount = 1 AND @dupReg = 0 AND @dupViol = 0
    PRINT N'[PASS] Test 2.1 - SUPER_ADMIN=1, OWNER=1, regulasi_global & jenis_pelanggaran bebas duplikasi.';
ELSE
BEGIN
    DECLARE @msg2_1 NVARCHAR(500) =
        N'FAIL Test 2.1: SA=' + CAST(@saCount AS NVARCHAR(5)) +
        N', OWNER=' + CAST(@ownCount AS NVARCHAR(5)) +
        N', dupReg=' + CAST(@dupReg AS NVARCHAR(5)) +
        N', dupViol=' + CAST(@dupViol AS NVARCHAR(5));
    THROW 52011, @msg2_1, 1;
END;

-- =====================================================================
-- TEST 2.2: Relasi aktor_sistem konsisten untuk 3 role
-- =====================================================================
IF NOT EXISTS (
    SELECT 1 FROM dbo.akun_super_admin sa
    LEFT JOIN dbo.aktor_sistem a
           ON a.ActorId = sa.SuperAdminId AND a.ActorType = N'SUPER_ADMIN'
    WHERE a.ActorId IS NULL
)
AND NOT EXISTS (
    SELECT 1 FROM dbo.akun_pemilik o
    LEFT JOIN dbo.aktor_sistem a
           ON a.ActorId = o.OwnerId AND a.ActorType = N'OWNER'
    WHERE a.ActorId IS NULL
)
AND NOT EXISTS (
    SELECT 1 FROM dbo.penghuni p
    LEFT JOIN dbo.aktor_sistem a
           ON a.ActorId = p.ResidentId AND a.ActorType = N'RESIDENT'
    WHERE a.ActorId IS NULL
)
    PRINT N'[PASS] Test 2.2 - Relasi aktor_sistem konsisten untuk 3 role.';
ELSE
    THROW 52012, 'FAIL Test 2.2: Ada akun tanpa relasi aktor_sistem yang cocok.', 1;

-- =====================================================================
-- TEST 2.3: Jumlah data operasional & regulasi sesuai canonical seed
-- =====================================================================
DECLARE @branchCnt INT = (SELECT COUNT(*) FROM dbo.cabang);
DECLARE @roomCnt   INT = (SELECT COUNT(*) FROM dbo.kamar);
DECLARE @regCnt    INT = (SELECT COUNT(*) FROM dbo.regulasi_global WHERE IsActive = 1);
DECLARE @violCnt   INT = (SELECT COUNT(*) FROM dbo.jenis_pelanggaran WHERE IsActive = 1);

-- Kriteria PASS wajib: Cabang=3, Kamar=45
-- Regulasi & jenis pelanggaran hanya dilaporkan, bukan kriteria FAIL
IF @branchCnt = 3 AND @roomCnt = 45
    PRINT N'[PASS] Test 2.3 - Cabang=3, Kamar=45. RegAktif=' + CAST(@regCnt AS NVARCHAR(5)) + N', ViolAktif=' + CAST(@violCnt AS NVARCHAR(5)) + N' (informatif).';
ELSE
BEGIN
    DECLARE @msg2_3 NVARCHAR(500) =
        N'FAIL Test 2.3: Cabang=' + CAST(@branchCnt AS NVARCHAR(5)) +
        N', Kamar=' + CAST(@roomCnt AS NVARCHAR(5)) + N' (harus Cabang=3, Kamar=45).';
    THROW 52013, @msg2_3, 1;
END;

-- =====================================================================
-- TEST 2.4: Idempotensi PasswordHash & jumlah baris
--   Mode A (dalam runner #Snap): Bandingkan T0 vs T1 vs T2 secara terpisah
--   Mode B (standalone):         Verifikasi PasswordHash non-kosong saja
-- =====================================================================
IF OBJECT_ID(N'tempdb..#Snap') IS NOT NULL
BEGIN
    -- Mode A: 3-stage snapshot comparison
    DECLARE @t0_sa_hash  NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'SA_HASH');
    DECLARE @t1_sa_hash  NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'SA_HASH');
    DECLARE @t2_sa_hash  NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'SA_HASH');
    DECLARE @t0_own_hash NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'OWN_HASH');
    DECLARE @t1_own_hash NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'OWN_HASH');
    DECLARE @t2_own_hash NVARCHAR(MAX) = (SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'OWN_HASH');

    -- Baris-count: T0 vs T1 harus sama (seed idempoten saat data sudah ada)
    DECLARE @t0_sa_cnt    INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'SA_CNT')     AS INT);
    DECLARE @t1_sa_cnt    INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'SA_CNT')     AS INT);
    DECLARE @t2_sa_cnt    INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'SA_CNT')     AS INT);
    DECLARE @t0_own_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'OWN_CNT')    AS INT);
    DECLARE @t1_own_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'OWN_CNT')    AS INT);
    DECLARE @t2_own_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'OWN_CNT')    AS INT);
    DECLARE @t0_res_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'RES_CNT')    AS INT);
    DECLARE @t1_res_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'RES_CNT')    AS INT);
    DECLARE @t2_res_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'RES_CNT')    AS INT);
    DECLARE @t0_room_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'ROOM_CNT')   AS INT);
    DECLARE @t1_room_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'ROOM_CNT')   AS INT);
    DECLARE @t2_room_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'ROOM_CNT')   AS INT);
    DECLARE @t0_reg_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'REG_CNT')    AS INT);
    DECLARE @t1_reg_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'REG_CNT')    AS INT);
    DECLARE @t2_reg_cnt   INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'REG_CNT')    AS INT);
    DECLARE @t0_viol_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'VIOL_CNT')   AS INT);
    DECLARE @t1_viol_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'VIOL_CNT')   AS INT);
    DECLARE @t2_viol_cnt  INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'VIOL_CNT')   AS INT);
    DECLARE @t0_actor_cnt INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T0' AND K=N'ACTOR_CNT')  AS INT);
    DECLARE @t1_actor_cnt INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T1' AND K=N'ACTOR_CNT')  AS INT);
    DECLARE @t2_actor_cnt INT = CAST((SELECT Val FROM #Snap WHERE Stage=N'T2' AND K=N'ACTOR_CNT')  AS INT);

    -- Verifikasi hash tidak berubah di semua stage
    IF @t0_sa_hash = @t1_sa_hash AND @t1_sa_hash = @t2_sa_hash
       AND @t0_own_hash = @t1_own_hash AND @t1_own_hash = @t2_own_hash
        PRINT N'[PASS] Test 2.4a - PasswordHash SUPER_ADMIN & OWNER tidak tertimpa (T0=T1=T2).';
    ELSE
    BEGIN
        DECLARE @msg2_4a NVARCHAR(1000) =
            N'FAIL Test 2.4a: Hash berubah. ' +
            N'SA[T0]=' + ISNULL(@t0_sa_hash, N'NULL') +
            N' SA[T1]=' + ISNULL(@t1_sa_hash, N'NULL') +
            N' SA[T2]=' + ISNULL(@t2_sa_hash, N'NULL');
        THROW 52014, @msg2_4a, 1;
    END;

    -- Verifikasi jumlah baris tidak bertambah antara T0, T1, T2
    -- (T0 adalah kondisi setelah build+seed canonical, sebelum seed ulang)
    IF  @t0_sa_cnt    = @t1_sa_cnt    AND @t1_sa_cnt    = @t2_sa_cnt
    AND @t0_own_cnt   = @t1_own_cnt   AND @t1_own_cnt   = @t2_own_cnt
    AND @t0_res_cnt   = @t1_res_cnt   AND @t1_res_cnt   = @t2_res_cnt
    AND @t0_room_cnt  = @t1_room_cnt  AND @t1_room_cnt  = @t2_room_cnt
    AND @t0_reg_cnt   = @t1_reg_cnt   AND @t1_reg_cnt   = @t2_reg_cnt
    AND @t0_viol_cnt  = @t1_viol_cnt  AND @t1_viol_cnt  = @t2_viol_cnt
    AND @t0_actor_cnt = @t1_actor_cnt AND @t1_actor_cnt = @t2_actor_cnt
    BEGIN
        PRINT N'[PASS] Test 2.4b - Jumlah baris identik di T0, T1, T2 (seed benar-benar idempoten).';
        PRINT N'  SA_CNT:'    + CAST(@t0_sa_cnt    AS NVARCHAR(5)) + N'/' + CAST(@t1_sa_cnt    AS NVARCHAR(5)) + N'/' + CAST(@t2_sa_cnt    AS NVARCHAR(5));
        PRINT N'  OWN_CNT:'   + CAST(@t0_own_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t1_own_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t2_own_cnt   AS NVARCHAR(5));
        PRINT N'  RES_CNT:'   + CAST(@t0_res_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t1_res_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t2_res_cnt   AS NVARCHAR(5));
        PRINT N'  ROOM_CNT:'  + CAST(@t0_room_cnt  AS NVARCHAR(5)) + N'/' + CAST(@t1_room_cnt  AS NVARCHAR(5)) + N'/' + CAST(@t2_room_cnt  AS NVARCHAR(5));
        PRINT N'  REG_CNT:'   + CAST(@t0_reg_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t1_reg_cnt   AS NVARCHAR(5)) + N'/' + CAST(@t2_reg_cnt   AS NVARCHAR(5));
        PRINT N'  VIOL_CNT:'  + CAST(@t0_viol_cnt  AS NVARCHAR(5)) + N'/' + CAST(@t1_viol_cnt  AS NVARCHAR(5)) + N'/' + CAST(@t2_viol_cnt  AS NVARCHAR(5));
        PRINT N'  ACTOR_CNT:' + CAST(@t0_actor_cnt AS NVARCHAR(5)) + N'/' + CAST(@t1_actor_cnt AS NVARCHAR(5)) + N'/' + CAST(@t2_actor_cnt AS NVARCHAR(5));
    END
    ELSE
    BEGIN
        DECLARE @msg2_4b NVARCHAR(1000) =
            N'FAIL Test 2.4b: Jumlah baris berubah. ' +
            N'SA ' + CAST(@t0_sa_cnt AS NVARCHAR(5)) + N'/' + CAST(@t1_sa_cnt AS NVARCHAR(5)) + N'/' + CAST(@t2_sa_cnt AS NVARCHAR(5)) + N'; ' +
            N'RES ' + CAST(@t0_res_cnt AS NVARCHAR(5)) + N'/' + CAST(@t1_res_cnt AS NVARCHAR(5)) + N'/' + CAST(@t2_res_cnt AS NVARCHAR(5)) + N'; ' +
            N'ROOM ' + CAST(@t0_room_cnt AS NVARCHAR(5)) + N'/' + CAST(@t1_room_cnt AS NVARCHAR(5)) + N'/' + CAST(@t2_room_cnt AS NVARCHAR(5));
        THROW 52014, @msg2_4b, 1;
    END;
END
ELSE
BEGIN
    -- Mode B: standalone (tanpa runner) — cek non-kosong saja
    PRINT N'[INFO] Test 2.4 berjalan dalam mode standalone (tanpa #Snap runner).';
    IF EXISTS (SELECT 1 FROM dbo.akun_super_admin WHERE LEN(LTRIM(RTRIM(ISNULL(PasswordHash,N'')))) = 0)
       OR EXISTS (SELECT 1 FROM dbo.akun_pemilik WHERE LEN(LTRIM(RTRIM(ISNULL(PasswordHash,N'')))) = 0)
       OR EXISTS (SELECT 1 FROM dbo.penghuni WHERE LEN(LTRIM(RTRIM(ISNULL(PinEncrypted,N'')))) = 0)
        THROW 52014, 'FAIL Test 2.4: Ada PasswordHash atau PinEncrypted kosong.', 1;
    PRINT N'[PASS] Test 2.4 - PasswordHash & PinEncrypted non-kosong pada akun seed.';
END;

-- =====================================================================
-- TEST 2.5: GenerationStatus kuitansi hanya PENDING/DONE/FAILED
-- =====================================================================
IF EXISTS (
    SELECT 1 FROM dbo.kuitansi
    WHERE GenerationStatus NOT IN (N'PENDING', N'DONE', N'FAILED')
)
    THROW 52015, 'FAIL Test 2.5: Ada kuitansi dengan GenerationStatus non-canonical.', 1;
ELSE
    PRINT N'[PASS] Test 2.5 - Seluruh kuitansi memakai GenerationStatus canonical (PENDING/DONE/FAILED).';

PRINT N'=== SELESAI 02_seed_idempotency_test_smbd.sql ===';
GO
