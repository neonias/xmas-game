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
