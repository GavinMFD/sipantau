# Use Case Aplikasi — SIPANTAU-Palu

Aplikasi berjalan sebagai **dashboard terpadu dengan satu jenis pengguna** (tanpa login dan tanpa pembagian peran). Seluruh halaman serta aksi analitik langsung tersedia saat aplikasi dibuka.

```mermaid
flowchart LR
    U["Pengguna SIPANTAU-Palu"]

    UC1["Lihat Ringkasan (/), Klaster (/klaster), Proyeksi (/proyeksi), Evaluasi (/evaluasi), Keterbatasan (/keterbatasan)"]
    UC2["Lihat Peta Pemantauan Sulawesi Tengah & Tabel 8 Komoditas (/peta)"]
    UC3["Unggah Data BPS & Konfirmasi Flag Kualitas Data (/data)"]
    UC4["Jalankan Ulang Analisis di Latar Belakang (/riwayat)"]
    UC5["Tambah, Ubah & Hapus Catatan Lapangan (/catatan)"]
    UC6["Ekspor CSV, PDF Ringkasan Bulanan & PNG Grafik"]

    U --> UC1
    U --> UC2
    U --> UC3
    U --> UC4
    U --> UC5
    U --> UC6
```

## Ringkasan Kemampuan

| Kemampuan | Rute / Endpoint |
|---|---|
| Melihat ringkasan dashboard, klaster, proyeksi, evaluasi, dan keterbatasan | `/`, `/klaster`, `/proyeksi`, `/evaluasi`, `/keterbatasan` |
| Melihat peta Sulawesi Tengah (sorotan Kota Palu) & perbandingan 8 komoditas | `/peta` (`GET /api/public/overview`) |
| Mengunggah data BPS (CSV/Excel) dan mengonfirmasi *flag* kualitas data | `/data` (`POST /api/data/upload`, `PATCH /api/data-quality/{flag_id}`) |
| Menjalankan ulang pipeline analisis (K-Means + ARIMA + evaluasi) | `/riwayat` (`POST /api/runs`) |
| Mengelola catatan lapangan kualitatif | `/catatan` (`GET/POST/PUT/DELETE /api/notes*`) |
| Mengekspor CSV (klaster, proyeksi, evaluasi), PDF ringkasan bulanan, dan PNG grafik | `GET /api/export/csv`, `GET /api/export/pdf` |
