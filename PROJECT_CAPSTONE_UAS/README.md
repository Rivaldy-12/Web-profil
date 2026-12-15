# PPDB online SD Negeri 133 Palembang

Formulir dan dashboard panitia menggunakan Vercel Functions dan proyek
Supabase milik sekolah. Formulir tetap nonaktif sampai backend tersedia dan
sekolah membuka masa pendaftaran. Data pendaftar tidak disimpan secara
persisten di browser.

## Persiapan deployment

1. Atur `PROJECT_CAPSTONE_UAS` sebagai **Root Directory** proyek Vercel supaya
   `index.html`, `admin.html`, `assets/`, dan folder `api/` ter-deploy bersama.
2. Buat proyek Supabase yang dimiliki sekolah. Jalankan
   [`supabase/schema.sql`](./supabase/schema.sql) melalui SQL Editor Supabase.
3. Tambahkan environment variables ini di pengaturan proyek Vercel:
   - `SUPABASE_URL`: URL proyek Supabase.
   - `SUPABASE_ANON_KEY`: public anon key Supabase; dipakai untuk login panitia.
   - `SUPABASE_SERVICE_ROLE_KEY`: kunci rahasia yang hanya boleh berada di
     environment server. Jangan masukkan ke HTML, JavaScript, Git, atau chat.
   - `SCHOOL_ADMIN_EMAILS`: alamat email panitia yang diizinkan, dipisahkan
     koma.
   - `RATE_LIMIT_SECRET`: secret acak minimal 32 karakter untuk hash IP pada
     pembatasan kiriman.
   - `PPDB_REGISTRATION_OPEN`: biarkan `false` sampai sekolah menyetujui
     kebijakan data dan membuka periode pendaftaran; ubah menjadi `true` untuk
     mengaktifkan formulir.
4. Di Supabase Auth, aktifkan login email/kata sandi dan buat akun hanya untuk
   panitia. Pastikan email diverifikasi dan alamatnya tercantum di
   `SCHOOL_ADMIN_EMAILS`. Nonaktifkan pendaftaran akun publik.
5. Setelah mengatur environment variables, deploy ulang. Formulir memeriksa
   `/api/registrations?availability=1` dan baru dapat diisi jika database siap
   serta pendaftaran dibuka. Dashboard panitia tersedia di `/admin.html`.

Kunci service-role hanya digunakan server. Row-level security aktif tanpa
policy akses publik. Kiriman publik divalidasi dan dibatasi maksimal lima kali
per 15 menit per IP; yang disimpan adalah hash HMAC IP dan baris pembatasan
dibersihkan setelah 24 jam. Akses dan perubahan data panitia memerlukan sesi
Supabase Auth dan email yang ada di allowlist.

Formulir mengumpulkan NIK, nomor KK, data kontak orang tua, serta indikator
kebutuhan khusus. Sebelum membuka pendaftaran, sekolah perlu menyetujui
pemberitahuan privasi, daftar petugas, masa retensi data, dan persetujuan yang
berlaku. Berkas tidak diunggah lewat formulir; panitia mencatat penerimaan
salinan fisiknya.

## Supabase lokal sementara

Jalankan dari direktori `PROJECT_CAPSTONE_UAS`:

```sh
npx --yes supabase start --exclude realtime,storage-api,imgproxy,edge-runtime,logflare,vector,supavisor
npx --yes supabase status
```

Database lokal menggunakan port `55432`, API `55431`, dan Studio tersedia di
`http://127.0.0.1:55433`. Migrasi PPDB diterapkan saat stack dimulai. Kredensial
lokal disimpan di `.env.local` (diabaikan Git); gunakan `http://localhost:55431`
sebagai `SUPABASE_URL`, nilai `ANON_KEY` dan `SERVICE_ROLE_KEY` dari status CLI,
serta `RATE_LIMIT_SECRET` acak minimal 32 karakter. Biarkan
`PPDB_REGISTRATION_OPEN=false` dan `SCHOOL_ADMIN_EMAILS` hanya berisi email
panitia yang memang diizinkan. Jangan bagikan atau commit service-role key.

Stack dapat dihentikan dengan `npx --yes supabase stop` dari direktori proyek.
Data lokal dipakai hanya untuk pengujian; gunakan proyek Supabase milik sekolah
untuk deployment.

## Pemeriksaan lokal

Jalankan `node --test tests/registrations.test.js` dari direktori proyek untuk
menjalankan tes API. Tes menggunakan mock dan tidak menghubungi Supabase.
