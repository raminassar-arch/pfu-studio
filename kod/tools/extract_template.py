#!/usr/bin/env python3
"""Extract the PFU document into the editor's JSON template.

Uses only Python's standard library. Paragraphs, note styles, inline emphasis,
Word content-control identifiers, and tables are retained. The original table
of contents, page breaks, headers, and footers are deliberately omitted.

Run from any directory:
    python tools/extract_template.py --source /path/to/template.docx

The input is never modified. By default the output is web/template.json beside
this script's project directory. Validation fails if any field is lost, any
field identifier is repeated, or an expected PFU section is absent.
"""

from __future__ import annotations

import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path
import re
from typing import Any
from xml.etree import ElementTree as ET
from zipfile import ZipFile


W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
NS = {"w": W[1:-1]}
PROJECT_ROOT = Path(__file__).resolve().parents[1]
EXPECTED_SECTIONS = (
    ["cover"]
    + [f"A{n}" for n in range(1, 16)]
    + [f"B{n}" for n in range(1, 4)]
    + ["C1", "C2"]
    + [f"D{n}" for n in range(1, 9)]
    + ["E1", "E2", "E3"]
)
GROUPS = {
    "A": "opis",
    "B": "informacje",
    "C": "moduly",
    "D": "karty",
    "E": "pomoc",
}
FIELD_MAP = {
    "projectName": "PFU_0001",
    "location": "PFU_0002",
    "client": "PFU_0004",
    "identifier": "PFU_0008",
    "date": "PFU_0009",
}
POLISH_MONTHS = {
    "stycznia": 1, "lutego": 2, "marca": 3, "kwietnia": 4,
    "maja": 5, "czerwca": 6, "lipca": 7, "sierpnia": 8,
    "września": 9, "października": 10, "listopada": 11, "grudnia": 12,
}


def attr(element: ET.Element | None, key: str, default: str = "") -> str:
    return element.get(W + key, default) if element is not None else default


def visible_text(element: ET.Element) -> str:
    return "".join(node.text or "" for node in element.iter(W + "t"))


def on_off(element: ET.Element | None) -> bool | None:
    if element is None:
        return None
    return attr(element, "val", "true").lower() not in {"0", "false", "off"}


class Extractor:
    def __init__(self, document: ET.Element, styles: ET.Element):
        self.document = document
        self.styles = {
            attr(element, "styleId"): element
            for element in styles.findall("w:style", NS)
        }
        self.field_ids: list[str] = []
        self.style_cache: dict[str, dict[str, bool]] = {}

    @staticmethod
    def properties(rpr: ET.Element | None) -> dict[str, bool]:
        if rpr is None:
            return {}
        result: dict[str, bool] = {}
        for xml_name, key in (("b", "bold"), ("i", "italic")):
            value = on_off(rpr.find("w:" + xml_name, NS))
            if value is not None:
                result[key] = value
        return result

    def style_properties(self, style_id: str, trail: tuple[str, ...] = ()) -> dict[str, bool]:
        if not style_id:
            return {}
        if style_id in self.style_cache:
            return dict(self.style_cache[style_id])
        if style_id in trail:
            raise ValueError(f"Circular Word style inheritance: {trail!r}")
        style = self.styles.get(style_id)
        if style is None:
            return {}
        based_on = attr(style.find("w:basedOn", NS), "val")
        props = self.style_properties(based_on, trail + (style_id,))
        props.update(self.properties(style.find("w:rPr", NS)))
        self.style_cache[style_id] = dict(props)
        return props

    @staticmethod
    def append_run(result: list[dict[str, Any]], run: dict[str, Any]) -> None:
        """Combine adjacent text with the same emphasis, preserving spaces."""
        if "text" in run and not run["text"]:
            return
        if result and "text" in run and "text" in result[-1]:
            old_style = {key: value for key, value in result[-1].items() if key != "text"}
            new_style = {key: value for key, value in run.items() if key != "text"}
            if old_style == new_style:
                result[-1]["text"] += run["text"]
                return
        result.append(run)

    def inline_runs(self, element: ET.Element, inherited: dict[str, bool]) -> list[dict[str, Any]]:
        result: list[dict[str, Any]] = []
        for child in element:
            if child.tag == W + "sdt":
                field_id = attr(child.find("w:sdtPr/w:tag", NS), "val")
                content = child.find("w:sdtContent", NS)
                if not field_id or content is None:
                    raise ValueError("Content control has no w:tag identifier or content")
                hint = visible_text(content).strip()
                if hint.startswith("[") and hint.endswith("]"):
                    hint = hint[1:-1].strip()
                self.field_ids.append(field_id)
                self.append_run(result, {"field": field_id, "hint": hint})
            elif child.tag == W + "r":
                properties = dict(inherited)
                rpr = child.find("w:rPr", NS)
                if rpr is not None:
                    character_style = attr(rpr.find("w:rStyle", NS), "val")
                    properties.update(self.style_properties(character_style))
                    properties.update(self.properties(rpr))
                pieces: list[str] = []
                for item in child:
                    if item.tag == W + "t":
                        pieces.append(item.text or "")
                    elif item.tag == W + "tab":
                        pieces.append("\t")
                    elif item.tag == W + "br" and attr(item, "type") != "page":
                        pieces.append("\n")
                    elif item.tag == W + "cr":
                        pieces.append("\n")
                run: dict[str, Any] = {"text": "".join(pieces)}
                run.update({key: True for key, value in properties.items() if value})
                self.append_run(result, run)
            elif child.tag in {W + "hyperlink", W + "smartTag", W + "ins"}:
                for run in self.inline_runs(child, inherited):
                    self.append_run(result, run)
        return result

    def paragraph_runs(self, paragraph: ET.Element) -> list[dict[str, Any]]:
        style_id = attr(paragraph.find("w:pPr/w:pStyle", NS), "val", "Normal")
        return self.inline_runs(paragraph, self.style_properties(style_id))

    def paragraph(self, paragraph: ET.Element) -> dict[str, Any] | None:
        style_id = attr(paragraph.find("w:pPr/w:pStyle", NS), "val", "Normal")
        if style_id in {"Heading2", "Heading3"}:
            return {"type": "heading", "text": visible_text(paragraph).strip(), "level": 2}
        runs = self.paragraph_runs(paragraph)
        if not runs or all("text" in run and not run["text"].strip() for run in runs):
            return None
        return {"type": "note" if style_id == "Instrukcja" else "paragraph", "runs": runs}

    def cell(self, cell: ET.Element) -> dict[str, Any]:
        if cell.find("w:tbl", NS) is not None:
            raise ValueError("Nested table cannot be represented by the template schema")
        if attr(cell.find("w:tcPr/w:gridSpan", NS), "val", "1") != "1":
            raise ValueError("Merged table cell cannot be represented by the template schema")
        if cell.find("w:tcPr/w:vMerge", NS) is not None:
            raise ValueError("Vertically merged table cell cannot be represented by the schema")
        runs: list[dict[str, Any]] = []
        for paragraph in cell.findall("w:p", NS):
            new_runs = self.paragraph_runs(paragraph)
            if new_runs and runs:
                self.append_run(runs, {"text": "\n"})
            for run in new_runs:
                self.append_run(runs, run)
        return {"runs": runs}

    def table(self, table: ET.Element) -> dict[str, Any]:
        rows = table.findall("w:tr", NS)
        if not rows:
            raise ValueError("Empty Word table")
        parsed = [[self.cell(cell) for cell in row.findall("w:tc", NS)] for row in rows]
        if len({len(row) for row in parsed}) != 1:
            raise ValueError("Table rows have inconsistent column counts")
        return {"type": "table", "headers": parsed[0], "rows": parsed[1:]}

    def sections(self) -> list[dict[str, Any]]:
        body = self.document.find("w:body", NS)
        if body is None:
            raise ValueError("DOCX has no document body")
        result = [{
            "id": "cover", "title": "Strona tytułowa", "group": "meta",
            "required": True, "blocks": [],
        }]
        current = result[0]
        in_contents = False
        for element in body:
            if element.tag == W + "p":
                text = visible_text(element).strip()
                style_id = attr(element.find("w:pPr/w:pStyle", NS), "val")
                if style_id == "Heading1":
                    if text == "Spis zawartości":
                        in_contents = True
                        continue
                    match = re.fullmatch(r"([ABCDE]\d{1,2})\s+(.+)", text)
                    if not match:
                        raise ValueError(f"Unrecognized section heading: {text!r}")
                    section_id, title = match.groups()
                    in_contents = False
                    current = {
                        "id": section_id, "title": title,
                        "group": GROUPS[section_id[0]],
                        "required": section_id[0] in {"A", "B"},
                        "blocks": [],
                    }
                    result.append(current)
                    continue
                if not in_contents:
                    if current["id"] == "cover" and (
                        style_id in {"Title", "Subtitle"}
                        or text.startswith("Standard do przygotowania zamówienia")
                    ):
                        # Exporters provide their own project cover; retain all
                        # actual identification fields and the CPV table below.
                        continue
                    block = self.paragraph(element)
                    if block is not None:
                        current["blocks"].append(block)
            elif element.tag == W + "tbl" and not in_contents:
                current["blocks"].append(self.table(element))
        return result


def source_records(sections: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Collect the actual source URLs and descriptions retained in section E3."""
    source_section = next(section for section in sections if section["id"] == "E3")
    context = "Źródło standardu PFU"
    records: list[dict[str, str]] = []
    seen: set[str] = set()
    for block in source_section["blocks"]:
        if block["type"] not in {"paragraph", "note"}:
            continue
        text = "".join(run.get("text", run.get("hint", "")) for run in block["runs"])
        if re.match(r"\[\d+\]\s", text):
            context = re.sub(r"^\[\d+\]\s*", "", text)
        for match in re.finditer(r"https?://[^\s<>]+", text):
            url = match.group().rstrip(".,;)")
            if url in seen:
                continue
            label = text[:match.start()].strip().rstrip(":")
            title = f"{context} — {label}" if label else context
            records.append({"title": title, "url": url})
            seen.add(url)
    if len([record for record in records if record["url"].startswith("https://eli.gov.pl/")]) < 2:
        raise ValueError("Expected official ELI source URLs in E3")
    return records


def document_date(document: ET.Element) -> str:
    text = visible_text(document)
    for match in re.finditer(r"\b(\d{1,2})\s+(\w+)\s+(20\d{2})\s*r\.", text):
        day, month, year = match.groups()
        if month in POLISH_MONTHS:
            return date(int(year), POLISH_MONTHS[month], int(day)).isoformat()
    raise ValueError("Cannot find the template's date; use --updated-at YYYY-MM-DD")


def collect_fields(value: Any) -> list[str]:
    if isinstance(value, dict):
        if "field" in value:
            return [value["field"]]
        return [field for child in value.values() for field in collect_fields(child)]
    if isinstance(value, list):
        return [field for child in value for field in collect_fields(child)]
    return []


def apply_application_metadata(sections: list[dict[str, Any]]) -> None:
    """Keep the app's separate identifier/version and synchronized date model."""
    overrides = {
        FIELD_MAP["identifier"]: ("Identyfikator dokumentu", "kod inwestycji i numer dokumentu"),
        FIELD_MAP["date"]: ("Data opracowania", "data opracowania PFU"),
    }
    cover = next(section for section in sections if section["id"] == "cover")
    for block in cover["blocks"]:
        if block["type"] != "table":
            continue
        for row in block["rows"]:
            for cell in row:
                for run in cell["runs"]:
                    if run.get("field") in overrides:
                        label, hint = overrides[run["field"]]
                        row[0]["runs"] = [{"text": label}]
                        run["hint"] = hint


def build(source: Path, updated_at: str | None = None) -> tuple[dict[str, Any], dict[str, Any]]:
    with ZipFile(source) as archive:
        document = ET.fromstring(archive.read("word/document.xml"))
        styles = ET.fromstring(archive.read("word/styles.xml"))
    extractor = Extractor(document, styles)
    sections = extractor.sections()
    section_ids = [section["id"] for section in sections]
    if section_ids != EXPECTED_SECTIONS:
        raise ValueError(f"Unexpected section sequence: {section_ids!r}")
    source_ids = [attr(control.find("w:sdtPr/w:tag", NS), "val")
                  for control in document.iter(W + "sdt")]
    json_ids = collect_fields(sections)
    if not all(source_ids):
        raise ValueError("At least one source content control is missing its w:tag")
    if source_ids != json_ids:
        raise ValueError("Field IDs/order differ between DOCX and JSON; extraction lost content")
    duplicates = [field for field, count in Counter(json_ids).items() if count > 1]
    if duplicates:
        raise ValueError(f"Duplicate field identifiers: {duplicates!r}")
    if not all(re.fullmatch(r"PFU_\d{4}", field) for field in json_ids):
        raise ValueError("A field identifier does not match the expected PFU_0001 format")
    apply_application_metadata(sections)
    effective_date = updated_at or document_date(document)
    date.fromisoformat(effective_date)
    template = {
        "id": "pfu-pl-1", "version": "1.0",
        "name": "Uniwersalny program funkcjonalno-użytkowy",
        "updatedAt": effective_date,
        "fieldMap": dict(FIELD_MAP),
        "sources": source_records(sections),
        "sections": sections,
    }
    summary = {
        "sections": len(sections), "fields": len(json_ids),
        "blocks": sum(len(section["blocks"]) for section in sections),
        "tables": sum(block["type"] == "table" for section in sections for block in section["blocks"]),
        "requiredSections": sum(section["required"] for section in sections),
        "fieldsBySection": {section["id"]: len(collect_fields(section)) for section in sections},
        "coverFields": {
            "name": "PFU_0001", "location": "PFU_0002",
            "property": "PFU_0003", "contractingAuthority": "PFU_0004",
            "operator": "PFU_0005", "author": "PFU_0006",
            "preparingOrganization": "PFU_0007", "identifier": "PFU_0008",
            "documentDate": "PFU_0009",
        },
    }
    return template, summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path,
                        default=PROJECT_ROOT.parent / "output" / "PFU_szablon_uniwersalny.docx")
    parser.add_argument("--output", type=Path, default=PROJECT_ROOT / "web" / "template.json")
    parser.add_argument("--updated-at", help="Override template date in YYYY-MM-DD format")
    args = parser.parse_args()
    template, summary = build(args.source.resolve(), args.updated_at)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(template, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    summary["output"] = str(args.output.resolve())
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
