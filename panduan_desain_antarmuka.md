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

#### A. Navigasi Atas (`tampilan/partials/header.ejs` — `navbar navbar-expand-lg navbar-dark bg-success`)
* Dipanggil oleh keempat halaman menggunakan `<%- include('partials/header', { halamanAktif: '...' }) %>`.
* Kiri (`navbar-brand`): Judul Website ("Inventaris Sarana Dakwah")
* Kanan (`navbar-nav` / tombol aksi): Menu `Beranda`, `Ajukan Pinjam`, `Riwayat Transaksi`, dan tombol `Panel Admin` (`/admin`) dengan penanda aktif otomatis sesuai halaman yang dibuka.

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
* Tata letak menggunakan `section.card.shadow-sm.border-0` selebar penuh `.container` yang seragam dengan halaman Panel Admin (header `.bg-hijau`, body form `.bg-white`, dan tabel ketersediaan barang di bagian bawah lengkap dengan tombol **Pilih**).
* Mengirim ke `POST /pinjam` dan mendukung pre-select via `?barang=ID`.
* Dropdown Pilih Barang menampilkan sisa stok; script JavaScript vanilla menampilkan catatan interaktif otomatis di bawah baris pilihan barang (`alert-warning` jika stok `0`, `alert-success` jika stok `> 0`) sekaligus mengubah tombol submit antara **"Ajukan Peminjaman"** (`btn-success`) dan **"Masuk Antrean"** (`btn-warning`).
* Input Form:
  * Pilih Barang (select, required)
  * Kondisi Saat Ini (readonly, diperbarui otomatis oleh JS)
  * Tanggal Pinjam (date, default hari ini)
  * Nama Peminjam (text, required)
  * Identitas — NIM atau Asal Organisasi (text, required)
  * Tujuan Penggunaan (text, required)

#### D. `riwayat.ejs` (Riwayat Transaksi)
* Tabel `table table-striped table-hover table-bordered align-middle` di dalam `table-responsive`.
* Kolom: ID Transaksi, Peminjam & Identitas, Barang, Tujuan, Tanggal Pinjam & Kembali, Kondisi Sebelum & Sesudah, Status (`badge bg-warning text-dark` untuk `diproses`, `bg-primary` untuk `dipinjam`, `bg-success` untuk `dikembalikan`).

#### E. `admin-panel.ejs`
* Menggunakan **Bootstrap Nav Tabs** (`#tabAdmin`) berisi 4 tab utama (akses langsung via `/admin` tanpa login):
  1. **Transaksi Aktif & Pengembalian:**
     * Jika status `diproses` (baru keluar dari antrean): Tombol `btn btn-primary btn-sm` (**"Konfirmasi Diambil"** → `POST /admin/transaksi/serahkan/:idTransaksi`).
     * Jika status `dipinjam`: Input *Kondisi Sesudah* dan *Tanggal Kembali* + Tombol `btn btn-success btn-sm` (**"Proses Pengembalian"** → `POST /admin/transaksi/kembali/:idTransaksi`).
  2. **Kelola Data Barang:** Form tambah barang baru (`POST /admin/barang/tambah`) serta tabel daftar barang dengan tombol **Ubah** (membuka Modal Ubah Barang ke `POST /admin/barang/ubah/:id`) dan **Hapus** (`POST /admin/barang/hapus/:id` dengan `confirm()`).
  3. **Daftar Antrean:** Daftar antrean aktif per barang yang menyorot peminjam terdepan (**Terdepan**) hingga paling belakang.
  4. **Graf Keterkaitan (Graf Organisasi & Barang):** Otomatis aktif (`show active`) saat URL memuat `?filterOrg=` atau `?filterBarang=`, berisi:
     * 4 Kartu Statistik Graf (*Jumlah Simpul Unit Organisasi*, *Jumlah Simpul Barang Terhubung*, *Total Jalur Relasi (Edge)*, *Total Frekuensi Peminjaman*).
     * Kotak Penelusuran Simpul Tetangga (`GET /admin` dengan dropdown `filterOrg` dan `filterBarang`, tombol `Telusuri Relasi` & `Reset`).
     * Tabel Adjacency List (`Unit Organisasi ↔ Barang`) dengan badge warna-warni (`Nama Barang (Nx)`) serta progress bar persentase dominasi penggunaan.
     * Tabel Pemetaan Sebaliknya (`Barang ↔ Unit Organisasi`) yang menampilkan frekuensi peminjaman per barang oleh tiap organisasi.