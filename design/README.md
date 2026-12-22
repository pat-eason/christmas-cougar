# The Christmas Cougar

Santa brings presents to good kids. For the others, he sends a cougar. This system covers every menu, prompt and overlay in the game.

The UI is a sheet of **chunky stickers** laid over a snowy night: thick ink outlines, a hard drop edge, a little gloss, and enough bounce to feel like a platformer from the PS2 and GameCube years.

## Voice

Deadpan Christmas menace. The game is cheerful about terrible things.

- Sentence case everywhere. Capitals only for meter labels and shouted impact words.
- Buttons say what happens: `Practice as a kid`, `Skip the headstart`, `Climb out`.
- Status reads like a list Santa keeps: `Loose`, `Hiding`, `Mauled`, `Escaped`.
- Jokes belong in tips, results and comic words. Controls and objectives stay plain.

## Construction

Every solid piece is built the same way:

1. A `3px` outline in `ink` (`4px` on panels). It matches the outline around the 3D characters, so UI and world read as one drawing.
2. A hard drop edge straight down in `ink` or the piece's deep colour. No soft glows as the only separation.
3. A top highlight: a pale gradient or a curved glint.
4. Radius by size: `radius-sm` keys, `radius-md` buttons and slots, `radius-lg` panels, `radius-pill` prompts and meters.

Signature details, each used in one place only:

- **Snow cap**: menu panels.
- **Paw cursor**: the focused menu button.
- **Gift tag**: objectives, the naughty list and tips.
- **Bauble**: the timer.
- **Candy stripe**: meter fills.

## Colour

Night blues carry the surfaces; `snow` and `frost` carry text. Each accent has one job:

| Token | Means |
| --- | --- |
| `berry` | focus, danger, the hunt |
| `gold` | key items, the ready state, headings |
| `holly` | done, escaped, stamina |
| `ice` | breath |
| `ember` | noise |
| `magic` | the cougar's sense |

Never rely on colour alone: done objectives are ticked and struck through, mauled kids are crossed out and stamped, meters carry an icon and a label.

## Type

- **Lilita One** (`display`) for headings, buttons, prompts, counters and shouting.
- **Nunito** 700 to 900 (`body`) for everything else.
- Text over the game world sits on a solid piece or carries an ink shadow.

## Button prompts

Always draw the glyph for the device in the player's hand. Never write `Press E`.

- The device follows the last input: keyboard and mouse, Xbox, or DualSense.
- A prompt is a glyph, then a verb. The one action that matters now is `hot` (berry, gold ring, bouncing glyph). At most one hot prompt on screen.
- Hold breath, pounce and sense use their own triggers and mouse glyphs.

## HUD layout

| Corner | Holds |
| --- | --- |
| Top left | gift tag: objectives (kid) or naughty list (cougar) |
| Top centre | bauble timer |
| Top right | toasts, newest at the bottom |
| Bottom left | meters |
| Bottom centre | prompts, progress ring, control hints |
| Bottom right | trap parts and recipe |

Keep the middle clear. Cutscenes hide everything except comic words and subtitles.

## Motion

Pieces pop in with overshoot (about 220 ms). The paw nudges, a hot glyph bounces, a failing meter badge shakes. With reduced motion on, all of it rests.

## Loading

First launch and every trip between the menu and a level show the loading screen: the cougar peeking from a chimney, the destination as the heading, a stage line that says what is being made ready, paw prints along a candy-cane bar, and one tip.
