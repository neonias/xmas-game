import { Group, MathUtils, Mesh } from 'three';
import { drum, oval, rod } from './art';
import { santaHat } from './winter-art';

/** Gabina, the hippo who grazes beside the egg route when the dog rides along. */
export class Hippo extends Group {
  private readonly head = new Group();
  private readonly jaw = new Group();
  private readonly tail = new Group();
  private readonly ears: Group[] = [];
  private readonly legs: Group[] = [];
  private readonly grass = new Group();
  private readonly hat = santaHat();

  constructor() {
    super();
    this.name = 'Gabina';
    const skin = 0x8b7b8c,
      dark = 0x6f6272,
      belly = 0xc79aa0,
      pink = 0xd99a9e;
    oval(this, skin, 0, 1.05, 0, 0.95, 0.78, 1.55);
    oval(this, belly, 0, 0.82, 0.05, 0.82, 0.55, 1.35);
    oval(this, dark, 0, 1.55, -0.35, 0.6, 0.25, 0.75);
    for (const [x, z] of [
      [-0.55, 0.85],
      [0.55, 0.85],
      [-0.55, -0.9],
      [0.55, -0.9],
    ]) {
      // Each leg swings from the hip for the gallop.
      const leg = new Group();
      leg.position.set(x, 0.64, z);
      this.add(leg);
      drum(leg, skin, 0, -0.32, 0, 0.27, 0.64);
      drum(leg, 0xd8cfc7, 0, -0.61, 0.08, 0.22, 0.06);
      this.legs.push(leg);
    }
    this.tail.position.set(0, 1.2, -1.5);
    this.add(this.tail);
    rod(this.tail, dark, [0, 0, 0], [0, -0.35, -0.12], 0.05, true);
    oval(this.tail, dark, 0, -0.38, -0.13, 0.06, 0.09, 0.05);

    this.head.position.set(0, 1.25, 1.25);
    this.add(this.head);
    oval(this.head, skin, 0, 0.12, 0.25, 0.62, 0.55, 0.62);
    oval(this.head, skin, 0, -0.05, 0.75, 0.66, 0.45, 0.55);
    oval(this.head, pink, 0, -0.04, 1.12, 0.52, 0.32, 0.22);
    for (const side of [-1, 1]) {
      oval(this.head, 0x3a2f36, side * 0.2, 0.08, 1.3, 0.07, 0.05, 0.04);
      oval(this.head, 0xf4efe6, side * 0.33, 0.48, 0.38, 0.13, 0.13, 0.1);
      oval(this.head, 0x1d1a1d, side * 0.36, 0.5, 0.46, 0.06, 0.07, 0.04);
      const ear = new Group();
      ear.position.set(side * 0.35, 0.58, 0.05);
      oval(ear, dark, 0, 0.08, 0, 0.11, 0.16, 0.06);
      oval(ear, pink, 0, 0.08, 0.03, 0.06, 0.1, 0.03);
      this.head.add(ear);
      this.ears.push(ear);
    }
    this.jaw.position.set(0, -0.3, 0.45);
    this.head.add(this.jaw);
    oval(this.jaw, belly, 0, 0, 0.35, 0.56, 0.18, 0.5);
    for (const side of [-1, 1]) oval(this.jaw, 0xf6f1e4, side * 0.28, 0.14, 0.7, 0.05, 0.1, 0.05);
    this.hat.position.set(0, 0.62, 0.05);
    this.hat.rotation.set(-0.2, 0, 0.25);
    this.hat.scale.setScalar(1.5);
    this.head.add(this.hat);

    // The patch of grass Gabina is eating, kept green even under snow.
    this.grass.position.set(0, 0, 2.35);
    this.add(this.grass);
    oval(this.grass, 0x557a3a, 0, 0.02, 0, 0.9, 0.04, 0.7);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4,
        r = 0.15 + (i % 5) * 0.14;
      rod(
        this.grass,
        i % 3 ? 0x5f8f3e : 0x7aa648,
        [Math.cos(a) * r, 0, Math.sin(a) * r * 0.75],
        [Math.cos(a) * r * 1.1, 0.18 + (i % 4) * 0.06, Math.sin(a) * r * 0.8],
        0.018,
        true,
      );
    }
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  setFestive(festive: boolean) {
    this.hat.visible = festive;
  }

  /** Shows the patch of grass she grazes; it stays behind while she runs. */
  setGrass(visible: boolean) {
    this.grass.visible = visible;
  }

  /**
   * Grazes, lifts the head towards a passing scooter (`attention` from 0 to 1) and gallops while
   * `run` is above 0. Returns how high the body bounces.
   */
  pose(time: number, attention: number, run = 0) {
    const graze = Math.sin(time * 0.9) * 0.5 + 0.5;
    const down = MathUtils.lerp(MathUtils.lerp(0.55 + graze * 0.12, -0.08, attention), -0.2, run);
    this.head.rotation.x = down;
    this.head.position.y = 1.25 - Math.max(0, down) * 0.35;
    this.head.rotation.y = Math.sin(time * 0.4) * 0.12 * (1 - attention) - attention * 0.35;
    this.jaw.rotation.x = Math.max(0, Math.sin(time * 7)) * 0.16 * (1 - attention * 0.6);
    this.tail.rotation.z = Math.sin(time * 3.1) * 0.35;
    for (const [i, ear] of this.ears.entries()) {
      ear.rotation.z = Math.max(0, Math.sin(time * 2.3 + i * 2.1)) ** 8 * (i ? -0.6 : 0.6);
    }
    // Gallop: diagonal pairs of legs swing together, the tail streams out and the body bounces.
    const stride = time * 13;
    for (const [i, leg] of this.legs.entries()) {
      const diagonal = i === 0 || i === 3 ? 0 : Math.PI;
      leg.rotation.x = Math.sin(stride + diagonal) * 0.75 * run;
    }
    if (run > 0) {
      this.tail.rotation.x = -0.9 * run;
      this.jaw.rotation.x = 0.25 * run;
    } else this.tail.rotation.x = 0;
    return Math.abs(Math.sin(stride)) * 0.12 * run;
  }
}
