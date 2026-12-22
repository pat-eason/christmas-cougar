# Online multiplayer plan

One cougar against up to four kids, each on their own machine. Bots fill empty
seats. Practice mode stays as it is.

## Recommended shape: live play

- **A small Node server is in charge.** It runs `src/sim/` at 60 steps a second.
  Browsers send their controls and get back snapshots, about 20 a second.
- **Your own character responds at once.** The browser moves it straight away
  and corrects toward the server. Everyone else is smoothed between snapshots.
- **WebSockets**, through the `ws` package from npm (the one new dependency).

## What each side is told

The server only sends what that player could know, so a modified browser can't
reveal hiding places.

| | Sent | Held back |
| --- | --- | --- |
| Cougar | Kids in plain sight, noises, scents while sensing | Hidden kids, unsprung traps out of sight |
| Kids | Each other, the cougar when in view or close | The cougar elsewhere |
| Both | Doors, lights, elevator, their own messages | What is inside drawers, the random seed |

## Joining a match

1. One player creates a room and gets a short code. Others enter the code.
2. Each picks cougar or kid and a cosmetic. The host picks map and headstart.
3. The round starts when everyone has loaded. Each browser plays its own intro.
4. There is no pausing. The menu opens over the running game.

## Dropping out

A bot takes over a disconnected player. Rejoining from the same browser tab gives
the seat back. A room closes when its last person leaves, or a minute after
everyone has dropped.

## Order of work

1. Server, snapshots and filtering, two windows playing one round.
2. Room codes, lobby screen, bots in empty seats, reconnect.
3. Tests for filtering and for a full round over the network.
4. Hosting on the internet, as a separate step. Nothing is deployed and no
   account is made without your say-so.

## Status

Live play on a local network was chosen. Steps 1 to 3 are built (`src/net/`,
`server/`, `tests/net.test.ts`). Step 4 has not been started.

## The other reading of "async"

If you meant that players take turns at different times, the design differs: the
server stores each player's run and replays it as a ghost for the next one. A
ghost can't react, so catching and hiding rules would need rethinking.
