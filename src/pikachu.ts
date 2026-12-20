import {
  AdditiveBlending, Group, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3,
} from 'three';
import { box, oval, rod } from './art';

// Janka's Pikachu for the moat fight (a private family cameo, like her Pikachu cap). Faces local +z, origin on
// the ground between the feet, about 0.62 tall to the ear tips.
const FUR = 0xf4cf2e;
const STRIPE = 0x8a5a24;
const EYE = 0x1b1a1c;
const haloGeometry = new SphereGeometry(1, 16, 10);

export class Pikachu extends Group {
  /** Between the cheeks, where lightning starts (this group's space, rest pose). */
  readonly sparkOrigin = new Vector3(0, 0.33, 0.12);

  private readonly root = new Group();
  private readonly head = new Group();
  private readonly tail = new Group();
  private readonly ears: Group[] = [];
  private readonly arms: Group[] = [];
  private readonly legs: Group[] = [];
  // Own materials: the shared paint() cache must not glow.
  private readonly cheek = new MeshStandardMaterial({ color: 0xe23a2c, emissive: 0xffe066, emissiveIntensity: 0, roughness: 0.5 });
  private readonly haloMaterial = new MeshBasicMaterial({
    color: 0xfff6a0, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false,
  });
  private readonly halos: Mesh[] = [];

  constructor() {
    super();
    this.name = 'Pikachu';
    this.add(this.root);

    // Body with two brown stripes across the back.
    oval(this.root, FUR, 0, 0.17, 0, 0.12, 0.13, 0.11);
    for (const [y, w] of [[0.22, 0.075], [0.16, 0.085]]) oval(this.root, STRIPE, 0, y, -0.088, w, 0.016, 0.03);

    this.head.position.set(0, 0.35, 0.01);
    this.root.add(this.head);
    oval(this.head, FUR, 0, 0, 0, 0.125, 0.11, 0.112);
    for (const side of [-1, 1]) {
      oval(this.head, EYE, side * 0.052, 0.025, 0.098, 0.022, 0.026, 0.014);
      oval(this.head, 0xffffff, side * 0.047, 0.034, 0.108, 0.008, 0.009, 0.004);
      const cheek = oval(this.head, this.cheek, side * 0.083, -0.03, 0.08, 0.027, 0.027, 0.014);
      cheek.rotation.y = side * 0.6;
      this.addHalo(this.head, side * 0.085, -0.03, 0.085);
      // Long ears with black tips.
      const ear = new Group();
      ear.position.set(side * 0.06, 0.08, -0.01);
      oval(ear, FUR, 0, 0.07, 0, 0.026, 0.085, 0.018);
      oval(ear, EYE, 0, 0.135, 0, 0.019, 0.032, 0.014);
      this.ears.push(ear);
      this.head.add(ear);
    }
    oval(this.head, EYE, 0, -0.008, 0.111, 0.008, 0.005, 0.004); // nose
    oval(this.head, 0x8c2a2a, 0, -0.04, 0.103, 0.022, 0.009, 0.006); // mouth

    for (const side of [-1, 1]) {
      const arm = new Group();
      arm.position.set(side * 0.1, 0.23, 0.04);
      rod(arm, FUR, [0, 0, 0], [side * 0.025, -0.065, 0.035], 0.02);
      this.arms.push(arm);
      this.root.add(arm);

      const leg = new Group();
      leg.position.set(side * 0.06, 0.09, 0);
      oval(leg, FUR, 0, -0.02, 0, 0.045, 0.05, 0.045);
      oval(leg, FUR, 0, -0.075, 0.03, 0.035, 0.018, 0.055);
      this.legs.push(leg);
      this.root.add(leg);
    }

    // Lightning-bolt tail: a brown base and three flat yellow zig-zag blocks.
    this.tail.position.set(0, 0.12, -0.1);
    this.root.add(this.tail);
    box(this.tail, STRIPE, 0, 0.03, -0.03, 0.025, 0.07, 0.03).rotation.x = 0.6;
    const zig = [
      [0, 0.1, -0.08, 0.13, 0.7],
      [0, 0.2, -0.1, 0.16, -0.7],
      [0, 0.32, -0.16, 0.22, 0.55],
    ] as const;
    for (const [x, y, z, h, tilt] of zig) box(this.tail, FUR, x, y, z, 0.022, h, 0.06).rotation.x = tilt;
    box(this.tail, FUR, 0, 0.43, -0.2, 0.022, 0.1, 0.14).rotation.x = 0.2;

    this.traverse((part) => {
      if (part instanceof Mesh && part.material !== this.haloMaterial) part.castShadow = true;
    });
  }

  private addHalo(parent: Group, x: number, y: number, z: number) {
    const halo = new Mesh(haloGeometry, this.haloMaterial);
    halo.position.set(x, y, z);
    halo.scale.setScalar(0.001);
    parent.add(halo);
    this.halos.push(halo);
  }

  /**
   * time: seconds (for cycles); run: 0..1 running gait; zap: 0..1 charging and zapping (cheeks glow,
   * arms out, ears up, body tense); cheer: 0..1 a happy hop with arms up.
   */
  pose(time: number, run: number, zap: number, cheer: number) {
    const stride = time * 15;
    const swing = Math.sin(stride);
    const hop = Math.abs(Math.sin(time * 7)) * 0.09 * cheer;
    const bob = Math.abs(Math.cos(stride)) * 0.025 * run;
    const jitter = zap * 0.008;

    this.root.position.set(
      Math.sin(time * 61) * jitter,
      bob + hop + Math.sin(time * 2.2) * 0.004 * (1 - run),
      Math.cos(time * 53) * jitter,
    );
    this.root.rotation.x = 0.25 * run * (1 - zap) - 0.08 * zap;
    this.head.rotation.x = -0.12 * run - 0.1 * cheer + Math.sin(time * 47) * 0.03 * zap;
    this.head.rotation.z = Math.sin(time * 1.7) * 0.06 * (1 - run) * (1 - zap);
    this.tail.rotation.y = Math.sin(time * 9) * (0.12 + 0.25 * cheer);
    this.tail.rotation.x = -0.25 * run + 0.15 * zap;

    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const phase = i ? swing : -swing;
      const ear = this.ears[i];
      ear.rotation.z = MathUtils.lerp(-side * 0.35, -side * 0.08, Math.max(zap, cheer * 0.6));
      ear.rotation.x = -0.55 * run * (1 - zap);
      const arm = this.arms[i];
      arm.rotation.x = phase * 0.9 * run * (1 - zap) - 0.6 * zap * (1 - cheer);
      arm.rotation.z = side * (zap * 1.15 * (1 - cheer) + cheer * 2.5);
      const leg = this.legs[i];
      leg.rotation.x = -phase * 0.85 * run;
      leg.position.y = 0.09 + Math.max(0, phase) * 0.02 * run;
    }

    this.cheek.emissiveIntensity = zap * 2.5 + cheer * 0.3;
    this.haloMaterial.opacity = zap * 0.55;
    const flicker = 1 + Math.sin(time * 70) * 0.15 * zap;
    for (const halo of this.halos) halo.scale.setScalar(0.001 + zap * 0.06 * flicker);
  }
}
