# Entity Relationship Diagram (ERD) — SIPANTAU-Palu

Skema basis data dikelola melalui SQLAlchemy 2 (`backend/app/models/__init__.py`) dan migrasi
Alembic (`backend/alembic/versions/`). Mendukung SQLite (pengembangan) dan PostgreSQL (produksi).

```mermaid
erDiagram
    users ||--o{ field_notes : menulis
    users ||--o{ analysis_runs : menjalankan
    commodities ||--o{ observations : memiliki
    commodities ||--o{ field_notes : tentang
    observations ||--o{ data_quality_flags : ditandai
    analysis_runs ||--o{ cluster_results : menghasilkan
    analysis_runs ||--o{ forecasts : menghasilkan
    analysis_runs ||--o{ evaluations : menghasilkan
    commodities ||--o{ cluster_results : ""
    commodities ||--o{ forecasts : ""
    commodities ||--o{ evaluations : ""

    users {
        int id PK
        string username UK
        string full_name
        string role
        string password_hash
        bool is_active
        datetime created_at
    }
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
        int user_id FK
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
        int user_id FK
        datetime created_at
    }
```

## Catatan skema

- `observations`: pasangan `(commodity_id, bulan)` bersifat unik. Kolom `mtm` menyimpan angka publikasi BPS apa adanya; tidak dihitung ulang dari `ihk`.
- `data_quality_flags`: baris observasi yang ditandai **tidak dihapus**. Status konfirmasi BPS (`belum`, `dikonfirmasi`, `dibantah`) dipertahankan ketika data diunggah ulang.
- `analysis_runs`: menyimpan `parameter` (termasuk `versi_pustaka` yang dikunci), `ringkasan` (metrik K=2..5, diagnostik ARIMA, jumlah aktual=0), dan `status` (`antre`, `berjalan`, `selesai`, `gagal`).
