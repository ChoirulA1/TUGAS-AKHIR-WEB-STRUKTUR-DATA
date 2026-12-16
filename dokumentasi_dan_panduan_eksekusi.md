# Dokumentasi & Panduan Eksekusi

### 1. Instruksi untuk AI Coding Agent
Jika Anda adalah AI Agent yang diminta membangun proyek ini, ikuti urutan eksekusi berikut:
1. Baca seluruh spesifikasi di `product_requirements_document.md`, `panduan_desain_antarmuka.md`, `daftar_fitur_aplikasi.md`, `struktur_kode_program.md`, dan `alur_data_aplikasi.md`.
2. Inisialisasi proyek dengan `package.json` yang memuat dependencies: `express`, `ejs`, dan `better-sqlite3`.
3. Bangun lapisan struktur data terlebih dahulu (`struktur-data/struct.js`, `struktur-data/queue.js`, dan `struktur-data/graph.js`) dengan kode yang bersih dan diberi komentar penjelas bahasa Indonesia.
4. Bangun `database.js` dengan `better-sqlite3` beserta data awal (*seed*) 6 barang yang mencakup keempat kategori resmi (`KATEGORI_BARANG`).
5. Bangun `struktur-data/kelola-data.js` yang menghubungkan Array, Struct, Queue, dan Graph dengan `database.js`.
6. Bangun `server.js`, `tampilan/partials/header.ejs`, dan seluruh 4 file tampilan di folder `tampilan/` serta `public/style.css`.
7. Pastikan aplikasi bisa langsung dijalankan tanpa error dengan `node server.js`.

### 2. Cara Instalasi & Menjalankan (Untuk Pengguna)
Pastikan **Node.js** sudah terpasang di komputer Anda, lalu jalankan perintah berikut di terminal pada folder proyek:

```bash
# 1. Install semua library yang dibutuhkan
npm install

# 2. Jalankan server website
node server.js
```

Buka browser dan akses:
* **Beranda (Katalog & Antrean):** `http://localhost:3132`
* **Formulir Peminjaman:** `http://localhost:3132/pinjam`
* **Riwayat Transaksi:** `http://localhost:3132/riwayat`
* **Panel Admin (Akses Langsung):** `http://localhost:3132/admin`

*(Atau jalankan langsung lewat Docker tanpa instalasi Node.js manual menggunakan `docker compose up -d --build` — lihat panduan lengkap di `README.md`.)*

### 3. Cara Melihat Database SQLite Secara Visual
File database akan otomatis terbuat dengan nama `sarana.db` di folder utama proyek (atau di path `DB_PATH` jika dijalankan melalui Docker volume). Untuk melihat isinya dalam bentuk tabel seperti Excel:
1. Unduh aplikasi gratis **DB Browser for SQLite**.
2. Klik **Open Database** dan pilih file `sarana.db`.
3. Buka tab **Browse Data** untuk melihat tabel `barang`, `peminjaman`, dan `antrean`.

### 4. Skenario Pengujian (Demo Tugas Besar)
Untuk membuktikan bahwa **Array**, **Struct**, **Queue**, dan **Weighted Bipartite Graph** berjalan sesuai laporan:
1. **Uji Array:** Gunakan kolom pencarian dan filter kategori di halaman Beranda.
2. **Uji Struct:** Pinjam satu barang (misal: *Proyektor* dengan stok 1) dan cek halaman Riwayat untuk melihat seluruh atribut transaksi tercatat.
3. **Uji Queue (FIFO):** Saat stok *Proyektor* sudah 0, ajukan peminjaman lagi atas nama **Peminjam A**, lalu ajukan lagi atas nama **Peminjam B**. Cek di Beranda bahwa jumlah antrean adalah 2 dan urutan terdepan (`peek`) adalah **Peminjam A**.
4. **Uji Dequeue Otomatis:** Buka halaman Panel Admin (`/admin`), kembalikan *Proyektor* yang sedang dipinjam. Cek bahwa **Peminjam A** otomatis keluar dari antrean (`dequeue`) dan masuk ke daftar transaksi dengan status `diproses`, sedangkan urutan terdepan antrean bergeser ke **Peminjam B**.
5. **Uji Weighted Bipartite Graph:** Buka tab **Graf Keterkaitan** di `/admin`. Cek bertambahnya simpul organisasi, edge + bobot `(Nx)`, progress bar dominasi penggunaan pada tabel Adjacency List, tabel Pemetaan Sebaliknya (`Barang ↔ Unit Organisasi`), serta hasil penelusuran simpul tetangga menggunakan filter Organisasi/Barang.