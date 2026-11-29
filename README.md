# Texaco ShortStop — shortstop35.store

Official website for Texaco ShortStop, 1185 Interstate 35 N, New Braunfels, TX 78130 · (830) 606-1892

- `index.html` — interactive 3D site (Three.js, self-hosted in `vendor/` — no CDN dependency)
- `classic.html` — lightweight non-3D version
- Hosted on GitHub Pages. Custom domain: shortstop35.store (see CNAME).
- 3D deep links: `?view=overview|pumps|store|grounds|road|site|reference`, `?time=day|golden|night` and optional `?date=YYYY-MM-DD` (sun position)
- To update the site, edit the HTML and commit — GitHub Pages redeploys automatically.

## 3D model credits

- "BMW E46 MSport" by Ricy (https://sketchfab.com/ngon_3d), licensed CC BY 4.0 (http://creativecommons.org/licenses/by/4.0/). Source: https://sketchfab.com/3d-models/bmw-e46-msport-614c2f1660474178a1d4717b7492d1c7. Modified: geometry compressed, textures resized to WebP, car paint recoloured in the page.
- "Low Poly Tesla Cybertruck" by kulonee (https://sketchfab.com/ynesolefru), Sketchfab Standard license. Source: https://sketchfab.com/3d-models/low-poly-tesla-cybertruck-64b4af3ab92543d297992ac4c2f8ed96. Modified: geometry compressed, materials adjusted in the page.

## Data credits

- Building sizes and heights: USGS 3D Elevation Program lidar, TX Central B1 2017 (StratMap 50 cm), via the public EPT mirror on AWS — public domain (U.S. Government work).
- Map data © OpenStreetMap contributors, available under the Open Database License (ODbL): https://www.openstreetmap.org/copyright. Used to cross-check building outlines and road bearings.
- Raw datasets are not stored in this repository.

## Sidewalk and curb levels across the map — 2026-11-02

`scripts/sidewalk-levels.js` corrects the detailed model's walks and raised
curb borders when the page loads (Blender is not available to fix the source
file). Measured in the model, the curb borders stood ~0.5-0.75 m above the
ground (lawns sit at grade, ~0.5 m below the curb tops) and walks were anywhere
from level with the ground to ~0.4 m above it. Now:

- every part of a walk stands 6 in (0.152 m) above the ground at its nearest
  edge, so each edge drops about 6 in; on a cross-slope the walk tilts with the
  ground (median edge drop afterwards 0.148 m);
- curb borders along a walk are flush with it;
- every other raised border (lawn beds, islands) comes down to 6 in above the
  lower ground beside it, or flush with the higher side where the ground steps
  across it, so it never drops below ground it holds back (median border height
  above the lower ground 0.20 m, was 0.57 m);
- walks against the store are held at the door thresholds (no change within
  0.5 m of the walls, full change from 3.5 m).

Where the model's ground falls steeply across a walk (parts of the frontage
walk drop ~0.5 m over 3 m), one edge still drops more than 6 in. Roads, lawns,
buildings and other model parts are not moved. The procedural fallback scene
(shown only if the model fails to load) is unchanged.
Test: `node --experimental-default-type=module tests/sidewalk-levels.mjs`.

## Storefront from the owner's photos — 2026-11-02

`scripts/storefront.js` rebuilds the store front on top of the detailed Blender
model to match the owner's two night photos of the storefront. It works in the
model's store frame (the store is turned 2.25° in the glTF), removes the model's
black mullions, door and glass, the red-lid bins, the wall packs and the
"SHORT STOP" fascia letters, and adds:

- split-face grey block on the pier by the Amazon Hub locker and on the south end;
- on the pier: the copper "Emergency Pump Shut-Off / All Pumps" plate and key
  switch, a beige switch box, an outlet with its cord, the open white
  fire-extinguisher cabinet, the framed "Special Vape 50K, starting $9.99+"
  poster with the Short Stop roundel, and the square grey trash receptacle;
- a clear-anodised storefront with decal kick panels drawn after the photos
  (Reddy Ice, Geek Bar, candy, vape art; the bays past the door are tinted
  because their decals are not visible), the alarm sticker, an OPEN neon, a
  single glass door with push bar, Red Bull decal, "1185" on the transom and a mat;
- a maroon fascia with a white LED strip along its underside and "FoodMart"
  lettering (both glow at night);
- orange flexible delineators with white bands where the model had yellow bollards,
  and an A-frame sign by the door.

Follow-up from the owner's straight-on night photo: the entry is a pair of
glass doors (about 1.8 m) with centre pulls under the "1185" transom; LED letter
signs (CBD, E-CIGS, 10THC, DELTA 8) hang in the upper glass of the four bays south
of the door (0.55 m tall, centred 2.85 m up, lit day and night), OPEN moved to the bay north of the door, and an LED screen ("Fifty Bar
vapes $19.99") is on the south block wall. The band around the store is now
solid grey on all four sides (the model's red band is sleeved over), with red
kept only on the FOODMART sign panel and Texaco roundel above the doors.

The decal and poster artwork is redrawn, not the original print files; the
A-frame sign's wording, the pier width (~1.95 m) and bay widths are estimates
from the photos. Test: `node --experimental-default-type=module tests/storefront.mjs`.

The LED screen is centred on the south block wall between the glazing and the
south corner (z 8.81), as the owner marked.

Follow-up from the owner's two night storefront photos (2026-11-07):

- three LED floodlights on the parapet coping (over the LED screen, just north
  of the doors and at the north corner) light the lot at night, with shadows on
  desktop and glare when looking into them; the model's single roof spotlight
  is removed;
- the front is now a projecting grey fascia band (3.25-4.16 m, running 0.45 m
  past both corners, LED strip underneath) below a set-back parapet; the
  storefront head drops to 3.22 m to match the photo's proportions;
- the Texaco FoodMart sign is 2.88 x 0.79 m (white roundel panel cut on a
  diagonal against the red "FoodMart" panel), centred over the doors on the band;
- the four bays north of the doors are equal width (1.33 m); the doors
  (1.92 m) and the south bays moved to suit, and the blind covers the top third
  of the candy bay;
- the LED letter signs, OPEN sign and wall screen are lit, glow, and animate
  (wipe, blink at 1.25 Hz, shine sweep; OPEN chase border; screen alternates
  "50K Vape Special only $9.99" and "Fifty Bar vapes $19.99"), holding a single
  frame for visitors who prefer reduced motion;
- the Amazon locker's kiosk screen is lit, and the entry mat is a bevelled
  3 x 5 ft rubber mat that follows the walk's slope;
- a glass strip across the storefront in the model's merged "Car wash
  equipment window" mesh is now cut (it darkened the window signs).

Follow-up from the owner's night photos of the yard, north side and canopy (2026-11-14):

- the fascia band, its LED strip and soffit now wrap all four walls of the
  store (north-side and back-corner photos); the coping has no LEDs;
- the Amazon locker's north end carries the "amazon hub" panel too;
- the propane exchange is the stainless, perforated RapidXchange cabinet
  (about 1.15 x 1.0 x 1.7 m, printed front door, price strip), flanked by the
  Swisher Sweets and MOJO floor stands; its island gets a crape myrtle,
  landscape rocks and a "Thank You / Drive Safely." sign;
- three shrubs stand in the grass strip along the north wall;
- the car-wash-side pole light is a square black pole on a tall round
  concrete base with two round LED heads;
- canopy columns are white round steel with black base jackets (blue
  accessibility notice) and framed "Save up to 90c/gal" posters toward the
  dispensers, replacing the tan masonry columns.

The cabinet, stand and sign artwork is redrawn, not the original print files;
the tree, sign and shrub positions are placed from the photos and the model's
grass areas, not surveyed.

## Store on fire (visual effect) — 2026-11-29

A visual-effects simulation of the whole store burning, loaded only when the
URL asks for it; visitors to the normal page never see or download it.

| URL | What it shows |
|---|---|
| `?fire=spread` | from ignition in the centre aisle (0 s) |
| `?fire=1` | joins fully involved (40 s), before the roof goes |
| `?fire=ruins` | the smouldering, blackened shell (300 s) |
| `?fire=<seconds>` | any moment of the timeline |

Combine with the other parameters, e.g. `?fire=1&view=store&time=night`.

**Timeline** (seconds since ignition; `scripts/fire-damage.js`). Every effect
is a pure function of this time, so any moment can be shown directly.

| s | Event |
|---|---|
| 0-20 | fire spreads out from the centre aisle; dark smoke layer under the ceiling |
| 14 | flashover: the room ignites, the power fails (shelves, LED window signs, screen and roof floods go dark) |
| 16-22 | the storefront bays burst one after another: glass falls onto the walk and the floor, a fireball rolls out of each opening, sparks; smoke pours out and flames vent over the fascia, which blackens with soot |
| 19-50 | the 2 x 4 ceiling grid drops tile by tile onto the floor and the fixtures, exposing the steel bar joists and the glowing deck |
| 54 | the roof over the front of the sales floor caves in: panels tip and fall into the store, dust and a burst of sparks, a column of flame and smoke through the hole; the deck around it sags and chars |
| 60+ | burning pieces of the fascia drop onto the walk |
| 66-71 | the FoodMart sign tips out, hangs, and falls onto the walk |
| 190-280 | the fire burns down to a smoulder: low flames, glowing ember beds, paler smoke |

**How it is drawn** (`scripts/store-fire.js`): flames are camera-facing
instanced quads with a procedural flame shader (domain-warped tongues that
break into flamelets at the tips; no textures), across the floor and on every
fixture (each standing on whatever is really below it), venting from each bay
as its glass fails, and across the roof. A hot-smoke layer with rolling flames
fills the ceiling. Smoke puffs are lit from below by the fire and shade
themselves; smoke and embers drift with the live wind (National Weather
Service, as for the rain and the flag). Five flickering point lights (two on
phones) and, on desktop, a shadow-casting light inside the storefront that
throws the mullions' and posts' shadows across the lot; they flare when
something fails. Flames fade near the camera so the inside views stay
readable, and the outdoor flame cores write depth so the property blur keeps
them sharp against the sky.

**What it changes in the model while it runs**: the model's roof deck (one
flat sheet at 4.48 m in the store frame, probed from the .glb) is cut out and
rebuilt as 1.6 m panels so part of it can fall in; the hole is placed over the
front of the sales floor, clear of the rooftop units and the dome vent. The
interior's own ceiling is replaced by individual tiles; the storefront glass,
blinds and window signs are hidden as each bay fails; the sign is re-hinged on
its bottom front edge.

It is an effect, not a fire-behaviour or structural model: spread speed, flame
heights, timings, the joist spacing and the roof's construction are chosen or
estimated to look right. Renders that look this real of a real, named business
should not be published as if they were real.
Test: `node --experimental-default-type=module tests/store-fire.mjs`.

## Front stalls and ground flicker — 2026-11-29

- **Front stalls** (`scripts/parked-cars.js`, owner request): the Cybertruck,
  the orange PT Cruiser and the blue BMW M3 convertible are taken out of the
  stalls in front of the store when the page loads (they are part of the
  Blender model: instanced parts by their centre, merged meshes by cutting the
  triangles inside each stall). The silver BMW sedans in the outer stalls stay.
  Test: `node --experimental-default-type=module tests/parked-cars.mjs`.
- **Ground flicker**: probing all 217,000 upward-facing ground triangles found
  grass lying on other ground in the same mesh (7 m² within 4 mm, 66 m² within
  4-15 mm, 137 m² within 15-50 mm), plus grass within 2-3 cm of a curb island
  and the frontage walk. The camera's near plane moves out with its height
  (0.1 m at street level and inside, up to 2 m in the plans), which makes depth
  10-20x more precise in the high views. Ground faces wholly covered by other
  ground 0.5-50 mm above them are dropped with the duplicates (below).
  A first attempt drew the grass a fixed amount nearer in the depth buffer.
  That amount grows with distance squared (over 30 cm at 170 m from a
  street-level camera), so from some views the buried grass sheet came up
  through the streets and beat the page's own roads and markings. It has been
  removed.
- **Blinking surfaces** (`scripts/model-dedupe.js`): the Blender export lists
  some surfaces twice inside its merged meshes: the same quad again (often
  split along the other diagonal), or both faces of a zero-thickness panel
  such as the dumpster enclosure's gate and lid. The copies sit exactly on top
  of each other, so they swap depth order as the camera moves. In the current
  .glb, 1,990 triangles in 11 meshes are copies that look the same as the
  surface under them, or ground lying just under other ground, and the page
  drops them. Another 294 are the two faces of panels coloured differently on
  each side (roof sheets over their ceilings, the undersides of slabs lying on
  the lot). Both faces are kept, but drawn one-sided, so each is seen only
  from its own side. The lists are worked out offline and stored in
  `scripts/model-duplicates.js`, so loading only rebuilds a few index
  buffers. After changing the .glb, run `node tools/dedupe-model.mjs`; until
  then, `node --experimental-default-type=module tests/model-dedupe.mjs` fails.

## Store interior — 2026-11-28 (plan and block-out; detailing waits for the owner)

The interior is being rebuilt to match the owner's nine interior photos (P1-P9,
kept out of the repo). This first step measures the layout; nothing is
detailed until the owner confirms it.

**How it was measured.** In each photo with enough floor (P5-P9) the tile
grout lines give two vanishing points; their right angle gives the lens
(focal length about 780 px at 1500 x 2000, an ultra-wide phone lens), and
the grid then gives the camera's position, height and aim. Fixtures are read
off as tile counts and linked between photos through shared objects (door
frame, freezer, BEATBOX table, entry mat), then tied to the measured
storefront (`storefront.js`). The projected grid stays on the real grout out to
46 tiles in P6. P1-P4 were placed by counting window bays.

**Scale: 8 in floor tiles.** With 8 in tiles the cameras stand 1.4-2.0 m up,
the door head is 2.09 m, office-chair bases are about 26 in, cooler doors are
about 24 x 75 in, the entry mat is 3 x 5 ft and the centre aisle is 46 in.
With 12 in tiles the P6 camera would be above the ceiling and the back
coolers outside the building. The owner is asked to confirm the tile size.

**Size conflict.** `interior.js`'s 16.0 x 19.7 m box is the whole building
(inside faces). The sales floor measures about 11.3 m (37 ft) from the front
glass to the back cooler doors and 13.0 m (43 ft) from the wall behind the
checkout to the south wall. The old placeholder's "40 ft" is close to the
north-south length and its "24 ft centre shelf" matches the chip gondola and
its rack (7.1 m); its "26.5 ft" matches nothing measured, so the owner is
asked what it covers. Strips of about 4.6 m (west), 2.5 m (south) and 4.1 m
(north) are outside the sales floor and are not in any photo.

| Measured from the photos | Estimated (to confirm) |
|---|---|
| back cooler doors x = -1.5 (52 tiles from P6) | north wall z = -5.6 at the checkout, further west |
| Twisted Tea run: 8 doors, x -1.0..4.77; 3-door run; corner z = 7.4 | Modelo door count (8 seen, up to 3 hidden) |
| Modelo doors about 0.59 m wide | walk-ins, hallway, back room, office (not visible) |
| BEATBOX table: 2.17 m long, top 0.78 m; freezer 0.55 x 0.8 m, 0.95 m | table width, gondola depths |
| centre aisle 1.2 m; chip gondola and gondola 2 aisle faces | glass vape case run, back bars, coffee counter |
| checkout front, water stack, entry mat, door | DISPOSABLE and LED towers, spinners, plush case |
| skill machines, Bitcoin ATM, ATM (window bays) | raised ceiling outline; ceiling 2.74 m, raised 3.05 m |

`scripts/interior-layout.js` holds the plan as plain data (every item names its
source photo and whether it is measured or estimated).
`?interior=blockout` shows it as plain boxes (green measured, blue counted,
orange estimated) with the floor grid at the measured grout phase, for
comparing renders with the photos; visitors still get `scripts/interior.js`.
Test: `node --experimental-default-type=module tests/interior.mjs`.

## Lawn, sky and reflections — 2026-11-28

- **Lawn** (`scripts/lawn.js`): the model paints its ~95,000 m² of grass with
  one flat palette colour. That cell now gets a turf finish drawn in world
  metres: broad drier, straw-tinted and lusher patches (4-12 m), clumps and
  tufts, and fine blades that fade out instead of shimmering at a distance.
  Nothing is sampled from a texture, so nothing repeats; the lot concrete,
  shrubs and other ground colours keep their own look.
- **Sky**: a soft glow, corona and small disc around the sun, white by day,
  orange at golden hour, none at night, dimmed by cloud, rain and fog; a pale
  band along the horizon. Clouds are a drifting layer in the sky shader (lit
  on the sun's side, coloured by the time of day, cover from the live weather;
  fair-weather cumulus on the presets) instead of the low sphere clusters.
- **Trees**: the foliage blobs (same palette material, the darker cell next to
  the lawn) get leaf clumps from 3D noise in world metres: a bumped normal,
  light and dark clumps with yellow-green tips, darker undersides and a matt
  finish instead of the palette's satin sheen.
- **Golden hour**: the fill light takes the sky's warm colour (it was the day's
  pale blue, which turned the lot lavender), a little stronger, and the sky
  cools to blue-violet away from the sun instead of being orange all round.
- **Street lights** (`scripts/street-lights.js`): the model's three ~12 m LED
  street lights (one merged, always-glowing lens mesh) are found by clustering
  the lens vertices; each gets a shadowless downward spot light on desktop, so
  the road, kerbs and lawns get pools of light at dusk and night, and the
  lenses dim by day instead of shining at full strength.
- **Rain**: in Live mode the paving (lot, walks, curbs, roads) darkens and
  turns glossy with the observed rain, and the cloud layer closes in grey.
- **Reflections**: the reflection probe now sees ground below the horizon (in
  the time of day's colour) instead of a second copy of the sky, so glass, car
  paint and steel reflect a lot rather than glowing from below. It is
  re-filtered only when the sky or the sun's direction changes.
- **Ambient occlusion** (`scripts/post-blur.js`, desktop only): contact
  shadows on the ground from the depth buffer at half resolution -- under
  cars, round the pump islands, bollards and curbs, at the foot of walls.
  Only upward-facing surfaces darken, so walls, fascias and signs with small
  trim stay clean. `?ao=0` turns it off; `?ao=view` shows the term alone.
- `?debug` also exposes `window.__debugShot(view, time)` and
  `window.__holdFrames` for still screenshots on slow machines.
Tests: `tests/lawn.mjs`, `tests/sky.mjs`, `tests/street-lights.mjs`, `tests/ambient-occlusion.mjs`.

## Cinematic tour and soft surroundings — 2026-11-14

- **Tour** (`scripts/cinematic.js`): the Tour button now flies one seamless
  ~57 s loop instead of hopping between preset views: high over the
  north-east corner, out over the frontage road, down into the south pump
  lane, curving north along the storefront (LED signs, FoodMart sign, Amazon
  locker), over the van aisle and corner lawn, along the car wash, and back up.
  It is a closed spline with eased speed (2-9 m/s), so there is no seam,
  kink or jump; it pauses on any touch or drag and eases back in 20 s later.
- **Blur** (`scripts/post-blur.js`): everything outside the station property
  is softly blurred and slightly desaturated, fading in over 1-20 m past the
  property line, with a gentle bloom on lit signs at night and a light
  vignette. The freeway stays sharp: I-35's main lanes and bridges and the
  frontage roads either side (corridors around their OpenStreetMap lines).
  `?post=0` turns post-processing off; WebGL1 devices render without it.
Test: `node --experimental-default-type=module tests/post-cinematic.mjs`.

## Car wash and the yard around it — 2026-11-14

The car wash is back to its real length. `scripts/car-wash.js` had stretched
its ENTER end 2.6 m toward the store (to wash-frame z -15.2), over the drive,
island and pay station in the owner's photos; it now ends on the detailed
model's own end wall (z -17.81): 11.4 m long, matching OSM (11.5 m), the lidar
roof (11.3 m) and the owner's aerial trace. The ENTER-end walk, door,
equipment-room wall, red pads and approach curb follow it.

`scripts/north-yard.js` rebuilds the ground between the store's north-east
corner, the van-accessible stall, the propane island and the car wash from
the owner's night photos:

- a walk continues north from the storefront walk to the car wash, with a red
  stamped-brick curb ramp at the van-accessible aisle, and a white hatched
  trapezoid crosses the drive from its end to the car wash sidewalk between
  the two red pads;
- the store's north lawn strip widens into a wedge between that walk and the
  drive, holding a twin-head pole light on a tall round concrete base, the
  "Parking Only / Van Accessible" sign and the ROGUE stake sign;
- a curbed grass island sits in front of the car wash's ENTER-end walk, with a
  second twin-head pole at its west tip;
- the "Wash Select" pay station (slanted stainless leg, blue and yellow face)
  stands on a concrete pad in the grass beside the approach curb with a
  red-banded white bollard, replacing the model's plain box;
- the aisle is a bold white outline with diagonal stripes; the stall is bare
  concrete with a blue square and white wheelchair symbol (the model's blue
  paint and thin stripes are replaced in `scripts/pavement.js`).

The car wash's long walls are not moved: the owner's aerial trace puts them
about 2 m further toward the pumps, but the model, OSM and the lidar-fitted
layout agree on their current line. Widths of the drive (4 m), walk and
island, and the props' positions, are estimates from the photos.
Test: `node --experimental-default-type=module tests/north-yard.mjs`.

## Pavement finishes — 2026-11-14

`scripts/pavement.js` replaces the model's flat paving colours with finishes
drawn after the owner's night photos (no photo textures are used):

- lot and forecourt: light grey broom-finished concrete in 4.6 m saw-cut
  panels, with oil drips, faint tyre paths, gum spots and a few hairline
  cracks (split out of the merged ground mesh by its palette colour);
- sidewalks: tooled 1.5 m squares with a finer broom finish, the joint grid
  starting at the storefront and north walls;
- curbs: weathered concrete with exposed aggregate; roads: asphalt with
  aggregate, a patch and sealed cracks.

All are mapped in metres in the storefront frame so joints line up with the
store. Nothing visibly repeats: the base textures hold only fine grain, the
shader samples them twice at noise-chosen offsets and blends them, draws the
saw-cut and tooled joints from the metre coordinates, shifts each slab's tone
by a hash, and adds stains from a separate 7-17 m layer and broad tone
changes from procedural noise (WebGL1 falls back to a single sample). The painted markings,
grass and the model's other surfaces are unchanged.
Test: `node --experimental-default-type=module tests/pavement.mjs`.

## Sidewalk props, propane exchange and palm — 2026-11-02

`scripts/site-fixes.js` clears the sidewalk props the owner marked on the live
page and dresses the yard the same way the model will be seen:

- the red air/water cabinet that runs along the south walk is hidden by its named
  model mesh, while the plain grey box by the south corner is removed from the
  merged model geometry; cuts explicitly protect the merged sidewalk and curb
  materials, so neither walking surface is left with a hole;
- the model's six loose propane bottles, which stood where the grey box was,
  are hidden (the instanced `Propane_tank` mesh) and a white steel mesh exchange
  cabinet (1.7 x 1.0 x 2.0 m, two door leaves, branded header, six 20 lb bottles
  inside) stands fully inside the user-outlined concrete rectangle lower-right
  of the nearer island beside accessible parking, clear of the grass, with its
  doors facing the parked vehicles and its back toward the grass edge. On 2026-11-04 the owner clarified the location in the
  preview: the cabinet belongs immediately alongside the island, not out in the
  open forecourt (storefront-frame center `[14, -17.25]`, slid back 0.75 m toward the grass curb);
- an 8.1 m streetlight is restored on that grass island, and its spotlight and
  warm fixture follow the Day / Golden hour / Night lighting presets;
- a 7.2 m palm stands on the grass island by the car wash.

All replacement yard props are raycast onto the model's surface when they are
placed, so they sit on the slope rather than at a nominal height. Test:
`node --experimental-default-type=module tests/site-fixes.mjs`. On the real GLB
the former red-cabinet region cut 12 sidewalk triangles and 8 curb triangles.
The cabinet is now hidden by mesh name, while regression tests verify that walk
and curb materials survive the remaining grey-box cleanup; the propane bottles
are hidden, the cage is kept off the grass, and the light, palm and cage are added.

## Car-wash end-wall correction — 2026-11-04

The service door in `scripts/car-wash.js` is now on the ENTER end beside the
marked grass corner, rather than on the long banner-side wall. A 2.2 m partial
wall surrounds the door while leaving the main wash bay open. Both long walls
and the partial wall use solid masonry geometry with matching upper/lower block
textures on the outside, bay-facing sides, and exposed top/end faces. The west
finish extends past the original wall face, and the marked narrow grass strip
along the approach is covered by a grade-following concrete surface.
Regression test: `node --experimental-default-type=module tests/car-wash-dressing.mjs`.

## Live time and weather — 2026-11-02

The 3D scene now starts in **Live** mode: lighting follows the real sun (and
moon, with its real phase) over 1185 I-35 N in Central Time, and the current
weather comes from the National Weather Service (api.weather.gov — free, public
domain, no key) for the New Braunfels airport station KBAZ, with any active
alerts for the store shown as a banner. Cloud cover greys the sky and dims the
sun, rain and thunderstorms add rain streaks and lightning, fog closes in, and
the flag's motion follows the wind. Day / Golden hour / Night remain as fixed
presets. Demo parameters: `?at=2026-11-02T20:30-06:00` and
`?wx=clear|cloudy|overcast|rain|storm|fog`. Logic and tests:
`scripts/live-conditions.js`, `scripts/sun-position.js`, `tests/live-conditions.mjs`.

## Measured geometry (lidar/OSM) — 2026-10-29

`scripts/station-geometry.js` holds the measured numbers that size the 3D model.
Measurements were made in a local true-north frame around the store coordinate
from 2017 lidar (2.09 M points) and OSM, then compared with the screenshot-built
layout. Heights are above the forecourt slab.

| Element | Before (estimated) | Now | Basis |
|---|---|---|---|
| Canopy | 35.2 × 13.6 m, top 6.87 m | 32.4 × 12.8 m, top 5.40 m | Lidar roof returns 32.4 × 12.8 m, roof ~5.34 m; OSM 32.0 × 12.8 m |
| Canopy underside | 5.45 m | ~4.2 m (13 ft 9 in) | **Assumed** (lidar cannot see it); derived from a 0.85 m fascia — confirm with the posted clearance sign |
| Store | 21.4 × 16 m, top 5.36 m | 21.4 × 16 m, top 4.65 m | Footprint already matched (OSM wall 19.8 × 15.8 m, roof 21.2 × 17.3 m); lidar parapet ~4.65 m, roof deck ~4.09 m |
| Car wash | 7.7 × 10.9 m, 4.31 m | 8.6 × 11.3 m, 3.86 m | Lidar roof returns; OSM outline 8.1 × 11.5 m |
| Edelweiss Inn roof | ridge 8.0 m | ridge 9.2 m (steep roof, single storey kept) | Lidar roof p95 9.18 m |
| Site heading | −35° (visual estimate) | −40.81° | Rigid fit of store/canopy/car-wash centres to lidar footprints (residuals 0.4–1.3 m); world −Z = true north |
| Flagpole | 14.4 m | 20.3 m to the finial | Lidar slender object reaching ~20.3 m at the modelled flag position |
| Price pylons | ~15 m each, traced positions | SE 19.6 m and NE 12.2 m, both at their lidar positions | Lidar tall objects at the SE/NE corners, matching earlier research notes |
| Roads | traced from screenshots | OpenStreetMap centrelines in the fitted frame: SH 46→frontage ramp, frontage road, SH 46, I-35 (two carriageways ~21.7 m apart, 36 m deck), northbound frontage, both turnarounds | © OpenStreetMap contributors (ODbL), `scripts/osm-roads.js` |
| I-35 deck height | 6.2 m above the lot | 5.5 m; open span where OSM tags the bridges | Lidar deck top 201.7 m vs store ground 196.2 m |
| Street lights (frontage strip) | 8.6 m, traced | 12.3 m at two lidar positions | Lidar |
| Edelweiss Inn position | traced from screenshots, 85 m long | moved ~7 m onto its OSM outline, 77.3 m long; hotel parking, car row, drive and sign moved with it | © OpenStreetMap contributors (ODbL) |
| Neighbouring buildings | traced boxes (bagel shop 4.2 m, McDonald's 20 × 12 m, 5 m) | OSM outlines: Einstein Bros 5.3 m, two retail buildings to the west 5.2 m, McDonald's walls 3.9 m + roof band to 5.1 m | OSM outlines; lidar roof heights (p50) |
| Sun (Day/Golden) | fixed artistic positions | real solar position at the store coordinate for the visitor's date (`?date=YYYY-MM-DD` to pin) | NOAA solar position; Day = solar noon + 1 h, Golden = sunset − 40 min; Night unchanged |

**Still estimated:** storefront openings and signage (a straight-on storefront
photo is still needed), canopy underside, pump-island spacing, the traced ground
layout (forecourt, lawns, walks, parking), the inn's office end (the model
is not mirrored to match it), neighbouring building details and terrain (the site is still
modelled flat; lidar shows the lot ~2 m above the frontage road). The lidar is
from 2017; changes since then are not reflected in these measurements.

Regression: `node --experimental-default-type=module --loader ./tests/three-loader.mjs tests/measured-geometry.mjs`

## Reference-based site update

The scene uses the owner's October 2026 aerial/Street View screenshots for relative
placement, with the newer supplied Texaco references guiding dispenser styling.
The store coordinate in structured data is the screenshot's starred location:
29°42′1.8432″ N, 98°5′42.252″ W. Scene axes are a simplified site-local frame,
not a georeferenced map overlay. Dimensions and road geometry remain estimates.

- Widened the source store depth to approximately 14 m, retaining its 24 m frontage.
- Added the detached car-wash bay north of the store.
- Opened the frontage verge/sidewalk at both driveways and extended the cross street west.
- Added solid double-sided Techron pump headers, silver supports, dark column
  bases, waste stations, and short-end canopy branding.
- Added a **Site plan** camera (`?view=site`) for comparing relative placement.

No Google API key is included or required. No Google tiles are fetched. Never put
private API credentials in this public static site or commit them to the repository.

### Site orientation

The completed site group is rotated about world Y so the highway runs NE/SW.
The original visual estimate was -35°; it is now -40.81°, from a rigid fit of the
store, canopy and car-wash centres to 2017 lidar footprints (see "Measured
geometry" above). The ground layout itself is still traced, not surveyed. `?view=site` is north-up (world -Z); close-up
camera presets and HTML hotspot projections use the same local-to-world transform.
Rotation is applied after glTF fitting so world-space bounding boxes do not alter
the store dimensions during loading.

### Relative layout correction from the wider aerial

The wider owner screenshot makes the road/building relationship clearer: the
canopy and store sit diagonally (estimated 45°) to the frontage/cross-street grid.
`stationLayout` now groups those buildings, parking markings, lot lamps, detached
bay, and parked cars. Road traffic and roadside signs remain on the road grid.
The inn is perpendicular to the highway behind the store, not parallel to the
canopy. The outer lot has been reshaped around these footprints. The -35° global
heading is independent of this relative angle; neither angle is surveyed.

### Pump-bank correction from the close forecourt photo

Each of the four transverse islands now has a central column and a dispenser at
local x=-4 m and +4 m. Both banks face along the canopy length; each dispenser has
opposed numbered faces (1–16 overall). The earlier centre-line/tandem arrangement
is superseded. Islands, end bollards, waste cabinets and fuelling cars have been
adjusted to this paired layout. Spacing remains image-estimated.

### Fine-detail pass

`scripts/station-details.js` adds photo-estimated roof/soffit seams, fascia drip
edges, open-centre LED trim, column anchor hardware, safety boxes, all 16 round
position signs, windshield-wash equipment, bollard collars, slab joints,
underground fill covers, scored storefront pavement, entry mats, accessibility
markings and back-corner downpipes. Repeated detail meshes use instancing.
`assets/pumptex/body_texaco_albedo.png` is a derived paint/decal texture; the
original blue source texture is retained unchanged. Silver material metalness
is reduced for readable daylight rendering without an environment map.

Validation:
- `node --experimental-default-type=module tests/station-details.mjs`
- Inline JavaScript syntax and `git diff --check`.
- Headless Chromium: scene readiness, no JS/console errors, desktop Pumps view,
  Night control and mobile Site plan control. Browser tooling stays outside Git.

Small hardware and accessibility markings are visual modelling details, not an
as-built inventory or a claim of accessibility-code compliance.

### Forecourt accuracy follow-up

Fuelling cars now park parallel to the dispenser faces (across the canopy),
rather than pointing nose-first at the pumps. The generic high-contrast pavement
photograph is no longer used: the lot and aprons share a deterministic, subtle
broom-finished concrete texture, with separate slab-joint geometry. Source white
siding is replaced with an estimated limestone-course material, window frames
use a lower-metalness aluminum finish, and the red store fascia carries the name.
These are reference-led improvements, not an exact reconstruction of the shop's
openings or signage. A straight-on storefront photograph with doors and windows
unobstructed is still needed for those dimensions and placements.

Regression: `node --experimental-default-type=module tests/forecourt-alignment.mjs`

### Supplied pump and canopy design (reference-specific replacement)

`scripts/reference-design.js` replaces the generic OBJ pump and source canopy.
The eight reference-specific dispensers have silver frames, swept red/white
Techron graphics, red star cabinets, black terminals, LCD/payment/grade controls,
nozzle holsters, and hanging hose geometry. The canopy now uses white long-side
fascia, a low red ribbon, a black top cap, red end faces, raised TEXACO letters,
upright star roundels and tan masonry columns. The freestanding advertising
panels and three forecourt light poles were removed per the owner's markup.
The existing site footprint, paired pump positions, and local/geographic
orientation are retained. This is a reference-led design, not fabrication CAD.

Validation:
`node --experimental-default-type=module --loader ./tests/three-loader.mjs tests/reference-design.mjs`
plus the existing detail/alignment tests and a Chromium load/render check.

The newly vendored FontLoader/TextGeometry are Three.js r160 (MIT; see
`vendor/LICENSE-three.txt`). Helvetiker Bold is sourced from the same release;
its embedded Magenta/MgOpen font license is also in `assets/fonts/LICENSE.txt`.
All new assets are self-hosted. No Google API key is required or included.

### Owner-marked side landscaping

`scripts/store-side-landscape.js` adds connected raised sidewalks, a curbed grass
strip, a screened dumpster pad with gates and a lidded dumpster, and a 14 m pole
with an approximately 5.4 × 3.6 m Texas flag. The flag uses a locally drawn
blue/white/red single-star texture and animated cloth geometry anchored at its
hoist edge. A night uplight is attached to the pole; reduced-motion preferences
hold the flag still. The side parking markings are removed from the new grass
and the nearby pickup is moved clear of the outer walkway. Placement follows the
owner's annotated screenshot; measurements remain approximate.

Select **Flag & grounds** or use `?view=grounds` to inspect the new area.
Test: `node --experimental-default-type=module tests/store-side-landscape.mjs`.

### Flat-aerial recalibration (supersedes the earlier estimated road layout)

`scripts/reference-plan.js` contains the shared image coordinates and conversion
used by the store, canopy, wash, dumpster, signs, pavement and surrounding roads.
The basis is the supplied flat `Screenshot_20261028-111913_Chrome.jpg`, normalised
to 1256 × 1568 pixels. Four canopy corners anchor the image-to-building transform;
the tilted Maps images are not mixed into this ground-plane calibration.

- Approximate canopy footprint: 13.6 × 35.2 m; store: 16 × 21.4 m.
- Separate traced concrete forecourt, short dumpster approach, curved pedestrian
  sidewalk and grass islands replace the incorrect vehicle loop behind the store.
- The car wash has its own aerial-derived rotation rather than inheriting the
  storefront's heading. The screened dumpster is behind the store; the requested
  silver flagpole and animated Texas flag remain beside it.
- The frontage road curves independently of the station. I-35 is substantially
  farther east, with the cross street passing beneath its raised deck. Traffic
  follows the actual generated road curves rather than straight offset lanes.
- The hotel has a rear parking row and drive aisle, wheel stops and a frontage
  entrance. Nearby coffee/shop/McDonald's buildings remain approximate massing.
- **Aerial plan** (`?view=site`) aligns the display to the supplied close Maps comparison (hotel left, I-35 below). This is
  not a surveyed north-bearing claim. Clouds are suppressed in overhead views.

Road/pavement boundaries are visually traced estimates. The scale, hotel shell,
lane markings, neighbouring buildings and storefront openings are not surveyed,
Google-tile-georeferenced or an exact architectural reconstruction. No visitor
API key or remote map service is required.

Regression checks:

```sh
node --experimental-default-type=module tests/site-circulation.mjs
node --experimental-default-type=module tests/store-side-landscape.mjs
node --experimental-default-type=module tests/station-details.mjs
node --experimental-default-type=module tests/forecourt-alignment.mjs
node --experimental-default-type=module --loader ./tests/three-loader.mjs tests/reference-design.mjs
```

The checks include the four calibration anchors, road separation, clear hotel
parking/aisle spacing, concrete rear access, pump details and finite flag geometry.
A headless Chromium Aerial plan render is also checked for browser errors; these
checks do not establish photographic or survey accuracy.

### Startup and mobile rendering

Slow startup no longer triggers a permanent failure overlay. The loading screen
shows retry/simple-site options after 30 seconds; actual import/WebGL failures
show the fallback immediately. Successful first-frame rendering clears both
loading and stale fallback overlays. Mobile rendering caps pixel ratio at 1.25
and uses 1024-pixel sun shadows (desktop: 1.5 and 2048 respectively).

Regression: `node tests/startup.mjs`. Chromium checks also exercised a 390 × 844
high-DPI touch viewport, view buttons, and a deliberately blocked module request.

### Close aerial comparison corrections

The grass beside the canopy now has an uninterrupted curb; the main forecourt
opening is at the end of that island, not through the fuel-fill apron. Hotel
parking uses the image polygon and angled car row, with matching wheel stops and
walk, rather than an oversized rectangular pad. Motel massing includes recessed
room frontage and projecting cross gables, with doors/windows and timber details.
These roof/room details are still visual approximations, not measured elevations.
The cross-street median is continuous, the lane markings remain above pavement
in the depth buffer, and asphalt no longer has repeated artificial dark blotches.
Neighbouring lots are included as approximate traced pavement footprints.

### Marked forecourt cleanup

Removed all four blank freestanding advertising boards (including their posts
and bases) and all three standalone lot-light poles. Recessed canopy lights,
public-road lights and roadside Texaco price signs remain. Canopy end logos use
upright outward-facing circular meshes instead of rotated cylinder-cap textures,
so the star and T read upright from either end. The reference-design regression
checks both face orientations and the absence of the removed objects.

### Dumpster, rear grass and roof-mounted flag lighting

The enclosure is shifted 1.2 m toward local left, with grass strips behind the
store and enclosure, keeping the pad and gate clear. Rooftop equipment now seats
on the fitted store roof height rather than a fixed guessed elevation. A visible
roof-corner floodlight tracks that roof height and aims upward at the flag; it
lights at night. The silver pole remains unchanged. Cloth motion combines slow
gusts, travelling folds, changing wind direction, sag and faster free-edge flutter,
while keeping the hoist edge pinned and honoring reduced-motion preferences.
Regression tests check clearances, roof height, fixture aim, night activation,
anchoring and finite animated coordinates over long animation times.

### Roadside obstacle clearance

Legacy straight-road streetlight placements are removed. Streetlights, trees and
shrubs now check their full footprint (including lamp arms / tree canopies) against
the rendered road triangles plus a 0.5 m buffer. Checks cover both frontage roads,
I-35, the cross street, rear access and driveway/hotel aisle surfaces. Conflicting
decorations are omitted rather than arbitrarily pushed into another driveway.
Regression: `node --experimental-default-type=module tests/road-clearance.mjs`.

### Store-side aerial landscaping

The top-down references now drive separate curved/polygonal grass pockets and
walks rather than a rectangular sidewalk frame. Rear grass stays outside the
store footprint; the tan rear walk bends around the shifted dumpster instead of
crossing its enclosure. A front-door walkway, side-wall walk, curved side
connector and car-wash approach are linked, with a small curbed planted island
beside the accessible approach. The dumpster gate and parking bays stay open.
The requested silver pole, animated flag and roof-mounted spotlight are retained.
These are visually fitted outlines, not survey/accessibility-certified dimensions.
Browser verification: Aerial plan renders with no JavaScript errors or fallback.

The store now also has a 1.45 m wall-hugging sidewalk on the north and rear
walls and both exposed south-wall sections, joined to the existing storefront
walk. The south-wall segment directly behind the dumpster is deliberately left
unpaved across the full pad width. Adjacent rear grass was trimmed back to avoid
covering the new walk; overlapping old storefront slab geometry was removed.

The owner's green-marked screenshot defines two additional lawn strips: the
car-wash-facing side of the store and the rear wall outside its sidewalk. These
are explicit polygonal grass surfaces, replacing the smaller rear-lawn overlay;
wall-side concrete, the outer curved walk and dumpster access remain clear.
Grass uses depth bias to prevent underlying forecourt concrete bleeding through.

### Car-wash / accessible-approach correction

Removed the owner-crossed small planted island beside the accessible bay,
including its curb; the larger marked wall-side grass strips remain. Car-wash
position now uses measured roof corners in the same 111913 flat image as the
canopy and pavement. Its approximately 7.30 × 11.23 m footprint and -0.722 rad
rotation supersede the rejected second-image placement. Regression:
`node --experimental-default-type=module tests/car-wash-placement.mjs`.

### Shared-image car-wash and pavement retrace

All four wash roof corners are stored as source pixels in `reference-plan.js`.
Their converted centre, mean opposing-edge dimensions and heading define the
wash model; the regression checks the rectangle against each image corner.
The invented rear vehicle loop is removed. The forecourt ends along the curved
pedestrian path, with only a short service approach to the dumpster gate.
Frontage-road curvature and hotel-driveway endpoints have been retraced closer
to the source; both driveway tips are checked against the rendered road surface.
The source-image overlay and browser Aerial plan were inspected. Screenshot
resolution, perspective and assumed canopy scale still preclude survey accuracy.

### Owner-selected 111922 local reference (current local layout)

The owner selected `Screenshot_20261028-111922_Chrome.jpg` as authoritative for
the immediate station layout. `scripts/reference-close.js` stores its normalised
pixel outlines and a joint eight-corner store/canopy calibration. The car wash,
connected wash apron, forecourt, grass islands, pedestrian path and entrances
now use that image. An adapter expresses them in the existing scene frame;
wide-image context remains for the surrounding highway/hotel. The deliberately
shifted dumpster and its walking bypass retain the owner's custom placement.

**Reference** (`?view=reference`) is a close overhead comparison view with markers
hidden; **Aerial plan** remains the wider surroundings overview. Browser rendering
was checked without JS errors. `tests/reference-close.mjs` checks eight anchors
and consistency of the image-frame conversion; it does not prove survey accuracy.
This section supersedes the earlier 111913-only local-placement notes.

### Owner-painted broader pavement envelope (091341 markup)

The latest markup overrides the narrow aerial forecourt boundary for rendering:
a single continuous concrete apron now extends outside the curved rear walk,
wraps behind the store/car wash and broadens around the south sign/entrance.
Wall-side sidewalks and planted pockets remain separate raised surfaces. The
expanded apron is included in decoration clearance, so legacy trees/shrubs/poles
cannot be left in the newly paved area. This is an owner-directed layout change,
not a claim that the larger envelope was surveyed from the aerial.
Regression: `node --experimental-default-type=module tests/owner-pavement.mjs`.
