"""Asset versions, held to the failure they exist for.

A page whose stylesheet URL never changes renders with whatever the browser
cached, so the version has to come from the file's own bytes. These tests change
an asset and assert the URL follows it, and that a page left behind fails.
"""

import os
import sys
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import page_checks as pc  # noqa: E402
import stamp_assets  # noqa: E402

import assets  # noqa: E402

PAGE = """<!doctype html>
<html lang="en">
  <head>
    <title>A page</title>
    <link rel="stylesheet" href="../style.css?v=1" />
  </head>
  <body>
    <h1>A page</h1>
    <script src="../cook.js"></script>
  </body>
</html>
"""


def make_tree(root: Path, css: str = "body { color: #000 }") -> Path:
    (root / "dish").mkdir(parents=True, exist_ok=True)
    (root / "style.css").write_text(css, encoding="utf-8")
    (root / "cook.js").write_text("var a = 1;\n", encoding="utf-8")
    page = root / "dish" / "index.html"
    page.write_text(PAGE, encoding="utf-8")
    return page


def test_the_version_follows_the_bytes(tmp_path):
    css = tmp_path / "style.css"
    css.write_text("body { color: #000 }", encoding="utf-8")
    first = assets.version_of(css)
    css.write_text("body { color: #111 }", encoding="utf-8")
    assert assets.version_of(css) != first


def test_a_stale_url_is_rewritten_and_reported(tmp_path):
    page = make_tree(tmp_path)
    text = page.read_text(encoding="utf-8")
    stamped, problems = assets.restamp(page, text)
    assert assets.version_of(tmp_path / "style.css") in stamped
    assert assets.version_of(tmp_path / "cook.js") in stamped
    assert len(problems) == 2
    assert "asks for v=1" in problems[0]
    assert "asks for v=nothing" in problems[1]


def test_a_page_already_at_the_right_version_has_nothing_to_report(tmp_path):
    page = make_tree(tmp_path)
    once, _ = assets.restamp(page, page.read_text(encoding="utf-8"))
    again, problems = assets.restamp(page, once)
    assert again == once
    assert problems == []


def test_an_asset_that_is_not_there_is_reported_and_left_alone(tmp_path):
    page = make_tree(tmp_path)
    (tmp_path / "style.css").unlink()
    stamped, problems = assets.restamp(page, page.read_text(encoding="utf-8"))
    assert any("not there to take a version from" in problem for problem in problems)
    assert 'href="../style.css?v=1"' in stamped


def test_the_page_check_fails_a_page_left_behind(tmp_path):
    page = make_tree(tmp_path)
    assert pc.check_assets(page, page.read_text(encoding="utf-8"))


def test_stamping_writes_the_pages_and_then_passes_the_check(tmp_path):
    page = make_tree(tmp_path)
    assert stamp_assets.stamp(tmp_path, check=True) == 1
    assert stamp_assets.stamp(tmp_path, check=False) == 0
    assert stamp_assets.stamp(tmp_path, check=True) == 0
    text = page.read_text(encoding="utf-8")
    assert assets.version_of(tmp_path / "style.css") in text


def test_the_command_line_stamps_the_repository(tmp_path, monkeypatch):
    page = make_tree(tmp_path)
    monkeypatch.setattr(stamp_assets, "ROOT", tmp_path)
    monkeypatch.setattr(sys, "argv", ["stamp_assets.py"])
    assert stamp_assets.main() == 0
    assert assets.version_of(tmp_path / "style.css") in page.read_text(encoding="utf-8")
    monkeypatch.setattr(sys, "argv", ["stamp_assets.py", "--check"])
    assert stamp_assets.main() == 0


def test_running_it_as_a_script_checks_the_repository(monkeypatch):
    import runpy

    import pytest

    monkeypatch.setattr(sys, "argv", ["tools/stamp_assets.py", "--check"])
    with pytest.raises(SystemExit) as exit:
        runpy.run_path(
            os.path.join(ROOT, "tools", "stamp_assets.py"), run_name="__main__"
        )
    assert exit.value.code == 0
