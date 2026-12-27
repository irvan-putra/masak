"""The checks the recipe pages get: a title, working links, kept permalinks, honest drawings.

Every page here is hand-written HTML, so the checks are the only thing
standing between a rename and an orphaned page. They are local only: a
link to another site is counted, never fetched.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from assets import restamp

ROOT = Path(__file__).resolve().parents[1]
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
STEP_ITEM_RE = re.compile(r'<li class="pan-step">')
PLATE_RE = re.compile(r'class="plate-rim"')
BOWL_RE = re.compile(r'class="bowl-rim"')
POT_WALL_RE = re.compile(r'class="pot-body"')
RIM_D_RE = re.compile(r'class="pan-rim" d="M([\d.]+) [\d.]+ H([\d.]+)"')
RING_R_RE = re.compile(r'class="pan-rim-ring" cx="[\d.]+" cy="[\d.]+" r="([\d.]+)"')
SECOND_PAN_RE = re.compile(
    r'class="second-pan" data-wok-cm="([\d.]+)" data-second-pan-cm="([\d.]+)"'
)
PAN_WALL_RE = re.compile(r'class="pan-wall"')
MOTION_RE = re.compile(
    r'class="(toss-wok|toss-food|toss-top|mix-food|mix-tool|mix-top|mix-spoon|pour-line)"'
)
STYLESHEET_RE = re.compile(r'<link[^>]+href="([^"]+\.css)(?:\?[^"]*)?"')
REDUCED_RE = re.compile(
    r"@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{(.*?)\n\}", re.S
)
DEPLOY_WORKFLOW = Path(".github/workflows/deploy-pages.yml")
STAGE_STEP_RE = re.compile(
    r"- name: Stage the pages\n\s+run: \|\n((?:\s+.*\n)+?)(?=\s+- name:|\Z)"
)
FOR_DERIVED_RE = re.compile(r"for d in \*/; do")
FOR_LIST_RE = re.compile(r"for d in ([^;\n]+); do")
COPY_RE = re.compile(r"cp -R ([^\n]+)")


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


def check_second_vessel(
    page: Path, text: str, drawing: str, second: re.Match[str]
) -> list[str]:
    """A second vessel is drawn to the size the page states for it.

    The page fixes the pan's shape and gives no size for a second pan, so a second
    vessel is either a number the page does not compute or a size the page has to
    say in words. This holds the drawing to the words: the vessel's width against
    the pan's must be the two stated diameters' ratio, and both diameters must
    appear in the page text, not only in the drawing.
    """
    problems = []
    wok_cm, second_cm = float(second.group(1)), float(second.group(2))
    for size in (wok_cm, second_cm):
        stated = f"{size:g} cm"
        if stated not in text:
            problems.append(
                f"{page}: the second vessel is drawn to {stated}, which the page never says"
            )
    widths = [float(right) - float(left) for left, right in RIM_D_RE.findall(drawing)]
    radii = [float(r) for r in RING_R_RE.findall(drawing)]
    scale = second_cm / wok_cm
    if len(widths) > 1:
        drawn, want = widths[-1], widths[0] * scale
    elif len(radii) > 1:
        drawn, want = radii[-1], radii[0] * scale
    else:
        return problems
    if abs(drawn - want) > 1:
        problems.append(
            f"{page}: the second vessel is drawn at {drawn:g} against the pan's "
            f"{drawn / scale:g}, and {second_cm:g} cm against {wok_cm:g} cm is {want:g}"
        )
    return problems


def check_drawings(page: Path, text: str) -> list[str]:
    """Every drawing says which variables it reads, and prints no number of its own.

    A drawing that carries a number the page did not compute is a picture that
    can drift from the sentence beside it, so a digit inside a drawing has to
    live in an element bound to a variable.
    """
    problems = []
    if 'class="pan-steps"' in text and "view-controls" in text:
        # A step list shows both views on every step, so a leftover switch means a page
        # that was half converted.
        problems.append(f"{page}: a step list still has a view switch")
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
        second = SECOND_PAN_RE.search(drawing)
        if second:
            problems += check_second_vessel(page, text, drawing, second)
        for block in TEXT_BLOCK_RE.findall(drawing):
            unbound = ENTITY_RE.sub("", BOUND_TEXT_RE.sub("", block))
            if DIGIT_RE.search(unbound):
                shown = TAG_RE.sub("", unbound).strip()
                problems.append(
                    f"{page}: a drawing prints a number the page does not compute: "
                    f"{shown!r}"
                )
    return problems


def check_plated(page: Path, text: str) -> list[str]:
    """The last step is plated, so it is drawn on a plate and not in an empty pan.

    A step list ends with the dish off the heat. Drawing the empty pan there is a
    picture of nothing: the reader sees the pan they just finished with instead of
    the food, and no number in it can drift, so nothing else catches it.
    """
    if "pan-steps" not in text:
        return []
    items = STEP_ITEM_RE.split(text)[1:]
    if not items:
        return []
    last = items[-1]
    problems = []
    # The dish is served on a plate or in a bowl: whichever the page serves in, both views show it.
    if len(PLATE_RE.findall(last)) < 2 and len(BOWL_RE.findall(last)) < 2:
        problems.append(
            f"{page}: the last step is not drawn in a serving vessel (a plate or a bowl) in both views"
        )
    if PAN_WALL_RE.search(last):
        problems.append(f"{page}: the last step still draws the pan")
    if POT_WALL_RE.search(last):
        problems.append(f"{page}: the last step still draws the pot")
    return problems


def stylesheets(page: Path, text: str) -> list[Path]:
    """The local stylesheets this page loads, in the order it loads them."""
    found = []
    for href in STYLESHEET_RE.findall(text):
        if href.startswith(("http://", "https://", "//")):
            continue
        path = (page.parent / href.split("?", 1)[0]).resolve()
        if path.is_file():
            found.append(path)
    return found


def check_motion(page: Path, text: str) -> list[str]:
    """A step that moves is a loop with a still frame behind it, and only a moving step moves.

    Three ways this goes wrong, all of them silent in a browser: a loop with no
    reduced-motion still, so a reader who asked for less motion gets a pan that
    jumps; a movement class on a step whose verb is not a movement, so waiting
    looks like stirring; and a class the stylesheet does not know, which animates
    nothing and reads as a broken picture.
    """
    if "pan-steps" not in text:
        return []
    items = STEP_ITEM_RE.split(text)[1:]
    if not items:
        return []
    css = "\n".join(
        sheet.read_text(encoding="utf-8") for sheet in stylesheets(page, text)
    )
    reduced = REDUCED_RE.search(css)
    reduced_body = reduced.group(1) if reduced else ""
    problems = []
    for index, item in enumerate(items):
        moving = sorted(set(MOTION_RE.findall(item)))
        first_or_last = index in (0, len(items) - 1)
        if first_or_last and moving:
            problems.append(
                f"{page}: step {index} is not a movement but carries {', '.join(moving)}"
            )
        for name in moving:
            if name not in css:
                problems.append(
                    f"{page}: step {index} uses .{name}, which the stylesheet does not style"
                )
            if name not in reduced_body:
                problems.append(
                    f"{page}: .{name} has no still frame under prefers-reduced-motion"
                )
    return problems


def check_assets(page: Path, text: str) -> list[str]:
    """Every asset URL asks for the version the asset's bytes carry.

    A hand-kept version goes stale the moment the file changes, and the page then
    renders with whatever the browser cached. See tools/assets.py.
    """
    _, problems = restamp(page, text)
    return problems


STAGE_IGNORE = (
    ".git",
    "node_modules",
    "public",
    "__pycache__",
    ".venv",
    ".pytest_cache",
)


def stage(block: str, root: Path) -> tuple[set[str], bool, str]:
    """Run the deploy workflow's own stage command in a scratch copy of the tree.

    Running it, rather than reading it, is the point: a loop that derives its own
    directories can still be wrong - one that matches the directory it is filling
    copies it into itself - and only the command knows what it does. Returns the
    top-level directories that hold a page in the staged site, whether the root page landed,
    and the reason the step failed when it did.
    """
    with tempfile.TemporaryDirectory() as scratch:
        work = Path(scratch) / "repo"
        shutil.copytree(
            root, work, ignore=shutil.ignore_patterns(*STAGE_IGNORE), symlinks=True
        )
        done = subprocess.run(
            ["sh", "-e", "-c", block], cwd=work, capture_output=True, text=True
        )
        if done.returncode != 0:
            said = (done.stderr.strip().splitlines() or ["it printed nothing"])[-1]
            return set(), False, f"the deploy workflow's stage step failed: {said}"
        public = work / "public"
        landed = {
            page.relative_to(public).parts[0]
            for page in public.glob("**/*.html")
            if len(page.relative_to(public).parts) > 1
        }
        return landed, (public / "index.html").is_file(), ""


def check_deployed(root: Path) -> list[str]:
    """Every page the repository commits is one the deploy workflow actually stages.

    A hand-kept list drifts the moment a dish is added, and the symptom is not a
    failed build: the page is committed, the index links to it, and it 404s.
    """
    workflow = root / DEPLOY_WORKFLOW
    if not workflow.is_file():
        return [f"{DEPLOY_WORKFLOW} is missing, so no page can be staged"]
    match = STAGE_STEP_RE.search(workflow.read_text(encoding="utf-8"))
    if not match:
        return [f"{DEPLOY_WORKFLOW}: no 'Stage the pages' step to read"]
    landed, root_page, failure = stage(match.group(1), root)
    if failure:
        return [failure]
    problems = []
    if (root / "index.html").is_file() and not root_page:
        problems.append(
            "index.html is committed and the deploy workflow never stages it"
        )
    held = {
        page.relative_to(root).parts[0]
        for page in pages(root)
        if len(page.relative_to(root).parts) > 1
    }
    problems += [
        f"{name}/ holds pages and the deploy workflow never stages {name}/"
        for name in sorted(held - landed)
    ]
    return problems


def main() -> int:
    root = ROOT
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
        problems += check_plated(page, text)
        problems += check_motion(page, text)
        problems += check_assets(page, text)
    problems += check_deployed(root)
    for problem in problems:
        print(f"FAIL: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(
        f"PASS: {len(found)} pages have a title, working links, kept permalinks, "
        f"honest drawings, a serving vessel at the last step, a still frame behind every loop, "
        f"asset URLs that carry the version of the file they name, "
        f"and every one of them staged by the deploy workflow"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
