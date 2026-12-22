# Scale and staging review

## Changes and verification

The characters and room footprints retain their original scale. The kid's standing camera is now 1.12 m high, 7 cm above the modeled eyes. Crouching stays at 0.80 m. Each flight now has 16 steps at 18.75 cm per rise. The stair mesh and foot placement use the same count. Wall caps and lintels stop 5 mm short of the floor above.

| Maple Court entrance | Sewing room | Frostwood dining area |
| --- | --- | --- |
| ![Bench, coats and shoes](media/scale/entry-after.webp) | ![Sewing machine and fabric](media/scale/sewing-after.webp) | ![Seating at the table](media/scale/chairs-after.webp) |
| **Rooftop work light** | **Manor bathroom** | **Manor gallery** |
| ![Caged work light](media/scale/roof-after.webp) | ![Unbroken bathroom tile](media/scale/floor-after.webp) | ![Carpet between landing rails](media/scale/gallery-after.webp) |
| **Manor bedroom** | **Dining hall** | **Nursery** |
| ![Double bed and bench](media/scale/bed-after.webp) | ![End chairs and sideboard](media/scale/dining-after.webp) | ![Play mat and toys](media/scale/nursery-after.webp) |

Both main bedrooms have wider beds. Maple Court keeps four children's beds for the opening animation. Each apartment has two dining chairs. The manor also has more conservatory windows, grouped plants, a music stand and varied portraits.

Reviewed 18 new views across the three maps at standing eye height. The tile and carpet no longer show wall caps in the sampled views. The [staging tests](../tests/staging.test.ts) check primary furniture footprints on every floor with 1 cm tolerance. Decorative meshes and animated objects still need visual checks.

## Original review before the changes

The measurements, counts and screenshots below document the baseline.

![Bareheaded cougar and kid standing at the mansion entrance](media/scale/pair.webp)

### Proportions

Measured in metres in the running game. The character measurements use the visible body meshes in a sampled standing pose, excluding outlines and shadow cards. Hair, whiskers, the tail and hats can extend past collision bodies. The measurements below are approximate.

| Feature | Measurement | Assessment |
| --- | --- | --- |
| Kid | 1.40 to the top of the default hair, about 1.56 with a nightcap | The oversized head and short limbs read clearly next to the adult-sized door. |
| Kid's eyes | 1.05 modeled, 1.30 standing camera, 0.80 crouch camera | The camera is about 25 cm above the eyes. Try 1.10–1.15 standing and check sightlines over counters and the first-person hands before changing crouch height. |
| Cougar | 1.38 to ear tips, 1.50 with Santa hat, about 2.30 nose to tail in the sampled pose | The high head and long tail sell the threat. Keep the large paws and the current size. |
| Doors | 1.00 single or 2.00 double opening, 2.20 high, knob at 1.02 | Good match for the modeled kid's reach and face. A single door leaves 0.28 m beyond the cougar's 0.72 m collision diameter before frame trim. |
| Stairs | 3.00 rise in 12 steps, 0.25 per step, tread depth 0.33–0.42, rail top about 0.93 | The steps look steep beside a kid. If changing the count, retest paw placement, camera bob and footfall timing together. |
| Dining set | 0.81 tabletop, roughly 0.55 padded seat | The 0.26 difference reads well. Use these dimensions for additional chairs. |
| Bed and bedroom | 1.32 × 2.17 including finials, mattress top about 0.62, nightstand 0.61 | The bedside surfaces agree. The same single bed feels undersized in the parents' rooms. |
| Kitchen | 0.93 worktop, 2.00 fridge | The worktop should be just below the kid's eyes. The current camera gives a much clearer view over it. |

### Highest priority defect

Lower-storey wall tops show through the floor above. In [level.ts](../src/render/level.ts) the slab reaches exactly the next floor plane. The same applies to door lintels. In rooms with different layouts above and below, competing surfaces form lines across carpet and tile. Stop the walls and lintels at the underside of the ceiling, then check the following views at several angles. Preserve the actual stair openings.

| Mansion bathroom | Mansion gallery |
| --- | --- |
| ![Brick and trim visible through tile](media/scale/floor.webp) | ![Strips crossing the red gallery carpet](media/scale/gallery.webp) |
| House living room | House upstairs bedroom |
| ![Line below the sofa](media/scale/living.webp) | ![Strip along the foot of a bed](media/scale/timmy.webp) |

Also visible in the mansion master bedroom and the [house parents' bedroom](media/scale/parents.webp). The apartment's repeated floor plan largely avoids this particular conflict.

## Stage decoration

| Map | Gross indoor grid area by floor | Furniture | Additional placements |
| --- | --- | ---: | ---: |
| Maple Court | 252 / 252 / 252 m² | 81 | 296 |
| Frostwood Arms | 448 / 448 / 448 / 48 m² | 156 | 561 |
| Hollyhock Manor | 640 / 640 m² | 101 | 401 |

Areas count indoor room rectangles before taking out stair openings and furniture. Placement counts include outdoor items, ceiling fittings and individual runner sections. They do not measure visual density.

### Maple Court

The living room, kitchen and dining room have the clearest connections between furniture and activity. The 18 × 14 m indoor footprint per floor makes this a large suburban home. Both halls span 84 m² each, including stair space. Keep the routes clear and give the entrance a bench, boots and coat storage. The sewing room has a computer desk but no obvious sewing station. Add a low-poly machine and folded fabric. Both named children's rooms have two beds, while the parents have one single. Preserve usable hiding spots when varying the beds.

### Frostwood Arms

| Furnished flat | Rooftop |
| --- | --- |
| ![Table without seating and repeated wall art](media/scale/flat.webp) | ![Fabric shade and cardboard boxes outside](media/scale/roof.webp) |

All ten flats have a 36 m² combined living room and kitchen, a 25–30 m² bedroom and a 15–18 m² bathroom. Mirroring the plans is convincing for an apartment block. Every flat has a table and none has dining chairs. Tuck one or two under each table, away from chase routes. Vary the repeated Santa prints, add different food preparation props, and vary the bedside clutter. Replace the indoor floor lamp beside the rooftop boxes with a caged work light. Keep its switch, search radius and location.

### Hollyhock Manor

| Dining hall | Master bedroom |
| --- | --- |
| ![Four chairs at the centre of a very large dining hall](media/scale/dining.webp) | ![Single bed and small rug in a large bedroom](media/scale/master.webp) |

The entrance and gallery establish the scale well. The dining hall and master bedroom are **120 m² each**. The dining hall has four chairs at two joined tables. Add end chairs and a sideboard. Group a wider bed, paired nightstands and a bench around a larger rug in the bedroom. Give the 96 m² nursery a recognizable play area. The conservatory would benefit from a bank of plants and larger areas of glazing. There are 21 placements of the portrait model. Mix portrait subjects and frame shapes. Firewood baskets also appear in the music room, conservatory and kitchen, which have no fireplace. Substitute sheet music, gardening supplies and cookware.

## Scope of verification

Checked all three runtime maps in lit conditions using a fixed seed of 7. Reviewed 20 room views at standing camera height, three cougar chase views, a character lineup and targeted floor views. Compared the exported bounds of all 338 primary furniture placements. No pair of primary furniture bounds overlapped by more than 1 cm on all three axes in the sampled layouts. The scene check also covered 1,258 additional placements. Spot checks of support heights for lamps, mugs, books and other tabletop objects found no obvious floating group. Bounds cannot establish that every decorative mesh, moving door, animation or costume clears every other surface.
