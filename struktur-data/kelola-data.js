/**
 * struktur-data/kelola-data.js
 * Pengelolaan daftar barang, riwayat peminjaman, dan antrean di memori
 * yang disinkronkan dengan SQLite.
 */

const database = require('../database');
const Queue = require('./queue');
const GraphOrganisasiBarang = require('./graph');
const {
  KATEGORI_BARANG,
  StructBarang,
  StructPeminjaman,
  StructAntrean,
} = require('./struct');

// ---------------------------------------------------------------
// Fungsi bantu umum
// ---------------------------------------------------------------

/** Tanggal hari ini (waktu lokal) dalam format YYYY-MM-DD. */
function tanggalHariIni() {
  const d = new Date();
  const bulan = String(d.getMonth() + 1).padStart(2, '0');
  const hari = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${bulan}-${hari}`;
}

/** Memastikan teks wajib terisi, lalu mengembalikan versi yang sudah di-trim. */
function wajibTeks(nilai, namaKolom) {
  const teks = String(nilai ?? '').trim();
  if (teks === '') {
    throw new Error(`${namaKolom} wajib diisi.`);
  }
  return teks;
}

/** Memastikan nilai adalah bilangan bulat >= 0. */
function wajibBilanganCacah(nilai, namaKolom) {
  const angka = Number(nilai);
  if (String(nilai ?? '').trim() === '' || !Number.isInteger(angka) || angka < 0) {
    throw new Error(`${namaKolom} harus berupa bilangan bulat 0 atau lebih.`);
  }
  return angka;
}

/** Memastikan format tanggal YYYY-MM-DD (dipakai input type="date"). */
function wajibTanggal(nilai, namaKolom) {
  const teks = String(nilai ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(teks) || Number.isNaN(Date.parse(teks))) {
    throw new Error(`${namaKolom} tidak valid (format: YYYY-MM-DD).`);
  }
  return teks;
}

/**
 * [Transaksi multi-tabel] Dipakai saat admin menambah stok total sehingga
 * stok tersedia kembali > 0 padahal masih ada yang mengantre:
 * simpan barang + pindahkan beberapa pengantre menjadi transaksi 'diproses'.
 */
const simpanUbahDanLayaniAntrean = database.db.transaction((barang, daftarKeluar) => {
  database.ubahBarang(barang);
  for (const keluar of daftarKeluar) {
    database.hapusAntrean(keluar.idAntrean);
    database.tambahPeminjaman(keluar.transaksi);
  }
});

// ---------------------------------------------------------------
// Class KelolaData
// ---------------------------------------------------------------
class KelolaData {
  constructor() {
    this.daftarBarang = [];       // Array of StructBarang
    this.riwayatPeminjaman = [];  // Array of StructPeminjaman
    this.antreanPerBarang = {};   // { idBarang: Queue }
    this.grafKeterkaitan = new GraphOrganisasiBarang();

    // Langsung muat data agar instance yang diekspor siap pakai
    this.muatDariDatabase();
  }

  // =============================================================
  // INISIALISASI
  // =============================================================

  /**
   * Mengisi seluruh state memori dari SQLite.
   * Dipanggil saat server menyala (dan saat perlu sinkron ulang).
   */
  muatDariDatabase() {
    this.daftarBarang = [];
    this.riwayatPeminjaman = [];
    this.antreanPerBarang = {};

    // 1. Array barang + satu Queue kosong untuk setiap barang
    for (const b of database.muatSemuaBarang()) {
      this.daftarBarang.push(
        new StructBarang(b.id, b.nama, b.kategori, b.stokTotal, b.stokTersedia, b.kondisi)
      );
      this.antreanPerBarang[b.id] = new Queue();
    }

    // 2. Array riwayat peminjaman
    for (const p of database.muatSemuaPeminjaman()) {
      this.riwayatPeminjaman.push(
        new StructPeminjaman(
          p.idTransaksi, p.namaPeminjam, p.identitas, p.idBarang, p.tujuan,
          p.tanggalPinjam, p.kondisiSebelum, p.status, p.tanggalKembali, p.kondisiSesudah
        )
      );
    }

    // 3. Isi Queue sesuai urutan masuk yang tersimpan (FIFO tetap terjaga)
    for (const a of database.muatSemuaAntrean()) {
      this._ambilQueue(a.idBarang).enqueue(
        new StructAntrean(a.idAntrean, a.idBarang, a.namaPeminjam, a.identitas, a.tujuan, a.tanggalDaftar)
      );
    }

    // 4. Bangun ulang graph keterkaitan organisasi <-> barang
    this.bangunUlangGraf();
  }

  /**
   * Membangun ulang Weighted Bipartite Graph dari seluruh barang
   * dan seluruh riwayat transaksi di memori.
   */
  bangunUlangGraf() {
    this.grafKeterkaitan.reset();
    for (const barang of this.daftarBarang) {
      this.grafKeterkaitan.tambahVertexBarang(barang.id);
    }
    for (const trx of this.riwayatPeminjaman) {
      this.grafKeterkaitan.tambahEdge(trx.identitas, trx.idBarang);
    }
  }

  // =============================================================
  // PEMBACAAN DATA (untuk tampilan)
  // =============================================================

  /**
   * Ringkasan angka untuk 4 kartu dashboard, dihitung dari Array & Queue.
   */
  getRingkasanDashboard() {
    let totalUnitTersedia = 0;
    for (const barang of this.daftarBarang) {
      totalUnitTersedia += barang.stokTersedia;
    }

    let totalSedangDipinjam = 0;
    for (const trx of this.riwayatPeminjaman) {
      if (trx.status === 'dipinjam' || trx.status === 'diproses') {
        totalSedangDipinjam += 1;
      }
    }

    let totalPengantre = 0;
    for (const idBarang in this.antreanPerBarang) {
      totalPengantre += this.antreanPerBarang[idBarang].size();
    }

    return {
      totalJenisBarang: this.daftarBarang.length,
      totalUnitTersedia,
      totalSedangDipinjam,
      totalPengantre,
    };
  }

  /**
   * Mencari barang dengan perulangan pada Array (bukan SQL WHERE).
   * - kataKunci: dicocokkan ke nama barang (tidak peka huruf besar/kecil)
   * - kategori : harus sama persis; kosong / 'semua' berarti semua kategori
   * Keduanya boleh dipakai sendiri-sendiri atau bersamaan.
   */
  cariBarang(kataKunci = '', kategori = '') {
    const kunci = String(kataKunci ?? '').trim().toLowerCase();
    const kat = String(kategori ?? '').trim();
    const pakaiKategori = kat !== '' && kat.toLowerCase() !== 'semua';

    const hasil = [];
    for (const barang of this.daftarBarang) {
      const cocokNama = kunci === '' || barang.nama.toLowerCase().includes(kunci);
      const cocokKategori = !pakaiKategori || barang.kategori === kat;
      if (cocokNama && cocokKategori) {
        hasil.push(barang);
      }
    }
    return hasil;
  }

  /** Mencari satu barang berdasarkan id (pencarian linear pada Array). */
  cariBarangById(idBarang) {
    for (const barang of this.daftarBarang) {
      if (barang.id === idBarang) return barang;
    }
    return null;
  }

  /** Mencari satu transaksi berdasarkan id (pencarian linear pada Array). */
  cariTransaksiById(idTransaksi) {
    for (const trx of this.riwayatPeminjaman) {
      if (trx.idTransaksi === idTransaksi) return trx;
    }
    return null;
  }

  /** Nama barang dari id (tabel peminjaman tidak menyimpan nama barang). */
  getNamaBarang(idBarang) {
    const barang = this.cariBarangById(idBarang);
    return barang ? barang.nama : '(barang dihapus)';
  }

  /** Info antrean satu barang: jumlah, peminjam terdepan (peek), dan seluruh isi. */
  getInfoAntrean(idBarang) {
    const queue = this.antreanPerBarang[idBarang];
    if (!queue) return { jumlah: 0, terdepan: null, daftar: [] };
    return { jumlah: queue.size(), terdepan: queue.peek(), daftar: queue.getAll() };
  }

  /** Riwayat transaksi terbaru di atas (salinan Array, urut ID menurun). */
  getRiwayatTerbaru() {
    return [...this.riwayatPeminjaman].sort((a, b) =>
      b.idTransaksi.localeCompare(a.idTransaksi, undefined, { numeric: true })
    );
  }

  /** Transaksi yang masih berjalan ('diproses' & 'dipinjam') untuk panel admin. */
  getTransaksiAktif() {
    return this.getRiwayatTerbaru().filter(
      (trx) => trx.status === 'diproses' || trx.status === 'dipinjam'
    );
  }

  /**
   * Mengambil laporan relasi organisasi <-> barang dari graph.
   * @param {string} [filterOrg='']
   * @param {string} [filterBarang='']
   */
  getLaporanGraf(filterOrg = '', filterBarang = '') {
    const statistik = this.grafKeterkaitan.getStatistik();

    const daftarOrganisasi = this.grafKeterkaitan.getSemuaRelasiOrganisasi().map((rel) => {
      const daftarBarang = rel.daftarBarang.map((item) => {
        const barang = this.cariBarangById(item.idBarang);
        const persentase = rel.totalPeminjaman > 0
          ? Math.round((item.bobot / rel.totalPeminjaman) * 100)
          : 0;
        return {
          idBarang: item.idBarang,
          namaBarang: barang ? barang.nama : '(barang dihapus)',
          kategori: barang ? barang.kategori : '-',
          bobot: item.bobot,
          persentase,
        };
      });
      return {
        kunciOrg: rel.kunciOrg,
        organisasi: rel.organisasi,
        totalPeminjaman: rel.totalPeminjaman,
        daftarBarang,
      };
    });

    const daftarBarangTerkait = this.daftarBarang
      .map((barang) => {
        const daftarOrg = this.grafKeterkaitan.getOrganisasiByBarang(barang.id);
        let totalDipinjam = 0;
        for (const org of daftarOrg) {
          totalDipinjam += org.bobot;
        }
        return {
          idBarang: barang.id,
          namaBarang: barang.nama,
          kategori: barang.kategori,
          stokTersedia: barang.stokTersedia,
          stokTotal: barang.stokTotal,
          totalDipinjam,
          daftarOrganisasi: daftarOrg,
        };
      })
      .sort((a, b) => b.totalDipinjam - a.totalDipinjam);

    const kunciOrgCari = String(filterOrg ?? '').trim().toLowerCase();
    let hasilFilterOrg = null;
    if (kunciOrgCari) {
      hasilFilterOrg = daftarOrganisasi.find((o) => o.kunciOrg === kunciOrgCari) || null;
    }

    const idBarangCari = String(filterBarang ?? '').trim();
    let hasilFilterBarang = null;
    if (idBarangCari) {
      hasilFilterBarang = daftarBarangTerkait.find((b) => b.idBarang === idBarangCari) || null;
    }

    return {
      statistik,
      daftarOrganisasi,
      daftarBarangTerkait,
      hasilFilterOrg,
      hasilFilterBarang,
    };
  }

  // =============================================================
  // CRUD BARANG (ADMIN)
  // =============================================================

  /**
   * Menambah barang baru.
   * @param {{nama, kategori, stokTotal, kondisi}} data
   * @returns {StructBarang}
   */
  tambahBarang({ nama, kategori, stokTotal, kondisi } = {}) {
    const dataValid = this._validasiBarang({ nama, kategori, stokTotal, kondisi });
    const id = this._buatIdBaru('BRG', this.daftarBarang.map((b) => b.id));

    const barang = new StructBarang(
      id, dataValid.nama, dataValid.kategori, dataValid.stokTotal, dataValid.stokTotal, dataValid.kondisi
    );

    // Simpan ke SQLite dulu; jika gagal, memori tidak tersentuh
    database.tambahBarang(barang);
    this.daftarBarang.push(barang);
    this.antreanPerBarang[id] = new Queue();
    this.bangunUlangGraf();
    return barang;
  }

  /**
   * Mengubah data barang. Unit yang sedang dipinjam/diproses tetap
   * dihitung, sehingga stok total baru tidak boleh lebih kecil darinya.
   * Jika stok tersedia bertambah dan ada yang mengantre, pengantre
   * terdepan otomatis dilayani (dequeue) agar antrean tetap adil.
   * @returns {{barang: StructBarang, dilayani: StructPeminjaman[]}}
   */
  ubahBarang(idBarang, { nama, kategori, stokTotal, kondisi } = {}) {
    const barang = this._wajibBarang(idBarang);
    const dataValid = this._validasiBarang({ nama, kategori, stokTotal, kondisi });

    const unitTerpakai = barang.stokTotal - barang.stokTersedia;
    if (dataValid.stokTotal < unitTerpakai) {
      throw new Error(
        `Stok total minimal ${unitTerpakai} karena ada ${unitTerpakai} unit yang sedang dipinjam/diproses.`
      );
    }

    return this._amankan(() => {
      barang.nama = dataValid.nama;
      barang.kategori = dataValid.kategori;
      barang.kondisi = dataValid.kondisi;
      barang.stokTotal = dataValid.stokTotal;
      barang.stokTersedia = dataValid.stokTotal - unitTerpakai;
      barang.perbaruiStatus();

      // Layani antrean selama stok masih ada (FIFO)
      const queue = this._ambilQueue(barang.id);
      const daftarKeluar = [];
      while (barang.stokTersedia > 0 && !queue.isEmpty()) {
        const pengantre = queue.dequeue();
        const transaksi = this._buatTransaksiDariAntrean(pengantre, barang, tanggalHariIni());
        barang.stokTersedia -= 1;
        daftarKeluar.push({ idAntrean: pengantre.idAntrean, transaksi });
      }
      barang.perbaruiStatus();

      simpanUbahDanLayaniAntrean(barang, daftarKeluar);
      for (const keluar of daftarKeluar) {
        this.grafKeterkaitan.tambahEdge(keluar.transaksi.identitas, barang.id);
      }
      return { barang, dilayani: daftarKeluar.map((k) => k.transaksi) };
    });
  }

  /**
   * Menghapus barang beserta antreannya.
   * Ditolak jika barang sedang dipinjam/diproses, atau masih punya
   * riwayat transaksi (terikat ON DELETE RESTRICT di SQLite).
   */
  hapusBarang(idBarang) {
    const barang = this._wajibBarang(idBarang);

    let sedangDipakai = 0;
    let jumlahRiwayat = 0;
    for (const trx of this.riwayatPeminjaman) {
      if (trx.idBarang !== idBarang) continue;
      jumlahRiwayat += 1;
      if (trx.status === 'dipinjam' || trx.status === 'diproses') sedangDipakai += 1;
    }

    if (sedangDipakai > 0) {
      throw new Error(
        `"${barang.nama}" tidak dapat dihapus karena masih ada ${sedangDipakai} transaksi yang sedang dipinjam/diproses.`
      );
    }
    if (jumlahRiwayat > 0) {
      throw new Error(
        `"${barang.nama}" tidak dapat dihapus karena memiliki ${jumlahRiwayat} riwayat transaksi yang harus tetap tercatat.`
      );
    }

    // SQLite: antrean barang ikut terhapus otomatis (ON DELETE CASCADE)
    database.hapusBarang(idBarang);

    const indeks = this.daftarBarang.findIndex((b) => b.id === idBarang);
    this.daftarBarang.splice(indeks, 1);
    delete this.antreanPerBarang[idBarang];
    this.bangunUlangGraf();
    return barang;
  }

  // =============================================================
  // PEMINJAMAN & ANTREAN (PEMINJAM)
  // =============================================================

  /**
   * Mengajukan peminjaman.
   * - Stok tersedia > 0 : langsung dipinjam  -> { tipe: 'dipinjam', data }
   * - Stok tersedia = 0 : masuk antrean FIFO -> { tipe: 'antre', posisi, data }
   */
  ajukanPeminjaman({ namaPeminjam, identitas, idBarang, tujuan, tanggalPinjam } = {}) {
    const nama = wajibTeks(namaPeminjam, 'Nama peminjam');
    const ident = wajibTeks(identitas, 'NIM / Asal organisasi');
    const tuj = wajibTeks(tujuan, 'Tujuan penggunaan');
    const tanggal = tanggalPinjam ? wajibTanggal(tanggalPinjam, 'Tanggal pinjam') : tanggalHariIni();

    // 1. Cari barang di Array
    const barang = this._wajibBarang(idBarang);

    // 2a. Stok tersedia -> pinjam langsung
    if (barang.stokTersedia > 0) {
      return this._amankan(() => {
        barang.stokTersedia -= 1;
        barang.perbaruiStatus();

        const transaksi = new StructPeminjaman(
          this._buatIdTransaksi(), nama, ident, barang.id, tuj, tanggal,
          barang.kondisi,
          'dipinjam'
        );
        this.riwayatPeminjaman.push(transaksi);

        database.simpanPeminjamanLangsung(transaksi, barang);
        this.grafKeterkaitan.tambahEdge(ident, barang.id);
        return { tipe: 'dipinjam', data: transaksi };
      });
    }

    // 2b. Stok habis -> masuk antrean (enqueue)
    const tanggalDaftar = tanggalHariIni();
    // Simpan ke SQLite dulu untuk mendapatkan idAntrean
    const idAntrean = database.tambahAntrean({
      idBarang: barang.id, namaPeminjam: nama, identitas: ident, tujuan: tuj, tanggalDaftar,
    });
    const entri = new StructAntrean(idAntrean, barang.id, nama, ident, tuj, tanggalDaftar);

    const queue = this._ambilQueue(barang.id);
    queue.enqueue(entri);
    return { tipe: 'antre', posisi: queue.size(), data: entri };
  }

  // =============================================================
  // PENGEMBALIAN & DEQUEUE OTOMATIS (ADMIN)
  // =============================================================

  /**
   * Memproses pengembalian barang, lalu otomatis melayani antrean.
   * Seluruh perubahan disimpan ke SQLite dalam SATU db.transaction.
   * @returns {{transaksi: StructPeminjaman, transaksiBaru: StructPeminjaman|null}}
   */
  prosesPengembalian(idTransaksi, kondisiSesudah, tanggalKembali) {
    const transaksi = this.cariTransaksiById(idTransaksi);
    if (!transaksi) throw new Error('Transaksi tidak ditemukan.');
    if (transaksi.status === 'diproses') {
      throw new Error('Barang belum diserahkan ke peminjam. Konfirmasi pengambilan terlebih dahulu.');
    }
    if (transaksi.status !== 'dipinjam') {
      throw new Error('Transaksi ini sudah dikembalikan sebelumnya.');
    }

    const kondisi = wajibTeks(kondisiSesudah, 'Kondisi sesudah dipinjam');
    const tanggal = tanggalKembali ? wajibTanggal(tanggalKembali, 'Tanggal kembali') : tanggalHariIni();
    const barang = this._wajibBarang(transaksi.idBarang);

    return this._amankan(() => {
      // 1. Perbarui transaksi lama
      transaksi.status = 'dikembalikan';
      transaksi.kondisiSesudah = kondisi;
      transaksi.tanggalKembali = tanggal;

      // 2. Perbarui barang: kondisi terbaru & stok kembali bertambah
      barang.kondisi = kondisi;
      barang.stokTersedia += 1;
      barang.perbaruiStatus();

      // 3. Cek Queue barang ini
      const queue = this._ambilQueue(barang.id);
      let transaksiBaru = null;
      let idAntreanKeluar = null;

      if (!queue.isEmpty()) {
        const pengantre = queue.dequeue();          // ambil peminjam terdepan (FIFO)
        barang.stokTersedia -= 1;                    // kunci stok agar tidak diserobot
        barang.perbaruiStatus();
        transaksiBaru = this._buatTransaksiDariAntrean(pengantre, barang, tanggal);
        idAntreanKeluar = pengantre.idAntrean;
      }

      // 4. Simpan semua perubahan secara atomik
      database.prosesPengembalian({
        idTransaksi: transaksi.idTransaksi,
        tanggalKembali: tanggal,
        kondisiSesudah: kondisi,
        barang,
        idAntreanKeluar,
        transaksiBaru,
      });

      if (transaksiBaru) {
        this.grafKeterkaitan.tambahEdge(transaksiBaru.identitas, barang.id);
      }

      return { transaksi, transaksiBaru };
    });
  }

  /**
   * Konfirmasi peminjam dari antrean sudah mengambil barang:
   * status 'diproses' -> 'dipinjam'.
   */
  konfirmasiAmbil(idTransaksi) {
    const transaksi = this.cariTransaksiById(idTransaksi);
    if (!transaksi) throw new Error('Transaksi tidak ditemukan.');
    if (transaksi.status !== 'diproses') {
      throw new Error('Hanya transaksi berstatus "diproses" yang dapat dikonfirmasi pengambilannya.');
    }

    database.ubahStatusPeminjaman(idTransaksi, 'dipinjam');
    transaksi.status = 'dipinjam';
    return transaksi;
  }

  // =============================================================
  // METHOD BANTU INTERNAL
  // =============================================================

  /**
   * Menjalankan perubahan memori + penyimpanan SQLite. Jika SQLite gagal
   * (transaksi otomatis di-rollback), memori dimuat ulang dari database
   * agar isi Array & Queue kembali sama dengan data tersimpan.
   */
  _amankan(langkah) {
    try {
      return langkah();
    } catch (err) {
      this.muatDariDatabase();
      throw err;
    }
  }

  /** Mengambil Queue milik barang; dibuat baru jika belum ada. */
  _ambilQueue(idBarang) {
    if (!this.antreanPerBarang[idBarang]) {
      this.antreanPerBarang[idBarang] = new Queue();
    }
    return this.antreanPerBarang[idBarang];
  }

  /** Mencari barang atau melempar pesan ramah jika tidak ada. */
  _wajibBarang(idBarang) {
    const barang = this.cariBarangById(idBarang);
    if (!barang) throw new Error('Barang tidak ditemukan.');
    return barang;
  }

  /** Validasi input form barang. */
  _validasiBarang({ nama, kategori, stokTotal, kondisi }) {
    const namaValid = wajibTeks(nama, 'Nama barang');
    const kategoriValid = String(kategori ?? '').trim();
    if (!KATEGORI_BARANG.includes(kategoriValid)) {
      throw new Error('Kategori harus salah satu dari 4 kategori resmi.');
    }
    return {
      nama: namaValid,
      kategori: kategoriValid,
      stokTotal: wajibBilanganCacah(stokTotal, 'Stok total'),
      kondisi: wajibTeks(kondisi, 'Kondisi barang'),
    };
  }

  /** Membuat transaksi 'diproses' untuk pengantre yang baru keluar dari Queue. */
  _buatTransaksiDariAntrean(pengantre, barang, tanggal) {
    const transaksi = new StructPeminjaman(
      this._buatIdTransaksi(), pengantre.namaPeminjam, pengantre.identitas, barang.id,
      pengantre.tujuan, tanggal, barang.kondisi, 'diproses'
    );
    this.riwayatPeminjaman.push(transaksi);
    return transaksi;
  }

  _buatIdTransaksi() {
    return this._buatIdBaru('TRX', this.riwayatPeminjaman.map((t) => t.idTransaksi));
  }

  /**
   * Membuat ID berurutan seperti 'BRG-007' / 'TRX-012':
   * cari angka terbesar yang sudah dipakai (perulangan), lalu tambah 1.
   */
  _buatIdBaru(awalan, daftarId) {
    let terbesar = 0;
    for (const id of daftarId) {
      const angka = parseInt(String(id).split('-')[1], 10);
      if (!Number.isNaN(angka) && angka > terbesar) terbesar = angka;
    }
    return `${awalan}-${String(terbesar + 1).padStart(3, '0')}`;
  }
}

module.exports = new KelolaData();
