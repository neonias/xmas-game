import { readGamepads, type PadState } from '../gamepad';

/** 'keyboard' or `pad:<index>`; 'bot' is the computer opponent, which has no device. Only one player can use the keyboard. */
export type DeviceId = 'keyboard' | `pad:${number}` | 'bot';

export type RacerInput = {
  throttle: boolean;
  brake: boolean;
  steer: number;
  nitro: boolean;
};

/** Buttons that act once per press: menus, weapons and pause. */
export type DevicePresses = {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  confirm: boolean;
  back: boolean;
  weaponNext: boolean;
  weaponFire: boolean;
  pause: boolean;
  /** The ultimate in the barrier fights: Q, or Y on a controller. */
  ult: boolean;
  /** A sled's trick: the nitro button (Space / Shift, RT), or B on a controller. */
  special: boolean;
};

/** Directions held down, for the barrier minigames. */
export type DeviceHeld = { left: boolean; right: boolean; up: boolean; down: boolean };

/** The nitro button doubles as a sled's trick, so 'special' has no key of its own. */
type Held = RacerInput & Record<Exclude<keyof DevicePresses, 'special'>, boolean>;

const keyboardCodes: Record<string, keyof Held | (keyof Held)[]> = {
  ArrowUp: ['throttle', 'up'],
  ArrowDown: ['brake', 'down'],
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Space: 'nitro',
  ShiftLeft: 'nitro',
  ShiftRight: 'nitro',
  KeyW: 'weaponNext',
  KeyE: ['weaponFire', 'confirm'],
  KeyQ: 'ult',
  Enter: 'confirm',
  NumpadEnter: 'confirm',
  Escape: ['pause', 'back'],
  Backspace: 'back',
};

const empty = (): Held => ({
  throttle: false,
  brake: false,
  steer: 0,
  nitro: false,
  left: false,
  right: false,
  up: false,
  down: false,
  confirm: false,
  back: false,
  weaponNext: false,
  weaponFire: false,
  pause: false,
  ult: false,
});

function fromPad(pad: PadState): Held {
  return {
    throttle: pad.throttle || pad.a,
    brake: pad.brake,
    steer: pad.steer,
    nitro: pad.nitro,
    left: pad.left,
    right: pad.right,
    up: pad.up,
    down: pad.down,
    confirm: pad.a,
    back: pad.b,
    weaponNext: pad.y,
    weaponFire: pad.x,
    pause: pad.menu,
    ult: pad.y,
  };
}

/**
 * Reads the keyboard and every controller separately, so two players never share an input.
 * Call `poll()` once per frame, then read `input()` and `presses()` for each device.
 */
export class Devices {
  private readonly keys = new Set<string>();
  /** Keys pressed since the last poll, so a quick tap between two frames still counts. */
  private readonly tapped = new Set<string>();
  private current = new Map<DeviceId, Held>();
  private previous = new Map<DeviceId, Held>();
  private names = new Map<DeviceId, string>();
  private listening = false;

  private readonly down = (event: KeyboardEvent) => {
    if (!(event.code in keyboardCodes)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.keys.add(event.code);
    if (!event.repeat) this.tapped.add(event.code);
  };
  private readonly up = (event: KeyboardEvent) => {
    if (!(event.code in keyboardCodes)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.keys.delete(event.code);
  };
  private readonly blur = () => {
    this.keys.clear();
    this.tapped.clear();
  };

  /** Captures the keyboard ahead of the story's own handlers while the race mode is open. */
  listen() {
    if (this.listening) return;
    this.listening = true;
    window.addEventListener('keydown', this.down, { capture: true });
    window.addEventListener('keyup', this.up, { capture: true });
    window.addEventListener('blur', this.blur);
  }

  stop() {
    if (!this.listening) return;
    this.listening = false;
    window.removeEventListener('keydown', this.down, { capture: true });
    window.removeEventListener('keyup', this.up, { capture: true });
    window.removeEventListener('blur', this.blur);
    this.keys.clear();
    this.current.clear();
    this.previous.clear();
  }

  poll() {
    this.previous = this.current;
    this.current = new Map();
    const keyboard = empty();
    // A tap that started and ended since the last poll still counts as held for this one frame.
    for (const code of new Set([...this.keys, ...this.tapped])) {
      const actions = keyboardCodes[code];
      for (const action of Array.isArray(actions) ? actions : [actions]) {
        if (action === 'steer') continue;
        (keyboard[action] as boolean) = true;
      }
    }
    keyboard.steer = Number(keyboard.right) - Number(keyboard.left);
    this.tapped.clear();
    this.current.set('keyboard', keyboard);
    this.names.set('keyboard', 'Klávesnica');
    const focused = !document.hidden && document.hasFocus();
    for (const pad of readGamepads()) {
      const id: DeviceId = `pad:${pad.index}`;
      this.current.set(id, focused ? fromPad(pad) : empty());
      this.names.set(id, `Ovládač ${pad.index + 1}`);
    }
  }

  /** Connected devices, keyboard first. */
  list(): DeviceId[] {
    return [...this.current.keys()];
  }

  connected(id: DeviceId) {
    return this.current.has(id);
  }

  name(id: DeviceId) {
    return this.names.get(id) ?? id;
  }

  input(id: DeviceId): RacerInput {
    const held = this.current.get(id) ?? empty();
    return { throttle: held.throttle, brake: held.brake, steer: held.steer, nitro: held.nitro };
  }

  presses(id: DeviceId): DevicePresses {
    const now = this.current.get(id) ?? empty();
    const before = this.previous.get(id);
    const pressed = (key: Exclude<keyof DevicePresses, 'special'>) => now[key] && !before?.[key];
    return {
      left: pressed('left'),
      right: pressed('right'),
      up: pressed('up'),
      down: pressed('down'),
      confirm: pressed('confirm'),
      back: pressed('back'),
      weaponNext: pressed('weaponNext'),
      weaponFire: pressed('weaponFire'),
      pause: pressed('pause'),
      ult: pressed('ult'),
      special: (now.nitro && !before?.nitro) || (id !== 'keyboard' && pressed('back')),
    };
  }

  /** Whether a button is held down now (not just pressed), e.g. for a hold-to-confirm ring. */
  holding(id: DeviceId, key: Exclude<keyof DevicePresses, 'special'>) {
    return !!this.current.get(id)?.[key];
  }

  held(id: DeviceId): DeviceHeld {
    const now = this.current.get(id) ?? empty();
    return { left: now.left, right: now.right, up: now.up, down: now.down };
  }
}
