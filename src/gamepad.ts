const deadzone = 0.22;

export function readGamepad() {
  let pad: Gamepad | null | undefined;
  try {
    pad = navigator.getGamepads?.().find((device) => device?.connected && device.mapping === 'standard');
  } catch {
    // Some browsers restrict gamepad access in embedded pages.
    return null;
  }
  if (!pad) return null;

  const button = (index: number) => !!pad.buttons[index]?.pressed;
  const axis = (index: number) => {
    const value = pad.axes[index] ?? 0;
    return Math.abs(value) > deadzone ? value : 0;
  };
  const leftX = axis(0);
  const leftY = axis(1);
  const rightX = axis(2);
  const up = button(12) || leftY < 0;
  const down = button(13) || leftY > 0;
  return {
    index: pad.index,
    a: button(0),
    y: button(3),
    menu: button(9),
    view: button(8),
    nitro: (pad.buttons[7]?.value ?? 0) > 0.15,
    throttle: up,
    brake: down || (pad.buttons[6]?.value ?? 0) > 0.15,
    left: button(14) || leftX < 0,
    right: button(15) || leftX > 0,
    up,
    down,
    'camera-left': rightX < 0,
    'camera-right': rightX > 0,
  };
}

export type PadState = {
  index: number;
  id: string;
  throttle: boolean;
  brake: boolean;
  steer: number;
  nitro: boolean;
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  a: boolean;
  b: boolean;
  x: boolean;
  y: boolean;
  menu: boolean;
  view: boolean;
};

/** Every connected controller with the standard layout, for the two-player race. */
export function readGamepads(): PadState[] {
  let pads: (Gamepad | null)[];
  try {
    pads = [...(navigator.getGamepads?.() ?? [])];
  } catch {
    return [];
  }
  const result: PadState[] = [];
  for (const pad of pads) {
    if (!pad?.connected || pad.mapping !== 'standard') continue;
    const button = (index: number) => !!pad.buttons[index]?.pressed;
    const axis = (index: number) => {
      const value = pad.axes[index] ?? 0;
      return Math.abs(value) > deadzone ? value : 0;
    };
    const leftX = axis(0);
    const leftY = axis(1);
    const left = button(14) || leftX < -0.35;
    const right = button(15) || leftX > 0.35;
    const up = button(12) || leftY < -0.35;
    const down = button(13) || leftY > 0.35;
    const steer = button(14) ? -1 : button(15) ? 1 : leftX;
    result.push({
      index: pad.index,
      id: pad.id,
      throttle: button(12) || leftY < -0.2,
      brake: button(13) || leftY > 0.5 || (pad.buttons[6]?.value ?? 0) > 0.15,
      steer: Math.max(-1, Math.min(1, steer)),
      nitro: (pad.buttons[7]?.value ?? 0) > 0.15,
      up,
      down,
      left,
      right,
      a: button(0),
      b: button(1),
      x: button(2),
      y: button(3),
      menu: button(9),
      view: button(8),
    });
  }
  return result;
}
