/**
 * struktur-data/queue.js
 * ---------------------------------------------------------------
 * Implementasi manual struktur data QUEUE (antrean) dengan prinsip
 * FIFO (First In, First Out): peminjam yang pertama masuk antrean
 * adalah yang pertama dilayani. Ini mewujudkan nilai Ta'awun & Adil,
 * yaitu pelayanan sesuai urutan tanpa pilih kasih.
 *
 * Setiap barang memiliki satu instance Queue sendiri yang berisi
 * objek StructAntrean (lihat struktur-data/kelola-data.js).
 *
 * Ilustrasi:
 *   depan (front)                      belakang (rear)
 *   [ Peminjam A ] [ Peminjam B ] [ Peminjam C ]
 *        ^ dequeue / peek               ^ enqueue
 * ---------------------------------------------------------------
 */

class Queue {
  constructor() {
    // Array penampung isi antrean.
    // Indeks 0 = paling depan, indeks terakhir = paling belakang.
    this.items = [];
  }

  /**
   * Menambah peminjam ke BELAKANG antrean.
   * push() menaruh item di akhir array, jadi orang yang datang
   * belakangan menunggu setelah orang yang datang lebih dulu.
   * @param {*} item  data peminjam (objek StructAntrean)
   * @returns {number} jumlah isi antrean setelah ditambah (nomor urut)
   */
  enqueue(item) {
    this.items.push(item);
    return this.items.length;
  }

  /**
   * Mengeluarkan dan mengembalikan peminjam paling DEPAN.
   * shift() mengambil item di indeks 0 lalu menggeser sisanya
   * maju satu langkah, sehingga urutan berikutnya menjadi terdepan.
   * @returns {*|null} peminjam terdepan, atau null jika antrean kosong
   */
  dequeue() {
    if (this.isEmpty()) {
      return null;
    }
    return this.items.shift();
  }

  /**
   * Melihat peminjam paling DEPAN tanpa mengeluarkannya.
   * Hanya membaca indeks 0; isi antrean tidak berubah.
   * @returns {*|null} peminjam terdepan, atau null jika antrean kosong
   */
  peek() {
    if (this.isEmpty()) {
      return null;
    }
    return this.items[0];
  }

  /**
   * Mengecek apakah antrean kosong.
   * @returns {boolean} true jika tidak ada yang mengantre
   */
  isEmpty() {
    return this.items.length === 0;
  }

  /**
   * Menghitung jumlah peminjam yang sedang mengantre.
   * @returns {number}
   */
  size() {
    return this.items.length;
  }

  /**
   * Mengembalikan SALINAN seluruh isi antrean (urutan depan ke belakang)
   * untuk ditampilkan di halaman web. Karena berupa salinan, mengubah
   * array hasilnya tidak akan merusak urutan antrean yang asli.
   * @returns {Array}
   */
  getAll() {
    return [...this.items];
  }
}

module.exports = Queue;
