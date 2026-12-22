/** Keyboard, mouse and standard-mapping gamepads (Xbox and DualSense). */
import type { InputCommand } from '../sim/types';
import type { Device } from '../ui/kit/art';

export type PadStyle = 'xbox' | 'playstation';

/** Sony's pads call themselves just "Wireless Controller"; Microsoft's are "Xbox Wireless Controller". */
export const padStyleOf = (id: string): PadStyle =>
  !/xbox|045e/i.test(id) && /054c|dualsense|dualshock|^wireless controller/i.test(id) ? 'playstation' : 'xbox';

/** The controller as it is, for the test screen. */
export interface RawPad {
  id: string;
  style: PadStyle;
  /** How far each button is pressed, 0..1. */
  buttons: number[];
  axes: number[];
}

export type MenuAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

export interface Settings {
  sensitivity: number;
  invertY: boolean;
}

/** Standard mapping button indices. */
const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };

const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseDown = new Set<number>();
  private dx = 0;
  private dy = 0;
  private padNow: boolean[] = [];
  private axes = [0, 0, 0, 0];
  private stickHeld: MenuAction | null = null;
  private stickRepeat = 0;
  private skipButton = '';
  private skipTime = 0;
  private sneakToggle = false;
  yaw = 0;
  pitch = 0;
  usingPad = false;
  padStyle: PadStyle = 'xbox';
  private pad: Gamepad | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.usingPad = false;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.resetSkip();
      this.keys.clear();
      this.mouseDown.clear();
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouseDown.add(e.button);
      this.pressed.add(`Mouse${e.button}`);
      this.usingPad = false;
    });
    window.addEventListener('mouseup', (e) => this.mouseDown.delete(e.button));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      this.dx += e.movementX;
      this.dy += e.movementY;
    });
  }

  lockPointer(): void {
    if (this.usingPad || document.pointerLockElement === this.canvas) return;
    // Rejects when there was no click to justify it; arrow keys still work.
    void Promise.resolve(this.canvas.requestPointerLock()).catch(() => {});
  }

  releasePointer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  face(yaw: number): void {
    this.yaw = yaw;
    this.pitch = 0;
    this.sneakToggle = false;
  }

  /** Read hardware once per rendered frame. */
  poll(): void {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected && p.mapping === 'standard')
      ?? [...(navigator.getGamepads?.() ?? [])].find((p) => p && p.connected);
    const was = this.padNow;
    this.pad = pad ?? null;
    this.padNow = pad ? pad.buttons.map((b) => b.pressed || b.value > 0.4) : [];
    // Presses queue up alongside key presses until something consumes them.
    this.padNow.forEach((down, i) => down && !was[i] && this.pressed.add(`Pad${i}`));
    this.axes = pad ? [0, 1, 2, 3].map((i) => dead(pad.axes[i] ?? 0)) : [0, 0, 0, 0];
    if (pad) {
      this.padStyle = padStyleOf(pad.id);
      if (this.padNow.some(Boolean) || this.axes.some((a) => Math.abs(a) > 0.4)) this.usingPad = true;
    }
  }

  private padPressed(i: number): boolean {
    return this.pressed.has(`Pad${i}`);
  }

  private hit(...codes: string[]): boolean {
    return codes.some((c) => this.pressed.has(c));
  }

  private held(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }

  pauseRequested(): boolean {
    return this.hit('Escape', 'KeyP') || this.padPressed(B.menu);
  }

  resetSkip(): void {
    this.skipButton = '';
    this.skipTime = 0;
  }

  /** Require a fresh press inside the cutscene, then one continuous second on that control. */
  skipProgress(dt: number, story: boolean): number {
    const buttons = ['Space', 'Enter', 'KeyE', 'Mouse0', `Pad${B.a}`, `Pad${B.menu}`];
    if (story) buttons.push('Escape', 'KeyP');
    for (const code of buttons) {
      if (this.hit(code)) {
        this.skipButton = code;
        this.skipTime = 0;
        break;
      }
    }
    const code = this.skipButton;
    const down = code === 'Mouse0' ? this.mouseDown.has(0)
      : code.startsWith('Pad') ? this.padNow[Number(code.slice(3))] : this.keys.has(code);
    if (!down) this.resetSkip();
    else this.skipTime += dt;
    return Math.min(1, this.skipTime);
  }

  /** Any key, click or button at all, apart from ones the browser or the desktop wants. */
  anyPressed(): boolean {
    return [...this.pressed].some((c) => !/^(Meta|Control|Alt|Shift|CapsLock|Tab|F\d|Print|Volume|Audio)/.test(c));
  }

  /** The buttons of a controller that is plugged in, whether or not it was the last thing touched. */
  get connected(): PadStyle | null {
    return this.pad ? this.padStyle : null;
  }

  raw(): RawPad | null {
    const { pad } = this;
    return pad && { id: pad.id, style: this.padStyle, buttons: pad.buttons.map((b) => Math.max(b.value, b.pressed ? 1 : 0)), axes: [...pad.axes] };
  }

  /** Shakes the controller once. False when it, or the browser, cannot. */
  shake(): boolean {
    const motor = this.pad?.vibrationActuator;
    if (!motor) return false;
    void motor.playEffect('dual-rumble', { duration: 700, strongMagnitude: 0.9, weakMagnitude: 0.7 }).catch(() => {});
    return true;
  }

  /** `keysOnly` leaves the controller alone, for a screen that is testing it. */
  menuActions(dt: number, keysOnly = false): MenuAction[] {
    const out: MenuAction[] = [];
    if (this.hit('ArrowUp', 'KeyW')) out.push('up');
    if (this.hit('ArrowDown', 'KeyS')) out.push('down');
    if (this.hit('ArrowLeft', 'KeyA')) out.push('left');
    if (this.hit('ArrowRight', 'KeyD')) out.push('right');
    if (this.hit('Enter', 'Space')) out.push('confirm');
    if (this.hit('Escape', 'Backspace')) out.push('back');
    if (keysOnly) return out;
    if (this.padPressed(B.up)) out.push('up');
    if (this.padPressed(B.down)) out.push('down');
    if (this.padPressed(B.left)) out.push('left');
    if (this.padPressed(B.right)) out.push('right');
    if (this.padPressed(B.a)) out.push('confirm');
    if (this.padPressed(B.b)) out.push('back');
    const [x, y] = this.axes;
    const stick: MenuAction | null = y < -0.5 ? 'up' : y > 0.5 ? 'down' : x < -0.5 ? 'left' : x > 0.5 ? 'right' : null;
    this.stickRepeat -= dt;
    if (stick && (stick !== this.stickHeld || this.stickRepeat <= 0)) {
      out.push(stick);
      this.stickRepeat = stick !== this.stickHeld ? 0.35 : 0.14;
    }
    this.stickHeld = stick;
    return out;
  }

  /** Applies look input; call once per rendered frame while playing. */
  look(dt: number, settings: Settings): void {
    const invert = settings.invertY ? -1 : 1;
    const mouse = 0.0022 * settings.sensitivity;
    const stick = 3.0 * settings.sensitivity * dt;
    const ax = this.axes[2];
    const ay = this.axes[3];
    const keys = 2.4 * dt;
    this.yaw -= this.dx * mouse + ax * Math.abs(ax) * stick;
    this.yaw += (this.held('ArrowLeft') ? keys : 0) - (this.held('ArrowRight') ? keys : 0);
    this.pitch -= (this.dy * mouse + ay * Math.abs(ay) * stick * 0.7) * invert;
    this.pitch += (this.held('ArrowUp') ? keys : 0) - (this.held('ArrowDown') ? keys : 0);
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch));
    this.dx = this.dy = 0;
  }

  /** The command for one simulation tick. Edge presses are used up by it. */
  command(side: 'kid' | 'cougar'): InputCommand {
    const kid = side === 'kid';
    let moveX = (this.held('KeyD') ? 1 : 0) - (this.held('KeyA') ? 1 : 0);
    let moveY = (this.held('KeyW') ? 1 : 0) - (this.held('KeyS') ? 1 : 0);
    const stickMag = Math.hypot(this.axes[0], this.axes[1]);
    if (stickMag > 0.1) {
      moveX = this.axes[0];
      moveY = -this.axes[1];
    }
    if (this.hit('KeyC') || this.padPressed(B.b)) this.sneakToggle = !this.sneakToggle;
    const sprint = kid
      ? this.held('Space') || !!this.padNow[B.lb] || !!this.padNow[B.l3]
      : this.held('ShiftLeft', 'ShiftRight') || !!this.padNow[B.lb] || !!this.padNow[B.l3];
    if (sprint) this.sneakToggle = false;
    const command: InputCommand = {
      moveX, moveY, yaw: this.yaw, pitch: this.pitch, sprint,
      run: kid && (this.held('ShiftLeft', 'ShiftRight') || stickMag > 0.92),
      sneak: this.sneakToggle,
      toggleLight: kid && (this.hit('KeyT') || this.padPressed(B.down)),
      interact: this.hit('KeyE') || this.padPressed(B.a),
      primary: kid
        ? this.hit('KeyG', 'Mouse0') || this.padPressed(B.rb)
        : this.hit('Mouse0', 'Space') || this.padPressed(B.rt) || this.padPressed(B.rb),
      use: this.hit('KeyF') || this.padPressed(B.x),
      held: this.held('KeyE', 'KeyF') || !!this.padNow[B.a] || !!this.padNow[B.x],
      cycle: this.hit('KeyQ') || this.padPressed(B.left) ? -1 : this.hit('KeyR') || this.padPressed(B.right) || this.padPressed(B.y) ? 1 : 0,
      focus: !kid && (this.mouseDown.has(2) || this.held('KeyV') || !!this.padNow[B.lt]),
      holdBreath: kid && (this.mouseDown.has(2) || this.held('KeyV') || !!this.padNow[B.rt] || !!this.padNow[B.lt]),
    };
    this.pressed.clear();
    return command;
  }

  /** Counts as a press, for clicks that land on something in front of the picture. */
  press(code: string): void {
    this.pressed.add(code);
    this.usingPad = false;
  }

  /** Discards presses that no one consumed this frame. */
  endFrame(): void {
    this.pressed.clear();
  }

  rumble(strength: number, ms: number): void {
    if (!this.usingPad) return;
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    void pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.7 }).catch(() => {});
  }

  /** What the player last touched, for drawing the right button prompts. */
  get device(): Device {
    return this.usingPad ? this.padStyle : 'keyboard';
  }
}
