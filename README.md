<p align="center"><img src="docs/media/logo.png" alt="The Christmas Cougar" width="640"></p>

<p align="center"><b>Santa brings presents to good kids. For the others, he sends a cougar.</b></p>

A browser hide-and-seek game that looks like it came out in 2003. One cougar
hunts up to four kids through a dark house on Christmas Eve. The kids need their
shoes, the key and a way out. Play with friends on your local network, or
practice alone against bots.

## Trailer

<p align="center"><a href="docs/media/trailer.mp4"><img src="docs/media/trailer.gif" alt="Clips from the trailer. Select to watch the whole thing." width="640"></a></p>

<p align="center"><a href="docs/media/trailer.mp4">Watch the trailer</a> (60 seconds, with sound)</p>

## Coming to no stores near you

![Box art on GameCube, PlayStation 2 and Xbox cases](docs/media/boxes.jpg)

It comes with an instruction booklet, as it should:
**[read the manual (PDF)](docs/christmas-cougar-manual.pdf)**.

[![Pages from the manual](docs/media/manual.jpg)](docs/christmas-cougar-manual.pdf)

## Screenshots

| | |
| --- | --- |
| ![Title screen](docs/media/title.jpg) | ![Choosing a side](docs/media/pick-cougar.jpg) |
| ![Setting up a round](docs/media/setup.jpg) | ![The briefing](docs/media/briefing.jpg) |
| ![The opening story](docs/media/story.jpg) | ![Waking up](docs/media/wake.jpg) |
| ![Hiding under the bed](docs/media/hiding.jpg) | ![A trap that worked](docs/media/trap.jpg) |
| ![On the prowl](docs/media/prowl.jpg) | ![A mauling](docs/media/mauling.jpg) |

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Play with friends

```bash
npm run host
```

This builds the game and serves it to your network on port 8080, printing the
address to give your friends. Everyone opens it and chooses **Play**,
then **Network**. The host creates a game and shares its four-digit code. Each player
picks a side; bots fill the empty places. There is no password beyond the code,
so host only on a network you trust.

While developing, run `npm run server` next to `npm run dev` instead.

| Command | What it does |
| --- | --- |
| `npm test` | Simulation and networking tests |
| `npm run build` | Type check and production build into `dist/` |
| `npm run server` | Start the match server, serving whatever is in `dist/` |
| `npm run design` | Rebuild the UI kit bundle for the design system |
| `node scripts/audio-assets.mjs` | Rebuild the game's sounds from `art/audio/` |
| `sh scripts/scream.sh` | Rebuild the cougar's scream |
| `node art/manual/shots.mjs` | Retake the menu screenshots in `docs/media/` |
| `node art/manual/make.mjs` | Print the manual to `docs/` |
| `node art/box/make.mjs` | Print the box art and render the cases |

The last three drive Google Chrome, and the cases need Blender.

## Deploy to DigitalOcean

The hosted game lives at [apps.pateason.dev/christmas-cougar/](https://apps.pateason.dev/christmas-cougar/).
Its Docker container serves both the built game and the multiplayer server.
The shared Caddy proxy from `droplet-infra` handles HTTPS and forwards
`/christmas-cougar/ws` to the server's WebSocket endpoint.

GitHub Actions builds and tests the image on pull requests. Pushes to `main`
and manual runs on `main` also transfer the image over SSH, start the container
with Docker Compose in `~/apps/christmas-cougar`, install the app's route with
`proxy-site`, and verify the public page and multiplayer connection.

### One-time setup

The droplet must already have Docker Compose, the external `proxy` network,
Caddy, and the `proxy-site` command installed by `droplet-infra`.

Create a deploy SSH key for this repository and authorize its public key
for the droplet's deploy user. Add these GitHub Actions repository secrets:

| Secret | Value |
| --- | --- |
| `DROPLET_HOST` | Droplet IP or hostname |
| `DROPLET_USER` | SSH user (normally `deploy`) |
| `DROPLET_SSH_KEY` | Private deploy key |
| `DROPLET_KNOWN_HOSTS` | Verified SSH host key entry for the droplet |
| `DROPLET_SSH_PORT` | Optional, defaults to 22 |

Once these are configured, push to `main` or run the **Build & deploy Christmas
Cougar** workflow. The server uses the public game URL in room invitations.
Players can open the same URL and join using a four-digit room code.

The server keeps rooms in memory. Redeploying restarts the server and ends
active matches.

## Playing

**Kids** (first person): find your shoes and put them on, find the key, get out.
Faster movement is louder, and an empty stamina bar leaves you panting. Hide in
and under things, hold your breath, close doors, switch off lights, squeeze
through gaps, and set traps made from what you find.

Search with the overheads on, switch on a nearby floor or table lamp, or
find a flashlight in a starting bedroom. Face the furniture and stay within
95 cm under overheads, 80 cm under a lamp or 70 cm with a flashlight.
A light going out interrupts the search unless another source covers it.
You can still hide in the dark.

**Cougar** (third person): sees in the dark. Stand still and focus to sense
kids. Loud noises show on the edge of the screen. Sneak, sprint, pounce, use the
vents, and maul. A mauling takes a while, which is the others' chance to run.

| Action | Keyboard and mouse | Controller (Xbox / DualSense) |
| --- | --- | --- |
| Move, look | WASD, mouse | Left stick, right stick |
| Sneak (toggle) | C | B / Circle |
| Run (kid) | Shift | Push the stick all the way |
| Sprint | Space (kid), Shift (cougar) | LB / L1, or click the left stick |
| Toggle flashlight after pickup | T | D-pad down |
| Switch overheads or lamps, search, open, maul | E | A / Cross |
| Hide (hold), put shoes on, use lift | F | X / Square |
| Hold breath (kid) | V or right click | RT or LT / R2 or L2 |
| Choose a trap (kid) | Q, R | Y / Triangle, or D-pad left and right |
| Set a trap (kid) | G or left click | RB / R1 |
| Pounce (cougar) | Left click or Space | RT or RB / R2 or R1 |
| Sense (cougar) | Right click or V | LT / L2 |
| Pause | Esc or P | Menu / Options |

The simulation runs at a fixed 60 steps a second. Settings has resolution
(448p, 720p, 1080p, native), interlace lines, look sensitivity and volume, a
screen for testing your controller, and a replay of the opening story.

## Maps

- **Suburban house:** basement, garage and two living floors. Leave by the front
  door, back door or garage (slow and loud).
- **Apartment block:** three floors, lockable flats, balconies, lift, stairs,
  cougar vents and a roof. Leave through the lobby.
- **Mansion:** two large floors, a cuckoo clock distraction, front and back doors.

## Layout

| Path | Contents |
| --- | --- |
| `src/sim/` | Game rules and bots. No browser or rendering code. |
| `src/maps/` | The three maps |
| `src/net/`, `server/` | Online rounds: what each side is told, rooms, the server |
| `src/render/` | Three.js renderer, lighting, characters and faces |
| `src/ui/` | Menus, HUD, loading screens and the UI kit |
| `art/blender/` | Scripts that generate the models |
| `art/box/`, `art/manual/` | Box art and the instruction booklet |
| `art/audio/` | Sound sources, listed in `SOURCES.md` |
| `trailer/` | Scripts that capture, render, score and cut the trailer |
| `docs/art-direction.md` | Visual references and the rules taken from them |
| `design/` | Source files of the UI design system |

To rebuild the models (needs Blender):

```bash
blender -b --factory-startup -P art/blender/props.py
```

```bash
blender -b --factory-startup -P art/blender/characters.py
```

## Not built yet

- **Play over the internet.** Matches run on a local network only. Hosting it
  online would need a provider, HTTPS and some protection against abuse.
- **Controller testing on real hardware.** The mappings follow the browser's
  standard gamepad layout.
- **Balance.** Bot matches currently favor the cougar.

## Credits

Made by Pat Eason. Music, voices and most sound effects were generated with
ElevenLabs.

This is a parody. It is not affiliated with or endorsed by Nintendo, Sony or
Microsoft, whose product names belong to them, and it was never released on any
of their consoles.
