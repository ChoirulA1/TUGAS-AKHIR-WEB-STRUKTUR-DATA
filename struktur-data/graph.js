/**
 * struktur-data/graph.js
 * Implementasi Weighted Bipartite Graph menggunakan Adjacency List.
 *
 * Struktur ini memetakan hubungan dua kelompok vertex yang berbeda:
 *   - Sisi kiri  : Unit Organisasi / Identitas Peminjam
 *   - Sisi kanan : Barang Inventaris
 *
 * Setiap garis penghubung (edge) menyimpan bobot (weight) berupa
 * berapa kali organisasi tersebut meminjam barang tersebut.
 */

class GraphOrganisasiBarang {
  constructor() {
    // Menyimpan tetangga barang dari sudut pandang organisasi:
    // { kunciOrg: { labelAsli: 'IMM', tetanggaBarang: { 'BRG-001': 3 } } }
    this.adjOrganisasi = {};

    // Menyimpan tetangga organisasi dari sudut pandang barang (pencarian O(1)):
    // { 'BRG-001': { imm: 3 } }
    this.adjBarang = {};
  }

  /**
   * Mengosongkan seluruh vertex dan edge di dalam graph.
   */
  reset() {
    this.adjOrganisasi = {};
    this.adjBarang = {};
  }

  /**
   * Menambahkan simpul (vertex) organisasi jika belum ada.
   * Penulisan disamakan ke huruf kecil agar 'IMM' dan 'imm' dianggap satu simpul.
   * @param {string} identitas
   * @returns {string|null} kunci organisasi yang sudah dinormalisasi
   */
  tambahVertexOrganisasi(identitas) {
    const labelAsli = String(identitas ?? '').trim();
    const kunciOrg = labelAsli.toLowerCase();
    if (!kunciOrg) return null;

    if (!this.adjOrganisasi[kunciOrg]) {
      this.adjOrganisasi[kunciOrg] = {
        labelAsli,
        tetanggaBarang: {},
      };
    }
    return kunciOrg;
  }

  /**
   * Menambahkan simpul (vertex) barang jika belum ada.
   * @param {string} idBarang
   * @returns {string|null} id barang
   */
  tambahVertexBarang(idBarang) {
    const id = String(idBarang ?? '').trim();
    if (!id) return null;

    if (!this.adjBarang[id]) {
      this.adjBarang[id] = {};
    }
    return id;
  }

  /**
   * Menambahkan hubungan (edge) antara organisasi dan barang, sekaligus
   * menambah bobotnya (+1) di kedua arah adjacency list.
   * @param {string} identitas
   * @param {string} idBarang
   */
  tambahEdge(identitas, idBarang) {
    const kunciOrg = this.tambahVertexOrganisasi(identitas);
    const id = this.tambahVertexBarang(idBarang);
    if (!kunciOrg || !id) return;

    // Tambah bobot pada arah Organisasi -> Barang
    const tetangga = this.adjOrganisasi[kunciOrg].tetanggaBarang;
    tetangga[id] = (tetangga[id] || 0) + 1;

    // Tambah bobot pada arah Barang -> Organisasi (harus selalu seimbang)
    this.adjBarang[id][kunciOrg] = (this.adjBarang[id][kunciOrg] || 0) + 1;
  }

  /**
   * Mengambil daftar barang yang pernah dipinjam oleh suatu organisasi,
   * diurutkan dari bobot (frekuensi pinjam) terbesar ke terkecil.
   * @param {string} identitas
   * @returns {Array<{idBarang: string, bobot: number}>}
   */
  getBarangByOrganisasi(identitas) {
    const kunciOrg = String(identitas ?? '').trim().toLowerCase();
    const simpul = this.adjOrganisasi[kunciOrg];
    if (!simpul) return [];

    const hasil = [];
    for (const idBarang in simpul.tetanggaBarang) {
      hasil.push({
        idBarang,
        bobot: simpul.tetanggaBarang[idBarang],
      });
    }

    hasil.sort((a, b) => b.bobot - a.bobot);
    return hasil;
  }

  /**
   * Mengambil daftar organisasi yang pernah meminjam suatu barang,
   * diurutkan dari bobot terbesar ke terkecil.
   * @param {string} idBarang
   * @returns {Array<{kunciOrg: string, organisasi: string, bobot: number}>}
   */
  getOrganisasiByBarang(idBarang) {
    const id = String(idBarang ?? '').trim();
    const tetangga = this.adjBarang[id];
    if (!tetangga) return [];

    const hasil = [];
    for (const kunciOrg in tetangga) {
      const simpulOrg = this.adjOrganisasi[kunciOrg];
      hasil.push({
        kunciOrg,
        organisasi: simpulOrg ? simpulOrg.labelAsli : kunciOrg,
        bobot: tetangga[kunciOrg],
      });
    }

    hasil.sort((a, b) => b.bobot - a.bobot);
    return hasil;
  }

  /**
   * Mengembalikan seluruh simpul organisasi beserta daftar barang tetangganya
   * yang sudah diurutkan dari bobot tertinggi.
   * @returns {Array<{kunciOrg: string, organisasi: string, totalPeminjaman: number, daftarBarang: Array<{idBarang: string, bobot: number}>}>}
   */
  getSemuaRelasiOrganisasi() {
    const hasil = [];
    for (const kunciOrg in this.adjOrganisasi) {
      const simpul = this.adjOrganisasi[kunciOrg];
      const daftarBarang = this.getBarangByOrganisasi(kunciOrg);

      let totalPeminjaman = 0;
      for (const item of daftarBarang) {
        totalPeminjaman += item.bobot;
      }

      hasil.push({
        kunciOrg,
        organisasi: simpul.labelAsli,
        totalPeminjaman,
        daftarBarang,
      });
    }

    hasil.sort((a, b) => b.totalPeminjaman - a.totalPeminjaman);
    return hasil;
  }

  /**
   * Menghitung ringkasan statistik graph.
   * @returns {{totalOrganisasi: number, totalBarangTerhubung: number, totalEdgeUnik: number, totalInteraksi: number}}
   */
  getStatistik() {
    const totalOrganisasi = Object.keys(this.adjOrganisasi).length;

    let totalBarangTerhubung = 0;
    for (const idBarang in this.adjBarang) {
      if (Object.keys(this.adjBarang[idBarang]).length > 0) {
        totalBarangTerhubung += 1;
      }
    }

    let totalEdgeUnik = 0;
    let totalInteraksi = 0;
    for (const kunciOrg in this.adjOrganisasi) {
      const tetangga = this.adjOrganisasi[kunciOrg].tetanggaBarang;
      for (const idBarang in tetangga) {
        totalEdgeUnik += 1;
        totalInteraksi += tetangga[idBarang];
      }
    }

    return {
      totalOrganisasi,
      totalBarangTerhubung,
      totalEdgeUnik,
      totalInteraksi,
    };
  }
}

module.exports = GraphOrganisasiBarang;
