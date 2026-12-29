"""Generate sample .xlsx fixtures under fixtures/xlsx/."""

from __future__ import annotations

from pathlib import Path
from openpyxl import Workbook

HEADERS = [
    "Scheme No",
    "Scheme Type",
    "Contractor Code",
    "Contractor Name",
    "Title",
    "Location",
    "UDS Status",
]


def _write_xlsx(path: Path, rows: list[list[object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    wb = Workbook()
    ws = wb.active
    ws.title = "Schemes"
    ws.append(HEADERS)
    for row in rows:
        ws.append(row)
    wb.save(path)


def generate_all_fixtures(fixtures_dir: Path) -> None:
    _write_xlsx(
        fixtures_dir / "valid.xlsx",
        [
            ["'040", "801", "C-ALPHA", "Alpha Power Contracting Co.", "Al Olaya Feeder Ext", "Riyadh North", "ACTIVE"],
            ["40", "801", "C-ALPHA", "Alpha Power Contracting Co.", "Al Murabba Feeder", "Riyadh Central", "ACTIVE"],
            ["1001", "802", "C-BETA", "Beta Grid Services Ltd.", "New RMU Sub-12", "Riyadh East", "ACTIVE"],
            ["2001", "440", "C-ALPHA", "Alpha Power Contracting Co.", "Service Conn 2001", "Riyadh South", "ACTIVE"],
        ],
    )
    _write_xlsx(
        fixtures_dir / "dupes.xlsx",
        [
            ["'040", "801", "C-ALPHA", "Alpha Power Contracting Co.", "Al Olaya Feeder Ext", "Riyadh North", "ACTIVE"],
            [" 040 ", "'801", "C-BETA", "Beta Grid Services Ltd.", "Duplicate Key Row", "Riyadh North", "ACTIVE"],
            ["3001", "999", "C-ALPHA", "Alpha Power Contracting Co.", "Bad Type Row", "Riyadh West", "ACTIVE"],
        ],
    )
    _write_xlsx(
        fixtures_dir / "reassign.xlsx",
        [
            ["'040", "801", "C-BETA", "Beta Grid Services Ltd.", "Al Olaya Feeder Ext", "Riyadh North", "ACTIVE"],
        ],
    )
    _write_xlsx(
        fixtures_dir / "closed_cancelled.xlsx",
        [
            ["'040", "801", "C-BETA", "Beta Grid Services Ltd.", "Al Olaya Feeder Ext", "Riyadh North", "ACTIVE"],
            ["1001", "802", "C-BETA", "Beta Grid Services Ltd.", "New RMU Sub-12", "Riyadh East", "CANCELLED"],
        ],
    )


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[3]
    generate_all_fixtures(root / "fixtures" / "xlsx")
    print("Generated 4 .xlsx fixtures in fixtures/xlsx/")
