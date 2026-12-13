"""Skema respons hasil analisis & catatan lapangan (Pydantic v2)."""

from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class RunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    tanggal: datetime
    periode_data: str
    versi: str
    status: str
    parameter: dict[str, Any]
    ringkasan: dict[str, Any] | None
    pesan_error: str | None


class KMetric(BaseModel):
    k: int
    silhouette: float
    sse: float
    dbi: float
    ukuran: list[int]
    peringatan: list[str]


class ClusterMember(BaseModel):
    commodity_id: int
    komoditas: str
    klaster: int
    label: str
    silhouette: float | None
    pengamatan_khusus: bool
    fitur: dict[str, float]
    pc1: float | None
    pc2: float | None


class ClustersOut(BaseModel):
    run_id: int
    k_terbaik: int
    metrik: list[KMetric]
    anggota: list[ClusterMember]
    rata_std: dict[str, float]
    pca_variance: list[float]
    peringatan: list[str]


class ForecastPoint(BaseModel):
    bulan: date
    nilai: float
    ci_low: float
    ci_high: float


class Keandalan(BaseModel):
    rendah: bool
    alasan: list[str]


class ForecastItem(BaseModel):
    commodity_id: int
    komoditas: str
    orde: str
    titik: list[ForecastPoint]
    baseline_rata_rata: float
    baseline_nol: float = 0.0
    mae_model: float | None
    mae_rata_rata: float | None
    mae_nol: float | None
    keandalan: Keandalan
    diagnostik: dict[str, Any]


class ForecastsOut(BaseModel):
    run_id: int
    periode_awal: date | None = None
    periode_akhir: date | None = None
    catatan: str
    items: list[ForecastItem]


class EvalRow(BaseModel):
    commodity_id: int
    komoditas: str
    model: str
    mae: float | None
    mape: float | None
    kategori_mape: str | None
    mae_ketahanan: float | None
    mape_ketahanan: float | None


class ModelAverage(BaseModel):
    model: str
    mae: float | None
    mae_ketahanan: float | None


class EvaluationsOut(BaseModel):
    run_id: int
    latih_awal: int
    iterasi_utama: int
    iterasi_ketahanan: int
    periode_awal: date | None = None
    periode_akhir: date | None = None
    jumlah_bulan: int = 0
    jumlah_observasi: int = 0
    jumlah_flag: int = 0
    baris: list[EvalRow]
    rata_rata: list[ModelAverage]
    model_mae_terendah: str | None
    aktual_nol_dikeluarkan: int


class NoteCreate(BaseModel):
    commodity_id: int
    tanggal: date
    catatan: str = Field(min_length=1, max_length=2000)
    penulis: str = Field(default="TPID Kota Palu", max_length=100)


class NoteUpdate(BaseModel):
    catatan: str = Field(min_length=1, max_length=2000)


class NoteOut(BaseModel):
    id: int
    commodity_id: int
    komoditas: str
    tanggal: date
    catatan: str
    penulis: str
    created_at: datetime
