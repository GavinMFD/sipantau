"""Aplikasi FastAPI SIPANTAU-Palu dengan penanganan galat terpusat."""

import logging

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from app.api import analysis, auth, data, export, notes, public
from app.core.config import get_settings

logger = logging.getLogger("sipantau")

app = FastAPI(
    title="SIPANTAU-Palu API",
    description="Sistem Informasi Pemantauan Kerentanan dan Proyeksi Harga Pangan Kota Palu",
    version="0.1.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    items = [f"{'.'.join(map(str, e.get('loc', ())))}: {e.get('msg', '')}" for e in exc.errors()]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={"detail": "Data permintaan tidak valid.", "kesalahan": items},
    )


@app.exception_handler(IntegrityError)
async def integrity_error_handler(_: Request, __: IntegrityError) -> JSONResponse:
    return JSONResponse(
        status_code=status.HTTP_409_CONFLICT,
        content={"detail": "Data bentrok dengan catatan yang sudah ada."},
    )


@app.exception_handler(Exception)
async def unexpected_error_handler(req: Request, exc: Exception) -> JSONResponse:
    logger.exception("Kesalahan tak terduga pada %s %s", req.method, req.url.path, exc_info=exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "Terjadi kesalahan internal pada server."},
    )


app.include_router(auth.router, prefix="/api")
app.include_router(data.router, prefix="/api")
app.include_router(analysis.router, prefix="/api")
app.include_router(export.router, prefix="/api")
app.include_router(notes.router, prefix="/api")
app.include_router(public.router, prefix="/api")


@app.get("/api/health", tags=["sistem"])
def health() -> dict[str, str]:
    return {"status": "ok"}
