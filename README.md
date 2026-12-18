# masak

Recipe boxes you can retune. Every dish is one page: cooking threads that run in parallel and merge as steps come together, with the portions and the options as numbers you drag, and the card rewriting itself around them.

Live: <https://vanipy.com/masak/>

The recipes are not kitchen-tested. Quantities are starting points; each page carries its own food-safety notes and its sources. Photographs are freely licensed, credited with author and licence beside the picture.

## What is here

- The collection index at the root, which lists every dish.
- Eight dishes: nasi goreng, spaghetti aglio e olio, tumis kangkung, harira, minestrone, tom yum, pho and vichyssoise.
- `indomie/`, the Indomie Mi Goreng box (Tangle edition) and `indomie/instinct/`, the older 400 ml engineering spec. They are deliberately separate versions with different water, draining and spice defaults; do not read them as one reconciled recipe.
- `chocolate-chart/`, a reference note rather than a dish: Sam Wilson's chocolate bar where each row has a different cocoa mass concentration, measured and modelled so the colour steps evenly. Source note in `docs/chocolate-chart.md`.

Tangle is vendored in `indomie/tangle/lib/` and keeps its own headers (Bret Victor, MIT, with mootools and sprintf). The shared widgets are in `cook.js`, the page stylesheet in `style.css`.

## Roadmap

Open:

- A chocolate bar entry, as a dish rather than a reference: the row concentrations come from the published model, and it needs its own photographs and one kitchen test first. [#1](https://github.com/irvan-putra/masak/issues/1)
- Checks of our own: links between the pages, HTML validation, and the section permalinks every page carries. The only workflow today is the Pages deploy. [#2](https://github.com/irvan-putra/masak/issues/2)

## Licence

GPL-3.0. See [LICENSE](LICENSE).

Built with AI assistance; see [AI-DECLARATION.md](AI-DECLARATION.md).
