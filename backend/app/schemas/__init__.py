"""Skema Pydantic v2 untuk request/response API."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.models import Role


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    username: str
    full_name: str
    role: Role
    is_active: bool
    created_at: datetime


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_.-]+$")
    full_name: str = Field(default="", max_length=100)
    password: str = Field(min_length=8, max_length=72)  # batas bcrypt 72 byte
    role: Role = Role.VIEWER


class UserUpdate(BaseModel):
    role: Role | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=72)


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
