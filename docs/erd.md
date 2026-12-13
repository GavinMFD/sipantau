# Entity Relationship Diagram (ERD) — SIPANTAU-Palu

Skema basis data dikelola melalui SQLAlchemy 2 (`backend/app/models/__init__.py`) dan migrasi
Alembic (`backend/alembic/versions/`). Mendukung SQLite (pengembangan) dan PostgreSQL (produksi).

```mermaid
erDiagram
    commodities ||--o{ observations : memiliki
    commodities ||--o{ field_notes : tentang
    observations ||--o{ data_quality_flags : ditandai
    analysis_runs ||--o{ cluster_results : menghasilkan
    analysis_runs ||--o{ forecasts : menghasilkan
    analysis_runs ||--o{ evaluations : menghasilkan
    commodities ||--o{ cluster_results : ""
    commodities ||--o{ forecasts : ""
    commodities ||--o{ evaluations : ""

    commodities {
        int id PK
        string kode UK
        string nama UK
    }
    observations {
        int id PK
        int commodity_id FK
        date bulan
        float ihk
        float mtm
        float ytd
        float yoy
        float andil
        string status_data
        text keterangan
    }
    data_quality_flags {
        int id PK
        int observation_id FK
        string jenis
        text keterangan
        string status_konfirmasi_bps
        datetime created_at
    }
    analysis_runs {
        int id PK
        datetime tanggal
        string periode_data
        string versi
        json parameter
        string status
        json ringkasan
        text pesan_error
    }
    cluster_results {
        int id PK
        int run_id FK
        int commodity_id FK
        int k
        int klaster
        string label
        bool pengamatan_khusus
        float silhouette
        json fitur
        float pc1
        float pc2
    }
    forecasts {
        int id PK
        int run_id FK
        int commodity_id FK
        date bulan
        float nilai
        float ci_low
        float ci_high
        string orde
    }
    evaluations {
        int id PK
        int run_id FK
        int commodity_id FK
        string model
        int iterasi
        float aktual
        float prediksi
        float mae
        float mape
    }
    field_notes {
        int id PK
        int commodity_id FK
        date tanggal
        text catatan
        string penulis
        datetime created_at
    }
```

## Catatan skema

- `observations`: pasangan `(commodity_id, bulan)` bersifat unik. Kolom `mtm` menyimpan angka publikasi BPS apa adanya; tidak dihitung ulang dari `ihk`. Kolom opsional `status_data` dan `keterangan` mencatat metadata sumber (mis. baris angka estimasi sementara).
- `data_quality_flags`: mendeteksi `diskontinuitas_tahun_dasar`, `selisih_mtm_ihk`, dan `data_estimasi`. Baris observasi yang ditandai **tidak dihapus**. Status konfirmasi BPS (`belum`, `dikonfirmasi`, `dibantah`) dipertahankan ketika data diunggah ulang.
- `analysis_runs`: menyimpan `parameter` (termasuk `versi_pustaka` yang dikunci), `ringkasan` (metrik K=2..5, diagnostik ARIMA, jumlah aktual=0), dan `status` (`antre`, `berjalan`, `selesai`, `gagal`).
- `field_notes`: menyimpan catatan kualitatif pasar per komoditas beserta nama `penulis` (default `"TPID Kota Palu"`).
