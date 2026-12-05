"""Versi pustaka analitik yang dicatat pada setiap analysis_run (reproduktibilitas)."""

from importlib.metadata import version
from typing import Any

PINNED = ("statsmodels", "scikit-learn", "pandas", "numpy", "scipy")


def library_versions() -> dict[str, str]:
    return {name: version(name) for name in PINNED}


def run_parameters(**extra: Any) -> dict[str, Any]:
    """Isi kolom analysis_runs.parameter: versi pustaka + parameter metode."""
    return {"versi_pustaka": library_versions(), **extra}

