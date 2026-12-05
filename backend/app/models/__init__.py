"""Model ORM SIPANTAU-Palu (lihat docs/erd.md)."""

from datetime import UTC, date, datetime
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base


def _now() -> datetime:
    return datetime.now(UTC)


class Role(StrEnum):
    ADMIN = "admin"
    ANALIS = "analis"
    VIEWER = "viewer"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True)
    full_name: Mapped[str] = mapped_column(String(100), default="")
    role: Mapped[str] = mapped_column(String(20), default=Role.VIEWER.value)
    password_hash: Mapped[str] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Commodity(Base):
    __tablename__ = "commodities"

    id: Mapped[int] = mapped_column(primary_key=True)
    kode: Mapped[str] = mapped_column(String(30), unique=True)
    nama: Mapped[str] = mapped_column(String(50), unique=True)


class Observation(Base):
    __tablename__ = "observations"
    __table_args__ = (UniqueConstraint("commodity_id", "bulan"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    commodity_id: Mapped[int] = mapped_column(ForeignKey("commodities.id"))
    bulan: Mapped[date] = mapped_column(Date)  # tanggal 1 pada bulan tersebut
    ihk: Mapped[float] = mapped_column(Float)
    mtm: Mapped[float] = mapped_column(Float)  # MtM (%) publikasi BPS, tidak dihitung ulang
    ytd: Mapped[float | None] = mapped_column(Float)
    yoy: Mapped[float | None] = mapped_column(Float)
    andil: Mapped[float | None] = mapped_column(Float)

    commodity: Mapped[Commodity] = relationship()
    flags: Mapped[list["DataQualityFlag"]] = relationship(
        back_populates="observation", cascade="all, delete-orphan"
    )


class DataQualityFlag(Base):
    __tablename__ = "data_quality_flags"

    id: Mapped[int] = mapped_column(primary_key=True)
    observation_id: Mapped[int] = mapped_column(ForeignKey("observations.id", ondelete="CASCADE"))
    jenis: Mapped[str] = mapped_column(String(50))
    keterangan: Mapped[str] = mapped_column(Text)
    status_konfirmasi_bps: Mapped[str] = mapped_column(String(20), default="belum")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    observation: Mapped[Observation] = relationship(back_populates="flags")


class AnalysisRun(Base):
    __tablename__ = "analysis_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    tanggal: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    periode_data: Mapped[str] = mapped_column(String(50))
    versi: Mapped[str] = mapped_column(String(50))
    parameter: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(20), default="antre")
    ringkasan: Mapped[dict[str, Any] | None] = mapped_column(JSON)  # metrik K=2..5, dsb.
    pesan_error: Mapped[str | None] = mapped_column(Text)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class ClusterResult(Base):
    __tablename__ = "cluster_results"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("analysis_runs.id", ondelete="CASCADE"))
    commodity_id: Mapped[int] = mapped_column(ForeignKey("commodities.id"))
    k: Mapped[int] = mapped_column(Integer)
    klaster: Mapped[int] = mapped_column(Integer)
    label: Mapped[str] = mapped_column(String(30), server_default="")  # Volatil Tinggi / Stabil
    pengamatan_khusus: Mapped[bool] = mapped_column(Boolean, server_default=false())
    silhouette: Mapped[float | None] = mapped_column(Float)
    fitur: Mapped[dict[str, float]] = mapped_column(JSON)
    pc1: Mapped[float | None] = mapped_column(Float)
    pc2: Mapped[float | None] = mapped_column(Float)


class Forecast(Base):
    __tablename__ = "forecasts"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("analysis_runs.id", ondelete="CASCADE"))
    commodity_id: Mapped[int] = mapped_column(ForeignKey("commodities.id"))
    bulan: Mapped[date] = mapped_column(Date)
    nilai: Mapped[float] = mapped_column(Float)
    ci_low: Mapped[float] = mapped_column(Float)
    ci_high: Mapped[float] = mapped_column(Float)
    orde: Mapped[str] = mapped_column(String(20))


class Evaluation(Base):
    __tablename__ = "evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("analysis_runs.id", ondelete="CASCADE"))
    commodity_id: Mapped[int] = mapped_column(ForeignKey("commodities.id"))
    model: Mapped[str] = mapped_column(String(30))
    iterasi: Mapped[int] = mapped_column(Integer)
    aktual: Mapped[float | None] = mapped_column(Float)
    prediksi: Mapped[float | None] = mapped_column(Float)
    mae: Mapped[float] = mapped_column(Float)
    mape: Mapped[float | None] = mapped_column(Float)


class FieldNote(Base):
    __tablename__ = "field_notes"

    id: Mapped[int] = mapped_column(primary_key=True)
    commodity_id: Mapped[int] = mapped_column(ForeignKey("commodities.id"))
    tanggal: Mapped[date] = mapped_column(Date)
    catatan: Mapped[str] = mapped_column(Text)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
