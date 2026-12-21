"""The checks the recipe pages get: a title, working links, kept permalinks, a size budget.

Every page here is hand-written HTML, so the checks are the only thing
standing between a rename and an orphaned page. They are local only: a
link to another site is counted, never fetched.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUDGET = ROOT / "tools" / "size_budget.json"
VENDORED = "tangle"

LINK_RE = re.compile(r'(?:href|src)="([^"]+)"')
TITLE_RE = re.compile(r"<title>(.*?)</title>", re.S)
H1_RE = re.compile(r"<h1[ >]")
HEADING_RE = re.compile(r'<h2 id="([^"]+)"')
PERMALINK_RE = re.compile(
    r'<button[^>]*class="permalink"[^>]*data-section="([^"]+)"', re.S
)
SVG_RE = re.compile(r"<svg\b.*?</svg>", re.S)
SVG_OPEN_RE = re.compile(r"<svg\b[^>]*>", re.S)
TEXT_BLOCK_RE = re.compile(r"<text\b[^>]*>(.*?)</text>", re.S)
BOUND_TEXT_RE = re.compile(r"<(\w+)\b[^>]*\bdata-var=\"[^\"]*\"[^>]*>.*?</\1>", re.S)
CLASS_ATTR_RE = re.compile(r'class="([^"]*)"')
READS_ATTR_RE = re.compile(r'data-reads="([^"]*)"')
DIGIT_RE = re.compile(r"\d")
ENTITY_RE = re.compile(r"&(?:#\d+|\w+);")
TAG_RE = re.compile(r"<[^>]*>")


def pages(root: Path) -> list[Path]:
    """Every page we own, in a stable order. The vendored Tangle copy is not ours."""
    return sorted(
        page
        for page in root.rglob("*.html")
        if VENDORED not in page.relative_to(root).parts
    )


def read(page: Path) -> str:
    return page.read_text(encoding="utf-8")


def links(text: str) -> list[str]:
    return LINK_RE.findall(text)


def is_local(link: str) -> bool:
    return not (link.startswith(("http://", "https://", "mailto:", "data:", "#", "//")))


def target_of(page: Path, link: str) -> Path:
    """Where a local link points, query string and fragment stripped."""
    path = link.split("#", 1)[0].split("?", 1)[0]
    return (page.parent / path).resolve()


def check_title(page: Path, text: str) -> list[str]:
    problems = []
    match = TITLE_RE.search(text)
    if not match or not match.group(1).strip():
        problems.append("no <title>")
    if len(H1_RE.findall(text)) != 1:
        problems.append("expected exactly one <h1>")
    return [f"{page}: {problem}" for problem in problems]


def check_links(page: Path, text: str) -> list[str]:
    problems = []
    for link in links(text):
        if not is_local(link):
            continue
        target = target_of(page, link)
        if target.is_dir():
            if not (target / "index.html").is_file():
                problems.append(f"{page}: {link} is a directory with no index.html")
        elif not target.exists():
            problems.append(f"{page}: {link} does not exist")
    return problems


def check_permalinks(page: Path, text: str) -> list[str]:
    """Every section heading carries its copy-permalink button, and no button points nowhere."""
    problems = []
    headings = HEADING_RE.findall(text)
    buttons = PERMALINK_RE.findall(text)
    for heading in headings:
        if heading not in buttons:
            problems.append(f"{page}: section {heading!r} has no permalink button")
    for button in buttons:
        if button not in headings:
            problems.append(f"{page}: permalink {button!r} points at no section")
    return problems


def check_drawings(page: Path, text: str) -> list[str]:
    """Every drawing says which variables it reads, and prints no number of its own.

    A drawing that carries a number the page did not compute is a picture that
    can drift from the sentence beside it, so a digit inside a drawing has to
    live in an element bound to a variable.
    """
    problems = []
    for drawing in SVG_RE.findall(text):
        opening = SVG_OPEN_RE.match(drawing)
        assert opening is not None
        tag = opening.group(0)
        if 'aria-hidden="true"' in tag:
            # A decorative mark, such as a legend swatch, makes no claim of its own:
            # it shows the same shape and colour the drawing uses and carries no number.
            continue
        classes = CLASS_ATTR_RE.search(tag)
        if not classes or "drawing" not in classes.group(1).split():
            problems.append(f'{page}: <svg> is not marked class="drawing"')
        reads = READS_ATTR_RE.search(tag)
        if not reads or not reads.group(1).strip():
            problems.append(
                f"{page}: <svg> does not say which variables it reads (data-reads)"
            )
        for block in TEXT_BLOCK_RE.findall(drawing):
            unbound = ENTITY_RE.sub("", BOUND_TEXT_RE.sub("", block))
            if DIGIT_RE.search(unbound):
                shown = TAG_RE.sub("", unbound).strip()
                problems.append(
                    f"{page}: a drawing prints a number the page does not compute: "
                    f"{shown!r}"
                )
    return problems


def budget_key(page: Path, root: Path) -> str:
    return page.resolve().relative_to(root.resolve()).as_posix()


def check_size(
    page: Path, text: str, budget: dict[str, int], root: Path = ROOT
) -> list[str]:
    key = budget_key(page, root)
    if key not in budget:
        return [f"{page}: no size budget; add it to tools/size_budget.json"]
    limit = budget[key]
    size = len(text.encode("utf-8"))
    if size > limit:
        return [f"{page}: {size} bytes is over its {limit} byte budget"]
    return []


def load_budget(path: Path = BUDGET) -> dict[str, int]:
    return json.loads(path.read_text(encoding="utf-8"))


def main() -> int:
    root = ROOT
    budget = load_budget()
    problems: list[str] = []
    found = pages(root)
    if not found:
        print("FAIL: no pages found")
        return 1
    for page in found:
        text = read(page)
        problems += check_title(page, text)
        problems += check_links(page, text)
        problems += check_permalinks(page, text)
        problems += check_drawings(page, text)
        problems += check_size(page, text, budget, root)
    for problem in problems:
        print(f"FAIL: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(
        f"PASS: {len(found)} pages have a title, working links, kept permalinks, "
        f"honest drawings and fit their budget"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
