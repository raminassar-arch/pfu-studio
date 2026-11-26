#!/usr/bin/env python3
"""Bundle the Windows application and its complete source using only stdlib.

Run after build-windows.sh or build-windows.ps1. The generated payload is also
the standalone ZIP distribution. Build-installer.sh embeds the same payload.
No projects, user data, compiler, browser, or QA output are included.
"""

from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import zipfile


ROOT = Path(__file__).resolve().parents[1]
RELEASE_TIMESTAMP = (2026, 11, 25, 0, 0, 0)


def source_files() -> list[Path]:
    files = set(ROOT.glob("*.go"))
    files.update(ROOT.glob("build-*.sh"))
    files.update(ROOT.glob("build-*.ps1"))
    files.update((ROOT / "go.mod", ROOT / "README_PL.md", ROOT / "Instrukcja.txt"))
    for folder in ("web", "licenses"):
        files.update(p for p in (ROOT / folder).rglob("*") if p.is_file())
    for pattern in ("*.go", "go.mod"):
        files.update((ROOT / "installer").glob(pattern))
    for pattern in ("*.py", "*.cjs", "*.js"):
        files.update((ROOT / "tools").glob(pattern))
    for path in files:
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Expected a regular source file: {path}")
    return sorted(files)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binary", type=Path, help="Built Windows x64 executable")
    args = parser.parse_args()
    binary = args.binary or ROOT / "dist" / "PFUStudio-windows-amd64.exe"
    if not binary.exists() and args.binary is None:
        binary = ROOT / "dist" / "PFUStudio.exe"
    content = binary.read_bytes()
    if content[:2] != b"MZ":
        raise ValueError("The application binary is not a Windows executable")

    entries: dict[str, bytes] = {
        "PFUStudio.exe": content,
        "Instrukcja.txt": (ROOT / "Instrukcja.txt").read_bytes(),
        "README_PL.md": (ROOT / "README_PL.md").read_bytes(),
        "Licencje_Go.txt": (ROOT / "licenses" / "Go_LICENSE.txt").read_bytes(),
    }
    for path in source_files():
        entries["kod/" + path.relative_to(ROOT).as_posix()] = path.read_bytes()
    required = {
        "kod/main.go", "kod/go.mod", "kod/web/template.json",
        "kod/web/app.js", "kod/web/export.js", "kod/web/vendor/docx.js",
        "kod/web/vendor/docx.LICENSE.txt", "kod/web/fonts/LICENSE.txt",
        "kod/build-windows.ps1", "kod/installer/main.go",
    }
    if missing := required.difference(entries):
        raise ValueError(f"Missing release source files: {sorted(missing)}")
    folded = [name.casefold() for name in entries]
    if len(folded) != len(set(folded)):
        raise ValueError("Case-insensitive filename collision")
    entries["SUMY_SHA256.txt"] = ("\n".join(
        f"{hashlib.sha256(data).hexdigest()}  {name}"
        for name, data in sorted(entries.items())
    ) + "\n").encode("utf-8")

    payload = ROOT / "installer" / "payload.zip"
    with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(entries.items()):
            info = zipfile.ZipInfo(name, RELEASE_TIMESTAMP)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(payload) as archive:
        if bad := archive.testzip():
            raise ValueError(f"Archive verification failed: {bad}")
        for name, data in entries.items():
            if archive.read(name) != data:
                raise ValueError(f"Archive contents mismatch: {name}")
    distribution = ROOT / "dist" / "PFU_Studio_program_i_kod.zip"
    distribution.write_bytes(payload.read_bytes())
    print(f"Created {distribution.name}: {len(entries)} files, {distribution.stat().st_size} bytes")
    print(f"SHA256 {hashlib.sha256(distribution.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
