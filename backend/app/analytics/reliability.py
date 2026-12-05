"""Lencana 'Keandalan rendah' untuk proyeksi. Satu-satunya sumber aturan (UI & ekspor memakai ini).

Rendah bila: (a) interval 95% pada bulan mana pun mencakup nol, atau (b) MAE model ARIMA
>= MAE prediksi nol, atau >= MAE prediksi rata-rata latih. Bila MAE tidak tersedia, status
dianggap rendah (tidak ada bukti keandalan).
"""

from collections.abc import Sequence
from dataclasses import dataclass, field

STANDARD_NOTE = ("Proyeksi hanya indikasi arah, bukan angka pasti untuk menetapkan target "
                 "atau pemicu intervensi.")


@dataclass
class Reliability:
    rendah: bool
    alasan: list[str] = field(default_factory=list)


def assess(ci_low: Sequence[float], ci_high: Sequence[float], mae_model: float | None,
           mae_nol: float | None, mae_rata_rata: float | None) -> Reliability:
    alasan: list[str] = []
    if any(lo <= 0 <= hi for lo, hi in zip(ci_low, ci_high, strict=True)):
        alasan.append("Interval kepercayaan 95% mencakup nol.")
    if mae_model is None or mae_nol is None or mae_rata_rata is None:
        alasan.append("Evaluasi MAE tidak tersedia.")
    else:
        if mae_model >= mae_nol:
            alasan.append(f"MAE model ({mae_model:.2f}) tidak lebih baik dari prediksi nol "
                          f"({mae_nol:.2f}).")
        if mae_model >= mae_rata_rata:
            alasan.append(f"MAE model ({mae_model:.2f}) tidak lebih baik dari prediksi rata-rata "
                          f"({mae_rata_rata:.2f}).")
    return Reliability(bool(alasan), alasan)
