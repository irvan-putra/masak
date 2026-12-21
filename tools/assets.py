"""Asset URLs carry a version taken from the file's own bytes.

A page that versions its stylesheet by hand goes stale the moment the stylesheet
changes: the URL stays the same, so a returning visitor keeps whatever their
browser cached, and the page renders with yesterday's CSS. The version is derived
here from the asset's content instead, so any change to the file produces a new
URL and a browser that already holds the old copy asks for the new one.
"""

import hashlib
import re
from pathlib import Path

# The assets a page loads and that change between commits. The vendored Tangle
# library is left alone: it does not change, and its pages pin it by path.
VERSIONED = ("style.css", "cook.js")
LENGTH = 10

ASSET_RE = re.compile(
    r'(href|src)="([^"]*?(?:' + "|".join(re.escape(n) for n in VERSIONED) + r"))"
    r'(?:\?v=([0-9a-f]+))?"'
)


def version_of(path: Path) -> str:
    """The version an asset's current bytes carry."""
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()[:LENGTH]


def restamp(page: Path, text: str) -> tuple[str, list[str]]:
    """Every asset URL in `text` pointing at the version of the file it names.

    Returns the page text with the versions written in, and a problem for every
    URL that did not already carry the right one, so a check can fail on a page
    that was committed before the asset changed.
    """
    problems: list[str] = []

    def one(match: re.Match[str]) -> str:
        attr, url, had = match.group(1), match.group(2), match.group(3)
        asset = (page.parent / url).resolve()
        if not asset.is_file():
            problems.append(f"{page}: {url} is not there to take a version from")
            return match.group(0)
        want = version_of(asset)
        if had != want:
            problems.append(
                f"{page}: {url} asks for v={had or 'nothing'}, the file is {want}"
            )
        return f'{attr}="{url}?v={want}"'

    return ASSET_RE.sub(one, text), problems
