import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PointLight, Vector3 } from 'three';
import { box, drum, oval, rod } from '../art';

const white = new MeshStandardMaterial({ color: 0xf1f0ea, roughness: 0.5, metalness: 0.1 });
const stripe = new MeshStandardMaterial({ color: 0xc8312c, roughness: 0.5 });
const inside = new MeshStandardMaterial({ color: 0x8d9296, roughness: 0.9 });
const floor = new MeshStandardMaterial({ color: 0x3d4146, roughness: 0.95 });
const glass = new MeshStandardMaterial({ color: 0x9fd0ec, roughness: 0.1, metalness: 0.3, emissive: 0x5c89a5, emissiveIntensity: 0.4 });
const bench = new MeshStandardMaterial({ color: 0x2f4c6e, roughness: 0.8 });

/** The cabin's size: x across (door on +x), y up, z forward. */
const HALF_WIDTH = 0.95;
const HEIGHT = 1.75;
const FRONT = 2.6;
const BACK = -2.6;
/** The door opening along z. */
const DOOR = [-2.3, -1.1] as const;
const DOOR_TOP = 1.55;

/**
 * A small high-wing jump plane with two propellers. The cabin is open inside: benches along the far wall,
 * a roll-up door on the +x side. It flies towards its own +z.
 */
export class JumpPlane extends Group {
  /** The roll-up door panel; `open` slides it up. */
  private readonly door = new Group();
  private readonly props: Group[] = [];
  /** Where the jumpers sit (local), facing the door. */
  readonly seats = [new Vector3(-0.55, 0, 0.2), new Vector3(-0.55, 0, -0.75)];
  /** Where the instructor stands, by the door. */
  readonly instructorSpot = new Vector3(0.35, 0, -0.55);
  /** The middle of the door opening, on the outside of the wall. */
  readonly doorway = new Vector3(HALF_WIDTH + 0.05, 0.75, (DOOR[0] + DOOR[1]) / 2);
  /** A seat for the camera at the front of the cabin, looking back towards the door. */
  readonly cabinCamera = new Vector3(-0.2, 1.35, 2.25);
  readonly cabinLook = new Vector3(0.45, 0.8, -1.4);

  constructor() {
    super();
    const shell = new Group();
    this.add(shell);
    const wall = 0.07;
    // Floor and ceiling.
    box(shell, floor, 0, -wall / 2, 0, HALF_WIDTH * 2 + wall * 2, wall, FRONT - BACK);
    box(shell, white, 0, HEIGHT + wall / 2, 0, HALF_WIDTH * 2 + wall * 2, wall, FRONT - BACK);
    box(shell, inside, 0, HEIGHT - 0.01, 0, HALF_WIDTH * 2, 0.02, FRONT - BACK);
    // The far wall (-x), whole.
    this.wall(shell, -1, BACK, FRONT, 0, HEIGHT);
    // The door wall (+x): in front of the door, behind it and above it.
    this.wall(shell, 1, DOOR[1], FRONT, 0, HEIGHT);
    this.wall(shell, 1, BACK, DOOR[0], 0, HEIGHT);
    this.wall(shell, 1, DOOR[0], DOOR[1], DOOR_TOP, HEIGHT);
    // Back and front bulkheads.
    box(shell, inside, 0, HEIGHT / 2, BACK, HALF_WIDTH * 2, HEIGHT, wall);
    box(shell, inside, 0, HEIGHT / 2, FRONT, HALF_WIDTH * 2, HEIGHT, wall);
    // A red stripe along the outside.
    for (const side of [-1, 1]) {
      box(shell, stripe, side * (HALF_WIDTH + wall + 0.005), 0.45, 0.3 * side, 0.01, 0.14, side > 0 ? 2.8 : FRONT - BACK);
    }
    // Windows on both walls.
    for (const side of [-1, 1]) {
      for (const z of side > 0 ? [0.1, 1.2, 2.1] : [-1.9, -0.8, 0.3, 1.4]) {
        box(shell, glass, side * (HALF_WIDTH + wall / 2), 1.2, z, wall + 0.02, 0.32, 0.42);
      }
    }
    // The long bench on the far wall and a grab rail over the door.
    box(shell, bench, -HALF_WIDTH + 0.25, 0.42, -0.2, 0.46, 0.1, 3.8);
    box(shell, bench, -HALF_WIDTH + 0.05, 0.75, -0.2, 0.08, 0.6, 3.8);
    rod(shell, 0xaaaaaa, [HALF_WIDTH - 0.1, DOOR_TOP + 0.08, DOOR[0]], [HALF_WIDTH - 0.1, DOOR_TOP + 0.08, DOOR[1]], 0.025);
    // A red jump light by the door.
    oval(shell, new MeshStandardMaterial({ color: 0x22ff55, emissive: 0x22ff55, emissiveIntensity: 1.5 }),
      HALF_WIDTH - 0.04, DOOR_TOP + 0.08, DOOR[1] + 0.2, 0.04, 0.04, 0.04);

    // The roll-up door.
    box(this.door, white, 0, 0, 0, wall, DOOR_TOP, DOOR[1] - DOOR[0]);
    box(this.door, glass, 0.01, 0.35, 0, wall + 0.01, 0.3, 0.4);
    this.door.position.set(HALF_WIDTH + wall / 2, DOOR_TOP / 2, (DOOR[0] + DOOR[1]) / 2);
    this.add(this.door);

    // Nose with the cockpit, and the tail.
    const nose = new Mesh(new CylinderGeometry(0.35, 1, 2.4, 20), white);
    nose.rotation.x = Math.PI / 2;
    nose.scale.set(1, 1, 0.9);
    nose.position.set(0, 0.85, FRONT + 1.2);
    this.add(nose);
    oval(this, glass, 0, 1.25, FRONT + 0.6, 0.85, 0.35, 0.6);
    const tail = new Mesh(new ConeGeometry(1.05, 6, 20), white);
    tail.rotation.x = -Math.PI / 2;
    tail.position.set(0, 1.05, BACK - 3);
    tail.scale.set(1, 1, 0.8);
    this.add(tail);
    box(this, white, 0, 2.3, BACK - 5.1, 0.12, 2.2, 1.6).rotation.x = -0.35;
    box(this, stripe, 0, 3.1, BACK - 5.45, 0.14, 0.4, 1.2).rotation.x = -0.35;
    box(this, white, 0, 1.3, BACK - 5.3, 4.6, 0.08, 1.1);

    // The high wing with two engines.
    box(this, white, 0, HEIGHT + 0.25, 1.0, 19, 0.22, 2.1);
    for (const side of [-1, 1]) {
      box(this, stripe, side * 9.3, HEIGHT + 0.25, 1.0, 0.4, 0.24, 2.12);
      rod(this, white, [side * (HALF_WIDTH + 0.05), 0.4, 0.8], [side * 3.6, HEIGHT + 0.15, 0.9], 0.05);
      const engine = drum(this, white, side * 2.8, HEIGHT + 0.05, 1.8, 0.42, 2.6);
      engine.rotation.x = Math.PI / 2;
      oval(this, 0x333333, side * 2.8, HEIGHT + 0.05, 3.1, 0.2, 0.2, 0.25);
      const prop = new Group();
      prop.position.set(side * 2.8, HEIGHT + 0.05, 3.2);
      for (let b = 0; b < 3; b++) {
        const blade = box(prop, 0x222222, 0, 0, 0, 0.12, 1.3, 0.03);
        blade.position.set(0, 0.65, 0);
        const holder = new Group();
        holder.rotation.z = (b * Math.PI * 2) / 3;
        holder.add(blade);
        prop.add(holder);
      }
      // A faint disc for the spinning blades.
      const disc = drum(prop, new MeshStandardMaterial({ color: 0x333333, transparent: true, opacity: 0.18 }), 0, 0, 0, 1.35, 0.01);
      disc.rotation.x = Math.PI / 2;
      this.add(prop);
      this.props.push(prop);
    }
    // Wheels.
    for (const [x, z] of [[-1.1, 0.4], [1.1, 0.4], [0, FRONT + 1.6]]) {
      const wheel = drum(this, 0x222222, x, -0.35, z, 0.25, 0.14);
      wheel.rotation.z = Math.PI / 2;
      rod(this, 0x777777, [x * 0.7, 0, z], [x, -0.35, z], 0.04);
    }
    const lamp = new PointLight(0xfff3dc, 6, 7, 1.5);
    lamp.position.set(0, HEIGHT - 0.2, 0);
    this.add(lamp);
  }

  private wall(parent: Group, side: number, z0: number, z1: number, y0: number, y1: number) {
    const x = side * (HALF_WIDTH + 0.035);
    box(parent, white, x + side * 0.02, (y0 + y1) / 2, (z0 + z1) / 2, 0.03, y1 - y0, z1 - z0);
    box(parent, inside, x - side * 0.02, (y0 + y1) / 2, (z0 + z1) / 2, 0.03, y1 - y0, z1 - z0);
  }

  /** 0 closed, 1 open. */
  open(amount: number) {
    // It rolls up into the top of the opening.
    this.door.scale.y = 1 - amount * 0.92;
    this.door.position.y = DOOR_TOP - (DOOR_TOP * this.door.scale.y) / 2;
  }

  spin(dt: number) {
    for (const prop of this.props) prop.rotation.z += dt * 40;
  }
}
