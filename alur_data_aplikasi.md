# Alur Data (Data Flow)

### 1. Alur Inisialisasi (Saat Server Dijalankan)
```text
[server.js dijalankan]
        │
        ▼
[database.js] ──► Cek tabel SQLite (buat jika belum ada + seed data awal jika kosong)
        │
        ▼
[kelola-data.js] ──► muatDariDatabase()
        ├──► Isi Array: this.daftarBarang (Array of StructBarang)
        ├──► Isi Array: this.riwayatPeminjaman (Array of StructPeminjaman)
        ├──► Isi Queue: this.antreanPerBarang[idBarang].enqueue(StructAntrean)
        └──► Bangun Graph: bangunUlangGraf() ──► this.grafKeterkaitan (Vertex & Edge berbobot)
```

### 2. Alur Peminjaman & Antrean (Peminjam)
```text
[Form Pinjam (POST /pinjam)]
        │
        ▼
[kelola-data.js: ajukanPeminjaman()]
        │
        ├──► Cek barang.stokTersedia > 0 ?
        │
        ├── (YA: Stok Tersedia)
        │     1. Buat StructPeminjaman (status: "dipinjam")
        │     2. Kurangi barang.stokTersedia -= 1, lalu barang.perbaruiStatus()
        │        (status menjadi "Habis" jika stok tersedia 0)
        │     3. Push ke this.riwayatPeminjaman (Array)
        │     4. Simpan ke SQLite dalam satu transaksi (tabel peminjaman & barang)
        │        via database.simpanPeminjamanLangsung()
        │     5. Perbarui Graph: this.grafKeterkaitan.tambahEdge(identitas, idBarang)
        │
        └── (TIDAK: Stok == 0)
              1. Simpan data antrean ke SQLite via database.tambahAntrean()
                 (mendapatkan idAntrean)
              2. Panggil this.antreanPerBarang[idBarang].enqueue(new StructAntrean(...))
              3. Beri notifikasi nomor urut antrean ke pengguna
```

### 3. Alur Pengembalian & Dequeue Otomatis (Admin)
```text
[Admin Panel (POST /admin/transaksi/kembali/:id)]
        │
        ▼
[kelola-data.js: prosesPengembalian()]
        │
        ├──► 1. Update transaksi: status = "dikembalikan", tanggalKembali = hari ini, kondisiSesudah
        ├──► 2. Update barang: kondisi = kondisiSesudah, stokTersedia += 1, perbaruiStatus()
        │
        ▼
Cek Queue barang: !antreanPerBarang[idBarang].isEmpty() ?
        │
        ├── (YA: Ada yang mengantre)
        │     1. nextPeminjam = antreanPerBarang[idBarang].dequeue()
        │     2. Buat StructPeminjaman baru untuk nextPeminjam (status: "diproses")
        │     3. Kunci stok kembali: barang.stokTersedia -= 1, perbaruiStatus()
        │     4. Push ke this.riwayatPeminjaman
        │
        ├── (TIDAK: Antrean kosong)
        │     └──► Barang berstatus "Tersedia"
        │
        ▼
Simpan ke SQLite dalam SATU transaksi via database.prosesPengembalian():
  update transaksi lama + hapus baris antrean (jika ada dequeue)
  + tambah transaksi "diproses" (jika ada) + update barang
  (jika salah satu gagal, semuanya dibatalkan / rollback)
        │
        ▼
Jika ada transaksiBaru ("diproses"):
  └──► Perbarui Graph: this.grafKeterkaitan.tambahEdge(transaksiBaru.identitas, idBarang)
```

### 4. Alur Konfirmasi Pengambilan Antrean (Admin)
```text
[Admin Panel (POST /admin/transaksi/serahkan/:idTransaksi)]
        │
        ▼
[kelola-data.js: konfirmasiAmbil()]
        │
        ├──► 1. Validasi transaksi berstatus "diproses"
        ├──► 2. Update SQLite via database.ubahStatusPeminjaman(..., "dipinjam")
        └──► 3. Update status di StructPeminjaman menjadi "dipinjam"
```

### 5. Alur Analisis & Penelusuran Graf (Admin)
```text
[Panel Admin - Tab Graf Keterkaitan (GET /admin?filterOrg=...&filterBarang=...)]
        │
        ▼
[kelola-data.js: getLaporanGraf(filterOrg, filterBarang)]
        ├──► Ambil statistik graf via grafKeterkaitan.getStatistik()
        ├──► Ambil adjacency list organisasi -> barang (+ persentase dominasi)
        ├──► Ambil pemetaan sebaliknya barang -> organisasi (dari adjBarang)
        └──► Jika filterOrg / filterBarang diisi, ambil detail simpul tetangga spesifik
```