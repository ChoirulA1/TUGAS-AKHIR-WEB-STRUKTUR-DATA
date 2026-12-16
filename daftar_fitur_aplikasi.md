# Daftar Fitur yang Digunakan

### 1. Fitur Dashboard & Pencarian Inventaris (Array)
* **Ringkasan Statistik:** Menghitung otomatis total jenis barang, total unit tersedia, total unit dipinjam, dan total orang yang sedang mengantre di seluruh Queue.
* **Pencarian & Filter:** Melakukan iterasi pada `Array` barang untuk memfilter berdasarkan kata kunci nama barang (case-insensitive) dan kategori penggunaan.

### 2. Fitur Manajemen Data Barang (CRUD Admin)
* **Tambah Barang:** Membuat objek `StructBarang` baru, memasukkannya ke `Array`, membuat instance `Queue` kosong untuk ID barang tersebut, dan menyimpannya ke SQLite.
* **Ubah Barang:** Memperbarui nama, kategori, stok total, atau kondisi barang pada `Array` dan SQLite (serta otomatis melayani antrean FIFO jika stok tersedia bertambah).
* **Hapus Barang:** Menghapus barang dari `Array`, menghapus antreannya (`ON DELETE CASCADE`), dan menghapus dari SQLite (ditolak jika sedang dipinjam/diproses atau masih memiliki riwayat transaksi yang terikat `ON DELETE RESTRICT`).

### 3. Fitur Peminjaman & Pengembalian (Record/Struct)
* **Peminjaman Langsung (Stok > 0):**
  * Membuat objek `StructPeminjaman` dengan status `dipinjam`.
  * Mengurangi `stokTersedia` barang sebanyak 1.
  * Memperbarui `status` barang menjadi `Habis` jika `stokTersedia === 0` (melalui `perbaruiStatus()` pada `StructBarang`).
  * Menyimpan transaksi ke `Array` riwayat dan SQLite.
* **Pengembalian Barang (Oleh Admin):**
  * Mencatat `tanggalKembali` (otomatis hari ini) dan `kondisiSesudah`.
  * Mengubah status transaksi menjadi `dikembalikan`.
  * Memperbarui kondisi barang pada inventaris sesuai `kondisiSesudah`.
  * Menambah `stokTersedia` kembali sebanyak 1, lalu langsung memeriksa `Queue` barang tersebut.

### 4. Fitur Antrean Otomatis FIFO (Queue)
* **Enqueue (Masuk Antrean):** Jika peminjam mengajukan barang saat `stokTersedia === 0`, data peminjam dibungkus sebagai objek `StructAntrean` lalu dimasukkan ke belakang `Queue` milik `idBarang` tersebut.
* **Peek & Info Antrean:** Menampilkan jumlah orang yang mengantre (`size()`) dan nama peminjam di urutan pertama (`peek()`) pada halaman Beranda.
* **Dequeue Otomatis (Saat Pengembalian):**
  * Ketika barang dikembalikan dan `!queue.isEmpty()`, sistem otomatis memanggil `queue.dequeue()`.
  * Peminjam terdepan langsung dibuatkan transaksi `StructPeminjaman` baru dengan status `diproses` (siap diambil).
  * `stokTersedia` langsung dikurangi 1 (dikunci) agar tidak diserobot peminjam lain.
  * Admin tinggal menekan tombol **"Konfirmasi Diambil"** (`POST /admin/transaksi/serahkan/:idTransaksi`) saat peminjam datang mengambil, sehingga status berubah dari `diproses` menjadi `dipinjam`.

### 5. Fitur Riwayat Transaksi
* Menampilkan seluruh data dari `Array` riwayat transaksi secara berurutan (terbaru di atas) sebagai bentuk transparansi dan pertanggungjawaban.

### 6. Fitur Pemetaan Keterkaitan Organisasi & Barang (Weighted Bipartite Graph)
* **Representasi Adjacency List Dua Arah (`GraphOrganisasiBarang`):** Memetakan vertex Unit Organisasi/Identitas peminjam dengan vertex Barang Inventaris beserta bobot (`weight`) frekuensi peminjaman pada `adjOrganisasi` dan `adjBarang` (lookup $O(1)$).
* **Pembaruan Real-Time & Sinkronisasi:** Graf dibangun ulang dari seluruh riwayat transaksi saat startup maupun saat barang ditambah/dihapus (`bangunUlangGraf()`), serta langsung diperbarui setiap kali peminjaman disetujui (`ajukanPeminjaman()`) atau antrean terdepan diproses saat pengembalian (`prosesPengembalian()`).
* **Statistik & Penelusuran Tetangga (Filter Neighbor):** Menampilkan 4 kartu statistik graf (*Simpul Unit Organisasi*, *Simpul Barang Terhubung*, *Total Jalur Relasi/Edge*, *Total Frekuensi Peminjaman*) serta filter spesifik untuk menelusuri barang yang dipinjam suatu organisasi (`?filterOrg=`) maupun organisasi yang meminjam suatu barang (`?filterBarang=`).
* **Tabel Adjacency List & Pemetaan Sebaliknya:** Menampilkan daftar barang per organisasi (berupa badge berbobot + progress bar persentase dominasi penggunaan sarana) dan daftar organisasi peminjam per barang yang diurutkan dari frekuensi tertinggi.