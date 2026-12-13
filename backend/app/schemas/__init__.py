"""Skema Pydantic v2 untuk request/response API."""

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict


class CommodityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kode: str
    nama: str


StatusKonfirmasi = Literal["belum", "dikonfirmasi", "dibantah"]


class UploadResult(BaseModel):
    jumlah_baris: int
    ditambah: int
    diperbarui: int
    tidak_berubah: int
    jumlah_flag: int
    peringatan: list[str]


class ObservationOut(BaseModel):
    id: int
    komoditas: str
    bulan: date
    ihk: float
    mtm: float
    ytd: float | None
    yoy: float | None
    andil: float | None
    jumlah_flag: int


class FlagOut(BaseModel):
    id: int
    komoditas: str
    bulan: date
    ihk: float
    mtm: float
    jenis: str
    keterangan: str
    status_konfirmasi_bps: StatusKonfirmasi


class FlagUpdate(BaseModel):
    status_konfirmasi_bps: StatusKonfirmasi


class DataQualitySummary(BaseModel):
    periode_awal: date | None
    periode_akhir: date | None
    jumlah_bulan: int
    jumlah_observasi: int
    jumlah_flag: int
    peringatan: list[str]


class DataQualityOut(BaseModel):
    ringkasan: DataQualitySummary
    flags: list[FlagOut]
