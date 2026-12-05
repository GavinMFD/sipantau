import re
import tomllib
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.versions import PINNED, library_versions, run_parameters
from app.models import AnalysisRun

PYPROJECT = Path(__file__).resolve().parents[1] / "pyproject.toml"


def test_versi_terpasang_sama_dengan_pin_di_pyproject() -> None:
    deps = tomllib.loads(PYPROJECT.read_text(encoding="utf-8"))["project"]["dependencies"]
    pins = dict(m.groups() for d in deps if (m := re.fullmatch(r"([\w-]+)==(.+)", d)))
    assert set(pins) == set(PINNED)
    assert pins == library_versions()


def test_versi_tersimpan_di_analysis_run(db: Session) -> None:
    run = AnalysisRun(periode_data="2023-01..2026-07", versi="0.1",
                      parameter=run_parameters(kmeans={"n_init": 100, "random_state": 42}))
    db.add(run)
    db.commit()
    db.refresh(run)
    assert run.parameter["versi_pustaka"] == library_versions()
    assert run.parameter["kmeans"]["n_init"] == 100

