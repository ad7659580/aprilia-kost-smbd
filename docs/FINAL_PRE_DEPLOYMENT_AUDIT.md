# FINAL PRE-DEPLOYMENT AUDIT
## Aprilia Kost — Sistem Terpadu RSI + SMBD

**Tanggal audit:** 2026-12-01  
**Repository:** `D:\aprilia-kost-smbd`  
**Auditor:** Antigravity (AI Agent)

---

## A. Konfigurasi Koneksi

### A.1 Status `backend/.env`

File `backend/.env` **tidak ada** (tidak ditemukan oleh `Get-Content`). Hanya tersedia `backend/.env.example`.

> [!IMPORTANT]
> Backend tidak akan dapat start tanpa `backend/.env` yang berisi `JWT_SECRET`, `PIN_KEY`, dan konfigurasi DB. File ini harus dibuat sebelum deployment.

### A.2 `.env.example` — Analisis

| Key | Nilai Default | Keterangan |
|---|---|---|
| `DB_AUTH` | `windows` | Benar untuk development lokal (Windows Auth) |
| `DB_HOST` | `.` | Benar — localhost |
| `DB_INSTANCE` | `MSSQLSERVER25` | Benar — sesuai instance aktual |
| `DB_PORT` | *(kosong)* | Benar — gunakan named instance, bukan TCP port |
| `DB_NAME` | `aprilia_kost_smbd` | ✅ **BENAR** — mengarah ke database final |
| `DB_ENCRYPT` | `false` | Benar untuk development lokal |
| `DB_TRUST_SERVER_CERTIFICATE` | `true` | Benar untuk development lokal |
| `DB_USER` | *(kosong)* | Benar untuk `DB_AUTH=windows` |
| `DB_PASSWORD` | *(kosong)* | Benar untuk `DB_AUTH=windows` |
| `JWT_SECRET` | `REPLACE_WITH_...` | ⚠️ **WAJIB DIGANTI** dengan nilai ≥ 32 karakter |
| `PIN_KEY` | `<GENERATE_64_...>` | ⚠️ **WAJIB DIGANTI** dengan 64 karakter hex AES-256-GCM |
| `STORAGE_PATH` | `../storage` | Benar |

### A.3 `backend/src/config/env.ts` — Analisis

- `DB_NAME` default: `'aprilia_kost_smbd'` (baris 74) ✅
- `DB_INSTANCE` default: `'MSSQLSERVER25'` (baris 72) ✅
- Validasi `JWT_SECRET` ≥ 32 karakter (baris 90) ✅
- Validasi `PIN_KEY` ≥ 32 karakter (baris 91) ✅
- `DB_AUTH=sql` mewajibkan `DB_USER` dan `DB_PASSWORD` ✅

### A.4 Referensi database lama

| Lokasi | Pola | Keterangan |
|---|---|---|
| `backend/.env.example:47` | `# DB_USER=aprilia_kost_runtime` | Komentar contoh — tidak aktif, aman |
| `backend/src/**/*.ts` | `aprilia_kost_runtime` / `aprilia_kost[^_s]` | **TIDAK ADA** — tidak ada hardcode |

**Kesimpulan A:** Konfigurasi sudah bersih. Satu-satunya tindakan yang diperlukan adalah membuat `backend/.env` dari `.env.example` dan mengisi `JWT_SECRET` serta `PIN_KEY` dengan nilai nyata.

---

## B. Audit Database Final (READ-ONLY)

### B.1 Status tiga database

| Database | State | Recovery | Compatibility | Dibuat |
|---|---|---|---|---|
| `aprilia_kost` (RSI) | ONLINE | FULL | 170 | 2026-11-11 |
| `aprilia_kost_smbd` | ONLINE | FULL | 170 | 2026-11-30 |
| `aprilia_kost_smbd_test_v2` | ONLINE | FULL | 170 | 2026-12-01 |

### B.2 Isi `aprilia_kost_smbd` (database produksi final)

```
TableCount=0, FKCount=0, TriggerCount=0, ProcCount=0, ViewCount=0, FuncCount=0
```

> [!NOTE]
> `aprilia_kost_smbd` sudah ada (dibuat 2026-11-30) tetapi **KOSONG** — tidak ada tabel, view, prosedur, trigger, atau fungsi apapun. Database siap menerima canonical SQL build.

### B.3 Isi `aprilia_kost` (RSI — referensi)

| Objek | Jumlah |
|---|---|
| `USER_TABLE` | 21 |
| `FOREIGN_KEY_CONSTRAINT` | 25 |
| `CHECK_CONSTRAINT` | 40 |
| `SQL_SCALAR_FUNCTION` | 4 |
| `SQL_STORED_PROCEDURE` | 20 |
| `SQL_TRIGGER` | 27 |
| `VIEW` | 6 |

**Jumlah baris data RSI yang ada:**

| Tabel | Baris |
|---|---|
| `fasilitas_kamar` | 194 |
| `audit_logs` | 54 |
| `kamar` | 45 |
| `auth_sessions` | 21 |
| `penghuni` | 7 |
| `check_ins` | 7 |
| `tagihan` | 6 |
| `receipt_seq` | 6 |
| `kuitansi` | 6 |
| `pembayaran` | 5 |
| `booking` | 4 |
| `cabang` | 3 |
| `pengaturan_sistem` | 3 |
| `check_outs` | 2 |
| `keluhan_fasilitas` | 2 |
| `akun_pemilik` | 1 |
| `riwayat_harga_sewa` | 1 |
| `riwayat_servis` | 1 |
| `pengeluaran` | 0 |
| `foto_kamar` | 0 |

**Kesimpulan B:** Database `aprilia_kost_smbd` kosong dan aman untuk menerima build canonical. RSI memiliki data operasional nyata yang perlu dimigrasi jika diinginkan.

---

## C. Audit Migrasi RSI

### C.1 Status file migrasi

File: [`db/migrations/migrate_rsi_to_smbd.sql`](file:///D:/aprilia-kost-smbd/db/migrations/migrate_rsi_to_smbd.sql)

File ini saat ini hanya berisi **rencana dan komentar** (34 baris), bukan script eksekusi. Tidak ada pernyataan SQL yang melakukan INSERT, UPDATE, atau transformasi data.

### C.2 Pemetaan yang direncanakan

| Tabel SMBD | Sumber RSI | Transformasi |
|---|---|---|
| `aktor_sistem` | `akun_pemilik.OwnerId` + `penghuni.ResidentId` | INSERT `(OwnerId, 'OWNER')` dan `(ResidentId, 'RESIDENT')` |
| `akun_pemilik` | `akun_pemilik` | Pertahankan `OwnerId`, `PasswordHash`, `LockOutFields` |
| `penghuni` | `penghuni` | Pertahankan `ResidentId`, `PinEncrypted` |
| `check_outs` | `check_outs` | Tambah `RecordedByActorType = N'OWNER'` |
| `pembayaran` | `pembayaran` | `VerifiedByActorType = N'OWNER'` untuk status TERVERIFIKASI/DITOLAK |
| `pengeluaran` | `pengeluaran` | Tambah `RecordedByActorType = N'OWNER'` |
| `riwayat_harga_sewa` | `riwayat_harga_sewa` | Tambah `ChangedByActorType = N'OWNER'` |
| `kuitansi` | `kuitansi` | Petakan `GenerationStatus READY/SUCCESS → DONE` |
| `audit_logs` | `audit_logs` | Normalisasi `ActorType` sesuai CK |
| `auth_sessions` | `auth_sessions` | Normalisasi `ActorType` sesuai CK |

### C.3 Potensi risiko migrasi

| Risiko | Detail | Mitigasi |
|---|---|---|
| **Duplikasi kamar** | RSI memiliki 45 kamar, SMBD seed juga menghasilkan 45 kamar dengan ID yang sama (sama-sama fixed UUID) | Jalankan migrasi setelah build schema, **SEBELUM** seed data, atau gunakan `IF NOT EXISTS` pada setiap INSERT |
| **Duplikasi penghuni** | RSI memiliki 7 penghuni dengan UUID tetap; seed SMBD juga menyeed beberapa penghuni sample | **Jika seed sample SMBD digunakan untuk migrasi, gunakan seed RSI asli saja dan lewati seed sample** |
| **Konflik akun OWNER** | RSI memiliki 1 `akun_pemilik`; SMBD seed juga menghasilkan 1 OWNER sample | Gunakan data RSI (`OwnerId`, `PasswordHash`) sebagai satu-satunya OWNER — jangan pakai seed sample |
| **Kolom baru SMBD** | `check_outs.RecordedByActorType`, `pembayaran.VerifiedByActorType`, `pengeluaran.RecordedByActorType`, `riwayat_harga_sewa.ChangedByActorType` | Harus diisi saat migrasi (default `'OWNER'` untuk data historis) |
| **GenerationStatus** | RSI mungkin menggunakan nilai berbeda dari PENDING/DONE/FAILED | Harus dipetakan sebelum INSERT ke SMBD |
| **5 tabel baru SMBD** | `aktor_sistem`, `akun_super_admin`, `regulasi_global`, `jenis_pelanggaran`, `pelanggaran_penghuni` tidak ada di RSI | Harus diisi via seed setelah schema build |
| **Foreign key `aktor_sistem`** | Semua tabel operasional SMBD yang memiliki `ActorId` reference memerlukan entri di `aktor_sistem` sebelum data dapat diinsert | Sisipkan ke `aktor_sistem` PERTAMA sebelum INSERT ke tabel lain |

### C.4 Rekomendasi tahapan migrasi yang aman

```
TAHAP 0 — Siapkan lingkungan
  [ ] Buat salinan backup database RSI (aprilia_kost) sebelum apapun
  [ ] Siapkan database terisolasi migrasi (mis. aprilia_kost_migration_test)

TAHAP 1 — Build schema SMBD
  [ ] Jalankan 01_schema_smbd.sql → 05_procedures_smbd.sql
  [ ] JANGAN jalankan 06_seeds_smbd.sql (seed sample akan konflik dengan data RSI)

TAHAP 2 — Seed minimal non-data
  [ ] Jalankan seed akun SUPER_ADMIN saja (akun_super_admin + aktor_sistem)
  [ ] Jalankan seed regulasi_global dan jenis_pelanggaran default
  [ ] JANGAN seed penghuni, kamar, cabang, booking, tagihan, kuitansi

TAHAP 3 — Migrasi data RSI
  [ ] INSERT ke aktor_sistem: semua OwnerId (OWNER) dan ResidentId (RESIDENT) dari RSI
  [ ] INSERT akun_pemilik dari RSI (pertahankan PasswordHash asli)
  [ ] INSERT penghuni dari RSI (pertahankan PinEncrypted asli)
  [ ] INSERT cabang, kamar, fasilitas_kamar dari RSI
  [ ] INSERT booking, check_ins, check_outs (dengan RecordedByActorType='OWNER')
  [ ] INSERT tagihan, pembayaran (dengan VerifiedByActorType sesuai status)
  [ ] INSERT kuitansi (petakan GenerationStatus ke PENDING/DONE/FAILED)
  [ ] INSERT riwayat_harga_sewa (dengan ChangedByActorType='OWNER')
  [ ] INSERT keluhan_fasilitas, pengeluaran, riwayat_servis

TAHAP 4 — Verifikasi integritas
  [ ] Jalankan 01_schema_test_smbd.sql pada database migrasi
  [ ] Jalankan 02_seed_idempotency_test_smbd.sql (mode standalone)
  [ ] Periksa jumlah baris vs RSI asli

TAHAP 5 — Promosi ke produksi
  [ ] Jalankan ulang seluruh pipeline di aprilia_kost_smbd
  [ ] Verifikasi aplikasi dapat login dengan akun OWNER RSI
```

> [!CAUTION]
> Script migrasi aktual belum ada. Hanya ada rencana/komentar di `migrate_rsi_to_smbd.sql`. Script SQL aktual harus ditulis dan diuji terlebih dahulu di database terisolasi sebelum menyentuh produksi.

---

## D. Pengujian Backend `app.test.ts`

### D.1 Konten test

File `backend/tests/app.test.ts` (49 baris, 5 test case):

| Test | Endpoint | Ekspektasi |
|---|---|---|
| 1 | `GET /api/v1/health` | 200, body `{status:'ok', timestamp, uptime}` |
| 2 | `GET /api/v1/non-existent-route` | 404, `ERR-ROUTE-01` |
| 3 | `POST /api/v1/auth/owner/login` (payload invalid) | 422, `ERR-VAL-01` |
| 4 | `POST /api/v1/auth/resident/login` (fields kosong) | 422, `ERR-VAL-01` |
| 5 | `GET /api/v1/branches` (tanpa token) | 401, `ERR-AUTH-04` |

### D.2 Desain test

Test memakai `jest.mock` untuk:
- `../src/core/database/pool` — `getPool` di-mock sebagai rejected Promise
- `../src/core/database/sessionContext` — `withActorContext` di-mock

**Ini berarti `app.test.ts` TIDAK memerlukan koneksi database.** Test hanya menguji Express middleware, routing, auth guard, dan validation layer.

### D.3 Penyebab EACCES di dalam sandbox

Sandbox memblokir `supertest` dari binding socket `127.0.0.1` ephemeral port. Ini bukan masalah kode — ini adalah pembatasan sandbox.

### D.4 Perintah eksekusi di luar sandbox

```bash
# Dari direktori D:\aprilia-kost-smbd\backend
# Wajib set JWT_SECRET dan PIN_KEY karena env.ts memvalidasinya

cd D:\aprilia-kost-smbd\backend

# Jalankan hanya app.test.ts
set JWT_SECRET=minimal-32-character-secret-for-testing-only
set PIN_KEY=0000000000000000000000000000000000000000000000000000000000000000
pnpm test -- --testPathPattern="app.test.ts"
```

Atau untuk seluruh suite termasuk `app.test.ts`:
```bash
set JWT_SECRET=minimal-32-character-secret-for-testing-only
set PIN_KEY=0000000000000000000000000000000000000000000000000000000000000000
pnpm test
```

> [!NOTE]
> `JWT_SECRET` dan `PIN_KEY` di atas hanya untuk keperluan test lokal. Gunakan nilai nyata yang aman untuk deployment.

---

## E. Status Konfigurasi — Ringkasan

### E.1 Konfigurasi `.env`

| Item | Status |
|---|---|
| `backend/.env` | ❌ **BELUM ADA** — harus dibuat |
| `DB_NAME` di `.env.example` | ✅ Sudah `aprilia_kost_smbd` |
| `DB_AUTH` di `.env.example` | ✅ `windows` (benar untuk dev lokal) |
| `JWT_SECRET` | ⚠️ Placeholder — wajib diganti nilai nyata |
| `PIN_KEY` | ⚠️ Placeholder — wajib diganti nilai nyata |
| Referensi DB lama di source `.ts` | ✅ **Tidak ada** — sudah bersih |

### E.2 Database

| Database | Status | Siap? |
|---|---|---|
| `aprilia_kost_smbd` | ONLINE, **kosong** (0 objek) | ✅ Siap menerima build |
| `aprilia_kost` (RSI) | ONLINE, berisi 21 tabel dan data | Hanya referensi — tidak disentuh |
| `aprilia_kost_smbd_test_v2` | ONLINE, build selesai, 29/29 test PASS | ✅ Sudah terverifikasi |

---

## F. Daftar Pekerjaan yang Benar-Benar Masih Tersisa

| Prioritas | Item | Keterangan |
|---|---|---|
| 🔴 **WAJIB** | Buat `backend/.env` | Salin dari `.env.example`, isi `JWT_SECRET` (≥32 char) dan `PIN_KEY` (64 hex) |
| 🔴 **WAJIB** | Build schema di `aprilia_kost_smbd` | Jalankan `01..06_smbd.sql` secara berurutan via `sqlcmd` |
| 🟡 Disarankan | Jalankan `app.test.ts` | Jalankan di luar sandbox dengan env var sementara |
| 🟡 Disarankan | Tulis script migrasi RSI aktual | File saat ini hanya berisi komentar/rencana — belum bisa dieksekusi |
| 🟡 Disarankan | Uji migrasi di DB terisolasi | Sebelum jalankan ke `aprilia_kost_smbd` |
| 🔵 Opsional | Git commit pertama | Semua file masih staged, belum ada commit |
| 🔵 Opsional | Migrasi data RSI ke SMBD | Hanya jika data RSI perlu dibawa ke sistem baru |
