# House specs (src/houses/specs/*.json)

Each real building of Dolné Otrokovce in the game is built by the house kit (`src/houses/kit.ts`) from one JSON
spec file: `src/houses/specs/<id>.json`, where `<id>` is the building's id in `src/houses/buildings.json`
(`n<house number>` like `n185`, or `w<osm way id>` for buildings without a number). Buildings without a spec get
a plain default house. The footprints come from OpenStreetMap (cadastre import), aligned to the game within
about 1–3 m.

## Local frame

Specs are written in the building's **local frame**, in metres:

- origin = centre of the footprint's smallest enclosing rectangle, at ground level;
- **+z points to the street** (the front), −z to the back yard;
- **+x runs along the front, left to right as seen from the street**;
- y is up. The rectangle is `frame.width` (along x) × `frame.depth` (along z).

`node tools/houses/info.mjs <id>` prints the footprint polygon, the road centreline and edges, neighbours and
the photos that see the building, all in local coordinates. Use it to place blocks, fences and trees.

Wall sides: `front` (+z), `back` (−z), `left` (−x), `right` (+x). Along a wall, `at` is measured **from the
wall's left end as seen from outside, facing that wall**. So on the front wall at = 0 is local x = −w/2; on the
back wall at = 0 is local x = +w/2; on the left wall at = 0 is local z = −d/2 (the back corner); on the right wall
at = 0 is local z = +d/2 (the front corner).

## Schema

```jsonc
{
  "id": "n185",
  "note": "what you saw and decided, briefly",
  "photos": ["harry-front.png"],          // photos you used
  "landmark": "church",                    // only for: church | hall (fire station) | pavilion (shop/pub) | grandmother | busstop
  "shift": { "x": 0, "z": 0, "rot": 0 },   // optional: move/turn the whole frame if OSM is clearly off (m, degrees)
  "blocks": [                              // one or more box volumes, each with its own roof
    {
      "x": 0, "z": 0, "w": 12.4, "d": 8.3, // centre and size in the local frame (w along x, d along z)
      "rot": 0,                            // optional extra rotation in degrees
      "floors": 1,                         // storeys (affects default height and "floor" of openings)
      "height": 3.1,                       // optional eave height above the block base (default floors*2.85 + plinth)
      "base": 0,                           // optional raise of the block (e.g. 0.3 for a raised ground floor)
      "sink": 0.9,                         // walls reach this far below the base (default 0.9); 0 = start at base
      "plinth": { "height": 0.45, "color": "#8e877b" },
      "accent": { "height": 1.0, "color": "#9a8f80" },   // optional band at the bottom (stone cladding)
      "cornice": "#ffffff",                // optional line between floors (multi-storey)
      "open": { "postColor": "#ffffff", "postSize": 0.18, "postSpacing": 3.5, "floor": "#a6a39b" },
                                           // optional: porch / carport / shelter — posts + roof, no walls
      "balconies": [{ "side": "front", "at": 4, "w": 3, "depth": 1.3, "floor": 1, "rail": "#ffffff", "solid": false }],
      "wall": "#ecebe6",                   // facade colour
      "roof": {
        "type": "hip",                     // gable | hip | halfhip | pyramid | shed | flat | none
        "ridge": "x",                      // ridge along local x (parallel to street) or "z"; default: longer side
        "pitch": 30,                       // degrees (default 38; shed 15; flat 2)
        "color": "#2f3033",
        "material": "tiles",               // tiles | metal | shingles | plain
        "overhang": 0.5,
        "slopeTo": "back",                 // shed roofs: the low side (front|back|left|right)
        "gableColor": "#ecebe6",           // optional colour of the gable triangles
        "trim": "#7a3a2a", "gutter": "#8a8781",
        "dormers": [{ "side": "front", "at": 3.0, "w": 1.6, "h": 1.3 }],   // at = along the block from its left
        "solar": [{ "side": "front", "at": 4, "w": 4, "h": 2.5 }]
      },
      "walls": {
        "front": {
          "color": "#77767a",              // optional: repaint this wall
          "openings": [
            { "type": "window", "at": 3.7, "w": 1.2, "h": 1.4, "sill": 0.95, "frame": "#ffffff",
              "panes": 2, "shutters": "#2f5a3a", "shutterWidth": 0.3, "blind": true, "count": 3, "gap": 2.6, "floor": 0 },
            { "type": "door", "at": 5.0, "w": 1.0, "h": 2.1, "color": "#4a2f22", "canopy": true },
            { "type": "garage", "at": 9.0, "w": 2.6, "h": 2.3, "color": "#d9d6cf" },
            { "type": "french", "at": 2.0, "w": 1.6, "h": 2.2 },
            { "type": "vent", "at": 1.0, "w": 0.4, "h": 0.4, "sill": 0.3 },
            { "type": "window", "shape": "arch", "at": 3, "w": 1.1, "h": 2.5 }   // shape: rect | arch (round head) | round (oval)
          ],
          "panels": [{ "at": 3, "w": 2.5, "h": 4.7, "sill": 1.2, "color": "#d0daee" }],   // painted fields behind openings
          "pilasters": { "at": [0.35, 5.6], "w": 0.7, "color": "#f7f6f2" }                // strips 8 cm proud
        }
      },
      "eave": { "height": 0.45, "color": "#e6e4dd" }                                      // band under the eaves
    }
  ],
  "chimneys": [{ "x": 1.0, "z": -1.0, "h": 6.2, "w": 0.5, "d": 0.5, "color": "#8a5b3e" }],   // h = top above ground
  "fences": [
    {
      "points": [[-11.5, 10.3], [9.5, 10.3]],  // polyline in the local frame
      "type": "bars",                       // pillars (block pillars + horizontal slats) | wall | mesh | picket | bars
                                            // (wrought vertical bars) | rails | hedge | panels (solid boards)
      "height": 1.45, "color": "#2b2b2b",
      "pillarColor": "#d8d2c2", "pillarSpacing": 2.6, "pillarSize": 0.34,   // thin metal posts: 0.06
      "base": { "height": 0.5, "color": "#cfc9b9" },
      "gates": [{ "at": 12.2, "w": 1.1, "type": "bars", "color": "#2b2b2b" }]   // at = distance along the polyline; type bars|solid|mesh|slats
    }
  ],
  "props": [                                 // garden things that matter for recognising the house
    { "type": "conifer", "x": -7.5, "z": 7.5, "h": 8.5 },
    { "type": "tree", "x": 3, "z": -6, "h": 9, "r": 3 },
    { "type": "bush", "x": -2.8, "z": 8.6, "r": 0.9 },
    { "type": "spruce", "x": 12, "z": 6, "h": 12, "r": 3.4, "color": "#5f7c86" },   // see "Trees" below
    { "type": "thuja", "x": 1.6, "z": 9.8, "h": 6.5, "r": 0.7 },
    { "type": "fruit", "x": -6, "z": 6, "h": 6.5, "r": 3.5, "blossom": "#f3f0ea" },
    { "type": "linden", "x": 9, "z": 5, "h": 11, "r": 4.4, "bare": true },
    { "type": "dish", "x": 6.3, "z": 2, "h": 3.2, "face": 90 },
    { "type": "bench" | "lamp" | "cross" | "pole", "x": 0, "z": 0 },
    { "type": "onion", "x": -8, "z": 0.9, "h": 12.4, "r": 1.55, "color": "#8a3a2b" },   // onion dome on a tower (h = its foot)
    { "type": "crucifix", "x": -11.6, "z": 4.6, "h": 4.3, "rot": -90 }                    // wayside cross with Christ
  ]
}
```

Trees (`h` = total height, `r` = crown radius; both optional, `color` overrides the foliage):

| type | what | defaults |
|---|---|---|
| `spruce` | broad, shaggy, layered spruce/fir (the usual big garden conifer here; blue spruce: `"color": "#5f7c86"`) | h 12, r 0.3·h |
| `pine` | tall bare trunk, high flat irregular crown of clumps (black or Scots pine) | h 14, r 0.24·h |
| `thuja` | columnar arborvitae / cypress, narrow with a pointed top | h 5, r 0.15·h |
| `birch` | slim leaning white trunk with dark marks, light airy crown | h 12, r 0.22·h |
| `willow` | weeping willow: dome with a hanging curtain; yellow hanging twigs in winter | h 11, r 0.42·h |
| `juniper` | low spreading juniper (blue-green; golden via `color`) | h 1.1, r 1.6 |
| `fruit` | small orchard tree (apple, plum, blackthorn); `"blossom": "#f3f0ea"` paints most of the crown in flower | h 5, r 0.45·h |
| `linden` | big old deciduous tree (linden, walnut, chestnut): thick trunk, huge round crown | h 15, r 0.36·h |
| `conifer` | the older plain stacked-cone conifer (kept for compatibility; prefer `spruce`/`thuja`) | h 7, r 0.22·h |
| `tree` | the older generic broadleaf (trunk + two blobs) | h 8, r 0.32·h |
| `bush` | a round bush or clipped shrub | r 0.8 |

In the winter theme the deciduous trees (`tree`, `birch`, `willow`, `fruit`, `linden`) are bare with a little
snow along their branches, and conifers keep their needles with snow on top. `"bare": true` keeps a deciduous tree
leafless in the summer look too (a dead tree). Trees are kept on far (low-detail) houses; bushes and junipers are not.

Notes:

- An L- or T-shaped house is two or three blocks; let the roofs overlap. A porch, a garage, a lower annex or a
  front wall painted differently can each be its own block (a block with `"roof": {"type": "none", ...}` and a tiny
  depth works as a painted panel, see `n185.json`).
- Openings sit on the outer wall surface; keep them inside the wall (0 + w/2 ≤ at ≤ length − w/2).
- Typical sizes: window 1.2 × 1.4 m with sill 0.9–1.0 m above the block base; door 1.0 × 2.1 m; garage 2.5 × 2.2 m;
  ground-floor storey 2.85 m.
- **The game's main road is wider than the real one** (half width 4.7 m on the egg route). Keep fences at least
  1 m inside the road edge printed by `info.mjs`, even if the photo shows them closer: squeeze the front garden
  rather than put a fence on the asphalt.
- Colours are sRGB hex. Pick them from the photo (in daylight, not in shadow), not from the satellite hint alone.
- A building that is not in OSM but clearly visible and important (a garage on the street line, a big shed):
  use an id `x-<something>` and add `"frame": { "x": .., "z": .., "yaw": .. }` in **world** metres (yaw as in
  `buildings.json`; take it from a neighbour). Only for things that matter in the photos.
- Use `"skip": true` if the building is gone or is not a building.

## Checking your work

```sh
node tools/houses/render.mjs --photo harry-front.png        # the photo on top, the same view rendered below
node tools/houses/render.mjs --house n185 --side front       # around one house: front|back|left|right|top, --dist 25
node tools/houses/render.mjs --camera -20,15,210              # any camera: world x, z, bearing in degrees
```

Photos of the race circuit ("Kolečko okolo dediny") are annotated separately: add `--map circuit` to
`render.mjs` for them (it then also draws the circuit's roads). `info.mjs` lists photos of both maps.

Fences and garden props follow the sloping ground on their own; walls reach down to the lowest corner.
Fence corners that land on a game road (route or side street) are moved off it, and fence pieces or props
still on a road or inside another building are left out. `node tools/houses/check-fences.mjs` lists, for both
levels, every house where that happened: fix those specs so the fence is where it belongs.

Options: `--fov 100` (horizontal; Street View screenshots are roughly 90–110°), `--height 2.5`, `--pitch 2`,
`--width 1400`, `--out file.png`. It prints the path of a PNG; read that image. The photo camera positions come
from hand-made annotations and can be a few metres and degrees off: judge proportions, shapes, colours and the
order of things, not exact pixels. Ignore the Google Maps UI in the screenshots.
