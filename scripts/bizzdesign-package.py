"""Bundle an Enterprise Studio export for Atlas without matching objects by name."""

import argparse
import csv
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


def package(source: Path, output: Path):
    manifest = {
        "format": "limosa-atlas-migration",
        "version": 1,
        "model": "model.xml",
        "metadata": {},
        "references": [],
    }
    with (source / "objects.tsv").open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream, delimiter="\t", strict=True)
        if rows.fieldnames != ["kind", "id", "type", "name"]:
            raise ValueError("Expected the objects.tsv header from enterprise-studio.script")
        for row in rows:
            key = row.pop("id")
            if not key or key in manifest["metadata"] or None in row or None in row.values():
                raise ValueError("Missing or duplicate identifier or invalid metadata row")
            manifest["metadata"][key] = row
    files = {"model.xml": source / "model.xml"}
    folder = source / "references"
    if folder.is_dir():
        for path in sorted(folder.iterdir()):
            if path.suffix.lower() not in {".svg", ".png", ".bpmn"} or path.is_symlink():
                raise ValueError(f"Unexpected reference file {path.name}")
            key = "references/" + path.name
            files[key] = path
            manifest["references"].append({
                "id": key, "name": path.name, "path": key,
                "elementIds": [], "viewIds": [],
            })
    content = json.dumps(manifest, ensure_ascii=False, indent=2).encode()
    if len(files) >= 500 or len(content) + sum(p.stat().st_size for p in files.values()) > 20 * 1024**2:
        raise ValueError("Package exceeds the Atlas extraction limits")
    with ZipFile(output, "x", ZIP_DEFLATED) as archive:
        archive.writestr("manifest.json", content)
        for key, path in files.items():
            archive.write(path, key)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    package(args.folder, args.output)
