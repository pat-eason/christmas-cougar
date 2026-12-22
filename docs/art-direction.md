# Art direction: a sixth-generation game

Target: something that could have shipped on PS2 or GameCube around 2002–2005.
Soft picture, chunky exaggerated shapes, painted textures, a few strong coloured
lights. Check new work against this file and the [model and environment review](art-pass.md).

Images below are linked from their source pages, not copied into the repo. They
belong to their publishers and are here as reference only.

## Reference board

| Image | What to take from it |
| --- | --- |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/4/4f/Poltergust_3000.jpg/250px-Poltergust_3000.jpg) | **Luigi's Mansion** (GameCube, 2001). The room is near-black at the edges with one saturated subject in it. Teal rug with a bold border, warm hearth behind, furniture that leans and bulges. Silhouettes read before detail does. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/9/93/Grabbed_by_the_Ghoulies_gameplay.jpg/250px-Grabbed_by_the_Ghoulies_gameplay.jpg) | **Grabbed by the Ghoulies** (Xbox, 2003). Comic horror: cold blue rooms against warm skin and clothing, big hands and feet, dark edges on characters, chunky stonework painted into the texture. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/7/78/Sly-stealth.jpg/250px-Sly-stealth.jpg) | **Sly Cooper** (PS2, 2002). Cel bands plus ink. Night is teal and green, not grey. Lamps paint big soft pools. Interactive spots sparkle. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/5/59/JakAndDaxterPrecursorGameplay.png/250px-JakAndDaxterPrecursorGameplay.png) | **Jak and Daxter** (PS2, 2001). Very soft picture, gentle gradients, saturated colour, haze with distance. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/c/cc/Haunting_Ground_screenshot.png/250px-Haunting_Ground_screenshot.png) | **Haunting Ground** (PS2, 2005). Blue-violet night, street lamps that bloom, grime and stone courses in the textures. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/a/ae/Ico_gameplay.jpg/250px-Ico_gameplay.jpg) | **Ico** (PS2, 2001). Washed bloom, baked shadow gradients on big surfaces, scale sold by light. |
| ![](https://thumb.wikimedia.org/wikipedia/en/thumb/e/e3/Bully_Scholarship_Edition_screenshot.png/250px-Bully_Scholarship_Edition_screenshot.png) | **Bully** (PS2, 2006). Hazy winter air, low-resolution ground textures, simple blob-like shadows. |

Source pages: [Luigi's Mansion](https://en.wikipedia.org/wiki/Luigi%27s_Mansion),
[Grabbed by the Ghoulies](https://en.wikipedia.org/wiki/Grabbed_by_the_Ghoulies),
[Sly Cooper](https://en.wikipedia.org/wiki/Sly_Cooper_and_the_Thievius_Raccoonus),
[Jak and Daxter](https://en.wikipedia.org/wiki/Jak_and_Daxter:_The_Precursor_Legacy),
[Haunting Ground](https://en.wikipedia.org/wiki/Haunting_Ground),
[Ico](https://en.wikipedia.org/wiki/Ico),
[Bully](https://en.wikipedia.org/wiki/Bully_(video_game)).

## Why the hardware looked like that

- About 4 MB of video memory held frame buffers and textures together, so
  textures were small and often palettised.
  ([Copetti, PS2 architecture](https://www.copetti.org/writings/consoles/playstation-2/))
- Fixed-function, Gouraud-shaded pipeline with no pixel shaders: lighting was
  smooth across faces and much of the shadow was painted or baked in.
  (same source)
- Output was 480i/576i. Many games blended neighbouring lines to stop interlace
  flicker, which softened everything.
  ([PSX-Place thread](https://www.psx-place.com/threads/flicker-filter.29851/))
- The video stage could blend two frame buffers, used for trails and glow.
  ([Copetti](https://www.copetti.org/writings/consoles/playstation-2/))

## Rules for this game

| Area | Rule |
| --- | --- |
| Resolution | Default to 448 lines, upscaled smoothly. Higher settings are optional. |
| Picture | Vertical line blend, soft bloom, faint dither. No hard pixel edges. |
| Textures | 128 px at most, bilinear with mipmaps, hand-painted detail. No normal maps or gloss maps. |
| Shadow | Real shadows from lamps and moonlight, with corners baked darker and blob shadows underfoot. |
| Light | Cool blue-violet ambient, warm amber lamps, one accent per room. Lamps get glow halos. Never flat black. |
| Shape | Chunky and bevelled, slightly exaggerated: fat legs, big knobs, overstuffed cushions. |
| Budget | Characters about 3,000–6,000 triangles. A furniture piece a few hundred to 1,500. |
| Ink | Characters only. Rooms stay un-inked so players stand out. |

## Lighting

The look to hit is a lit horror room, not an evenly lit cartoon one.

| Source | What to take from it |
| --- | --- |
| **[Splinter Cell](https://en.wikipedia.org/wiki/Tom_Clancy%27s_Splinter_Cell_(video_game))** (2002) | Light is a game piece: hard-edged shadows, clear pools, and darkness you can [read at a glance](https://pcgamer.com/games/sim/the-director-of-the-best-splinter-cell-game-reckons-that-modern-lighting-engines-are-making-stealth-games-so-much-harder-to-read). |
| **Resident Evil** (GameCube era) | Art direction, from memory: one warm source per shot, cold fill, deep corners, shafts from windows. |

### How this game does it

- A few direct lights per view with real shadows (`src/render/lighting.ts`).
  Furniture shadows are drawn once and kept; character shadows redraw.
- Ceiling lamps pool downward and share their brightness within a room, so
  overlapping lamps do not wash the shadows out.
- Moonlight is traced through each window, mullions included, with a faint shaft.
- A light stays inside its own room.
- Switching a lamp off removes its light, so it matters for hiding.
- Unlit rooms stay blue and readable, never black.

## Room references

Original layouts and models; these are for what belongs in a room.

### Mansion

Seen in [Wikimedia Commons photos of Victorian drawing rooms](https://commons.wikimedia.org/w/index.php?search=victorian+mansion+drawing+room+interior+photograph&title=Special%3AMediaSearch&type=image):
red damask walls, tall dark wood wainscot, coffered ceiling with ribs, carved
chimney piece with mirror over it, gilt-framed paintings, busts on stands,
glass-shaded floor lamps, heavy floor-length drapes, patterned parquet, a tall
white-lit tree by the window. Also: [chandeliers, grand stair, wainscot under
plaster](https://buildingsofnewengland.com/2022/12/23/the-elms-stair-and-gallery-hall-1899/).

### Apartment

[Commons photos](https://commons.wikimedia.org/w/index.php?search=apartment+interior+kitchen+living+room&title=Special%3AMediaSearch&type=image):
plank floor, galley kitchen with upper cabinets and breakfast bar, a compact
dining set, one long sofa with cushions, low TV unit, floor lamp, wall shelves,
air conditioner high on a wall, plain pale walls broken up by a few frames.

### Suburban house at Christmas

[Christmas living room ideas](https://www.homesandgardens.com/interior-design/christmas-decor-ideas-2025):
mantel garland and stockings, layered rugs, throw cushions and blankets, a tree
full of mismatched ornaments, wrapped presents, framed family photos, wreaths.

### Dressing method

Cluster clutter as one large, a few medium, several small. Every object should
say something about who lives there; keep walkways clear so hiding and chasing
still read.

## Faces

Sixth-generation faces were rarely modelled in detail. The head is a smooth
shape and the features are art on top of it, or a few targets blended between.

| Source | What to take from it |
| --- | --- |
| **Wind Waker** ([how Link's face works](https://medium.com/@gordonnl/links-expressions-eb7beae2c62c)) | Eyes, brows and mouths are flat pieces on a smooth head, swapped to change expression. The nose is tiny. |
| **Kingdom Hearts** ([Sora](https://en.wikipedia.org/wiki/Sora_(Kingdom_Hearts))) | Big outlined eyes with a heavy upper lid, a clean mouth line, a small chin, hair in pointed clumps. |
| **Sly Cooper**, **Jak and Daxter** | Mascots act with the whole head: one brow up, a half-lidded smirk, a huge double take, then a hold. Naughty Dog blended [asymmetrical face targets](https://www.awn.com/print/animationworld/animating-games-naughty-dog-style). |

### How this game does it

- Kids: painted eyes, brows and mouth on a skin-tight sheet (`src/render/face.ts`).
  Expressions swap; they do not morph.
- Cougar: keyframed clips of a face pose (`src/render/cat-face.ts`): lids, pupils,
  brows, jaw, lips, ears and skull squash. Big reactions wind up, overshoot, hold
  and settle. Brows move one at a time.
- Clips: idle smirk, stalk, hunt, sniff, double take, roar, pounce, gloat, claw,
  lick, dizzy, shaking it off.

## The cougar's mouth

References, looked at side by side while building it:

| | What to take from it |
| --- | --- |
| ![](https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6d/Cougar_Yawn%21_%288017461400%29.jpg/330px-Cougar_Yawn%21_%288017461400%29.jpg) | **[A puma yawning](https://commons.wikimedia.org/w/index.php?search=puma+yawn&title=Special:MediaSearch&type=image)**. The jaw hinges far back, under the ear. The chin is white and deep. The lips are black. A sheet of cheek stretches between the jaws. The muzzle is white with a black patch where it meets the cheek. |
| ![](https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6b/Cougar_Yawn.gif/330px-Cougar_Yawn.gif) | **The same from behind** (USGS). The jaw is slim along its length and all its weight is at the chin. |
| [Puma skulls](https://commons.wikimedia.org/w/index.php?search=puma+concolor+skull&title=Special:MediaSearch&type=image) | One long canine at each front corner with six tiny incisors in a row between them, then a gap, then cheek teeth. The lower canines close *in front of* the upper ones. |
| [Rajan](https://slycooper.wiki.gg/wiki/Rajan) and [Neyla](https://slycooper.wiki.gg/wiki/Neyla), *Sly 2* (PS2, 2004) | The cat is in the muzzle and the chin. Dark lips draw the expression; everything else is left out. |

How this game does it:

- The anatomy is real and the sizes are not. Canines are about twice life size and there are fewer cheek teeth.
- The jaw is one sculpted piece (`cougarJaw`). Gums, tongue and lower teeth are set into it and ride with it.
- The black of the lips is painted into the skin of the pads and the jaw. It is never a separate line, which would float.
- The cheeks are the only part that deforms: each point turns with the jaw by how low it sits.
- A big open mouth also lifts the head and brings it forward, as a real roar does, which keeps the jaw clear of the collar.

## The street behind the menus

`src/render/outdoors.ts`. The menus have their own night, because the game's lighting only knows about rooms.

- **One moon does the work.** It hangs in view, low and behind everybody, so every shadow falls towards the camera.
- **Cold against warm.** Snow and sky stay blue; lamps and windows are the only orange.
- **Trees are painted cards**, the way the hardware did foliage: one bough on a cut-out texture, bent and repeated in rings, and lit as a single soft cone.
- **Air.** Distance fades to the colour of the horizon, faster near the ground, with two painted ranks of forest behind that.
- **Evidence.** A shovelled path, paw prints out of the trees, bare footprints from the gate.

## Hair

Named for the cuts in Wikipedia's [list of hairstyles](https://en.wikipedia.org/wiki/List_of_hairstyles): crew cut, side part, shaggy, mid length, curly, long, ponytail, pigtails and braids.

- **Few, thick locks.** Each cut is a handful of chunky shapes with a clear outline, so that it reads from across a room.
- **Hats press hair down.** Anything above the brim is tucked inside the hat, so nothing pokes through.
- **Only loose hair moves.** Ends lag behind the head and settle. Wind reaches them outdoors, such as on the apartment roof and balconies.

## The cougar's voice

Cougars cannot roar. They scream.

- Recordings of wild pumas put the peak pitch of their calls at roughly 1.1 to 1.45 kHz ([Biota Neotropica](https://www.biotaneotropica.org.br/BN/article/view/996), [Canadian Field-Naturalist](https://canadianfieldnaturalist.ca/index.php/cfn/article/download/1919/1843/7554)).
- The game's scream starts near 1.3 kHz and falls to about 1 kHz. `scripts/scream.sh` makes it by raising an earlier take and laying a rasp over it.

## Menus

The model is the main menu of [*Super Smash Bros. Melee*](https://www.ssbwiki.com/Mode) (GameCube, 2001).

- A few big words on stepped slabs, never a list of everything.
- A strip along the bottom says what the choice does and what is behind it.
- Characters are chosen on stage, under a spotlight, with a player marker overhead.
- The briefing before a round is the exception. It copies a modern military shooter with a straight face, because the job is finding your shoes.
