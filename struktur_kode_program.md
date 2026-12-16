# Struktur Kode Program

### 1. Pohon Direktori (Flat & Simpel)
```text
peminjaman-sarana/
├── package.json              # Dependencies: express, ejs, better-sqlite3
├── Dockerfile                # Resep image Docker (Node.js 22 Slim + build tools better-sqlite3)
├── docker-compose.yml        # Orkestrasi container & volume persisten SQLite
├── .dockerignore             # Pengecualian node_modules, sarana.db lokal, dan .git saat build
├── README.md                 # Panduan instalasi & eksekusi menggunakan Docker dari 0
├── server.js                 # Entry point Express & seluruh HTTP Routes
├── database.js               # Koneksi SQLite (better-sqlite3) & fungsi load/save
├── sarana.db                 # File database SQLite (terbuat otomatis)
├── struktur-data/
│   ├── struct.js             # StructBarang, StructPeminjaman, StructAntrean & KATEGORI_BARANG
│   ├── queue.js              # Class Queue manual (enqueue, dequeue, peek, isEmpty, size, getAll)
│   ├── graph.js              # Class GraphOrganisasiBarang (Weighted Bipartite Graph - Adjacency List)
│   └── kelola-data.js        # Class KelolaData (Array of Struct, Map of Queue, & Graph)
├── tampilan/
│   ├── partials/
│   │   └── header.ejs        # Header HTML & Navbar bersama untuk seluruh halaman
│   ├── beranda.ejs
│   ├── form-pinjam.ejs
│   ├── riwayat.ejs
│   └── admin-panel.ejs
└── public/
    └── style.css
```

### 2. Spesifikasi File Inti

#### A. `struktur-data/struct.js`
Mendefinisikan tiga class (Record/Struct) dan satu konstanta:
* `class StructBarang(id, nama, kategori, stokTotal, stokTersedia, kondisi)`:
  * Properti: `id`, `nama`, `kategori`, `stokTotal`, `stokTersedia`, `kondisi`, `status`.
  * `status` ditentukan otomatis: `"Tersedia"` jika `stokTersedia > 0`, selain itu `"Habis"`. Method `perbaruiStatus()` menghitung ulang status setelah stok berubah.
* `class StructPeminjaman(idTransaksi, namaPeminjam, identitas, idBarang, tujuan, tanggalPinjam, kondisiSebelum, status = "dipinjam", tanggalKembali = null, kondisiSesudah = null)`:
  * `status`: `"diproses"` | `"dipinjam"` | `"dikembalikan"`.
* `class StructAntrean(idAntrean, idBarang, namaPeminjam, identitas, tujuan, tanggalDaftar)`:
  * Objek yang dimasukkan ke `Queue` (`enqueue`) dan dikeluarkan (`dequeue`).
* `KATEGORI_BARANG`: array beku (`Object.freeze`) berisi tepat 4 kategori resmi: `"Kegiatan Dakwah dan Pengajian"`, `"Kegiatan Pendidikan dan Perkaderan"`, `"Kegiatan Sosial Kemasyarakatan"`, `"Kegiatan Organisasi Muhammadiyah"`.

#### B. `struktur-data/queue.js`
Implementasi `class Queue` murni (tanpa bergantung pada SQL):
* Properti internal: `this.items = []`
* Method wajib:
  * `enqueue(item)`: Menambahkan item ke belakang antrean (`push`).
  * `dequeue()`: Mengeluarkan dan mengembalikan item paling depan (`shift`). Mengembalikan `null` jika kosong.
  * `peek()`: Melihat item paling depan tanpa menghapusnya (`this.items[0] || null`).
  * `isEmpty()`: Mengembalikan boolean `this.items.length === 0`.
  * `size()`: Mengembalikan `this.items.length`.
  * `getAll()`: Mengembalikan salinan array antrean untuk ditampilkan di UI.

#### C. `struktur-data/graph.js`
Implementasi `class GraphOrganisasiBarang` (**Weighted Bipartite Graph** menggunakan dua Adjacency List):
* Properti internal:
  * `this.adjOrganisasi = {}` (mapping kunci organisasi huruf kecil -> `{ labelAsli, tetanggaBarang: { [idBarang]: bobot } }`)
  * `this.adjBarang = {}` (mapping `idBarang` -> `{ [kunciOrg]: bobot }` untuk lookup $O(1)$ dari sisi barang)
* Method wajib:
  * `reset()`: Mengosongkan `adjOrganisasi` dan `adjBarang`.
  * `tambahVertexOrganisasi(identitas)`: Menormalisasi identitas (`trim().toLowerCase()`) dan membuat vertex organisasi bila belum ada.
  * `tambahVertexBarang(idBarang)`: Membuat vertex barang di `adjBarang` bila belum ada.
  * `tambahEdge(identitas, idBarang)`: Menambah kedua vertex dan menaikkan bobot (`+1`) pada kedua arah adjacency list.
  * `getBarangByOrganisasi(identitas)`: Daftar barang yang pernah dipinjam organisasi beserta bobotnya (urut bobot terbesar).
  * `getOrganisasiByBarang(idBarang)`: Daftar organisasi yang pernah meminjam barang tersebut beserta bobotnya (urut bobot terbesar).
  * `getSemuaRelasiOrganisasi()`: Seluruh vertex organisasi beserta daftar tetangga barangnya yang terurut.
  * `getStatistik()`: Mengembalikan `{ totalOrganisasi, totalBarangTerhubung, totalEdgeUnik, totalInteraksi }`.

#### D. `struktur-data/kelola-data.js`
Pusat logika struktur data yang memegang state di memori:
* Properti:
  * `this.daftarBarang = []` (Array of `StructBarang`)
  * `this.riwayatPeminjaman = []` (Array of `StructPeminjaman`)
  * `this.antreanPerBarang = {}` (Object mapping `idBarang` -> instance `Queue` berisi `StructAntrean`)
  * `this.grafKeterkaitan = new GraphOrganisasiBarang()` (Weighted Bipartite Graph organisasi <-> barang)
* Method utama (diekspor sebagai instance tunggal `module.exports = new KelolaData()`):
  * `muatDariDatabase()`: Memuat seluruh data dari `database.js` ke Array, Queue, dan membangun ulang Graph saat server nyala.
  * `bangunUlangGraf()`: Mereset dan mengisi ulang `grafKeterkaitan` dari `daftarBarang` dan `riwayatPeminjaman` (juga dipanggil saat `tambahBarang` dan `hapusBarang`).
  * `getRingkasanDashboard()`: Menghitung statistik dashboard dari `daftarBarang`, `riwayatPeminjaman`, dan `antreanPerBarang`.
  * `getLaporanGraf(filterOrg, filterBarang)`: Mengembalikan statistik graf, daftar relasi organisasi (lengkap dengan `namaBarang`, `kategori`, & `persentase`), daftar barang terkait, serta hasil filter simpul tetangga (`hasilFilterOrg`, `hasilFilterBarang`).
  * `cariBarang(kataKunci, kategori)`: Filter manual menggunakan perulangan pada `this.daftarBarang`.
  * `cariBarangById(idBarang)`, `cariTransaksiById(idTransaksi)`, `getNamaBarang(idBarang)`, `getInfoAntrean(idBarang)`, `getRiwayatTerbaru()`, `getTransaksiAktif()`.
  * `tambahBarang(data)`, `ubahBarang(id, data)`, `hapusBarang(id)`.
  * `ajukanPeminjaman(data)`: Cek stok -> jika > 0 buat `StructPeminjaman` (`dipinjam`) & kurangi stok; jika == 0 simpan ke SQLite dan `enqueue` `StructAntrean` ke `Queue`.
  * `prosesPengembalian(idTransaksi, kondisiSesudah, tanggalKembali)`: Update transaksi -> tambah stok -> cek `Queue` -> jika `!isEmpty()`, `dequeue()` otomatis, kunci stok, & buat transaksi baru berstatus `diproses` dalam satu `db.transaction`.
  * `konfirmasiAmbil(idTransaksi)`: Ubah status dari `diproses` menjadi `dipinjam`.

#### E. `database.js` (Skema SQLite `better-sqlite3`)
Seluruh operasi bersifat synchronous (tanpa `async/await`). Lokasi file database memakai `process.env.DB_PATH || path.join(__dirname, 'sarana.db')` (agar mendukung penyimpanan volume Docker). Aktifkan `db.pragma('foreign_keys = ON');` dan buat 3 tabel:
1. `barang` (`id TEXT PRIMARY KEY`, `nama TEXT NOT NULL`, `kategori TEXT NOT NULL`, `stok_total INTEGER NOT NULL CHECK(stok_total >= 0)`, `stok_tersedia INTEGER NOT NULL CHECK(stok_tersedia >= 0 AND stok_tersedia <= stok_total)`, `kondisi TEXT NOT NULL`, `status TEXT NOT NULL`)
2. `peminjaman` (`id_transaksi TEXT PRIMARY KEY`, `nama_peminjam TEXT NOT NULL`, `identitas TEXT NOT NULL`, `id_barang TEXT NOT NULL REFERENCES barang(id) ON DELETE RESTRICT`, `tujuan TEXT NOT NULL`, `tanggal_pinjam TEXT NOT NULL`, `tanggal_kembali TEXT`, `kondisi_sebelum TEXT NOT NULL`, `kondisi_sesudah TEXT`, `status TEXT NOT NULL CHECK(status IN ('diproses', 'dipinjam', 'dikembalikan'))`)
3. `antrean` (`id_antrean INTEGER PRIMARY KEY AUTOINCREMENT`, `id_barang TEXT NOT NULL REFERENCES barang(id) ON DELETE CASCADE`, `nama_peminjam TEXT NOT NULL`, `identitas TEXT NOT NULL`, `tujuan TEXT NOT NULL`, `tanggal_daftar TEXT NOT NULL`)

Catatan skema:
* ID barang (`BRG-001`, dst.) dan ID transaksi bertipe teks dan dibuat oleh `kelola-data.js`.
* Tabel `peminjaman` tidak menyimpan nama barang; nama barang diambil dari `daftarBarang` di memori berdasarkan `idBarang`.
* Barang yang masih memiliki catatan peminjaman tidak dapat dihapus (`ON DELETE RESTRICT`), sedangkan antrean barang ikut terhapus (`ON DELETE CASCADE`).

Helper yang diekspor (seluruhnya prepared statement): `muatSemuaBarang`, `tambahBarang`, `ubahBarang`, `hapusBarang`, `muatSemuaPeminjaman`, `tambahPeminjaman`, `ubahStatusPeminjaman`, `catatPengembalian`, `muatSemuaAntrean`, `tambahAntrean`, `hapusAntrean`. Operasi multi-tabel dibungkus `db.transaction(...)`: `simpanPeminjamanLangsung` dan `prosesPengembalian` (pengembalian + dequeue antrean + transaksi `diproses`).

*(Catatan: Jika tabel `barang` masih kosong saat pertama kali dijalankan, `database.js` otomatis mengisi 6 data contoh yang mencakup keempat kategori: Proyektor, Sound System, Tenda, Kursi & Meja, Peralatan Kepanduan, serta Al-Qur'an & Buku Keislaman).*

#### F. `server.js` (Daftar Route Express)
* `GET /` : Menampilkan `beranda.ejs` (mendukung query `?q=...&kategori=...`).
* `GET /pinjam` (mendukung `?barang=ID` & alias `/pinjam/:idBarang`) : Menampilkan `form-pinjam.ejs`.
* `POST /pinjam` (serta alias `/pinjam/:idBarang`) : Memproses peminjaman atau `enqueue` antrean, lalu redirect ke `/` dengan query string `?pesan=...&tipe=...`.
* `GET /riwayat` : Menampilkan `riwayat.ejs`.
* `GET /admin` : Menampilkan `admin-panel.ejs` secara langsung tanpa login/session (mendukung `?filterOrg=...&filterBarang=...` untuk tab Graf Keterkaitan).
* `POST /admin/barang/tambah` : Tambah barang baru.
* `POST /admin/barang/ubah/:id` : Ubah data barang.
* `POST /admin/barang/hapus/:id` : Hapus barang.
* `POST /admin/transaksi/kembali/:idTransaksi` : Proses pengembalian barang + `dequeue` otomatis.
* `POST /admin/transaksi/serahkan/:idTransaksi` : Konfirmasi penyerahan barang ke peminjam dari antrean.