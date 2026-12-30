#!/usr/bin/env python3
"""Regenerate the repo's documentation indexes in place.

Two marker-delimited tables, owned entirely in-repo (no third-party ADR/index
tool to go stale):
  - README.md            <!-- DOCS-INDEX:START/END -->  -> table of docs/*.md
  - docs/adr/README.md   <!-- ADR-INDEX:START/END -->   -> table of docs/adr/NNNN-*.md

Doc summaries come from the first blockquote ("> ...") under the H1.
ADR status/date come from the MADR YAML front-matter. Run with no args to
rewrite; the pre-commit hook fails the commit if anything changed (re-stage).

Stdlib only; safe under `python3 -I`.
"""

from __future__ import annotations

import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
ADR = DOCS / "adr"


def read(p: pathlib.Path) -> str:
    return p.read_text(encoding="utf-8")


def front_matter(text: str) -> dict[str, str]:
    """Parse a leading `---` YAML-ish front-matter block into a flat dict."""
    if not text.startswith("---"):
        return {}
    end = text.find("\n---", 3)
    if end == -1:
        return {}
    fm: dict[str, str] = {}
    for line in text[3:end].splitlines():
        line = line.strip()
        if not line or line.startswith("#") or ":" not in line:
            continue
        key, _, val = line.partition(":")
        fm[key.strip()] = val.strip().strip('"').strip("'")
    return fm


def h1(text: str) -> str:
    for line in text.splitlines():
        if line.startswith("# "):
            return line[2:].strip()
    return ""


def tagline(text: str) -> str:
    """One-line summary for a doc: the first blockquote under the H1 if present,
    otherwise the first non-empty paragraph line — so existing docs need no edits."""
    seen_h1 = False
    fallback = ""
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("# "):
            seen_h1 = True
            continue
        if not seen_h1 or not s:
            continue
        if s.startswith(">"):
            return s.lstrip("> ").strip()
        if s.startswith("#"):  # skip sub-headings when falling back to a paragraph
            continue
        if not fallback:
            fallback = s
    return fallback


def replace_block(text: str, tag: str, body: str) -> str:
    start, end = f"<!-- {tag}:START -->", f"<!-- {tag}:END -->"
    pat = re.compile(re.escape(start) + r".*?" + re.escape(end), re.DOTALL)
    repl = f"{start}\n{body}\n{end}"
    if not pat.search(text):
        raise SystemExit(f"marker {start}/{end} not found")
    return pat.sub(lambda _m: repl, text)


def build_docs_table() -> str:
    rows = ["| Doc | Summary |", "|-----|---------|"]
    for p in sorted(DOCS.glob("*.md")):
        if p.name == "README.md":
            continue
        summary = tagline(read(p)).replace("|", "\\|")
        if len(summary) > 160:
            summary = summary[:157].rstrip() + "…"
        rows.append(f"| [{p.name}](docs/{p.name}) | {summary} |")
    return "\n".join(rows)


_ADR_HEAD = ["| # | Decision | Status | Date |", "|---|----------|--------|------|"]


def _adr_row(p: pathlib.Path) -> tuple[str, str]:
    """Return (status, markdown row) for an ADR file."""
    t = read(p)
    fm = front_matter(t)
    num, title = p.name[:4], re.sub(r"^\d+\.\s*", "", h1(t))
    status, date = fm.get("status", "?"), fm.get("date", "?")
    return status, f"| {num} | [{title}](adr/{p.name}) | {status} | {date} |"


def build_adr_table() -> str:
    """Active ADRs up top; superseded/deprecated/rejected collapsed below."""
    live, hist = [], []
    for p in sorted(ADR.glob("[0-9]" * 4 + "-*.md")):
        status, row = _adr_row(p)
        s = status.lower()
        (live if s.startswith(("accepted", "proposed")) else hist).append(row)
    parts = list(_ADR_HEAD) + (live or ["| | _none_ | | |"])
    if hist:
        parts += [
            "",
            "<details><summary>Superseded &amp; historical</summary>",
            "",
            *_ADR_HEAD,
            *hist,
            "",
            "</details>",
        ]
    return "\n".join(parts)


def main(argv: list[str]) -> int:
    check = "--check" in argv
    readme = ROOT / "README.md"
    adr_readme = ADR / "README.md"
    targets = {
        readme: replace_block(read(readme), "DOCS-INDEX", build_docs_table()),
        adr_readme: replace_block(read(adr_readme), "ADR-INDEX", build_adr_table()),
    }
    stale = [p for p, new in targets.items() if new != read(p)]
    rel = lambda p: str(p.relative_to(ROOT))  # noqa: E731
    if check:
        if stale:
            print("stale index — run `python3 scripts/docs_index.py`:", ", ".join(map(rel, stale)))
            return 1
        print("doc indexes up to date")
        return 0
    for p in stale:
        p.write_text(targets[p], encoding="utf-8")
    print("regenerated:", ", ".join(map(rel, stale)) if stale else "nothing (up to date)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
