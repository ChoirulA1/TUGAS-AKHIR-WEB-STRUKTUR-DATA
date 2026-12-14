/**
 * struktur-data/struct.js
 * ---------------------------------------------------------------
 * Definisi Record/Struct yang dipakai di seluruh aplikasi.
 * Setiap class hanya bertugas MENYIMPAN data (atribut) satu entitas:
 *   - StructBarang     : satu barang inventaris
 *   - StructPeminjaman : satu transaksi peminjaman
 *   - StructAntrean    : satu orang yang sedang mengantre
 *
 * Kumpulan objek struct ini nantinya disimpan di dalam Array
 * (daftar barang & riwayat) dan Queue (antrean per barang)
 * oleh struktur-data/kelola-data.js.
 * ---------------------------------------------------------------
 */

/**
 * Daftar 4 kategori resmi barang. Setiap barang wajib masuk
 * salah satu kategori ini. Object.freeze agar isinya tidak bisa diubah.
 */
const KATEGORI_BARANG = Object.freeze([
  'Kegiatan Dakwah dan Pengajian',
  'Kegiatan Pendidikan dan Perkaderan',
  'Kegiatan Sosial Kemasyarakatan',
  'Kegiatan Organisasi Muhammadiyah',
]);

/**
 * Struct Barang: menyimpan data satu barang inventaris.
 */
class StructBarang {
  /**
   * @param {string} id            ID unik barang (contoh: 'BRG-001')
   * @param {string} nama          Nama barang
   * @param {string} kategori      Salah satu isi KATEGORI_BARANG
   * @param {number} stokTotal     Jumlah seluruh unit yang dimiliki
   * @param {number} stokTersedia  Jumlah unit yang sedang tidak dipinjam
   * @param {string} kondisi       Kondisi fisik barang (contoh: 'Baik')
   */
  constructor(id, nama, kategori, stokTotal, stokTersedia, kondisi) {
    this.id = id;
    this.nama = nama;
    this.kategori = kategori;
    this.stokTotal = Number(stokTotal);
    this.stokTersedia = Number(stokTersedia);
    this.kondisi = kondisi;

    // Status ditentukan otomatis dari stok tersedia
    this.status = this.stokTersedia > 0 ? 'Tersedia' : 'Habis';
  }

  /**
   * Hitung ulang status setelah stokTersedia berubah
   * (misalnya setelah dipinjam atau dikembalikan).
   */
  perbaruiStatus() {
    this.status = this.stokTersedia > 0 ? 'Tersedia' : 'Habis';
    return this.status;
  }
}

/**
 * Struct Peminjaman: menyimpan data satu transaksi peminjaman.
 * Status yang berlaku:
 *   'diproses'     -> baru keluar dari antrean, menunggu diambil
 *   'dipinjam'     -> barang sedang dibawa peminjam
 *   'dikembalikan' -> barang sudah kembali ke inventaris
 */
class StructPeminjaman {
  /**
   * @param {string} idTransaksi     ID unik transaksi (contoh: 'TRX-001')
   * @param {string} namaPeminjam    Nama lengkap peminjam
   * @param {string} identitas       NIM atau asal organisasi (nilai Amanah)
   * @param {string} idBarang        ID barang yang dipinjam
   * @param {string} tujuan          Tujuan penggunaan barang
   * @param {string} tanggalPinjam   Tanggal pinjam (format YYYY-MM-DD)
   * @param {string} kondisiSebelum  Kondisi barang saat diserahkan (nilai Kejujuran)
   * @param {string} [status='dipinjam']       Status transaksi
   * @param {string|null} [tanggalKembali=null] Diisi saat barang dikembalikan
   * @param {string|null} [kondisiSesudah=null] Kondisi barang saat dikembalikan
   */
  constructor(
    idTransaksi,
    namaPeminjam,
    identitas,
    idBarang,
    tujuan,
    tanggalPinjam,
    kondisiSebelum,
    status = 'dipinjam',
    tanggalKembali = null,
    kondisiSesudah = null
  ) {
    this.idTransaksi = idTransaksi;
    this.namaPeminjam = namaPeminjam;
    this.identitas = identitas;
    this.idBarang = idBarang;
    this.tujuan = tujuan;
    this.tanggalPinjam = tanggalPinjam;
    this.kondisiSebelum = kondisiSebelum;
    this.status = status;
    this.tanggalKembali = tanggalKembali;
    this.kondisiSesudah = kondisiSesudah;
  }
}

/**
 * Struct Antrean: menyimpan data satu orang yang mengantre
 * karena stok barang sedang habis. Objek inilah yang
 * dimasukkan ke Queue (enqueue) dan dikeluarkan (dequeue).
 */
class StructAntrean {
  /**
   * @param {number} idAntrean      ID antrean dari database (urutan masuk)
   * @param {string} idBarang       ID barang yang ditunggu
   * @param {string} namaPeminjam   Nama lengkap peminjam
   * @param {string} identitas      NIM atau asal organisasi
   * @param {string} tujuan         Tujuan penggunaan barang
   * @param {string} tanggalDaftar  Tanggal masuk antrean (format YYYY-MM-DD)
   */
  constructor(idAntrean, idBarang, namaPeminjam, identitas, tujuan, tanggalDaftar) {
    this.idAntrean = idAntrean;
    this.idBarang = idBarang;
    this.namaPeminjam = namaPeminjam;
    this.identitas = identitas;
    this.tujuan = tujuan;
    this.tanggalDaftar = tanggalDaftar;
  }
}

module.exports = {
  KATEGORI_BARANG,
  StructBarang,
  StructPeminjaman,
  StructAntrean,
};
