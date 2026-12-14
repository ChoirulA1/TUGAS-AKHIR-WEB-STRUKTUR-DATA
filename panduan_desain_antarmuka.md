# Desain Antarmuka (UI/UX Guidelines)

### 1. Prinsip Desain & Framework CSS
* **Framework Utama:** Menggunakan **Bootstrap 5** melalui **CDN** (CSS & JS Bundle) yang disisipkan di `<head>` dan sebelum `</body>` pada setiap file `.ejs`, sehingga tidak memerlukan proses *build* atau instalasi tambahan.
* **Custom CSS Minimal:** File `public/style.css` tetap ada, namun hanya berisi sedikit penyesuaian warna aksen hijau Muhammadiyah dan gaya minor yang tidak dicakup kelas bawaan Bootstrap.
* **Simpel & Responsif:** Manfaatkan sistem grid (`container`, `row`, `col-*`), komponen `card`, `navbar`, `badge`, `alert`, dan `table-responsive` bawaan Bootstrap agar tampilan otomatis rapi di laptop maupun HP.

### 2. Palet Warna (Nuansa Muhammadiyah / Bootstrap Utility)
* **Primary (Hijau Muhammadiyah):** Gunakan kelas `bg-success` / `btn-success` atau override ringan pada `:root` di `public/style.css` (`--bs-success: #1B5E20;`).
* **Background Halaman:** `bg-light` (`#F8F9FA`).
* **Status Tersedia:** `badge bg-success` (Hijau).
* **Status Habis (Katalog):** `badge bg-danger` (Merah).
* **Status Antre / Diproses (Siap Diambil):** `badge bg-warning text-dark` (Kuning).
* **Status Dipinjam:** `badge bg-primary` (Biru).
* **Status Dikembalikan (Riwayat):** `badge bg-success` (Hijau).
* **Aksi Hapus:** `btn btn-outline-danger btn-sm` (Merah, disertai dialog `confirm()`).

### 3. Tata Letak 4 Halaman Utama (Berbasis Komponen Bootstrap 5)

#### A. Navigasi Atas (`navbar navbar-expand-lg navbar-dark bg-success`)
* Kiri (`navbar-brand`): Judul Website ("Inventaris Sarana Dakwah")
* Kanan (`navbar-nav` / tombol aksi): Menu `Beranda`, `Ajukan Pinjam`, `Riwayat Transaksi`, dan tombol `Panel Admin` (`/admin`)

#### B. `beranda.ejs` (Halaman Utama)
1. **4 Kartu Ringkasan (`row g-3 mb-4` dengan `.kartu-ringkasan`):**
   * Total Jenis Barang
   * Unit Tersedia
   * Sedang Dipinjam
   * Peminjam dalam Antrean
2. **Bar Pencarian & Filter (`<form method="GET" action="/">`):**
   * Input kata kunci (`q`) + Dropdown 4 kategori resmi (`kategori`) + Tombol "Cari" (`btn btn-success`) & "Reset" (`btn btn-outline-secondary`).
3. **Tabel Katalog Inventaris (`table-responsive` & `table table-hover align-middle`):**
   * Kolom: Kode, Nama Barang, Kategori, Stok (Tersedia / Total), Kondisi, Status, Jumlah Antrean (beserta nama urutan terdepan via `peek`), dan Aksi.
   * Tombol Aksi (mengarah ke `/pinjam?barang=ID`):
     * Jika stok > 0: `btn btn-success btn-sm` (**"Pinjam"**).
     * Jika stok == 0: `btn btn-warning btn-sm` (**"Masuk Antrean"**).
4. **Bagian Informasi Antrean Aktif (Prinsip FIFO):**
   * Kartu antrean per barang yang sedang memiliki antrean, menampilkan urutan posisi (`#1`, `#2`, dst.) dengan sorotan khusus pada urutan terdepan (**Peek Queue**).

#### C. `form-pinjam.ejs` (Formulir Peminjaman / Antrean)
* Dibungkus dalam `card shadow-sm` di tengah (`col-md-9 col-lg-8`).
* Mengirim ke `POST /pinjam` dan mendukung pre-select via `?barang=ID`.
* Dropdown Pilih Barang menampilkan sisa stok; script JavaScript vanilla menampilkan catatan interaktif otomatis di bawah dropdown (`alert-warning` jika stok `0` / masuk FIFO, `alert-success` jika stok `> 0`) sekaligus mengubah tombol submit antara **"Ajukan Peminjaman"** (`btn-success`) dan **"Daftar Antrean (FIFO)"** (`btn-warning`).
* Input Form:
  * Pilih Barang (select, required)
  * Nama Peminjam (text, required)
  * Identitas — NIM atau Asal Organisasi (text, required)
  * Tujuan Penggunaan (textarea, required)
  * Tanggal Pinjam (date, default hari ini)
  * Kondisi Barang Saat Ini (readonly, diperbarui otomatis oleh JS)

#### D. `riwayat.ejs` (Riwayat Transaksi)
* Tabel `table table-striped table-hover table-bordered align-middle` di dalam `table-responsive`.
* Kolom: ID Transaksi, Peminjam & Identitas, Barang, Tujuan, Tanggal Pinjam & Kembali, Kondisi Sebelum & Sesudah, Status (`badge bg-warning text-dark` untuk `diproses`, `bg-primary` untuk `dipinjam`, `bg-success` untuk `dikembalikan`).

#### E. `admin-panel.ejs`
* Menggunakan 3 section `card` terpisah (akses langsung via `/admin` tanpa login):
  1. **Transaksi Aktif & Pengembalian Barang:**
     * Jika status `diproses` (baru keluar dari antrean): Tombol `btn btn-primary btn-sm` (**"Konfirmasi Diambil"** → `POST /admin/transaksi/serahkan/:idTransaksi`).
     * Jika status `dipinjam`: Input *Kondisi Sesudah* dan *Tanggal Kembali* + Tombol `btn btn-success btn-sm` (**"Proses Pengembalian"** → `POST /admin/transaksi/kembali/:idTransaksi`).
  2. **Manajemen Data Barang (CRUD):** Form tambah barang baru (`POST /admin/barang/tambah`) serta tabel daftar barang dengan tombol **Ubah** (membuka Modal Ubah Barang ke `POST /admin/barang/ubah/:id`) dan **Hapus** (`POST /admin/barang/hapus/:id` dengan `confirm()`).
  3. **Pantauan Antrean (Queue FIFO):** Daftar antrean aktif per barang yang menyorot peminjam terdepan (**Terdepan (Peek)**) hingga paling belakang.