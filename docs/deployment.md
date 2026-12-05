# Panduan Deployment — SIPANTAU-Palu

## 1. Prasyarat lingkungan

- Python 3.11+ (versi pustaka analitik di `backend/pyproject.toml` dikunci dengan `==` dan telah diverifikasi pada Python 3.14; bila memakai Python lebih lama, uji ulang `pytest tests/test_analytics.py` untuk memastikan angka skripsi tetap cocok).
- PostgreSQL 15+ (untuk produksi) atau SQLite (untuk dev/internal tunggal).
- Node.js 22+ (hanya saat membangun aset statis frontend).

## 2. Konfigurasi Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .\.venv\Scripts\activate
pip install -e ".[postgres]"
cp .env.example .env
```

Isi `backend/.env`:
- `DATABASE_URL=postgresql+psycopg://user:password@host:5432/sipantau`
- `JWT_SECRET=<string acak minimal 32 karakter>` (buat lewat `python -c "import secrets; print(secrets.token_urlsafe(48))"`)
- `CORS_ORIGINS=["https://sipantau.palukota.go.id"]`
- `FIRST_ADMIN_USERNAME=admin` dan `FIRST_ADMIN_PASSWORD=<sandi kuat>` (hanya dibutuhkan saat seed pertama; boleh dikosongkan kembali setelahnya).

Jalankan migrasi dan seed (idempoten):

```bash
alembic upgrade head
python -m app.services.seed
```

Jalankan server (1 worker agar `BackgroundTasks` in-process dan SQLite tetap aman):

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1
```

> **Catatan skalabilitas:** `POST /api/runs` memakai `BackgroundTasks` FastAPI di dalam proses yang sama. Jika kelak membutuhkan banyak worker atau ketahanan terhadap restart server di tengah eksekusi, pindahkan eksekusi ke worker antrean terpisah (mis. Celery/RQ + Redis).

## 3. Build Frontend & Reverse Proxy

```bash
cd frontend
npm ci
npm run build   # menghasilkan frontend/dist/
```

Sajikan `frontend/dist/` lewat Nginx/Caddy (dengan fallback SPA ke `index.html`) dan proksikan `/api/` ke `http://127.0.0.1:8000` di belakang HTTPS.

> **Catatan keamanan jaringan publik:** saat ini token JWT disimpan di `localStorage` pada browser. Jika aplikasi dibuka ke jaringan publik (di luar intranet TPID), pindahkan penyimpanan token ke cookie `HttpOnly; Secure; SameSite=Lax`.
