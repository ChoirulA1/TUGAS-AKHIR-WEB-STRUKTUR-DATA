# Sarana - Inventaris Muhammadiyah

Aplikasi web inventaris dan peminjaman sarana dakwah menggunakan Node.js, Express, dan SQLite.

## Menjalankan aplikasi

1. Pastikan Node.js 20 atau lebih baru sudah terpasang.
2. Dari folder proyek, jalankan:

   ```powershell
   npm install
   npm start
   ```

3. Buka `http://localhost:3000`.
4. Saat pertama dijalankan, kredensial akun administrator awal (dan akun anggota contoh) dicetak di terminal. Simpan kata sandi tersebut. Akun administrator dapat ditentukan lebih dahulu melalui variabel `ADMIN_USERNAME` dan `ADMIN_PASSWORD`.

Database lokal dibuat otomatis di `data/sarana.sqlite`. Pendaftaran mandiri membuat akun anggota; administrator dapat membuat akun petugas melalui Dashboard.

Opsional: salin `.env.example` menjadi `.env` lalu isi nilai pribadi untuk `ADMIN_PASSWORD` atau `SESSION_SECRET` sebelum menjalankan server. Jangan bagikan file `.env`.

## Peran dan fitur

- **Administrator**: mengelola akun petugas, inventaris, persetujuan, pengembalian, riwayat, dan ekspor laporan CSV.
- **Petugas**: mengelola inventaris dan transaksi peminjaman.
- **Anggota**: mengajukan peminjaman, melihat antrean, dan riwayat transaksi miliknya.
- Antrean berjalan FIFO untuk barang yang stoknya belum tersedia. Ketika barang dikembalikan, permintaan antrean berikutnya dipromosikan menjadi pengajuan yang menunggu persetujuan.
- Stok, kondisi barang saat peminjaman/pengembalian, peminjam, tujuan kegiatan, dan tanggal transaksi disimpan di SQLite.

Data contoh tersedia saat database pertama kali dibuat. Untuk mengulang data awal, hentikan server lalu hapus file `data/sarana.sqlite`; tindakan ini menghapus semua data aplikasi.

## Pemeriksaan

```powershell
npm run check
```

`npm start` menjalankan server lokal. Hentikan dengan `Ctrl+C`.
