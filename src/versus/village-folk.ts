import { Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three';
import { box, drum, grandmotherHead, grandmotherSweater, oval, rod, signMaterial } from '../art';

const castShadows = (group: Group) =>
  group.traverse((node) => {
    if (node instanceof Mesh) node.castShadow = true;
  });

/** A white farmyard goose; faces +Z. Wings flap with `flap`. */
export function goose() {
  const group = new Group();
  const body = new Group();
  group.add(body);
  const white = 0xf4f2ea,
    orange = 0xe88a24;
  oval(body, white, 0, 0.36, 0, 0.17, 0.15, 0.27);
  oval(body, white, 0, 0.4, -0.22, 0.1, 0.08, 0.12);
  rod(body, white, [0, 0.44, 0.18], [0, 0.72, 0.26], 0.045);
  oval(body, white, 0, 0.76, 0.28, 0.065, 0.06, 0.085);
  const beak = oval(body, orange, 0, 0.74, 0.38, 0.028, 0.022, 0.06);
  beak.rotation.x = 0.2;
  for (const side of [-1, 1]) oval(body, 0x151515, side * 0.045, 0.78, 0.32, 0.012, 0.012, 0.01);
  const wings = [-1, 1].map((side) => {
    const wing = new Group();
    wing.position.set(side * 0.13, 0.43, 0);
    oval(wing, 0xe7e3d8, side * 0.08, 0, -0.03, 0.1, 0.035, 0.22);
    body.add(wing);
    return { wing, side };
  });
  for (const side of [-1, 1]) {
    rod(group, orange, [side * 0.06, 0.24, 0], [side * 0.06, 0.02, 0.02], 0.015);
    oval(group, orange, side * 0.06, 0.012, 0.06, 0.04, 0.01, 0.05);
  }
  castShadows(group);
  return {
    group,
    body,
    /** 0 folded, 1 wide open and beating. */
    flap(time: number, amount: number) {
      for (const { wing, side } of wings) wing.rotation.z = side * amount * (0.6 + Math.sin(time * 28) * 0.7);
    },
    /** Pecking at the grass. */
    peck(time: number, phase: number) {
      body.rotation.x = Math.max(0, Math.sin(time * 1.7 + phase)) * 0.5;
    },
  };
}

/** A garden bench with an old lady on it; she can raise her right arm to throw. Faces +Z. */
export function benchGranny() {
  const group = new Group();
  const wood = 0x8a6542,
    iron = 0x2f2f2f;
  // Bench: seat, back rest and two iron ends.
  box(group, wood, 0, 0.45, 0, 1.6, 0.06, 0.42);
  box(group, wood, 0, 0.78, -0.2, 1.6, 0.18, 0.05);
  for (const x of [-0.72, 0.72]) {
    box(group, iron, x, 0.22, 0, 0.06, 0.45, 0.4);
    box(group, iron, x, 0.65, -0.2, 0.06, 0.4, 0.05);
  }
  const granny = new Group();
  granny.position.set(0.25, 0, 0);
  group.add(granny);
  const skirt = 0x4b3f52,
    skin = 0xe8b99a;
  oval(granny, grandmotherSweater(), 0, 0.78, -0.03, 0.22, 0.28, 0.16);
  // Lap and lower legs on the bench.
  oval(granny, skirt, 0, 0.5, 0.12, 0.19, 0.08, 0.22);
  for (const side of [-1, 1]) {
    rod(granny, 0x7d6f66, [side * 0.08, 0.48, 0.3], [side * 0.09, 0.08, 0.33], 0.045, true);
    oval(granny, 0x2a2a2a, side * 0.09, 0.05, 0.38, 0.055, 0.045, 0.1);
  }
  drum(granny, skin, 0, 1.07, -0.02, 0.045, 0.1);
  const head = new Group();
  head.position.set(0, -0.36, -0.02);
  grandmotherHead(head);
  granny.add(head);
  // Left hand rests on the lap; the right arm throws.
  rod(granny, 0xaaa79c, [-0.19, 0.98, -0.02], [-0.21, 0.72, 0.08], 0.055, true);
  rod(granny, 0xaaa79c, [-0.21, 0.72, 0.08], [-0.1, 0.56, 0.22], 0.048, true);
  const arm = new Group();
  arm.position.set(0.19, 0.98, -0.02);
  rod(arm, 0xaaa79c, [0, 0, 0], [0.03, -0.28, 0.06], 0.055, true);
  rod(arm, 0xaaa79c, [0.03, -0.28, 0.06], [0.0, -0.44, 0.22], 0.048, true);
  oval(arm, skin, 0, -0.46, 0.25, 0.04, 0.04, 0.04);
  granny.add(arm);
  castShadows(group);
  return {
    group,
    granny,
    /** Where the slipper leaves her hand, in the group's space. */
    hand: new Vector3(0.25, 1.35, 0.25),
    /** 0 resting, 1 arm raised high to throw. */
    raise(amount: number) {
      arm.rotation.x = -amount * 2.4;
      arm.rotation.z = amount * 0.3;
    },
  };
}

/** A brown felt slipper. */
export function slipper() {
  const group = new Group();
  oval(group, 0x6b4630, 0, 0, 0, 0.07, 0.035, 0.15);
  oval(group, 0x8f6446, 0, 0.03, 0.04, 0.065, 0.03, 0.08);
  oval(group, 0xd6c3a0, 0, 0.025, -0.05, 0.05, 0.012, 0.07);
  castShadows(group);
  return group;
}

/** A small kennel for the dog's yard. Faces +Z. */
export function kennel() {
  const group = new Group();
  box(group, 0x9a6b42, 0, 0.35, 0, 0.8, 0.7, 0.9);
  const roofL = box(group, 0x6b3a26, -0.24, 0.82, 0, 0.56, 0.05, 1.0);
  roofL.rotation.z = 0.6;
  const roofR = box(group, 0x6b3a26, 0.24, 0.82, 0, 0.56, 0.05, 1.0);
  roofR.rotation.z = -0.6;
  box(group, 0x2a1d16, 0, 0.28, 0.452, 0.34, 0.42, 0.02);
  castShadows(group);
  return group;
}

/** A round bale of straw, lying with its axis along X; radius 0.45 m. */
export function hayBale() {
  const group = new Group();
  const straw = 0xd9b45a,
    dark = 0xb08a3a;
  const roll = drum(group, straw, 0, 0, 0, 0.45, 1.05);
  roll.rotation.z = Math.PI / 2;
  // Spiral rings on both ends and two twine bands round the middle.
  for (const side of [-1, 1]) {
    for (const r of [0.12, 0.24, 0.36]) {
      const ring = drum(group, dark, side * 0.527, 0, 0, r, 0.008);
      ring.rotation.z = Math.PI / 2;
      ring.scale.set(r, 0.008, r);
    }
  }
  for (const x of [-0.25, 0.25]) {
    const band = drum(group, 0x8f6b2e, x, 0, 0, 0.455, 0.03);
    band.rotation.z = Math.PI / 2;
  }
  castShadows(group);
  return group;
}

/** A simple standing villager: body colours, a cap, and a right arm that can be raised. Faces +Z. */
function figure(coat: number, trousers: number, cap: number, capBrim = true) {
  const group = new Group();
  const skin = 0xe9b896;
  oval(group, coat, 0, 1.12, 0, 0.21, 0.3, 0.14);
  oval(group, trousers, 0, 0.82, 0, 0.17, 0.1, 0.1);
  for (const side of [-1, 1]) {
    rod(group, trousers, [side * 0.09, 0.8, 0], [side * 0.1, 0.08, 0.01], 0.065, true);
    oval(group, 0x232323, side * 0.1, 0.05, 0.06, 0.06, 0.05, 0.11);
  }
  drum(group, skin, 0, 1.43, 0, 0.05, 0.1);
  oval(group, skin, 0, 1.57, 0.01, 0.1, 0.12, 0.1);
  for (const side of [-1, 1]) oval(group, 0x1d1d1d, side * 0.035, 1.59, 0.09, 0.012, 0.014, 0.01);
  drum(group, cap, 0, 1.67, 0, 0.105, 0.07);
  if (capBrim) box(group, cap, 0, 1.64, 0.1, 0.16, 0.015, 0.09);
  // Left arm down; the right arm hangs from a shoulder pivot.
  rod(group, coat, [-0.2, 1.32, 0], [-0.24, 0.92, 0.04], 0.055, true);
  oval(group, skin, -0.245, 0.88, 0.05, 0.04, 0.045, 0.04);
  const arm = new Group();
  arm.position.set(0.2, 1.32, 0);
  rod(arm, coat, [0, 0, 0], [0.04, -0.4, 0.04], 0.055, true);
  oval(arm, skin, 0.045, -0.44, 0.05, 0.04, 0.045, 0.04);
  group.add(arm);
  castShadows(group);
  return { group, arm };
}

/** The postwoman on her bicycle, with a yellow bag of letters. Faces +Z. */
export function postwoman() {
  const group = new Group();
  const frame = 0x2f6fb5,
    tyre = 0x1c1c1c;
  const wheels = [-0.55, 0.55].map((z) => {
    const wheel = new Group();
    wheel.position.set(0, 0.34, z);
    const rim = new Mesh(new TorusGeometry(0.32, 0.025, 6, 24), new MeshStandardMaterial({ color: tyre }));
    rim.rotation.y = Math.PI / 2;
    wheel.add(rim);
    for (let i = 0; i < 4; i++) {
      const spoke = box(wheel, 0xc8c8c8, 0, 0, 0, 0.01, 0.62, 0.01);
      spoke.rotation.x = (i * Math.PI) / 4;
    }
    group.add(wheel);
    return wheel;
  });
  rod(group, frame, [0, 0.34, -0.55], [0, 0.42, 0], 0.025);
  rod(group, frame, [0, 0.42, 0], [0, 0.82, -0.18], 0.025);
  rod(group, frame, [0, 0.82, -0.18], [0, 0.85, 0.42], 0.025);
  rod(group, frame, [0, 0.42, 0], [0, 0.85, 0.42], 0.025);
  rod(group, frame, [0, 0.85, 0.42], [0, 0.34, 0.55], 0.025);
  box(group, 0x222222, 0, 0.9, -0.2, 0.14, 0.04, 0.24);
  rod(group, 0x9a9a9a, [-0.24, 1.02, 0.4], [0.24, 1.02, 0.4], 0.018);
  rod(group, 0x9a9a9a, [0, 0.85, 0.42], [0, 1.02, 0.4], 0.02);
  // Basket of letters on the front.
  box(group, 0x8a6a3e, 0, 0.92, 0.62, 0.34, 0.2, 0.26);
  for (let i = 0; i < 5; i++) box(group, 0xf5f2e8, -0.12 + i * 0.06, 1.03, 0.62, 0.04, 0.12, 0.2).rotation.z = (i - 2) * 0.12;
  // Rider: blue uniform, sitting.
  const coat = 0x2a5d9c,
    skin = 0xe9b896;
  oval(group, coat, 0, 1.22, -0.1, 0.18, 0.26, 0.13).rotation.x = 0.25;
  oval(group, 0x3a3f4a, 0, 0.95, -0.18, 0.16, 0.09, 0.12);
  drum(group, skin, 0, 1.5, 0, 0.045, 0.09);
  oval(group, skin, 0, 1.62, 0.02, 0.095, 0.115, 0.1);
  oval(group, 0x6b3b22, 0, 1.68, -0.03, 0.11, 0.09, 0.1);
  drum(group, 0x2a5d9c, 0, 1.73, 0, 0.1, 0.06);
  box(group, 0x2a5d9c, 0, 1.71, 0.1, 0.15, 0.012, 0.08);
  // Yellow post bag at her side.
  box(group, 0xf2c230, -0.22, 1.0, -0.12, 0.08, 0.26, 0.3);
  rod(group, 0x8f6b2e, [-0.2, 1.13, -0.12], [0.12, 1.4, -0.06], 0.012);
  // Left arm to the handlebar; the right one can wave.
  rod(group, coat, [-0.18, 1.38, -0.05], [-0.22, 1.02, 0.38], 0.045, true);
  const arm = new Group();
  arm.position.set(0.18, 1.38, -0.05);
  rod(arm, coat, [0, 0, 0], [0.04, -0.36, 0.43], 0.045, true);
  oval(arm, skin, 0.04, -0.38, 0.45, 0.035, 0.035, 0.035);
  group.add(arm);
  const legs = [-1, 1].map((side) => {
    const leg = new Group();
    leg.position.set(side * 0.1, 0.92, -0.16);
    rod(leg, 0x3a3f4a, [0, 0, 0], [0, -0.32, 0.22], 0.05, true);
    rod(leg, 0x3a3f4a, [0, -0.32, 0.22], [0, -0.55, 0.12], 0.04, true);
    oval(leg, 0x222222, 0, -0.57, 0.16, 0.045, 0.035, 0.09);
    group.add(leg);
    return { leg, side };
  });
  castShadows(group);
  return {
    group,
    /** Pedalling at `speed` m/s; `wave` 0–1 lifts the right arm off the bar to wave. */
    animate(time: number, speed: number, wave: number) {
      for (const wheel of wheels) wheel.rotation.x = (time * speed) / 0.34;
      for (const { leg, side } of legs) leg.rotation.x = Math.sin(time * speed * 1.6 + (side > 0 ? 0 : Math.PI)) * 0.45;
      arm.rotation.x = -wave * (1.9 + Math.sin(time * 12) * 0.25);
      arm.rotation.z = wave * 0.4;
    },
  };
}

/** A road worker in an orange vest with a STOJ / CHOĎ paddle. */
export function roadWorker() {
  const { group, arm } = figure(0xf06d1f, 0x3c4450, 0xf5d10f, false);
  box(group, 0xd8e04a, 0, 1.12, 0.145, 0.3, 0.04, 0.01);
  const paddle = new Group();
  paddle.position.set(0.05, -0.5, 0.06);
  rod(paddle, 0x5a5a5a, [0, 0, 0], [0, 0.55, 0], 0.015);
  const stop = box(paddle, signMaterial('STOJ', { color: '#ffffff', background: '#d42b2b' }), 0, 0.68, 0, 0.42, 0.28, 0.02);
  const go = box(paddle, signMaterial('CHOĎ', { color: '#ffffff', background: '#2a9d4a' }), 0, 0.68, 0, 0.42, 0.28, 0.02);
  arm.add(paddle);
  return {
    group,
    /** Shows the red STOJ or the green CHOĎ side and holds the paddle up. */
    set(red: boolean) {
      stop.visible = red;
      go.visible = !red;
      arm.rotation.x = red ? -1.25 : -0.6;
    },
  };
}

/** A policeman with a cap; raises his arm to stop someone. */
export function policeman() {
  const { group, arm } = figure(0x2e4a3a, 0x24302a, 0x23362b);
  box(group, 0xc9b25a, 0, 1.68, 0.11, 0.06, 0.03, 0.01);
  return {
    group,
    raise(amount: number) {
      arm.rotation.x = -amount * 2.6;
    },
  };
}

/** An orange traffic cone with a white band. */
export function cone() {
  const group = new Group();
  drum(group, 0xf26a1b, 0, 0.36, 0, 0.17, 0.72, true);
  drum(group, 0xf5f5f5, 0, 0.42, 0, 0.11, 0.1);
  box(group, 0x2b2b2b, 0, 0.02, 0, 0.42, 0.04, 0.42);
  castShadows(group);
  return group;
}

/** A portable traffic light on a stand, red over green. */
export function trafficLight() {
  const group = new Group();
  rod(group, 0x707070, [0, 0, 0], [0, 2.1, 0], 0.04);
  box(group, 0x1c1c1c, 0, 2.45, 0, 0.32, 0.7, 0.24);
  const lamp = (color: number, y: number) => {
    const material = new MeshStandardMaterial({ color: 0x2a2a2a, emissive: color, emissiveIntensity: 0 });
    const light = drum(group, material, 0, y, 0.13, 0.1, 0.04);
    light.rotation.x = Math.PI / 2;
    return material;
  };
  const red = lamp(0xff2a1a, 2.62);
  const green = lamp(0x22ff55, 2.3);
  castShadows(group);
  return {
    group,
    set(stop: boolean) {
      red.emissiveIntensity = stop ? 3 : 0;
      red.color.setHex(stop ? 0xff2a1a : 0x2a2a2a);
      green.emissiveIntensity = stop ? 0 : 3;
      green.color.setHex(stop ? 0x2a2a2a : 0x22ff55);
    },
  };
}

/** A dug-up half of the road: a pit with a heap of earth. Centred, about 12 m by 2.6 m. */
export function excavation(length: number, width: number) {
  const group = new Group();
  box(group, 0x3d2a1c, 0, 0.0, 0, width, 0.04, length);
  box(group, 0x2a1c12, 0, 0.01, 0, width * 0.7, 0.04, length * 0.8);
  for (let i = 0; i < 4; i++) oval(group, 0x6b4a2e, (i % 2 ? 0.3 : -0.3) * width, 0.25, -length * 0.35 + i * length * 0.22, 0.6, 0.35, 0.9);
  castShadows(group);
  return group;
}

/** A wooden pole with the village loudspeakers: two horns on a crossbar, facing along the road (±Z). */
export function loudspeakerPole() {
  const group = new Group();
  const wood = 0x6e5236,
    metal = 0x8f9a92,
    dark = 0x2b2f2c;
  drum(group, wood, 0, 3.1, 0, 0.11, 6.2, true);
  box(group, dark, 0, 5.35, 0, 0.12, 0.12, 0.9);
  for (const facing of [-1, 1]) {
    const z = facing * 0.32;
    // Throat at the crossbar, a widening bell outwards and a little down.
    rod(group, dark, [0, 5.35, z], [0, 5.32, z + facing * 0.12], 0.07);
    rod(group, metal, [0, 5.18, z + facing * 0.62], [0, 5.3, z + facing * 0.1], 0.3, true);
    drum(group, metal, 0, 5.32, z + facing * 0.12, 0.13, 0.08).rotation.x = Math.PI / 2;
  }
  // The wire running down the pole.
  rod(group, dark, [0.12, 5.3, 0], [0.12, 0.4, 0], 0.012);
  castShadows(group);
  return group;
}
