# Top views

A top view is a plan of the vessel, not a second side view. Three faults were invented from
nothing on this page set before the rules were written down: contents scaled by how full the
vessel was, dry pasta drawn as short segments that read as broken pieces, and an egg white drawn
as a polygon with visible corners.

The machine-readable copy is `docs/top-views.json`. Drawing code reads that file rather than each
page improvising; `tools/page_checks.py` can assert it is present and unchanged.

- **Pot from above:** water and contents reach the inner wall at any level, clipped at the wall.
  The level is a side-view fact only.
- **Dry long pasta from above:** lines radiating from one loose cluster, each spanning the pot's
  diameter or longer, uneven angles, a couple crossing, clipped at the wall. Nothing may read as
  a short piece, because whole spaghetti is never broken.
- **Pan from above:** contents reach the wall; an egg is a spread white with a smooth irregular
  edge and the yolk off centre in it.
- **Bowl from above:** liquid reaches the inner wall; loosened noodles are long strands.
- **Dry noodle cake from above:** a rounded slab of parallel waves, thin (about a fifth of its
  width), set at a slight angle to the vessel.
- **Cooked pasta:** strands and heaps, never a disc and never a block.
