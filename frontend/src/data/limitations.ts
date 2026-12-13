export const LIMITATIONS = [
  {
    judul: "1. Panjang deret waktu masih terbatas (46 periode)",
    isi: "Data bulanan Januari 2023 – Oktober 2026 menyediakan 46 titik per komoditas (368 observasi). Walau bertambah 3 bulan dari periode awal (43 periode), ukuran sampel ini masih tergolong pendek untuk pemodelan deret waktu bulanan dan uji diagnostik asimtotik.",
  },
  {
    judul: "2. Jumlah objek klasterisasi hanya 8 komoditas",
    isi: "Dengan n = 8, pembagian menjadi K ≥ 3 tetap menghasilkan klaster tunggal (beranggota 1 komoditas) sehingga K = 2 paling memadai secara struktur (Silhouette 0,7068). Bawang Merah berada paling dekat ke batas klaster Stabil (silhouette 0,584) dan diberi label Pengamatan Khusus.",
  },
  {
    judul: "3. Model ARIMA univariat tanpa faktor eksogen",
    isi: "ARIMA hanya memakai riwayat laju inflasi MtM komoditas itu sendiri, tanpa memasukkan variabel cuaca, gangguan distribusi, musim panen, hari besar keagamaan, maupun intervensi pasar TPID.",
  },
  {
    judul: "4. Diskontinuitas tahun dasar IHK & angka estimasi sementara",
    isi: "Terdapat diskontinuitas IHK pada transisi Desember 2023 → Januari 2024 (perubahan tahun dasar pada 8 komoditas) serta 1 baris estimasi sementara pada Tomat Maret 2025 (IHK 57,91; MtM -9,81%, menggantikan anomali berkas lama IHK 89,54 sambil menunggu angka resmi BPS). Sistem tetap menggunakan kolom MtM sebagaimana tercatat dan menandai seluruh kasus sebagai flag kualitas data tanpa menghapusnya.",
  },
  {
    judul: "5. Penyaringan batas keterbalikan MA & parsimoni sampel pendek",
    isi: "Seleksi orde berbasis AIC murni pada deret pendek rentan memilih akar MA di dekat batas keterbalikan (|akar MA| < 1,05). Pipeline v1.1 menyaring kandidat di batas keterbalikan serta memakai BIC sebagai model utama dan AICc sebagai pembanding (menurunkan rata-rata MAE 12 iterasi dari 11,84 menjadi 11,10 poin persen), sehingga komoditas tanpa autokorelasi signifikan menyusut ke model parsimonius ARIMA(0,0,0).",
  },
  {
    judul: "6. Residual tidak berdistribusi normal pada sebagian komoditas",
    isi: "Uji Jarque-Bera (α = 5%) pada model terpilih data 46 periode menunjukkan residual menyimpang dari normalitas pada Beras, Telur Ayam Ras, dan Bawang Putih. Akibatnya, lebar interval kepercayaan 95% yang mengasumsikan normalitas tetap perlu dibaca dengan hati-hati.",
  },
];
