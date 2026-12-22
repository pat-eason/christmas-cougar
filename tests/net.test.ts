import { describe, expect, it } from 'vitest';
import { serve } from '../server/serve';
import { DEFAULT_COUGAR, DEFAULT_KID } from '../src/cosmetics';
import { MAPS } from '../src/maps';
import { NetMatch } from '../src/net/client';
import { PROTOCOL, type ClientMessage, type ServerMessage, type Snapshot } from '../src/net/protocol';
import { Hub, type Peer } from '../src/net/room';
import { eventsFor, snapshotFor, type Viewer } from '../src/net/view';
import { DT, INTRO_LENGTH } from '../src/sim/config';
import { buildMap } from '../src/sim/map';
import { emptyInput } from '../src/sim/types';
import { createWorld } from '../src/sim/world';

const map = buildMap(MAPS[0]);
const looks = { kid: DEFAULT_KID, cougar: DEFAULT_COUGAR };
const cougarView = (): Viewer => ({ side: 'cougar', kid: 0, seen: new Map() });
const kidView = (kid: number): Viewer => ({ side: 'kid', kid, seen: new Map() });

/** A world mid-hunt, with the cougar somewhere and one kid a set distance away. */
function scene(gap: number) {
  const world = createWorld(map, { kids: 2, headstart: 0, seed: 7 });
  const [kid, other] = world.kids;
  const c = world.cougar;
  Object.assign(c, { floor: 1, y: 3, x: 8, z: 17 });
  Object.assign(kid, { floor: 1, y: 3, x: 8 + gap, z: 17 });
  Object.assign(other, { floor: 2, y: 6, x: 8, z: 8 });
  return { world, kid, other, c };
}

describe('what each side is told', () => {
  it('shows the cougar a kid in plain sight and nothing about one elsewhere', () => {
    const { world, kid, other } = scene(1.5);
    world.lamps[0] = true;
    other.flashlight = other.flashlightOn = true;
    kid.flashlight = kid.flashlightOn = true;
    other.inventory.bell = 2;
    other.hasKey = true;
    const snap = snapshotFor(world, cougarView(), new Map());
    expect(snap.kids[0]).toMatchObject({ x: kid.x, z: kid.z, floor: 1 });
    expect(snap.lamps[0]).toBe(true);
    expect(snap.kids[0].flashlightOn).toBe(true);
    expect(snap.kids[1].flashlightOn).toBe(false);
    expect(snap.kids[0].unseen).toBeFalsy();
    expect(snap.kids[1]).toMatchObject({ unseen: true, floor: -1, x: 0, z: 0, hasKey: false });
    expect(snap.kids[1].inventory.bell).toBe(0);
  });

  it('cannot tell a hidden kid from a loose one', () => {
    const { world, kid } = scene(1.5);
    kid.status = 'hidden';
    kid.hideSpot = 3;
    const snap = snapshotFor(world, cougarView(), new Map());
    expect(snap.kids[0]).toMatchObject({ status: 'active', unseen: true, hideSpot: -1, x: 0, z: 0 });
    expect(JSON.stringify(snap.kids)).not.toContain('hidden');
  });

  it('shows a kid the cougar when close, not from across the building', () => {
    const near = scene(3);
    expect(snapshotFor(near.world, kidView(0), new Map()).cougar.x).toBe(near.c.x);
    expect(snapshotFor(near.world, kidView(1), new Map()).cougar).toMatchObject({ unseen: true, floor: -1, x: 0 });
  });

  it('never sends what is in the drawers or how the dice will fall', () => {
    const { world } = scene(2);
    for (const viewer of [cougarView(), kidView(0)]) {
      const snap = snapshotFor(world, viewer, new Map()) as unknown as Record<string, unknown>;
      expect(snap.loot).toBeUndefined();
      expect(snap.rng).toBeUndefined();
    }
  });

  it('keeps unsprung traps from a cougar that cannot see them', () => {
    const { world, c } = scene(2);
    world.traps.push({ kind: 'marbles', floor: 2, x: 5, z: 5, owner: 1, timer: 0, spent: false, noiseT: 0 });
    world.traps.push({ kind: 'bricks', floor: c.floor, x: c.x + 1, z: c.z, owner: 0, timer: 0, spent: false, noiseT: 0 });
    expect(snapshotFor(world, cougarView(), new Map()).traps.map((t) => t.kind)).toEqual(['bricks']);
    expect(snapshotFor(world, kidView(0), new Map()).traps).toHaveLength(2);
  });

  it('keeps private messages and faraway noises private', () => {
    const { world, c } = scene(2);
    const far = { floor: 2, x: 30, z: 20, loudness: 3, kind: 'step' as const, source: 1, time: 0 };
    const events = [
      { type: 'message' as const, to: 0, text: 'Your shoes!' },
      { type: 'message' as const, to: 'kids' as const, text: 'Key!' },
      { type: 'noise' as const, noise: far },
      { type: 'noise' as const, noise: { ...far, floor: c.floor, x: c.x + 1, z: c.z, source: 0 } },
    ];
    expect(eventsFor(world, cougarView(), events)).toEqual([events[3]]);
    expect(eventsFor(world, kidView(0), events)).toEqual([events[0], events[1], events[3]]);
  });
});

/** A browser that is really just a list of what it was sent. */
function fake(hub: Hub) {
  const inbox: ServerMessage[] = [];
  const peer: Peer = { send: (m) => inbox.push(JSON.parse(JSON.stringify(m)) as ServerMessage) };
  const send = (m: ClientMessage) => hub.receive(peer, JSON.parse(JSON.stringify(m)));
  const last = <T extends ServerMessage['t']>(t: T) =>
    [...inbox].reverse().find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
  return { peer, inbox, send, last };
}

const run = (hub: Hub, seconds: number) => {
  for (let i = 0; i < Math.ceil(seconds / DT); i++) hub.tick();
};

function lobby() {
  const hub = new Hub('http://example.test:8080');
  const host = fake(hub);
  host.send({ t: 'create', v: PROTOCOL, looks });
  const { code, token } = host.last('joined')!;
  const guest = fake(hub);
  guest.send({ t: 'join', v: PROTOCOL, looks, code });
  return { hub, host, guest, code, token };
}

describe('rooms', () => {
  it('lets one player be the cougar and only the host start', () => {
    const { host, guest } = lobby();
    guest.send({ t: 'side', side: 'cougar' });
    host.send({ t: 'side', side: 'cougar' });
    expect(host.last('lobby')!.players.map((p) => p.side)).toEqual(['kid', 'cougar']);
    guest.send({ t: 'start' });
    expect(guest.last('load')).toBeUndefined();
  });

  it('turns away wrong codes and ignores nonsense', () => {
    const { hub, host } = lobby();
    const lost = fake(hub);
    lost.send({ t: 'join', v: PROTOCOL, looks, code: 'nope' });
    expect(lost.last('error')!.text).toContain('code');
    hub.receive(host.peer, null);
    hub.receive(host.peer, { t: 'config', config: { map: 99, kids: -4, headstart: 1 } });
    expect(host.last('lobby')!.config).toEqual({ map: 2, kids: 1, headstart: 60 });
  });

  it('starts a round with bots filling in', () => {
    const { hub, host, guest } = lobby();
    guest.send({ t: 'side', side: 'cougar' });
    host.send({ t: 'config', config: { map: 0, kids: 3, headstart: 10 } });
    host.send({ t: 'start' });
    expect(host.last('load')).toMatchObject({ side: 'kid', kid: 0 });
    expect(guest.last('load')).toMatchObject({ side: 'cougar' });
    expect(host.last('load')!.kidLooks).toHaveLength(3);

    host.send({ t: 'ready' });
    run(hub, 1);
    expect(host.last('snap')).toBeUndefined();
    guest.send({ t: 'ready' });
    run(hub, 1);
    expect(host.last('snap')!.intro).toBe(true);

    // Neither player touches anything, so the round ends on the bots' terms or times out.
    run(hub, INTRO_LENGTH + 11);
    const snap = guest.last('snap')!;
    expect(snap.phase).toBe('hunt');
    expect(snap.kids).toHaveLength(3);
  });

  it('ends the round and goes back to the lobby', () => {
    const { hub, host, guest } = lobby();
    host.send({ t: 'config', config: { map: 0, kids: 2, headstart: 10 } });
    host.send({ t: 'start' });
    host.send({ t: 'ready' });
    guest.send({ t: 'ready' });
    // Two still children and a cougar bot: it finds them eventually.
    for (let i = 0; i < 600 && host.last('lobby')!.playing; i++) run(hub, 1);
    expect(host.last('lobby')!.playing).toBe(false);
    expect(host.last('snap')).toMatchObject({ phase: 'over', winner: 'cougar' });
  });

  it('covers a dropped player with a bot and hands the seat back', () => {
    const { hub, host, guest, code, token } = lobby();
    host.send({ t: 'start' });
    host.send({ t: 'ready' });
    guest.send({ t: 'ready' });
    run(hub, INTRO_LENGTH + 1);
    hub.drop(host.peer);
    run(hub, 2);
    expect(guest.last('lobby')!.players[0]).toMatchObject({ connected: false });
    const again = fake(hub);
    again.send({ t: 'resume', v: PROTOCOL, code, token });
    expect(again.last('load')).toMatchObject({ side: 'kid', kid: 0, resumed: true });
    again.send({ t: 'ready' });
    run(hub, 0.2);
    expect(again.last('snap')).toBeDefined();
  });

  it('applies a player\'s controls, and the client agrees about where they end up', () => {
    const { hub, host, guest } = lobby();
    host.send({ t: 'config', config: { map: 0, kids: 2, headstart: 60 } });
    host.send({ t: 'start' });
    host.send({ t: 'ready' });
    guest.send({ t: 'ready' });
    const match = new NetMatch(map, 'kid', 0, 2, 60, (m) => host.send(m));
    let read = 0;
    const pump = () => {
      for (; read < host.inbox.length; read++) {
        const m = host.inbox[read];
        if (m.t === 'snap') match.receive(m as Snapshot);
      }
    };
    run(hub, INTRO_LENGTH + 0.5);
    pump();
    const start = { x: match.world.kids[0].x, z: match.world.kids[0].z };
    for (let i = 0; i < 90; i++) {
      match.tick({ ...emptyInput(1), moveY: 1 });
      hub.tick();
      pump();
    }
    run(hub, 1);
    pump();
    const truth = host.last('snap')!.kids[0];
    const mine = match.world.kids[0];
    expect(Math.hypot(mine.x - start.x, mine.z - start.z)).toBeGreaterThan(0.5);
    expect(Math.hypot(mine.x - truth.x, mine.z - truth.z)).toBeLessThan(0.05);
    expect(match.world.loot.size).toBe(0);
  });
});

describe('the server', () => {
  it('hosts two players over real sockets', async () => {
    const running = await serve({ port: 0, host: '127.0.0.1', root: '.' });
    try {
      const open = () => new Promise<{ socket: WebSocket; next: (t: string) => Promise<ServerMessage> }>((done) => {
        const socket = new WebSocket(`ws://127.0.0.1:${running.port}/ws`);
        const inbox: ServerMessage[] = [];
        let wake = () => {};
        socket.onmessage = (e) => {
          inbox.push(JSON.parse(e.data as string) as ServerMessage);
          wake();
        };
        const next = async (t: string) => {
          for (;;) {
            const found = inbox.find((m) => m.t === t);
            if (found) return found;
            await new Promise<void>((r) => (wake = r));
          }
        };
        socket.onopen = () => done({ socket, next });
      });
      const a = await open();
      a.socket.send(JSON.stringify({ t: 'create', v: PROTOCOL, looks }));
      const joined = await a.next('joined') as Extract<ServerMessage, { t: 'joined' }>;
      const b = await open();
      b.socket.send(JSON.stringify({ t: 'join', v: PROTOCOL, looks, code: joined.code }));
      await b.next('joined');
      a.socket.send(JSON.stringify({ t: 'start' }));
      await a.next('load');
      await b.next('load');
      a.socket.send(JSON.stringify({ t: 'ready' }));
      b.socket.send(JSON.stringify({ t: 'ready' }));
      const snap = await b.next('snap') as Extract<ServerMessage, { t: 'snap' }>;
      expect(snap.kids.length).toBeGreaterThanOrEqual(2);
      // Another website's page is not allowed in.
      const Elsewhere = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;
      const stranger = new Elsewhere(`ws://127.0.0.1:${running.port}/ws`, { headers: { origin: 'http://elsewhere.test' } });
      expect(await new Promise((done) => {
        stranger.onopen = () => done('open');
        stranger.onerror = () => done('refused');
      })).toBe('refused');
      // Files outside the served folder stay private.
      const outside = await fetch(`http://127.0.0.1:${running.port}/..%2F..%2Fetc%2Fhosts`);
      expect(outside.status).toBe(404);
      a.socket.close();
      b.socket.close();
    } finally {
      running.close();
    }
  }, 15000);
});

