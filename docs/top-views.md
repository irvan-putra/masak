# Top views

A top view is a plan of the vessel, not a second side view. Three faults were invented from
nothing on this page set before the rules were written down: contents scaled by how full the
vessel was, dry pasta drawn as short segments that read as broken pieces, and an egg white drawn
as a polygon with visible corners.

The machine-readable copy is `docs/top-views.json`. Drawing code reads that file rather than each
page improvising; `tools/page_checks.py` can assert it is present and unchanged.

- **Pot from above:** water and contents reach the inner wall at any level, clipped at the wall.
  The level is a side-view fact only.
- **Dry long pasta from above:** a loose cluster near the centre, and from it each strand runs
  out at its own angle, past the pot's rim and onto the page beyond it. The lines cross each
  other freely and are never clipped at the wall: the pasta never fitted the pot, which is why
  the tops show outside the pot's silhouette. Angles are random rather than evenly fanned, and
  nothing may read as a short piece, because whole spaghetti is never broken.
- **Cooked pasta from above:** long curls filling the vessel, each running most of the way
  across and curving, clipped by the walls. Length stays long; containment is what changes with
  the state. A handful of short squiggles in the middle reads as broken bits, which is the one
  thing whole spaghetti never is.
- **Cooked pasta in the side view:** inside the vessel. The strands are clipped by the inner
  wall and the floor, so nothing hangs outside the silhouette.
- **Pan from above:** contents reach the wall; an egg is a spread white with a smooth irregular
  edge and the yolk off centre in it.
- **Bowl from above:** the broth reaches the inner wall but sits below the rim, leaving a band
  of bowl wall all the way round; a bowl filled to the brim reads as an unfinished pour. The
  same gap shows in the side view of a served bowl. Loosened noodles are long strands.
- **Dry noodle cake from above:** a rounded slab of parallel waves, thin (about a fifth of its
  width), set at a slight angle to the vessel.
- **Cooked pasta:** strands and heaps, never a disc and never a block.
