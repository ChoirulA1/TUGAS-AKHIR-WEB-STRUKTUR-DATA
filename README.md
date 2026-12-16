# Sistem Informasi Inventaris & Peminjaman Sarana Dakwah

Aplikasi web berbasis **Node.js**, **Express**, **EJS**, dan **SQLite (`better-sqlite3`)** yang mengimplementasikan struktur data **Array**, **Record/Struct**, **Queue (FIFO)**, dan **Weighted Bipartite Graph (Adjacency List)** secara eksplisit di memori.

---

## Panduan Menjalankan Menggunakan Docker (Dari Nol)

Dengan Docker, siapa pun dapat menjalankan aplikasi ini di laptop masing-masing **tanpa perlu menginstal Node.js, Python, atau compiler C++ secara manual**. Semua dependensi otomatis terpasang di dalam container.

### Langkah 1 — Instal Docker di Laptop Anda

Pilih sesuai sistem operasi yang dipakai:

- **Windows 10 / 11:**
  1. Unduh dan instal **Docker Desktop for Windows** dari: https://www.docker.com/products/docker-desktop/
  2. Saat instalasi, pastikan opsi **WSL 2** aktif (ikuti instruksi installer jika diminta restart komputer).
  3. Buka aplikasi **Docker Desktop** hingga status di pojok kiri bawah bertuliskan **Engine running** (ikon paus berwarna hijau).
- **macOS (Intel / Apple Silicon M1–M4):**
  1. Unduh dan instal **Docker Desktop for Mac** dari: https://www.docker.com/products/docker-desktop/
  2. Buka **Docker Desktop** dari folder Applications dan tunggu hingga statusnya **Engine running**.
- **Linux / WSL (Ubuntu / Debian):**
  - Instal Docker Engine dan plugin Compose melalui panduan resmi: https://docs.docker.com/engine/install/ubuntu/
  - Jika memakai Docker Engine langsung di dalam **WSL** (tanpa Docker Desktop), nyalakan service Docker terlebih dahulu sebelum menjalankan perintah Docker:
    ```bash
    sudo service docker start
    ```
  - Jika muncul error `permission denied` saat mengakses `/var/run/docker.sock`, tambahkan user Anda ke grup `docker` sekali saja (lalu buka ulang terminal WSL), atau awali perintah dengan `sudo`:
    ```bash
    sudo usermod -aG docker $USER
    ```

Setelah selesai, buka terminal (**Git Bash** / **PowerShell** / **Terminal**) lalu cek apakah Docker sudah siap:

```bash
docker --version
docker compose version
```

---

### Langkah 2 — Unduh / Masuk ke Folder Proyek

Jika menggunakan Git:

```bash
git clone <url-repositori-anda>
cd TUGAS-AKHIR-WEB-STRUKTUR-DATA
```

Jika menerima proyek dalam bentuk file `.zip`, ekstrak folder proyek terlebih dahulu, lalu buka terminal di dalam folder tersebut (folder yang berisi `Dockerfile`, `docker-compose.yml`, dan `server.js`).

---

### Langkah 3 — Jalankan Aplikasi dengan Docker

Anda dapat memilih **Cara A (Paling Mudah — disarankan)** atau **Cara B**.

#### Cara A: Menggunakan `docker compose` (Otomatis & Data Persisten)

Jalankan satu perintah berikut:

```bash
docker compose up -d --build
```

Penjelasan:
- `--build`: membangun image Docker dan menginstal seluruh dependensi (`express`, `ejs`, `better-sqlite3`) secara otomatis. Proses build pertama membutuhkan waktu sekitar 1–2 menit.
- `-d`: menjalankan aplikasi di latar belakang (*background*).
- Database SQLite otomatis disimpan di Docker volume `sarana_data` (`/app/data/sarana.db`), sehingga data transaksi tidak hilang meskipun container di-restart.

#### Cara B: Menggunakan `docker build` & `docker run`

```bash
# 1. Bangun image Docker
docker build -t peminjaman-sarana .

# 2. Jalankan container (dengan volume agar database SQLite tetap tersimpan)
docker run -d --name peminjaman-sarana -p 3132:3132 -v sarana_data:/app/data peminjaman-sarana
```

---

### Langkah 4 — Buka Aplikasi di Browser

Setelah container berjalan, buka browser dan akses:

- **Beranda (Katalog & Antrean):** http://localhost:3132
- **Formulir Peminjaman:** http://localhost:3132/pinjam
- **Riwayat Transaksi:** http://localhost:3132/riwayat
- **Panel Admin (Akses Langsung):** http://localhost:3132/admin

> Pada saat pertama kali dijalankan, database otomatis terisi **6 data contoh** barang yang mewakili 4 kategori resmi kegiatan.

---

### Perintah Penting Lainnya (Kelola & Uji Persistensi)

| Kebutuhan | Perintah (jika pakai Docker Compose) | Perintah (jika pakai `docker run`) |
| :--- | :--- | :--- |
| Lihat log server | `docker compose logs -f` | `docker logs -f peminjaman-sarana` |
| Restart server (uji data tetap tersimpan) | `docker compose restart` | `docker restart peminjaman-sarana` |
| Hentikan aplikasi (data tetap aman) | `docker compose down` | `docker stop peminjaman-sarana` |
| Jalankan kembali tanpa build ulang | `docker compose up -d` | `docker start peminjaman-sarana` |
| Reset total database (hapus isi volume) | `docker compose down -v` | `docker rm -f peminjaman-sarana && docker volume rm sarana_data` |

---

### Catatan Pemecahan Masalah Umum

1. **Error `Cannot connect to the Docker daemon`:** Pastikan aplikasi **Docker Desktop** sudah dibuka dan selesai loading (**Engine running**).
2. **Port `3132` sudah dipakai aplikasi lain:** Ubah pemetaan port di `docker-compose.yml` menjadi `"3133:3132"`, lalu jalankan `docker compose up -d` dan akses http://localhost:3133.
3. **Menjalankan tanpa Docker (Opsional):** Jika laptop sudah terpasang Node.js, cukup jalankan `npm install` lalu `npm start` (atau `node server.js`).
