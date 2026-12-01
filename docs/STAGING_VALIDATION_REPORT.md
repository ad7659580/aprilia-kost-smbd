# STAGING VALIDATION REPORT
## Aprilia Kost — Validasi Final Staging (`aprilia_kost_migration_test_v1`)

**Tanggal:** 2026-12-01  
**Database Staging:** `aprilia_kost_migration_test_v1`  
**Database Sumber (READ-ONLY):** `aprilia_kost`  
**Database Produksi (TIDAK DISENTUH):** `aprilia_kost_smbd`  

---

## 1. Status Build & Migrasi Staging

| Tahap | Script | Hasil | Exit Code |
|---|---|---|---:|
| 1. Schema | `01_schema_migration_v1.sql` | 25 tabel, 36 FK | 0 |
| 2. Functions | `03_functions_smbd_migv1.sql` | 3 scalar functions | 0 |
| 3. Views | `02_views_smbd_migv1.sql` | 6 views | 0 |
| 4. Triggers | `04_triggers_smbd_migv1.sql` | 27 triggers aktif (+ `sp_validate_session_actor_smbd`) | 0 |
| 5. Procedures | `05_procedures_smbd_migv1.sql` | 14 stored procedures, 4 scalar functions total | 0 |
| 6. Migrasi RSI | `db/migrations/migrate_rsi_to_smbd.sql` | Seluruh data operasional RSI termigrasi, 0 untrusted FK, 0 orphan | 0 |

---

## 2. Rekonsiliasi Data & Integritas (`aprilia_kost` vs `aprilia_kost_migration_test_v1`)

| Tabel | Baris RSI | Baris Staging | Keterangan |
|---|---:|---:|---|
| `akun_pemilik` | 1 | 1 | PasswordHash asli dipertahankan |
| `penghuni` | 7 | 7 | PinEncrypted asli dipertahankan |
| `akun_super_admin` | — | 1 | Akun default bootstrap (wajib ganti password di produksi) |
| `aktor_sistem` | — | 9 | 1 SUPER_ADMIN + 1 OWNER + 7 RESIDENT (`MissingActorLinks = 0`) |
| `cabang` | 3 | 3 | `BoardingType = PUTRI` |
| `kamar` | 45 | 45 | 40 `KOSONG`, 5 `TERISI` |
| `fasilitas_kamar` | 194 | 194 | Utuh |
| `foto_kamar` | 0 | 0 | Utuh |
| `riwayat_harga_sewa` | 1 | 1 | `ChangedByActorType = OWNER` |
| `booking` | 4 | 4 | Utuh |
| `check_ins` | 7 | 7 | Utuh |
| `check_outs` | 2 | 2 | `RecordedByActorType = OWNER` |
| `tagihan` | 6 | 6 | Utuh |
| `pembayaran` | 5 | 5 | 3 `TERVERIFIKASI` (`OWNER`), 2 `DITOLAK` (`OWNER`) |
| `kuitansi` | 6 | 6 | 4 `DONE` (dari `READY`), 2 `PENDING` |
| `receipt_seq` | 6 | 6 | `SeqId` dipertahankan via `IDENTITY_INSERT` |
| `pengeluaran` | 0 | 0 | Utuh |
| `pengaturan_sistem` | 3 | 3 | `ConfirmationDays=1`, `CancellationDays=7` |
| `riwayat_servis` | 1 | 1 | Utuh |
| `keluhan_fasilitas` | 2 | 2 | Utuh |
| `audit_logs` | 54 | 75 | 54 RSI (7 dinormalisasi ke `ANONYMOUS`) + 21 log trigger (`INSERT_BOOKING=4`, `INSERT_KUITANSI=6`, `INSERT_PEMBAYARAN=5`, `INSERT_TAGIHAN=6`) |
| `auth_sessions` | 21 | 0 | Sengaja tidak dimigrasi |
| `regulasi_global` | — | 2 | Default minimal |
| `jenis_pelanggaran` | — | 2 | Default minimal |
| `pelanggaran_penghuni` | — | 0 | Kosong |

- **`DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS`:** 0 pelanggaran.
- **`UntrustedFKs`:** `0` dari 36 FK.
- **`OrphanCount`:** `0`.

---

## 3. Hasil Controlled Functional Test (`run_staging_functional_test.sql`) — Exit Code 0

- **Bagian 1 (Read-Only 6 Views):** `PublicRooms=39`, `RoomStatus=45`, `FinanceBranches=3`, `Arrears=1`, `PendingVerif=0`, `ContinuationDue=5`.
- **Bagian 2 (Write + Rollback sebagai `OWNER` RSI):**
  - `sp_create_booking`: `Result=SUCCESS`, `ReceiptNo=DP-CB0003-202612-0001`
  - `sp_cancel_booking`: `Result=SUCCESS`
  - `ROLLBACK TRANSACTION`: penuh
- **Verifikasi Pasca-Rollback:**
  - `RemainingTranCount = 0`
  - `BookingCount = 4`
  - `KuitansiCount = 6`
  - `ReceiptSeqCount = 6`
  - `AuditLogCount = 75`

---

## 4. Strategi Bootstrap Aman untuk Produksi (`aprilia_kost_smbd`)

- Jangan gunakan `db/06_seeds_smbd.sql` pada database produksi yang akan dimigrasi dari RSI (karena berisi data contoh penghuni/kamar/cabang).
- Gunakan [`db/07_bootstrap_prod_superadmin.sql`](file:///D:/aprilia-kost-smbd/db/07_bootstrap_prod_superadmin.sql) setelah build schema dan migrasi data RSI, lalu **wajib** segera ganti password akun `super_admin` sebelum sistem dibuka untuk pengguna.
- Konfigurasi lokal aplikasi sudah disiapkan di `backend/.env` (terlindungi `.gitignore`, `DB_NAME=aprilia_kost_smbd`).
