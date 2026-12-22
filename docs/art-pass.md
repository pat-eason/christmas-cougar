# Christmas Cougar art pass

Pair this review with [the art direction](art-direction.md). Aim for a 2003–2005 console release. Preserve chunky silhouettes, soft lighting, painted shadows, expressive faces and the contrast between domestic warmth and the winter night. Judge the work at gameplay distance and low resolution. Keep collision, interaction points and escape routes stable.

## Priorities

1. Give repeated apartments identities through palette, furnishings and signs. Make floor numbers, door plaques, wreaths and mats useful in a chase. Explore family, elderly collector, musician, recent arrival, Christmas fanatic and Scrooge households.
2. Replace slab doors with recessed panels and stronger surrounds. Deepen window sills and add frost, reflections, snow and curtain folds.
3. Paint contact shadows, worn paths, fabric seams and broad colour variation into surfaces. Keep corners cooler and darker than hearths. Protect hiding-place readability.
4. Give the mansion Victorian grandeur with carved stairs, brass, portraits, ceiling roses, pilasters and extravagant Christmas decorations.
5. Shape furniture around use. Sag cushions, bulge pillows, drape quilts, deepen drawers, taper legs, lean books and exaggerate CRT casings.
6. Differentiate exterior silhouettes. Give the house a porch and family garden, the mansion a columned entrance and dormers, and the apartments a canopy, signage, fire escapes and rooftop utilities.
7. Tell the story of an interrupted Christmas Eve through toys, drawings, parcels, discarded wrapping, uneven garlands and handmade ornaments.
8. Preserve the cougar's face. Emphasize shoulders, waist, haunches, paws, cheek and chest tufts, saddle and tail brush from the chase camera.
9. Keep kids toy-like. Add blush, hair highlights, relaxed fingers, stronger heels and soles, folds at joints and fuller cuffs. Explore robes, nightshirts, slippers and mismatched socks.
10. Reserve tile grids for utility spaces. Use plaster, perimeter shading, woodwork and ornamental trim elsewhere.

## Production checks

Prefer broad vertex colours, small painted textures and economical geometry. Start with 32–64 px for small props, 128–256 for furniture, clothing and repeating surfaces, 256–512 for faces and 512–1024 for backdrops. Avoid realistic fur, glossy physically based materials and heavy post-processing.

Check rear silhouettes in motion, first-person room recognition, door swings and dark routes. Refresh map previews after changing furniture or architecture. These are design goals, not a record of completed assets.

## In-game checks

![Apartment 2A at eye level with frosted glass, floral wallpaper and a patterned rug](media/flat-2a.webp)

The ten households use [individual decoration settings](../src/maps/flat-styles.ts). Keep the unit plaque legible from the hall and the windows brighter near the snowy sill. Check doors on both sides of the corridor because their hinges face opposite directions.

![Mansion hall with six-panel doors and brass stair details](../public/maps/mansion-in.webp)

Check the runner borders, posts and panel highlights at menu size. Run `node scripts/map-shots.mjs` to refresh the map previews.

## Landing and light checks

| Gallery landing | Closed entrance |
| --- | --- |
| ![Railings around both stair openings](media/manor-gallery.webp) | ![Double doors meeting at the centre](media/manor-door.webp) |

The landing rails follow the existing movement barriers. Leave the uphill end open. Omit the side rail where the upper room ends against a wall.

| Door shut | Half open | Fully open |
| --- | --- | --- |
| ![Dark foyer](media/manor-spill0.webp) | ![Sliver of light](media/manor-spill1.webp) | ![Warm light from the living room](media/manor-spill2.webp) |

The light grid projects a soft pool into the adjacent room. Its width follows the opening and its direction follows the nearest ceiling fitting. The pool fades over five metres. This is a single doorway approximation. Light from the hall, windows and Christmas decorations helps navigation but cannot unlock a search.

| Lights out | Flashlight | Table lamp |
| --- | --- | --- |
| ![Dark nightstand](media/manor-off.webp) | ![Flashlight on the drawer](media/manor-beam.webp) | ![Lamp illuminating the bedside](media/manor-lamp.webp) |

Measure horizontal distances to the nearest edge of the furniture. The radius of useful search light is 5 m for overheads, 2.8 m for floor lamps and 1.7 m for table lamps. The child must also be within reach. See [the gameplay rules](../src/sim/illumination.ts) and [lighting tests](../tests/lighting.test.ts).
