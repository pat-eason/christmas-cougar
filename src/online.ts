/** The network play screens and the connection behind them. */
import { MAPS } from './maps';
import { Connection } from './net/client';
import { HEADSTARTS, MAX_KIDS, PROTOCOL, type ClientMessage, type Looks, type RoomConfig, type ServerMessage, type Side, type Snapshot } from './net/protocol';
import { mapGallery } from './ui/maps';
import type { Item, Menu } from './ui/menu';

export type LoadMessage = Extract<ServerMessage, { t: 'load' }>;
type Joined = Extract<ServerMessage, { t: 'joined' }>;
type Lobby = Extract<ServerMessage, { t: 'lobby' }>;

export interface OnlineHost {
  menu: Menu;
  looks(): Looks;
  /** A round is starting: build the level. */
  load(message: LoadMessage): void;
  snapshot(snap: Snapshot): void;
  /** True while a round is on screen, so lobby news must not cover it. */
  playing(): boolean;
  /** Clears away any match and puts the title scene behind the menus. */
  backdrop(preview: Side | null): void;
  /** Where backing out of all this leads. */
  home(): void;
}

/** Remembered per tab, so a reload can take its seat back. */
const SEAT = 'christmas-cougar-seat';

const storedSeat = (): { code: string; token: string } | null => {
  try {
    return JSON.parse(sessionStorage.getItem(SEAT) ?? 'null') as { code: string; token: string } | null;
  } catch {
    return null;
  }
};

const remember = (seat: { code: string; token: string } | null) => {
  try {
    if (seat) sessionStorage.setItem(SEAT, JSON.stringify(seat));
    else sessionStorage.removeItem(SEAT);
  } catch {
    // Private browsing: a reload will not get the seat back.
  }
};

const step = (list: readonly number[], value: number, by: number) => list[(list.indexOf(value) + by + list.length) % list.length];

export class Online {
  private link: Connection | null = null;
  private room: Joined | null = null;
  private lobby: Lobby | null = null;
  private digits = [0, 0, 0, 0];
  private typed = 0;
  private entering = false;
  /** Bumped whenever the player backs out, so a late connection is ignored. */
  private attempt = 0;

  constructor(private readonly host: OnlineHost) {
    window.addEventListener('keydown', (e) => this.type(e));
  }

  send = (message: ClientMessage): void => this.link?.send(message);

  /** The first screen: host or join. */
  open = (): void => {
    this.leave();
    this.entering = false;
    this.host.backdrop(null);
    const seat = storedSeat();
    const items: Item[] = [
      { type: 'button', label: 'Host a game', note: 'You get a code to share', select: () => void this.connect({ t: 'create', v: PROTOCOL, looks: this.host.looks() }) },
      { type: 'button', label: 'Join a game', note: 'Enter a friend\'s code', select: () => this.join() },
    ];
    if (seat) items.push({ type: 'button', label: `Rejoin game ${seat.code}`, select: () => void this.connect({ t: 'resume', v: PROTOCOL, ...seat }) });
    items.push({ type: 'button', label: 'Back', select: this.host.home });
    this.host.menu.show({
      title: 'Network', crumbs: ['Home', 'Play', 'Network'], layout: 'side', items, back: this.host.home,
      subtitle: 'One cougar and up to four kids, each on their own screen.',
    });
  };

  private join(focus = 0): void {
    this.entering = true;
    const items: Item[] = this.digits.map((_, i): Item => ({
      type: 'choice', label: `Digit ${i + 1}`, value: () => String(this.digits[i]),
      change: (by) => (this.digits[i] = (this.digits[i] + by + 10) % 10),
    }));
    items.push(
      { type: 'button', label: 'Join', select: () => void this.connect({ t: 'join', v: PROTOCOL, looks: this.host.looks(), code: this.digits.join('') }) },
      { type: 'button', label: 'Back', select: this.open },
    );
    this.host.menu.show({ title: 'Join a game', subtitle: 'Type the code, or set it digit by digit.', layout: 'side', items, back: this.open }, focus);
  }

  private type(e: KeyboardEvent): void {
    if (!this.entering || !/^\d$/.test(e.key) || !this.host.menu.open) return;
    this.digits[this.typed % 4] = Number(e.key);
    this.typed++;
    // Once the code is complete, Enter should join.
    this.join(this.typed % 4 === 0 ? 4 : this.typed % 4);
  }

  private async connect(first: ClientMessage): Promise<void> {
    this.entering = false;
    const attempt = ++this.attempt;
    this.host.menu.show({ title: 'Connecting…', layout: 'side', back: this.open, items: [{ type: 'button', label: 'Cancel', select: this.open }] });
    try {
      const link = await Connection.open();
      if (attempt !== this.attempt) return link.close();
      this.link = link;
      link.onMessage = (m) => this.receive(m);
      link.onClose = () => {
        this.link = this.room = this.lobby = null;
        this.fail('Lost the connection', 'The server stopped answering. You can rejoin from Play, Network.');
      };
      link.send(first);
    } catch {
      if (attempt === this.attempt) {
        const hint = import.meta.env.BASE_URL === '/'
          ? 'Start one with "npm run host", then open the address it prints.'
          : 'The online service is unavailable. Try again in a moment.';
        this.fail('No game server', hint);
      }
    }
  }

  private fail(title: string, subtitle: string): void {
    this.host.backdrop(null);
    this.host.menu.show({ title, subtitle, layout: 'side', back: this.open, items: [{ type: 'button', label: 'Back', select: this.open }] });
  }

  private receive(message: ServerMessage): void {
    if (message.t === 'joined') {
      this.room = message;
      remember({ code: message.code, token: message.token });
    } else if (message.t === 'lobby') {
      const first = !this.lobby;
      this.lobby = message;
      if (!this.host.playing()) this.showLobby(first ? 0 : this.host.menu.focused);
    } else if (message.t === 'load') {
      this.host.load(message);
    } else if (message.t === 'snap') {
      this.host.snapshot(message);
    } else {
      // A refused join or a seat that has expired.
      remember(null);
      this.drop();
      this.fail('Could not join', message.text);
    }
  }

  showLobby = (focus = 0): void => {
    const { lobby, room } = this;
    if (!lobby || !room) return this.open();
    const me = lobby.players.find((p) => p.id === room.you);
    if (!me) return;
    this.host.backdrop(me.side);
    const rows = lobby.players.map((p) => `<tr><th>${p.id === room.you ? 'You' : `Player ${p.id}`}</th>
      <td>${p.side === 'cougar' ? 'Cougar' : 'Kid'}</td><td>${p.connected ? (p.host ? 'Host' : '') : 'Reconnecting…'}</td></tr>`).join('');
    const cougar = lobby.players.some((p) => p.side === 'cougar');
    const note = lobby.playing ? 'A round is under way. You are in the next one.'
      : `${cougar ? '' : 'A bot will be the cougar. '}${me.host ? '' : 'Waiting for the host to start.'}`;

    const items: Item[] = [{
      type: 'choice', label: 'Play as', value: () => (me.side === 'cougar' ? 'Cougar' : 'Kid'),
      change: () => this.send({ t: 'side', side: me.side === 'cougar' ? 'kid' : 'cougar' }),
    }];
    if (me.host && !lobby.playing) {
      const c = lobby.config;
      const set = (patch: Partial<RoomConfig>) => this.send({ t: 'config', config: { ...c, ...patch } });
      items.push(
        { type: 'choice', label: 'Map', value: () => MAPS[c.map].name, change: (by) => set({ map: (c.map + by + MAPS.length) % MAPS.length }) },
        { type: 'choice', label: 'Kids in the round', value: () => String(c.kids), change: (by) => set({ kids: ((c.kids - 1 + by + MAX_KIDS) % MAX_KIDS) + 1 }) },
        { type: 'choice', label: 'Headstart', value: () => `${c.headstart}s`, change: (by) => set({ headstart: step(HEADSTARTS, c.headstart, by) }) },
        { type: 'button', label: 'Start the round', select: () => this.send({ t: 'start' }) },
      );
    }
    const quit = () => {
      this.leave();
      this.host.home();
    };
    items.push({ type: 'button', label: 'Leave game', select: quit });
    const where = room.address ? `Friends open ${room.address.replace('http://', '')} and enter` : 'Friends enter';
    this.host.menu.show({
      title: `Game ${room.code}`, subtitle: `${where} ${room.code}.`, layout: 'side', items, back: quit,
      pick: (value) => this.send({ t: 'config', config: { ...lobby.config, map: Number(value) } }),
      html: `${mapGallery(lobby.config.map, me.host && !lobby.playing)}<table class="cc-table lobby-players"><tbody>${rows}</tbody></table>${note ? `<p>${note}</p>` : ''}`,
    }, focus);
  };

  private drop(): void {
    this.attempt++;
    this.link?.close();
    this.link = this.room = this.lobby = null;
  }

  /** Gives up the seat for good. */
  leave = (): void => {
    if (this.room) {
      this.send({ t: 'leave' });
      remember(null);
    }
    this.entering = false;
    this.drop();
  };
}
