/**
 * database.js
 * ---------------------------------------------------------------
 * Lapisan penyimpanan persisten (SQLite) memakai better-sqlite3.
 * Seluruh operasi berjalan SYNCHRONOUS (tanpa async/await) agar
 * alur kode mudah dibaca dan dianalisis.
 *
 * Catatan penting (sesuai PRD):
 * SQLite HANYA dipakai untuk menyimpan data (load on startup &
 * save on change). Pencarian, filter, dan antrean tetap dikerjakan
 * oleh struktur data manual (Array, Struct, Queue) di folder
 * struktur-data/. Karena itu di sini tidak ada query pencarian.
 * ---------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { KATEGORI_BARANG } = require('./struktur-data/struct');

// 1. Buka (atau buat otomatis) file database SQLite.
// Secara default di root proyek (sarana.db), atau gunakan DB_PATH (berguna untuk Docker volume).
const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'sarana.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);

// 2. Segera aktifkan pengecekan foreign key (default SQLite: OFF)
db.pragma('foreign_keys = ON');

// 3. Buat tabel jika belum ada
db.exec(`
  CREATE TABLE IF NOT EXISTS barang (
    id            TEXT    PRIMARY KEY,
    nama          TEXT    NOT NULL,
    kategori      TEXT    NOT NULL,
    stok_total    INTEGER NOT NULL CHECK(stok_total >= 0),
    stok_tersedia INTEGER NOT NULL CHECK(stok_tersedia >= 0 AND stok_tersedia <= stok_total),
    kondisi       TEXT    NOT NULL,
    status        TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS peminjaman (
    id_transaksi    TEXT PRIMARY KEY,
    nama_peminjam   TEXT NOT NULL,
    identitas       TEXT NOT NULL,
    id_barang       TEXT NOT NULL REFERENCES barang(id) ON DELETE RESTRICT,
    tujuan          TEXT NOT NULL,
    tanggal_pinjam  TEXT NOT NULL,
    tanggal_kembali TEXT,
    kondisi_sebelum TEXT NOT NULL,
    kondisi_sesudah TEXT,
    status          TEXT NOT NULL CHECK(status IN ('diproses', 'dipinjam', 'dikembalikan'))
  );

  CREATE TABLE IF NOT EXISTS antrean (
    id_antrean     INTEGER PRIMARY KEY AUTOINCREMENT,
    id_barang      TEXT    NOT NULL REFERENCES barang(id) ON DELETE CASCADE,
    nama_peminjam  TEXT    NOT NULL,
    identitas      TEXT    NOT NULL,
    tujuan         TEXT    NOT NULL,
    tanggal_daftar TEXT    NOT NULL
  );
`);

// ---------------------------------------------------------------
// Fungsi bantu konversi baris SQLite (snake_case) <-> objek JS (camelCase)
// ---------------------------------------------------------------

/** Status barang selalu diturunkan dari stok tersedia (sama dengan StructBarang). */
function hitungStatus(stokTersedia) {
  return stokTersedia > 0 ? 'Tersedia' : 'Habis';
}

function barisKeBarang(row) {
  return {
    id: row.id,
    nama: row.nama,
    kategori: row.kategori,
    stokTotal: row.stok_total,
    stokTersedia: row.stok_tersedia,
    kondisi: row.kondisi,
    status: row.status,
  };
}

function barangKeParameter(barang) {
  return {
    id: barang.id,
    nama: barang.nama,
    kategori: barang.kategori,
    stok_total: barang.stokTotal,
    stok_tersedia: barang.stokTersedia,
    kondisi: barang.kondisi,
    status: barang.status || hitungStatus(barang.stokTersedia),
  };
}

function barisKePeminjaman(row) {
  return {
    idTransaksi: row.id_transaksi,
    namaPeminjam: row.nama_peminjam,
    identitas: row.identitas,
    idBarang: row.id_barang,
    tujuan: row.tujuan,
    tanggalPinjam: row.tanggal_pinjam,
    tanggalKembali: row.tanggal_kembali,
    kondisiSebelum: row.kondisi_sebelum,
    kondisiSesudah: row.kondisi_sesudah,
    status: row.status,
  };
}

function peminjamanKeParameter(p) {
  return {
    id_transaksi: p.idTransaksi,
    nama_peminjam: p.namaPeminjam,
    identitas: p.identitas,
    id_barang: p.idBarang,
    tujuan: p.tujuan,
    tanggal_pinjam: p.tanggalPinjam,
    tanggal_kembali: p.tanggalKembali ?? null,
    kondisi_sebelum: p.kondisiSebelum,
    kondisi_sesudah: p.kondisiSesudah ?? null,
    status: p.status,
  };
}

function barisKeAntrean(row) {
  return {
    idAntrean: row.id_antrean,
    idBarang: row.id_barang,
    namaPeminjam: row.nama_peminjam,
    identitas: row.identitas,
    tujuan: row.tujuan,
    tanggalDaftar: row.tanggal_daftar,
  };
}

// ---------------------------------------------------------------
// Prepared statements (disiapkan sekali, dipakai berulang kali)
// ---------------------------------------------------------------
const stmt = {
  // barang
  semuaBarang: db.prepare('SELECT * FROM barang'),
  hitungBarang: db.prepare('SELECT COUNT(*) AS jumlah FROM barang'),
  tambahBarang: db.prepare(`
    INSERT INTO barang (id, nama, kategori, stok_total, stok_tersedia, kondisi, status)
    VALUES (@id, @nama, @kategori, @stok_total, @stok_tersedia, @kondisi, @status)
  `),
  ubahBarang: db.prepare(`
    UPDATE barang
       SET nama = @nama, kategori = @kategori, stok_total = @stok_total,
           stok_tersedia = @stok_tersedia, kondisi = @kondisi, status = @status
     WHERE id = @id
  `),
  hapusBarang: db.prepare('DELETE FROM barang WHERE id = ?'),

  // peminjaman
  semuaPeminjaman: db.prepare('SELECT * FROM peminjaman'),
  tambahPeminjaman: db.prepare(`
    INSERT INTO peminjaman (id_transaksi, nama_peminjam, identitas, id_barang, tujuan,
                            tanggal_pinjam, tanggal_kembali, kondisi_sebelum, kondisi_sesudah, status)
    VALUES (@id_transaksi, @nama_peminjam, @identitas, @id_barang, @tujuan,
            @tanggal_pinjam, @tanggal_kembali, @kondisi_sebelum, @kondisi_sesudah, @status)
  `),
  ubahStatusPeminjaman: db.prepare('UPDATE peminjaman SET status = ? WHERE id_transaksi = ?'),
  catatPengembalian: db.prepare(`
    UPDATE peminjaman
       SET status = 'dikembalikan', tanggal_kembali = ?, kondisi_sesudah = ?
     WHERE id_transaksi = ?
  `),

  // antrean
  // ORDER BY id_antrean hanya untuk mengembalikan urutan masuk yang tersimpan,
  // supaya Queue di memori bisa dibangun ulang sesuai FIFO. Operasi antrean
  // (enqueue/dequeue/peek) tetap dikerjakan oleh class Queue.
  semuaAntrean: db.prepare('SELECT * FROM antrean ORDER BY id_antrean'),
  tambahAntrean: db.prepare(`
    INSERT INTO antrean (id_barang, nama_peminjam, identitas, tujuan, tanggal_daftar)
    VALUES (@id_barang, @nama_peminjam, @identitas, @tujuan, @tanggal_daftar)
  `),
  hapusAntrean: db.prepare('DELETE FROM antrean WHERE id_antrean = ?'),
};

// ---------------------------------------------------------------
// Seeding otomatis: isi data contoh jika tabel barang masih kosong
// ---------------------------------------------------------------
// Indeks KATEGORI_BARANG: 0 Dakwah, 1 Pendidikan, 2 Sosial, 3 Organisasi
const [DAKWAH, PENDIDIKAN, SOSIAL, ORGANISASI] = KATEGORI_BARANG;
const DATA_AWAL = [
  { id: 'BRG-001', nama: 'Proyektor',                  kategori: PENDIDIKAN, stokTotal: 1,  kondisi: 'Baik' },
  { id: 'BRG-002', nama: 'Sound System',               kategori: DAKWAH,     stokTotal: 2,  kondisi: 'Baik' },
  { id: 'BRG-003', nama: 'Tenda',                      kategori: SOSIAL,     stokTotal: 3,  kondisi: 'Baik' },
  { id: 'BRG-004', nama: 'Kursi & Meja',               kategori: ORGANISASI, stokTotal: 40, kondisi: 'Baik' },
  { id: 'BRG-005', nama: 'Peralatan Kepanduan',        kategori: ORGANISASI, stokTotal: 10, kondisi: 'Baik' },
  { id: 'BRG-006', nama: "Al-Qur'an & Buku Keislaman", kategori: DAKWAH,     stokTotal: 30, kondisi: 'Baik' },
];

const seedBarang = db.transaction((daftar) => {
  for (const b of daftar) {
    stmt.tambahBarang.run(barangKeParameter({ ...b, stokTersedia: b.stokTotal }));
  }
});

function seedJikaKosong() {
  const { jumlah } = stmt.hitungBarang.get();
  if (jumlah === 0) {
    seedBarang(DATA_AWAL);
    console.log(`[database] Tabel barang kosong, ${DATA_AWAL.length} data contoh ditambahkan.`);
  }
}

seedJikaKosong();

// ---------------------------------------------------------------
// Helper: BARANG
// ---------------------------------------------------------------

/** Memuat seluruh barang (untuk diisi ke Array of Struct Barang). */
function muatSemuaBarang() {
  return stmt.semuaBarang.all().map(barisKeBarang);
}

/** Menyimpan barang baru. */
function tambahBarang(barang) {
  return stmt.tambahBarang.run(barangKeParameter(barang));
}

/** Mengubah seluruh atribut barang berdasarkan id. */
function ubahBarang(barang) {
  return stmt.ubahBarang.run(barangKeParameter(barang));
}

/**
 * Menghapus barang. Antrean barang ikut terhapus (ON DELETE CASCADE).
 * Gagal jika barang masih punya catatan peminjaman (ON DELETE RESTRICT).
 */
function hapusBarang(id) {
  try {
    return stmt.hapusBarang.run(id);
  } catch (err) {
    // ON DELETE RESTRICT dilaporkan SQLite dengan kode SQLITE_CONSTRAINT_TRIGGER,
    // jadi cukup dicek dari pesan "FOREIGN KEY constraint failed".
    if (String(err.code).startsWith('SQLITE_CONSTRAINT') && /FOREIGN KEY/i.test(err.message)) {
      throw new Error('Barang tidak dapat dihapus karena masih memiliki catatan peminjaman.');
    }
    throw err;
  }
}

// ---------------------------------------------------------------
// Helper: PEMINJAMAN
// ---------------------------------------------------------------

/** Memuat seluruh transaksi (untuk diisi ke Array riwayatPeminjaman). */
function muatSemuaPeminjaman() {
  return stmt.semuaPeminjaman.all().map(barisKePeminjaman);
}

/** Menyimpan satu transaksi peminjaman baru. */
function tambahPeminjaman(peminjaman) {
  return stmt.tambahPeminjaman.run(peminjamanKeParameter(peminjaman));
}

/** Mengubah status transaksi (misal: 'diproses' -> 'dipinjam' saat diserahkan). */
function ubahStatusPeminjaman(idTransaksi, status) {
  return stmt.ubahStatusPeminjaman.run(status, idTransaksi);
}

/** Mencatat pengembalian pada satu transaksi saja (tanpa menyentuh tabel lain). */
function catatPengembalian(idTransaksi, tanggalKembali, kondisiSesudah) {
  return stmt.catatPengembalian.run(tanggalKembali, kondisiSesudah, idTransaksi);
}

/**
 * [Transaksi multi-tabel] Peminjaman langsung saat stok tersedia:
 * simpan transaksi baru + perbarui stok/status barang secara atomik.
 * @param {object} peminjaman  data transaksi baru (status 'dipinjam')
 * @param {object} barang      data barang setelah stok dikurangi
 */
const simpanPeminjamanLangsung = db.transaction((peminjaman, barang) => {
  stmt.tambahPeminjaman.run(peminjamanKeParameter(peminjaman));
  stmt.ubahBarang.run(barangKeParameter(barang));
});

/**
 * [Transaksi multi-tabel] Pengembalian barang + dequeue otomatis.
 * Semua langkah berhasil bersama atau dibatalkan bersama (rollback).
 * @param {object} data
 * @param {string} data.idTransaksi       transaksi yang dikembalikan
 * @param {string} data.tanggalKembali
 * @param {string} data.kondisiSesudah
 * @param {object} data.barang            data barang final (stok & kondisi terbaru)
 * @param {number|null} [data.idAntreanKeluar]   id_antrean hasil dequeue (jika ada)
 * @param {object|null} [data.transaksiBaru]     transaksi 'diproses' untuk peminjam dari antrean
 */
const prosesPengembalian = db.transaction((data) => {
  const hasil = stmt.catatPengembalian.run(data.tanggalKembali, data.kondisiSesudah, data.idTransaksi);
  if (hasil.changes === 0) {
    throw new Error(`Transaksi ${data.idTransaksi} tidak ditemukan.`);
  }

  if (data.idAntreanKeluar != null) {
    stmt.hapusAntrean.run(data.idAntreanKeluar);
  }
  if (data.transaksiBaru) {
    stmt.tambahPeminjaman.run(peminjamanKeParameter(data.transaksiBaru));
  }

  stmt.ubahBarang.run(barangKeParameter(data.barang));
});

// ---------------------------------------------------------------
// Helper: ANTREAN
// ---------------------------------------------------------------

/** Memuat seluruh antrean sesuai urutan masuk (untuk membangun ulang Queue). */
function muatSemuaAntrean() {
  return stmt.semuaAntrean.all().map(barisKeAntrean);
}

/** Menambah entri antrean, mengembalikan id_antrean yang baru dibuat. */
function tambahAntrean(entri) {
  const hasil = stmt.tambahAntrean.run({
    id_barang: entri.idBarang,
    nama_peminjam: entri.namaPeminjam,
    identitas: entri.identitas,
    tujuan: entri.tujuan,
    tanggal_daftar: entri.tanggalDaftar,
  });
  return Number(hasil.lastInsertRowid);
}

/** Menghapus satu entri antrean berdasarkan id_antrean. */
function hapusAntrean(idAntrean) {
  return stmt.hapusAntrean.run(idAntrean);
}

module.exports = {
  db,
  hitungStatus,
  // barang
  muatSemuaBarang,
  tambahBarang,
  ubahBarang,
  hapusBarang,
  // peminjaman
  muatSemuaPeminjaman,
  tambahPeminjaman,
  ubahStatusPeminjaman,
  catatPengembalian,
  simpanPeminjamanLangsung,
  prosesPengembalian,
  // antrean
  muatSemuaAntrean,
  tambahAntrean,
  hapusAntrean,
};
