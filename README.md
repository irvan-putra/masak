# masak

Recipe boxes you can retune. Every dish is one page: cooking threads that run in parallel and merge as steps come together, with the portions and the options as numbers you drag, and the card rewriting itself around them.

Live: <https://vanipy.com/masak/>

The recipes are not kitchen-tested. Quantities are starting points; each page carries its own food-safety notes and its sources. Photographs are freely licensed, credited with author and licence beside the picture.

## What is here

- The collection index at the root, which lists every dish.
- Twelve dishes: nasi goreng, spaghetti aglio e olio, tumis kangkung, telur dadar, oseng tempe, ayam kecap with sayur bayam and rice, harira, minestrone, tom yum, pho, vichyssoise and air-fryer apple strudel.
- `indomie/`, the Indomie Mi Goreng box (Tangle edition) and `indomie/instinct/`, the older 400 ml engineering spec. They are deliberately separate versions with different water, draining and spice defaults; do not read them as one reconciled recipe.
- `chocolate-chart/`, a reference note rather than a dish: Sam Wilson's chocolate bar where each row has a different cocoa mass concentration, measured and modelled so the colour steps evenly. Source note in `docs/chocolate-chart.md`.
- `leftovers/`, a reference note rather than a dish: the USDA FSIS rules for cooling, storing, thawing and reheating leftovers, in the source's own numbers and Fahrenheit, cross-linked to the Sanggup cooking stage that practises them.

Tangle is vendored in `indomie/tangle/lib/` and keeps its own headers (Bret Victor, MIT, with mootools and sprintf). The shared widgets are in `cook.js`, the page stylesheet in `style.css`.

## Checks

One command runs every check, locally and in CI:

```sh
pip install -r requirements-dev.txt
sh tools/check.sh
```

It lints and formats the checks with ruff, type-checks them with pyright,
runs the page checks (a title and one `<h1>` per page, every relative link
and fragment resolving, every section heading keeping its copy-permalink
button, and every inline drawing declaring the variables it reads and printing
no number of its own),
runs the drawings in headless Chrome to check that every number in one is a
value of the page and that the drawing moves when an input moves, opens every
page at 411 by 891 and fails if anything on it is cut off (the cards fit the
phone instead of scrolling sideways), then runs the checks' own tests under
coverage and fails below **100%** of `tools/`.
The Pages deploy is a separate workflow and does not wait on this one.

## Roadmap

Open:

- Inline pictures that redraw with the box: the pan is drawn on nasi goreng and the wok on tumis kangkung, from the side and from above, with the ingredients in both views, all of it moving with the portions and the step; the water line, the plate with the toppings the flags add and the five soup pots still need their own drawing and their own scale, and the pots are blocked on a pot size the pages do not state. [#3](https://github.com/irvan-putra/masak/issues/3)
- Scrub the steps: the scrubber is on nasi goreng and tumis kangkung, each with its table of what is in the pan after each step; the rest still need theirs. [#4](https://github.com/irvan-putra/masak/issues/4)
- Drag the heat: the instruction rewrites itself on nasi goreng and tumis kangkung; the rest still need theirs. [#5](https://github.com/irvan-putra/masak/issues/5)
- A chocolate bar entry, as a dish rather than a reference: the row concentrations come from the published model, and it needs its own photographs and one kitchen test first. [#1](https://github.com/irvan-putra/masak/issues/1)
- The pages' own scripts are measured in a browser: `tools/coverage.mjs` loads the index and two recipe pages in headless Chrome and prints the ranges they actually run (cook.js 31 of 64, the index 2 of 5, minestrone 4 of 8, tumis-kangkung 4 of 16 today). The rest of the recipe pages and the pot-size branches are still unmeasured. [#6](https://github.com/irvan-putra/masak/issues/6)

## Licence

AGPL-3.0. See [LICENSE](LICENSE).

Built with AI assistance; see [AI-DECLARATION.md](AI-DECLARATION.md).
