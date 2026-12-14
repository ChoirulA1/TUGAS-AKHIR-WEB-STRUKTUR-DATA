/**
 * server.js
 * ---------------------------------------------------------------
 * Entry point aplikasi web Express + EJS.
 *
 * Seluruh operasi bisnis (pencarian Array, Struct transaksi, dan
 * Queue antrean FIFO) didelegasikan ke struktur-data/kelola-data.js.
 * File ini hanya menangani HTTP request/response, validasi awal,
 * pesan notifikasi via query string, dan rendering template EJS di ./tampilan.
 * ---------------------------------------------------------------
 */

const path = require('path');
const express = require('express');

const kelolaData = require('./struktur-data/kelola-data');
const { KATEGORI_BARANG } = require('./struktur-data/struct');

const app = express();
const PORT = process.env.PORT || 3000;

// ===============================================================
// KONFIGURASI EXPRESS, VIEW ENGINE & MIDDLEWARE UMUM
// ===============================================================
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'tampilan'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// Menyediakan pesan notifikasi dari query string (?pesan=...&tipe=...) dan konstanta ke seluruh EJS
app.use((req, res, next) => {
  const tipeDiizinkan = ['success', 'danger', 'warning', 'info'];
  const tipe = tipeDiizinkan.includes(req.query.tipe) ? req.query.tipe : 'info';
  res.locals.pesan = req.query.pesan
    ? { tipe, teks: String(req.query.pesan) }
    : null;
  res.locals.kategoriList = KATEGORI_BARANG;
  next();
});

// ---------------------------------------------------------------
// Fungsi bantu umum untuk rute
// ---------------------------------------------------------------

/** Redirect ke URL tujuan dengan membawa pesan notifikasi di query string. */
function redirectDenganPesan(res, tujuan, tipe, teks) {
  const query = new URLSearchParams({ pesan: teks, tipe }).toString();
  return res.redirect(`${tujuan}?${query}`);
}

/** Tanggal hari ini (waktu lokal) dalam format YYYY-MM-DD. */
function tanggalHariIni() {
  const d = new Date();
  const bulan = String(d.getMonth() + 1).padStart(2, '0');
  const hari = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${bulan}-${hari}`;
}

/** Mengumpulkan daftar antrean aktif dari semua Queue yang tidak kosong. */
function kumpulkanAntreanAktif() {
  const hasil = [];
  for (const barang of kelolaData.daftarBarang) {
    const info = kelolaData.getInfoAntrean(barang.id);
    if (info.jumlah > 0) {
      hasil.push({
        idBarang: barang.id,
        namaBarang: barang.nama,
        kategori: barang.kategori,
        jumlah: info.jumlah,
        terdepan: info.terdepan, // hasil queue.peek()
        daftar: info.daftar,     // hasil queue.getAll()
      });
    }
  }
  return hasil;
}

// ===============================================================
// BAGIAN 1: RUTE PUBLIK (Peminjam & Pengunjung Umum)
// ===============================================================

/**
 * GET /
 * Halaman Beranda: menampilkan ringkasan dashboard, filter & pencarian
 * barang pada Array, jumlah antrean tiap barang, dan daftar antrean aktif
 * (termasuk urutan terdepan dari queue.peek()).
 */
app.get('/', (req, res) => {
  const q = String(req.query.q || '').trim();
  const kategori = String(req.query.kategori || '').trim();

  const daftarBarang = kelolaData.cariBarang(q, kategori);

  // Map info antrean (jumlah & peek) per idBarang untuk tabel utama
  const antreanPerBarang = {};
  for (const barang of daftarBarang) {
    antreanPerBarang[barang.id] = kelolaData.getInfoAntrean(barang.id);
  }

  res.render('beranda', {
    judul: 'Beranda Inventaris',
    ringkasan: kelolaData.getRingkasanDashboard(),
    daftarBarang,
    antreanPerBarang,
    daftarAntreanAktif: kumpulkanAntreanAktif(),
    filter: { q, kategori },
  });
});

/**
 * GET /pinjam (dan GET /pinjam/:idBarang sebagai alias ramah)
 * Menampilkan formulir peminjaman / pendaftaran antrean.
 * Mendukung pre-select barang via query ?barang=ID.
 */
function tampilkanFormPinjam(req, res) {
  const idTerpilih = String(req.query.barang || req.params.idBarang || '').trim();
  const barangTerpilih = idTerpilih ? kelolaData.cariBarangById(idTerpilih) : null;

  let pesanLokal = res.locals.pesan;
  if (idTerpilih && !barangTerpilih) {
    pesanLokal = { tipe: 'danger', teks: `Barang dengan ID "${idTerpilih}" tidak ditemukan.` };
  }

  res.render('form-pinjam', {
    judul: 'Formulir Peminjaman',
    daftarBarang: kelolaData.daftarBarang,
    idBarangTerpilih: barangTerpilih ? barangTerpilih.id : '',
    barangTerpilih,
    infoAntrean: barangTerpilih ? kelolaData.getInfoAntrean(barangTerpilih.id) : null,
    tanggalDefault: tanggalHariIni(),
    formData: {},
    pesan: pesanLokal,
  });
}

app.get('/pinjam', tampilkanFormPinjam);
app.get('/pinjam/:idBarang', tampilkanFormPinjam);

/**
 * POST /pinjam (dan POST /pinjam/:idBarang)
 * Memvalidasi field wajib, memanggil kelolaData.ajukanPeminjaman(),
 * lalu mengarahkan pengguna dengan pesan umpan balik jelas apakah
 * peminjaman langsung disetujui atau masuk antrean FIFO ke-N.
 */
function prosesFormPinjam(req, res) {
  const body = req.body || {};
  const idBarang = String(body.idBarang || req.params.idBarang || '').trim();
  const namaPeminjam = String(body.namaPeminjam || '').trim();
  const identitas = String(body.identitas || '').trim();
  const tujuan = String(body.tujuan || '').trim();
  const tanggalPinjam = String(body.tanggalPinjam || '').trim();

  try {
    if (!idBarang) {
      throw new Error('Silakan pilih barang yang ingin dipinjam.');
    }
    if (!namaPeminjam || !identitas || !tujuan) {
      throw new Error('Nama peminjam, NIM / Asal organisasi, dan tujuan penggunaan wajib diisi.');
    }

    const hasil = kelolaData.ajukanPeminjaman({
      namaPeminjam,
      identitas,
      idBarang,
      tujuan,
      tanggalPinjam: tanggalPinjam || tanggalHariIni(),
    });

    const namaBarang = kelolaData.getNamaBarang(idBarang);

    if (hasil.tipe === 'dipinjam') {
      return redirectDenganPesan(
        res,
        '/',
        'success',
        `Peminjaman "${namaBarang}" disetujui (ID Transaksi: ${hasil.data.idTransaksi}). Harap jaga amanah dan kondisi barang.`
      );
    }

    return redirectDenganPesan(
      res,
      '/',
      'warning',
      `Stok "${namaBarang}" sedang habis. Pengajuan atas nama ${hasil.data.namaPeminjam} masuk ke antrean FIFO urutan ke-${hasil.posisi}.`
    );
  } catch (err) {
    const barangTerpilih = idBarang ? kelolaData.cariBarangById(idBarang) : null;
    return res.status(400).render('form-pinjam', {
      judul: 'Formulir Peminjaman',
      daftarBarang: kelolaData.daftarBarang,
      idBarangTerpilih: barangTerpilih ? barangTerpilih.id : idBarang,
      barangTerpilih,
      infoAntrean: barangTerpilih ? kelolaData.getInfoAntrean(barangTerpilih.id) : null,
      tanggalDefault: tanggalPinjam || tanggalHariIni(),
      formData: { idBarang, namaPeminjam, identitas, tujuan, tanggalPinjam },
      pesan: { tipe: 'danger', teks: err.message },
    });
  }
}

app.post('/pinjam', prosesFormPinjam);
app.post('/pinjam/:idBarang', prosesFormPinjam);

/**
 * GET /riwayat
 * Menampilkan seluruh riwayat transaksi dari Array riwayatPeminjaman
 * yang dilengkapi nama barang dari daftarBarang.
 */
app.get('/riwayat', (req, res) => {
  const daftarRiwayat = kelolaData.getRiwayatTerbaru().map((trx) => ({
    ...trx,
    namaBarang: kelolaData.getNamaBarang(trx.idBarang),
  }));

  res.render('riwayat', {
    judul: 'Riwayat Transaksi Peminjaman',
    daftarRiwayat,
  });
});

// ===============================================================
// BAGIAN 2: RUTE ADMIN (Manajemen Pengurus — Akses Langsung)
// ===============================================================

/**
 * GET /admin
 * Panel Admin: menampilkan daftar barang, transaksi aktif
 * (status 'dipinjam' dan 'diproses'), serta antrean per barang.
 * Mendukung ?edit=ID untuk mengisi form ubah barang.
 */
app.get('/admin', (req, res) => {
  const idEdit = String(req.query.edit || '').trim();
  const barangEdit = idEdit ? kelolaData.cariBarangById(idEdit) : null;

  const transaksiAktif = kelolaData.getTransaksiAktif().map((trx) => ({
    ...trx,
    namaBarang: kelolaData.getNamaBarang(trx.idBarang),
  }));

  res.render('admin-panel', {
    judul: 'Panel Admin Inventaris',
    ringkasan: kelolaData.getRingkasanDashboard(),
    daftarBarang: kelolaData.daftarBarang,
    barangEdit,
    transaksiAktif,
    daftarAntrean: kumpulkanAntreanAktif(),
    tanggalDefault: tanggalHariIni(),
  });
});

/** POST /admin/barang/tambah - Menambah barang baru ke Array & SQLite. */
app.post('/admin/barang/tambah', (req, res) => {
  const body = req.body || {};
  try {
    const barangBaru = kelolaData.tambahBarang({
      nama: body.nama,
      kategori: body.kategori,
      stokTotal: body.stokTotal,
      kondisi: body.kondisi,
    });
    return redirectDenganPesan(
      res,
      '/admin',
      'success',
      `Barang "${barangBaru.nama}" (${barangBaru.id}) berhasil ditambahkan.`
    );
  } catch (err) {
    return redirectDenganPesan(res, '/admin', 'danger', err.message);
  }
});

/** POST /admin/barang/ubah/:id - Mengubah data barang di Array & SQLite. */
app.post('/admin/barang/ubah/:id', (req, res) => {
  const body = req.body || {};
  try {
    const hasil = kelolaData.ubahBarang(req.params.id, {
      nama: body.nama,
      kategori: body.kategori,
      stokTotal: body.stokTotal,
      kondisi: body.kondisi,
    });

    let pesan = `Data barang "${hasil.barang.nama}" berhasil diperbarui.`;
    if (hasil.dilayani.length > 0) {
      pesan += ` ${hasil.dilayani.length} pengantre terdepan otomatis diproses (siap diambil).`;
    }
    return redirectDenganPesan(res, '/admin', 'success', pesan);
  } catch (err) {
    return redirectDenganPesan(res, '/admin', 'danger', err.message);
  }
});

/** POST /admin/barang/hapus/:id - Menghapus barang jika tidak terikat transaksi. */
app.post('/admin/barang/hapus/:id', (req, res) => {
  try {
    const terhapus = kelolaData.hapusBarang(req.params.id);
    return redirectDenganPesan(res, '/admin', 'success', `Barang "${terhapus.nama}" berhasil dihapus.`);
  } catch (err) {
    return redirectDenganPesan(res, '/admin', 'danger', err.message);
  }
});

/**
 * POST /admin/transaksi/kembali/:idTransaksi
 * Memproses pengembalian barang, mencatat kondisi sesudah, dan otomatis
 * men-dequeue antrean terdepan jika ada.
 */
app.post('/admin/transaksi/kembali/:idTransaksi', (req, res) => {
  const body = req.body || {};
  try {
    const hasil = kelolaData.prosesPengembalian(
      req.params.idTransaksi,
      body.kondisiSesudah,
      body.tanggalKembali || tanggalHariIni()
    );

    const namaBarang = kelolaData.getNamaBarang(hasil.transaksi.idBarang);
    let pesan = `Pengembalian "${namaBarang}" (${hasil.transaksi.idTransaksi}) berhasil dicatat.`;

    if (hasil.transaksiBaru) {
      pesan += ` Antrean terdepan atas nama ${hasil.transaksiBaru.namaPeminjam} otomatis diproses (${hasil.transaksiBaru.idTransaksi}, siap diambil).`;
    }

    return redirectDenganPesan(res, '/admin', 'success', pesan);
  } catch (err) {
    return redirectDenganPesan(res, '/admin', 'danger', err.message);
  }
});

/**
 * POST /admin/transaksi/serahkan/:idTransaksi
 * Mengubah status transaksi dari 'diproses' menjadi 'dipinjam' saat
 * peminjam dari antrean datang mengambil barang.
 */
app.post('/admin/transaksi/serahkan/:idTransaksi', (req, res) => {
  try {
    const transaksi = kelolaData.konfirmasiAmbil(req.params.idTransaksi);
    const namaBarang = kelolaData.getNamaBarang(transaksi.idBarang);
    return redirectDenganPesan(
      res,
      '/admin',
      'success',
      `Penyerahan "${namaBarang}" kepada ${transaksi.namaPeminjam} (${transaksi.idTransaksi}) dikonfirmasi. Status kini "dipinjam".`
    );
  } catch (err) {
    return redirectDenganPesan(res, '/admin', 'danger', err.message);
  }
});

// ===============================================================
// MENJALANKAN SERVER
// ===============================================================
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server Inventaris Sarana Dakwah berjalan di http://localhost:${PORT}`);
    console.log(`Panel Admin: http://localhost:${PORT}/admin`);
  });
}

module.exports = app;
