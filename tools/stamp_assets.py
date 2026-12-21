#!/usr/bin/env python3
"""Write each asset URL's version from the asset's own bytes.

    python3 tools/stamp_assets.py           # rewrite the pages in place
    python3 tools/stamp_assets.py --check   # fail if any page is out of date

Run it after changing style.css or cook.js. `tools/page_checks.py` runs the same
check in CI, so a page committed with a stale version fails there.
"""

import sys
from pathlib import Path

from page_checks import pages, read

from assets import restamp

ROOT = Path(__file__).resolve().parent.parent


def stamp(root: Path, check: bool) -> int:
    changed = 0
    problems: list[str] = []
    for page in pages(root):
        text = read(page)
        stamped, found = restamp(page, text)
        problems += found
        if stamped != text:
            changed += 1
            if not check:
                page.write_text(stamped, encoding="utf-8")
    if check:
        for problem in problems:
            print(f"FAIL: {problem}", file=sys.stderr)
        if problems:
            return 1
        print("PASS: every asset URL carries the version of the file it names")
        return 0
    print(f"{changed} page(s) restamped")
    return 0


def main() -> int:
    return stamp(ROOT, "--check" in sys.argv[1:])


if __name__ == "__main__":
    sys.exit(main())
