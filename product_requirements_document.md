# Product Requirements Document (PRD)
## Sistem Informasi Inventaris dan Peminjaman Sarana Dakwah serta Kegiatan Kemuhammadiyahan Berbasis Web

### 1. Ringkasan Proyek
Aplikasi web sederhana untuk mengelola inventaris, peminjaman, pengembalian, antrean otomatis, serta pemetaan relasi organisasi-barang pada sarana dakwah serta kegiatan organisasi Muhammadiyah. Proyek ini dibuat sebagai implementasi nyata mata kuliah **Struktur Data** dengan menerapkan **Array**, **Record/Struct**, **Queue (FIFO)**, dan **Weighted Bipartite Graph (Adjacency List)** secara eksplisit di dalam memori aplikasi Node.js, yang disinkronkan dengan penyimpanan persisten **SQLite**.

### 2. Tech Stack & Batasan Teknis
* **Runtime:** Node.js
* **Web Framework:** Express.js
* **Template Engine:** EJS (Server-Side Rendering, tanpa build step frontend)
* **Database:** SQLite menggunakan library `better-sqlite3` (synchronous agar kode simpel dan mudah dianalisis)
* **Styling:** **Bootstrap 5 (via CDN)** + sedikit custom CSS di `public/style.css`
* **Notifikasi Umpan Balik:** Query string URL (`?pesan=...&tipe=...`) tanpa session/login agar aplikasi ringkas dan mudah dianalisis
* **Kontainerisasi:** Docker (`Dockerfile`, `docker-compose.yml`, `.dockerignore`) dengan volume persisten untuk SQLite (`DB_PATH`)
* **Prinsip Utama:** Seluruh operasi pencarian barang, manajemen daftar, antrean, dan pemetaan relasi organisasi-barang **wajib** dieksekusi melalui struktur data manual (`Array`, `Struct`, `Queue`, `Graph`) di folder `struktur-data/`, bukan diserahkan ke query SQL (`WHERE` / `ORDER BY`). SQLite hanya berfungsi sebagai penyimpanan persisten (*load on startup* & *save on change*).

### 3. Peran Pengguna (User Roles)
1. **Peminjam (Publik / Tanpa Login):**
   * Melihat dashboard ringkasan inventaris dan daftar ketersediaan barang.
   * Mencari barang berdasarkan nama atau kategori.
   * Mengisi formulir peminjaman (jika stok tersedia) atau masuk ke antrean otomatis (jika stok habis).
   * Melihat status antrean dan riwayat transaksi peminjaman.
2. **Admin (Pengurus / Akses Langsung via `/admin`):**
   * Mengelola inventaris dan transaksi secara langsung tanpa proses login agar aplikasi tetap ringan untuk demonstrasi struktur data.
   * Menambah, mengubah, dan menghapus data barang inventaris.
   * Memproses pengembalian barang, mencatat kondisi barang sesudah dipinjam, dan memicu sistem `dequeue` otomatis untuk antrean berikutnya.
   * Mengubah status peminjaman yang berasal dari antrean (dari `diproses` menjadi `dipinjam` saat barang diambil).
   * Memantau statistik dan menelusuri keterkaitan antara unit organisasi/identitas peminjam dengan barang inventaris pada tab **Graf Keterkaitan** (`/admin`).

### 4. Kategori Barang
Setiap barang wajib masuk ke salah satu dari 4 kategori resmi berikut (didefinisikan sebagai konstanta `KATEGORI_BARANG` di `struktur-data/struct.js`):
1. `Kegiatan Dakwah dan Pengajian` (contoh: Sound System, Al-Qur'an & Buku Keislaman)
2. `Kegiatan Pendidikan dan Perkaderan` (contoh: Proyektor)
3. `Kegiatan Sosial Kemasyarakatan` (contoh: Tenda)
4. `Kegiatan Organisasi Muhammadiyah` (contoh: Kursi & Meja, Peralatan Kepanduan)

Status ketersediaan barang ditentukan otomatis dari stok: `Tersedia` jika stok tersedia > 0, selain itu `Habis`.

### 5. Penerapan Nilai Al-Islam dan Kemuhammadiyahan (AIK)
* **Amanah:** Setiap peminjam wajib mengisi identitas (Nama & NIM/Asal Organisasi) dan tujuan penggunaan.
* **Kejujuran:** Sistem mencatat kondisi barang sebelum dipinjam dan sesudah dikembalikan secara transparan.
* **Ta'awun & Adil:** Jika stok kosong, peminjam masuk antrean FIFO yang adil tanpa pilih kasih.
* **Tertib & Tanggung Jawab:** Seluruh transaksi tercatat permanen di halaman Riwayat Transaksi.

### 6. Batasan Sistem (Out of Scope)
* Tidak ada fitur pembayaran, denda uang, atau pengelolaan keuangan.
* Tidak ada fitur pengiriman barang atau pelacakan kurir.
* Tidak ada fitur registrasi akun untuk peminjam.