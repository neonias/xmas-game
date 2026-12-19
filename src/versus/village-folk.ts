import { Group, Mesh, Vector3 } from 'three';
import { box, drum, grandmotherHead, grandmotherSweater, oval, rod } from '../art';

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
