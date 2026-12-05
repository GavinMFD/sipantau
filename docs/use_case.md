# Use Case & Matriks Hak Akses — SIPANTAU-Palu

```mermaid
flowchart LR
    P["Publik / Masyarakat (Tanpa Login)"]
    V["Viewer (TPID / Pimpinan)"]
    A["Analis (Staf TPID)"]
    AD["Admin"]

    UC0["Lihat Beranda Publik (/): Peta Sulawesi Tengah, Grafik & Tabel 8 Komoditas"]
    UC1["Masuk & keluar (JWT)"]
    UC2["Lihat Panel TPID (/panel), Klaster, Proyeksi, Evaluasi, Keterbatasan, Riwayat"]
    UC3["Ekspor CSV & PDF Ringkasan Bulanan"]
    UC4["Unggah Data BPS & Konfirmasi Flag Kualitas"]
    UC5["Jalankan Ulang Analisis (Background Task)"]
    UC6["Tambah Catatan Lapangan"]
    UC7["Kelola Pengguna (/pengguna)"]

    P --> UC0

    V --> UC0
    V --> UC1
    V --> UC2
    V --> UC3

    A --> UC0
    A --> UC1
    A --> UC2
    A --> UC3
    A --> UC4
    A --> UC5
    A --> UC6

    AD --> UC0
    AD --> UC1
    AD --> UC2
    AD --> UC3
    AD --> UC4
    AD --> UC5
    AD --> UC6
    AD --> UC7
```

## Matriks hak akses

| Kemampuan | publik (tanpa login) | viewer | analis | admin |
|---|:---:|:---:|:---:|:---:|
| Melihat Beranda Publik (`/`) dengan peta Sulawesi Tengah (sorotan Kota Palu) | ✅ | ✅ | ✅ | ✅ |
| Melihat Panel TPID (`/panel`), hasil analisis, catatan lapangan, dan riwayat | ❌ | ✅ | ✅ | ✅ |
| Mengekspor CSV (klaster, proyeksi, evaluasi) dan PDF ringkasan bulanan | ❌ | ✅ | ✅ | ✅ |
| Mengunggah data BPS (CSV/Excel) dan mengubah status konfirmasi flag | ❌ | ❌ | ✅ | ✅ |
| Menjalankan ulang analisis (`POST /api/runs`) | ❌ | ❌ | ✅ | ✅ |
| Menulis catatan lapangan (`POST /api/notes`) | ❌ | ❌ | ✅ | ✅ |
| Melihat & menambah pengguna (`/pengguna`, `/api/users`) | ❌ | ❌ | ❌ | ✅ |

Penegakan hak akses dilakukan di backend (`require_roles`); antarmuka menyembunyikan tombol/form sesuai peran demi kenyamanan.
