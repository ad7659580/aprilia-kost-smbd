[CmdletBinding()]
param(
    [string]$SourcePath = 'D:\aprilia-kost-smbd\db\06_seeds_smbd.sql',
    [string]$OutputPath = 'D:\aprilia-kost-smbd\db\06_seeds_smbd_demo_preserve_accounts.sql'
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $SourcePath -PathType Leaf)) {
    throw "File sumber tidak ditemukan: $SourcePath`nPastikan file 06_seeds_smbd.sql ada di lokasi tersebut."
}

$sql = [System.IO.File]::ReadAllText($SourcePath)
# Normalisasi newline supaya pencarian blok tidak tergantung CRLF/LF.
$sql = $sql -replace "`r`n", "`n"
$sql = $sql -replace "`r", "`n"

# Perjelas header file hasil agar tidak lagi menyatakan akun ikut di-seed.
$sql = $sql.Replace(
    '-- Idempotent untuk fixed sample dataset + akun SUPER_ADMIN',
    '-- Idempotent untuk fixed sample dataset; akun SUPER_ADMIN dan OWNER VPS dipertahankan'
)
$sql = $sql.Replace(
    '--   PasswordHash Super Admin default: "SuperAdmin@123"' + "`n" +
    '--   PasswordHash Owner default: lihat backend/src/core/security/password.ts' + "`n" +
    '--   Saat seed dijalankan ulang, PasswordHash & PinEncrypted akun yang' + "`n" +
    '--   sudah ada TIDAK ditimpa.',
    '--   Akun SUPER_ADMIN dan OWNER harus sudah ada di VPS.' + "`n" +
    '--   Username, FullName, PasswordHash, LockOutFields, dan Active kedua akun' + "`n" +
    '--   TIDAK diubah. ID akun VPS dipakai untuk relasi data demo.'
)

# 1) Tambahkan pengaman agar file hasil hanya dapat dijalankan pada VPS yang telah diverifikasi.
$databaseGuardPattern = "(?m)^IF DB_NAME\(\) <> N'aprilia_kost_smbd'\n    THROW 51099, 'Seed hanya boleh dijalankan pada database aprilia_kost_smbd\.', 1;\nGO\n"
if ([regex]::Matches($sql, $databaseGuardPattern).Count -ne 1) {
    throw 'Guard database pada file sumber tidak cocok dengan versi yang kamu kirim. File tidak diubah.'
}

$vpsGuard = @"
IF DB_NAME() <> N'aprilia_kost_smbd'
    THROW 51099, 'Seed hanya boleh dijalankan pada database aprilia_kost_smbd.', 1;
GO

-- PENGAMAN TAMBAHAN: file demo ini khusus untuk SQL Server VPS yang sudah diverifikasi.
IF CONVERT(NVARCHAR(128), @@SERVERNAME) <> N'lily-19237'
    THROW 51100, 'Seed demo preserve accounts hanya boleh dijalankan pada server VPS lily-19237.', 1;
GO
"@ -replace "`r`n", "`n"
$sql = [regex]::Replace($sql, $databaseGuardPattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $vpsGuard }, 1)

# 2) Ganti seluruh blok INSERT/UPDATE akun Super Admin dan Owner dengan validasi read-only.
# ID akun dibaca dari aktor_sistem yang sudah ada di VPS; akun dan kredensial tidak disentuh.
$pattern = '(?s)    -- -------------------------------------------------------------\n    -- 0\. AKUN SUPER ADMIN.*?(?=    -- Gunakan identitas pemilik yang valid untuk trigger riwayat harga & operasional\.)'
$matches = [regex]::Matches($sql, $pattern)
if ($matches.Count -ne 1) {
    throw "Blok akun Super Admin/Owner tidak ditemukan secara unik (jumlah cocok: $($matches.Count)). File tidak diubah."
}

$accountPreservationBlock = @'
    -- -------------------------------------------------------------
    -- 0. PERTAHANKAN AKUN SUPER ADMIN DAN OWNER VPS
    -- Tidak ada INSERT atau UPDATE ke akun/aktor kedua role ini.
    -- ID diambil dari aktor_sistem agar seluruh data demo merujuk ke akun VPS yang ada.
    -- -------------------------------------------------------------
    IF (SELECT COUNT_BIG(*) FROM dbo.aktor_sistem WHERE ActorType = N'SUPER_ADMIN') <> 1
        THROW 51101, 'Harus ada tepat satu aktor SUPER_ADMIN di VPS. Akun tidak diubah.', 1;

    SELECT @super_admin_id = ActorId
    FROM dbo.aktor_sistem
    WHERE ActorType = N'SUPER_ADMIN';

    IF (SELECT COUNT_BIG(*) FROM dbo.akun_super_admin WHERE SuperAdminId = @super_admin_id) <> 1
        THROW 51102, 'Akun Super Admin VPS tidak ditemukan atau tidak unik. Akun tidak diubah.', 1;

    IF (SELECT COUNT_BIG(*) FROM dbo.aktor_sistem WHERE ActorType = N'OWNER') <> 1
        THROW 51103, 'Harus ada tepat satu aktor OWNER di VPS. Akun tidak diubah.', 1;

    SELECT @owner_id = ActorId
    FROM dbo.aktor_sistem
    WHERE ActorType = N'OWNER';

    IF (SELECT COUNT_BIG(*) FROM dbo.akun_pemilik WHERE OwnerId = @owner_id) <> 1
        THROW 51104, 'Akun Owner VPS tidak ditemukan atau tidak unik. Akun tidak diubah.', 1;

'@
$accountPreservationBlock = $accountPreservationBlock -replace "`r`n", "`n"
$sql = [regex]::Replace($sql, $pattern, [System.Text.RegularExpressions.MatchEvaluator]{ param($m) $accountPreservationBlock }, 1)

# 3) Validasi pascaproses: tidak boleh ada perintah UPDATE/INSERT akun untuk dua role tersebut.
if ($sql -match '(?im)^\s*UPDATE\s+dbo\.akun_(super_admin|pemilik)\b' -or
    $sql -match '(?im)^\s*INSERT\s+INTO\s+dbo\.akun_(super_admin|pemilik)\b') {
    throw 'Masih ditemukan perintah INSERT/UPDATE akun Super Admin/Owner. File output tidak dibuat.'
}

# Pastikan blok validasi dan server guard benar-benar ada.
if ($sql -notmatch '51101' -or $sql -notmatch '51104' -or $sql -notmatch "@@SERVERNAME\) <> N'lily-19237") {
    throw 'Validasi akhir gagal. File output tidak dibuat.'
}

# Simpan file baru, tanpa mengubah file asli.
$outDir = Split-Path -Parent $OutputPath
if (-not (Test-Path -LiteralPath $outDir -PathType Container)) {
    throw "Folder output tidak ditemukan: $outDir"
}
$encoding = New-Object -TypeName System.Text.UTF8Encoding -ArgumentList $false
[System.IO.File]::WriteAllText($OutputPath, $sql, $encoding)

Write-Host ''
Write-Host '[BERHASIL] File SQL demo baru sudah dibuat:' -ForegroundColor Green
Write-Host $OutputPath -ForegroundColor Cyan
Write-Host ''
Write-Host 'Perubahan yang diterapkan:'
Write-Host '1. Tidak ada INSERT/UPDATE akun Super Admin atau Owner.'
Write-Host '2. ID Super Admin dan Owner diambil dari aktor_sistem VPS yang sudah ada.'
Write-Host '3. Data penghuni, kamar, booking, tagihan, pembayaran, dan kuitansi demo tetap mengikuti seed asli.'
Write-Host '4. Ditambahkan pengaman server: hanya lily-19237 dan database aprilia_kost_smbd.'
Write-Host ''
Write-Host 'File asli 06_seeds_smbd.sql tidak diubah.'
