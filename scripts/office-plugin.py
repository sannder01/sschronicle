"""Packs integrations/chronicle-office into public/office/chronicle-office.zip (python scripts/office-plugin.py).

Files are stored without compression and with a fixed date, so the same source gives the same file.
"""
import pathlib
import zipfile

root = pathlib.Path(__file__).parent.parent
source = root / "integrations/chronicle-office"
with zipfile.ZipFile(root / "public/office/chronicle-office.zip", "w", zipfile.ZIP_STORED) as archive:
    for file in sorted(path for path in source.rglob("*") if path.is_file()):
        name = file.relative_to(source).as_posix()
        archive.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), file.read_bytes())
