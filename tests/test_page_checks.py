"""The page checks, held to the failures they exist for.

Every test builds a small tree of pages and asserts the check notices what
it is there to notice. A check that passes on a broken page is worse than
no check.
"""

import os
import sys
from pathlib import Path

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


def test_main_passes_on_a_tree_that_is_in_order(tmp_path, monkeypatch, capsys):
    make_page(tmp_path, "index.html")
    make_deploy(tmp_path, DERIVED)
    monkeypatch.setattr(pc, "ROOT", tmp_path)
    assert pc.main() == 0
    assert "PASS: 1 pages" in capsys.readouterr().out


def test_main_fails_and_names_every_problem(tmp_path, monkeypatch, capsys):
    make_page(tmp_path, "index.html", "<html><body><h1>no title</h1></body></html>")
    monkeypatch.setattr(pc, "ROOT", tmp_path)
    assert pc.main() == 1
    err = capsys.readouterr().err
    assert "FAIL:" in err and "no <title>" in err


def test_main_refuses_an_empty_tree(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(pc, "ROOT", tmp_path)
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


def test_a_step_list_with_a_view_switch_is_reported():
    problems = pc.check_drawings(
        pathlib_page(),
        '<ol class="pan-steps"></ol><div class="view-controls"></div>',
    )
    assert problems and "view switch" in problems[0]


def test_a_step_list_without_a_view_switch_passes():
    assert pc.check_drawings(pathlib_page(), '<ol class="pan-steps"></ol>') == []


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


def test_a_last_step_drawn_on_a_plate_passes():
    text = (
        '<ol class="pan-steps"><li class="pan-step">pan</li>'
        '<li class="pan-step"><svg class="plate-rim"></svg><svg class="plate-rim"></svg></li></ol>'
    )
    assert pc.check_plated(Path("page.html"), text) == []


def test_a_last_step_still_drawn_as_a_pan_is_reported():
    text = (
        '<ol class="pan-steps"><li class="pan-step">pan</li>'
        '<li class="pan-step"><svg class="pan-wall"></svg>'
        '<svg class="plate-rim"></svg><svg class="plate-rim"></svg></li></ol>'
    )
    problems = pc.check_plated(Path("page.html"), text)
    assert problems and "still draws the pan" in problems[0]


def test_a_last_step_drawn_in_a_bowl_passes():
    text = (
        '<ol class="pan-steps"><li class="pan-step">pot</li>'
        '<li class="pan-step"><svg class="bowl-rim"></svg><svg class="bowl-rim"></svg></li></ol>'
    )
    assert pc.check_plated(Path("page.html"), text) == []


def test_a_last_step_with_one_bowl_view_is_reported():
    text = (
        '<ol class="pan-steps"><li class="pan-step">pot</li>'
        '<li class="pan-step"><svg class="bowl-rim"></svg><svg class="pan-rim-ring"></svg></li></ol>'
    )
    problems = pc.check_plated(Path("page.html"), text)
    assert problems and "serving vessel" in problems[0]


def test_a_last_step_with_no_serving_vessel_is_reported():
    text = '<ol class="pan-steps"><li class="pan-step">empty</li></ol>'
    problems = pc.check_plated(Path("page.html"), text)
    assert problems and "not drawn in a serving vessel" in problems[0]


def test_a_last_step_still_drawn_as_a_pot_is_reported():
    text = (
        '<ol class="pan-steps"><li class="pan-step">pot</li>'
        '<li class="pan-step"><svg class="pot-body"></svg>'
        '<svg class="bowl-rim"></svg><svg class="bowl-rim"></svg></li></ol>'
    )
    problems = pc.check_plated(Path("page.html"), text)
    assert problems and "still draws the pot" in problems[0]


def test_a_step_list_with_no_steps_is_left_alone():
    assert pc.check_plated(Path("page.html"), '<ol class="pan-steps"></ol>') == []


MOTION_PAGE = """<!doctype html>
<html lang="en">
  <head><title>A page</title><link rel="stylesheet" href="style.css" /></head>
  <body>
    <ol class="pan-steps">
      <li class="pan-step">nothing</li>
      <li class="pan-step"><g class="mix-tool"></g></li>
      <li class="pan-step"><g class="toss-food"></g></li>
      <li class="pan-step">plated</li>
    </ol>
  </body>
</html>
"""

MOTION_CSS = """
.mix-tool { animation: a 1s; }
.toss-food { animation: b 1s; }
@media (prefers-reduced-motion: reduce) {
  .mix-tool { animation: none; }
  .toss-food { animation: none; }
}
"""


def motion_tree(tmp_path, css=MOTION_CSS, page=MOTION_PAGE):
    (tmp_path / "style.css").write_text(css, encoding="utf-8")
    path = tmp_path / "page.html"
    path.write_text(page, encoding="utf-8")
    return path


def test_a_loop_with_a_still_frame_passes(tmp_path):
    page = motion_tree(tmp_path)
    assert pc.check_motion(page, page.read_text(encoding="utf-8")) == []


def test_a_loop_without_a_still_frame_is_reported(tmp_path):
    page = motion_tree(
        tmp_path, css=".mix-tool { animation: a 1s; }\n.toss-food { animation: b 1s; }"
    )
    problems = pc.check_motion(page, page.read_text(encoding="utf-8"))
    assert problems and "no still frame" in problems[0]


def test_a_movement_on_the_plated_step_is_reported(tmp_path):
    page_text = MOTION_PAGE.replace(
        '<li class="pan-step">nothing</li>',
        '<li class="pan-step"><g class="mix-tool"></g></li>',
    )
    page = motion_tree(tmp_path, page=page_text)
    problems = pc.check_motion(page, page.read_text(encoding="utf-8"))
    assert problems and "not a movement" in problems[0]


def test_a_class_the_stylesheet_does_not_style_is_reported(tmp_path):
    page = motion_tree(
        tmp_path,
        css=".toss-food { animation: b 1s; }\n@media (prefers-reduced-motion: reduce) {\n  .toss-food { animation: none; }\n}",
    )
    problems = pc.check_motion(page, page.read_text(encoding="utf-8"))
    assert problems and "does not style" in problems[0]


def test_a_page_without_steps_has_no_motion_to_check(tmp_path):
    path = tmp_path / "page.html"
    path.write_text("<html><body>no steps</body></html>", encoding="utf-8")
    assert pc.check_motion(path, path.read_text(encoding="utf-8")) == []


def test_an_outside_stylesheet_is_not_read(tmp_path):
    path = tmp_path / "page.html"
    path.write_text(
        '<link rel="stylesheet" href="https://example.com/x.css" />', encoding="utf-8"
    )
    assert pc.stylesheets(path, path.read_text(encoding="utf-8")) == []


def test_a_step_list_with_no_steps_has_no_motion_to_check(tmp_path):
    path = tmp_path / "page.html"
    path.write_text('<ol class="pan-steps"></ol>', encoding="utf-8")
    assert pc.check_motion(path, path.read_text(encoding="utf-8")) == []


def test_a_second_vessel_is_held_to_the_size_the_page_states():
    stated = (
        '<svg class="drawing" data-reads="fill" viewBox="0 0 340 310">'
        '<path class="pan-rim" d="M30 92 H310" />'
        '<g class="second-pan" data-wok-cm="28" data-second-pan-cm="20">'
        '<path class="pan-rim" d="M70 210 H270" /></g></svg>'
    )
    words = "The wok is 28 cm across and the second pan is 20 cm."
    assert pc.check_drawings(Path("p"), stated + words) == []
    smaller = stated.replace('d="M70 210 H270"', 'd="M70 210 H250"')
    problems = pc.check_drawings(Path("p"), smaller + words)
    assert any("second vessel is drawn at" in problem for problem in problems), problems
    unstated = pc.check_drawings(Path("p"), stated)
    assert any("the page never says" in problem for problem in unstated), unstated


def test_a_second_vessel_in_the_top_view_is_held_to_the_same_ratio():
    drawing = (
        '<svg class="drawing" data-reads="top" viewBox="-61 0 340 310">'
        '<circle class="pan-rim-ring" cx="95" cy="95" r="62" />'
        '<g class="second-pan" data-wok-cm="28" data-second-pan-cm="20">'
        '<circle class="pan-rim-ring" cx="95" cy="235" r="44" /></g></svg>'
    )
    words = "The wok is 28 cm across and the second pan is 20 cm."
    assert pc.check_drawings(Path("p"), drawing + words) == []
    too_big = drawing.replace('cy="235" r="44"', 'cy="235" r="62"')
    assert pc.check_drawings(Path("p"), too_big + words)


def test_a_vessel_with_no_pan_of_its_own_has_nothing_to_compare():
    lone = (
        '<svg class="drawing" data-reads="top" viewBox="-61 0 340 190">'
        '<circle class="pan-rim-ring" cx="95" cy="95" r="62" />'
        '<g class="second-pan" data-wok-cm="28" data-second-pan-cm="20"></g></svg>'
    )
    assert pc.check_drawings(Path("p"), lone + "28 cm 20 cm") == []


def make_deploy(root, block):
    path = root / ".github" / "workflows" / "deploy-pages.yml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "jobs:\n  deploy:\n    steps:\n"
        "      - name: Stage the pages\n        run: |\n"
        + "".join(f"          {line}\n" for line in block.splitlines())
        + "      - name: Upload the site\n        run: echo upload\n",
        encoding="utf-8",
    )
    return path


LISTED = """mkdir -p public
cp -R ./*.html ./*.css ./images public/ 2>/dev/null || true
for d in pho; do
  cp -R "./$d" public/
done"""

DERIVED = """mkdir -p public
cp -R ./*.html ./*.css ./images public/ 2>/dev/null || true
for d in */; do
  if [ "$d" = "public/" ]; then continue; fi
  if [ -f "$d/index.html" ]; then cp -R "./$d" public/; fi
done"""

DERIVED_WITHOUT_THE_SKIP = DERIVED.replace(
    '  if [ "$d" = "public/" ]; then continue; fi\n', ""
)


def test_a_page_the_deploy_list_never_stages_is_named(tmp_path):
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "pho/index.html")
    make_page(tmp_path, "apple-strudel/index.html")
    make_deploy(tmp_path, LISTED)
    problems = pc.check_deployed(tmp_path)
    assert problems == [
        "apple-strudel/ holds pages and the deploy workflow never stages apple-strudel/"
    ]


def test_a_list_that_names_every_page_is_accepted(tmp_path):
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "pho/index.html")
    make_deploy(tmp_path, LISTED)
    assert pc.check_deployed(tmp_path) == []


def test_a_stage_step_that_derives_the_directories_stages_them_all(tmp_path):
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "apple-strudel/index.html")
    make_deploy(tmp_path, DERIVED)
    assert pc.check_deployed(tmp_path) == []


def test_a_derived_stage_step_that_copies_the_directory_it_fills_is_caught(tmp_path):
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "apple-strudel/index.html")
    make_deploy(tmp_path, DERIVED_WITHOUT_THE_SKIP)
    problems = pc.check_deployed(tmp_path)
    assert any("stage step failed" in problem for problem in problems), problems
    assert any("public" in problem for problem in problems), problems


def test_a_workflow_with_no_stage_step_cannot_be_trusted(tmp_path):
    make_page(tmp_path, "index.html")
    path = make_deploy(tmp_path, "mkdir -p public")
    path.write_text(
        "jobs:\n  deploy:\n    steps:\n      - name: Upload\n", encoding="utf-8"
    )
    assert any(
        "no 'Stage the pages' step" in problem
        for problem in pc.check_deployed(tmp_path)
    )


def test_a_missing_workflow_is_a_problem(tmp_path):
    make_page(tmp_path, "index.html")
    assert any("is missing" in problem for problem in pc.check_deployed(tmp_path))


def test_the_real_repository_stages_every_page_it_commits():
    assert pc.check_deployed(Path(ROOT)) == []


def test_a_root_page_the_deploy_never_stages_is_named(tmp_path):
    make_page(tmp_path, "index.html")
    make_page(tmp_path, "pho/index.html")
    make_deploy(
        tmp_path,
        'mkdir -p public\nfor d in pho; do\n  cp -R "./$d" public/\ndone',
    )
    assert pc.check_deployed(tmp_path) == [
        "index.html is committed and the deploy workflow never stages it"
    ]
