import { Group, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { box, drum, grandmotherHead, grandmotherSweater, oval, rod } from '../art';

const skin = 0xc69b81;
const skirt = 0x3f4a6b;
const scarfColor = 0xb8342f;

/**
 * Grandma on a broom, in a hurry for butter on sale. She faces +z; a passenger can sit behind her
 * at `pillion`. `bag` shows the shopping bag with the butter.
 */
export class BroomGrandma extends Group {
  readonly rider = new Group();
  readonly head: Group;
  private readonly mouth: Mesh;
  private readonly fist = new Group();
  private readonly bristles = new Group();
  private readonly scarfTail = new Group();
  readonly bag = new Group();
  /** Where a passenger sits (local). */
  readonly pillion = new Vector3(0, 0.12, -0.75);
  /** 0 calm, 1 shouting and shaking her fist. */
  shout = 0;
  private time = 0;

  constructor() {
    super();
    this.add(this.rider);
    // The broom: a long stick and a bundle of twigs at the back.
    rod(this, 0x7a5532, [0, 0.62, 1.3], [0, 0.55, -1.5], 0.035);
    this.bristles.position.set(0, 0.55, -1.55);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      rod(this.bristles, i % 2 ? 0xc9a45c : 0xb08a44, [0, 0, 0], [Math.cos(a) * 0.18, Math.sin(a) * 0.16, -0.75], 0.03, true);
    }
    drum(this.bristles, 0x8a3a2a, 0, 0, 0.02, 0.07, 0.08).rotation.x = Math.PI / 2;
    this.add(this.bristles);

    // Sitting astride the broom.
    this.head = grandmotherHead(this.rider);
    this.head.position.set(0, 1.28, -0.02);
    this.head.scale.setScalar(1.05);
    oval(this.rider, grandmotherSweater(), 0, 0.98, -0.05, 0.19, 0.25, 0.14);
    oval(this.rider, skirt, 0, 0.66, -0.05, 0.24, 0.14, 0.2);
    for (const side of [-1, 1]) {
      rod(this.rider, skirt, [side * 0.1, 0.62, 0], [side * 0.2, 0.46, 0.25], 0.075, true);
      rod(this.rider, 0x6e6e66, [side * 0.2, 0.46, 0.25], [side * 0.2, 0.2, 0.12], 0.045, true);
      oval(this.rider, 0x2a2622, side * 0.2, 0.16, 0.18, 0.055, 0.04, 0.1);
    }
    // Left hand on the stick.
    rod(this.rider, 0xaaa79c, [0.16, 1.15, -0.02], [0.18, 0.92, 0.2], 0.05, true);
    rod(this.rider, 0xaaa79c, [0.18, 0.92, 0.2], [0.05, 0.68, 0.42], 0.042, true);
    oval(this.rider, skin, 0.03, 0.64, 0.45, 0.045, 0.035, 0.045);
    // The right arm with a fist to shake.
    this.fist.position.set(-0.16, 1.15, -0.02);
    rod(this.fist, 0xaaa79c, [0, 0, 0], [-0.12, 0.18, 0.15], 0.05, true);
    rod(this.fist, 0xaaa79c, [-0.12, 0.18, 0.15], [-0.1, 0.42, 0.22], 0.042, true);
    oval(this.fist, skin, -0.1, 0.46, 0.22, 0.05, 0.05, 0.05);
    this.rider.add(this.fist);
    // A headscarf tied under the chin, with a tail that flaps.
    const scarf = new MeshStandardMaterial({ color: scarfColor, roughness: 0.8 });
    oval(this.head, scarf, 0, 0.05, -0.01, 0.112, 0.105, 0.108);
    oval(this.head, scarf, 0, -0.105, 0.04, 0.03, 0.025, 0.03);
    this.scarfTail.position.set(0, 0.02, -0.1);
    box(this.scarfTail, scarf, 0, -0.03, -0.08, 0.1, 0.02, 0.16);
    this.head.add(this.scarfTail);
    this.mouth = oval(this.head, 0x532c29, 0, -0.07, 0.11, 0.03, 0.01, 0.008);
    // The shopping bag with butter, hanging off the front of the broom.
    this.bag.position.set(0, 0.45, 0.9);
    box(this.bag, 0xe8e0cc, 0, 0, 0, 0.3, 0.32, 0.18);
    rod(this.bag, 0xe8e0cc, [-0.1, 0.16, 0], [0, 0.26, 0], 0.012);
    rod(this.bag, 0xe8e0cc, [0.1, 0.16, 0], [0, 0.26, 0], 0.012);
    for (const [x, z] of [[-0.07, 0.02], [0.05, -0.02], [0, 0.04]]) {
      box(this.bag, 0xf3d65a, x, 0.19, z, 0.12, 0.06, 0.07);
    }
    box(this.bag, 0x2c5aa0, 0, 0, 0.091, 0.2, 0.08, 0.002);
    this.add(this.bag);
    this.bag.visible = false;
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  update(dt: number) {
    this.time += dt;
    const t = this.time;
    this.rider.position.y = Math.sin(t * 2.2) * 0.04;
    this.rotation.z = Math.sin(t * 1.4) * 0.08;
    this.bristles.rotation.z = Math.sin(t * 9) * 0.08;
    this.scarfTail.rotation.x = Math.sin(t * 17) * 0.35;
    const shout = this.shout;
    this.fist.rotation.x = -shout * (0.4 + Math.sin(t * 14) * 0.35);
    this.fist.visible = true;
    this.mouth.scale.y = 0.01 + shout * (0.012 + Math.abs(Math.sin(t * 16)) * 0.018);
    this.head.rotation.x = -shout * 0.15 + Math.sin(t * 16) * shout * 0.05;
    this.bag.rotation.x = Math.sin(t * 3) * 0.15;
  }

  /** Turns her head towards a point. */
  lookAt2(point: Vector3) {
    const local = this.worldToLocal(point.clone());
    this.head.rotation.y = MathUtils.clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
  }
}
