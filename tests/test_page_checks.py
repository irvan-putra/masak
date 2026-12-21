"""The page checks, held to the failures they exist for.

Every test builds a small tree of pages and asserts the check notices what
it is there to notice. A check that passes on a broken page is worse than
no check.
"""

import json
import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

from tools import page_checks as pc  # noqa: E402

PAGE = """<!doctype html>
<html lang="en">
  <head><title>A page</title></head>
  <body>
    <h1>A page</h1>
    <h2 id="one">One<button class="permalink" data-section="one">#</button></h2>
  </body>
</html>
"""


def make_page(root, name, text=PAGE):
    path = root / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def test_pages_are_found_and_the_vendored_copy_is_left_out(tmp_path):
    ours = make_page(tmp_path, "dish/index.html")
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "indomie/tangle/lib/demo.html")
    found = pc.pages(tmp_path)
    assert ours in found
    assert len(found) == 2


def test_links_are_read_from_href_and_src():
    text = '<a href="a.html">a</a><img src="b.jpg" /><a href="../">up</a>'
    assert pc.links(text) == ["a.html", "b.jpg", "../"]


@pytest.mark.parametrize(
    "link",
    [
        "https://example.org",
        "http://example.org",
        "mailto:a@b.c",
        "data:text/plain,x",
        "#one",
        "//cdn/x.js",
    ],
)
def test_outside_links_are_not_local(link):
    assert not pc.is_local(link)


def test_a_relative_link_is_local():
    assert pc.is_local("../style.css?v=1")


def test_a_target_drops_the_query_and_the_fragment(tmp_path):
    page = make_page(tmp_path, "dish/index.html")
    assert pc.target_of(page, "../style.css?v=1") == (tmp_path / "style.css").resolve()
    assert pc.target_of(page, "index.html#one") == page.resolve()


def test_a_page_needs_a_title_and_one_h1():
    assert pc.check_title(pathlib_page(), PAGE) == []
    problems = pc.check_title(
        pathlib_page(), "<html><body><h1>a</h1><h1>b</h1></body></html>"
    )
    assert any("no <title>" in p for p in problems)
    assert any("exactly one <h1>" in p for p in problems)


def test_an_empty_title_is_not_a_title():
    problems = pc.check_title(pathlib_page(), "<title>  </title><h1>x</h1>")
    assert any("no <title>" in p for p in problems)


def pathlib_page():
    return pc.ROOT / "index.html"


def test_a_link_to_a_file_that_is_not_there_fails(tmp_path):
    page = make_page(tmp_path, "dish/index.html")
    problems = pc.check_links(page, '<a href="missing.html">x</a>')
    assert problems and "does not exist" in problems[0]


def test_a_link_to_a_directory_needs_its_index(tmp_path):
    page = make_page(tmp_path, "dish/index.html")
    (tmp_path / "other").mkdir()
    assert "no index.html" in pc.check_links(page, '<a href="../other/">x</a>')[0]
    make_page(tmp_path, "other/index.html")
    assert pc.check_links(page, '<a href="../other/">x</a>') == []


def test_a_working_link_and_an_outside_link_pass(tmp_path):
    page = make_page(tmp_path, "dish/index.html")
    make_page(tmp_path, "dish/other.html")
    text = '<a href="other.html">a</a><a href="https://example.org">b</a>'
    assert pc.check_links(page, text) == []


def test_a_section_without_its_permalink_is_reported():
    text = '<h2 id="one">One</h2>'
    problems = pc.check_permalinks(pathlib_page(), text)
    assert problems and "no permalink button" in problems[0]


def test_a_permalink_that_points_at_no_section_is_reported():
    text = '<button class="permalink" data-section="gone">#</button>'
    problems = pc.check_permalinks(pathlib_page(), text)
    assert problems and "points at no section" in problems[0]


def test_matching_sections_and_permalinks_pass():
    assert pc.check_permalinks(pathlib_page(), PAGE) == []


def test_a_page_over_its_budget_is_reported(tmp_path):
    page = make_page(tmp_path, "index.html")
    budget = {"index.html": 10}
    problems = pc.check_size(page, PAGE, budget, tmp_path)
    assert problems and "over its 10 byte budget" in problems[0]


def test_a_page_with_no_budget_is_reported(tmp_path):
    page = make_page(tmp_path, "index.html")
    problems = pc.check_size(page, PAGE, {}, tmp_path)
    assert problems and "no size budget" in problems[0]


def test_a_page_inside_its_budget_passes(tmp_path):
    page = make_page(tmp_path, "index.html")
    assert pc.check_size(page, PAGE, {"index.html": 10_000}, tmp_path) == []


def test_the_budget_file_is_json_of_page_to_bytes(tmp_path):
    path = tmp_path / "budget.json"
    path.write_text(json.dumps({"index.html": 512}), encoding="utf-8")
    assert pc.load_budget(path) == {"index.html": 512}


def test_main_passes_on_a_tree_that_is_in_order(tmp_path, monkeypatch, capsys):
    make_page(tmp_path, "index.html")
    budget = tmp_path / "budget.json"
    budget.write_text(json.dumps({"index.html": 10_000}), encoding="utf-8")
    monkeypatch.setattr(pc, "ROOT", tmp_path)
    monkeypatch.setattr(pc, "BUDGET", budget)
    assert pc.main() == 0
    assert "PASS: 1 pages" in capsys.readouterr().out


def test_main_fails_and_names_every_problem(tmp_path, monkeypatch, capsys):
    make_page(tmp_path, "index.html", "<html><body><h1>no title</h1></body></html>")
    budget = tmp_path / "budget.json"
    budget.write_text(json.dumps({"index.html": 10_000}), encoding="utf-8")
    monkeypatch.setattr(pc, "ROOT", tmp_path)
    monkeypatch.setattr(pc, "BUDGET", budget)
    assert pc.main() == 1
    err = capsys.readouterr().err
    assert "FAIL:" in err and "no <title>" in err


def test_main_refuses_an_empty_tree(tmp_path, monkeypatch, capsys):
    budget = tmp_path / "budget.json"
    budget.write_text("{}", encoding="utf-8")
    monkeypatch.setattr(pc, "ROOT", tmp_path)
    monkeypatch.setattr(pc, "BUDGET", budget)
    assert pc.main() == 1
    assert "no pages found" in capsys.readouterr().out


def test_running_the_script_checks_this_repository(capsys):
    """The way CI runs it: as a script, over the real pages."""
    import runpy

    with pytest.raises(SystemExit) as stop:
        runpy.run_path(
            os.path.join(ROOT, "tools", "page_checks.py"), run_name="__main__"
        )
    assert stop.value.code == 0
    assert "pages have a title" in capsys.readouterr().out


DRAWING = (
    '<svg class="drawing" data-reads="panPct">'
    "<text>"
    '<tspan class="TKSvgText" data-var="panPct">50</tspan>% of the pan'
    "</text>"
    "</svg>"
)


def test_a_bound_drawing_passes():
    assert pc.check_drawings(pathlib_page(), DRAWING) == []


def test_a_drawing_must_be_marked_as_one():
    problems = pc.check_drawings(
        pathlib_page(), '<svg data-reads="a"><text>x</text></svg>'
    )
    assert problems and 'class="drawing"' in problems[0]


def test_a_drawing_must_say_which_variables_it_reads():
    problems = pc.check_drawings(
        pathlib_page(), '<svg class="drawing"><text>x</text></svg>'
    )
    assert problems and "data-reads" in problems[0]


def test_a_number_a_drawing_makes_up_is_reported():
    problems = pc.check_drawings(
        pathlib_page(),
        '<svg class="drawing" data-reads="a"><text>2 batches</text></svg>',
    )
    assert problems and "does not compute" in problems[0]
    assert "'2 batches'" in problems[0]


def test_text_without_a_number_needs_no_binding():
    assert (
        pc.check_drawings(
            pathlib_page(),
            '<svg class="drawing" data-reads="a"><text>empty</text></svg>',
        )
        == []
    )
