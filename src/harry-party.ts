import { Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Camera } from 'three';
import { box, drum, oval, rod } from './art';
import { santaHat } from './winter-art';

/**
 * "Harry" (the lady of house no. 185) celebrating in her front garden: she dances on the garden table
 * with a bottle of wine, sways her hips, waves, now and then takes a swig, spins round or hops.
 * Built in the house's local frame: +z faces the street, the table stands on the ground at y = 0.
 */
export class HarryParty extends Group {
  private readonly dancer = new Group();
  private readonly hips = new Group();
  private readonly torso = new Group();
  private readonly head = new Group();
  private readonly shoulders: { arm: Group; elbow: Group }[] = [];
  private readonly legs: { thigh: Group; knee: Group }[] = [];
  private readonly grip = new Group();
  private time = 0;
  /** Where her head is, in this group's frame, for the speech bubble. */
  private readonly headPoint = new Vector3();

  constructor(winter: boolean, cartoon: boolean) {
    super();
    this.name = 'harry';
    const skin = cartoon ? 0xffd61a : 0xeab796;
    const dress = cartoon ? 0xe0398a : 0xb3264b;
    const dots = 0xf3e6d2;
    const hair = cartoon ? 0xff9b2e : 0xc9873e;
    const wood = 0x8a5a33;

    // The garden table: a wooden top on four legs, with a glass and a spare bottle at one end.
    const table = new Group();
    box(table, wood, 0, 0.72, 0, 1.5, 0.06, 0.86);
    for (const [x, z] of [[-0.66, -0.36], [0.66, -0.36], [-0.66, 0.36], [0.66, 0.36]]) box(table, 0x6d4526, x, 0.35, z, 0.06, 0.7, 0.06);
    box(table, 0x6d4526, 0, 0.2, 0, 1.3, 0.04, 0.04);
    const spare = bottle();
    spare.position.set(0.6, 0.75, 0.25);
    spare.rotation.z = Math.PI / 2;
    spare.rotation.y = 0.4;
    spare.position.y = 0.79;
    table.add(spare);
    const glass = new MeshStandardMaterial({ color: 0xdfeff2, transparent: true, opacity: 0.55, roughness: 0.1 });
    drum(table, glass, -0.58, 0.8, 0.28, 0.035, 0.1);
    drum(table, 0x7a1430, -0.58, 0.77, 0.28, 0.03, 0.04);
    this.add(table);
    // Two white plastic garden chairs, one knocked over in the excitement.
    for (const [x, z, turn, fallen] of [[-1.05, 0.15, Math.PI / 2, false], [1.15, -0.4, -2.2, true]] as const) {
      const chair = gardenChair();
      chair.position.set(x, 0, z);
      chair.rotation.y = turn;
      if (fallen) {
        chair.rotation.x = -Math.PI / 2;
        chair.position.y = 0.3;
      }
      this.add(chair);
    }

    // Harry herself, standing on the table top.
    this.dancer.position.set(0, 0.75, 0);
    this.add(this.dancer);
    this.hips.position.y = 0.82;
    this.dancer.add(this.hips);
    // A flared knee-length dress from the hips down, the bodice on the torso.
    drum(this.hips, dress, 0, -0.2, 0, 0.25, 0.46, true);
    for (const [angle, y] of [[0.3, -0.3], [-0.5, -0.15], [1.1, -0.36], [-1.2, -0.32], [0.6, -0.08]]) {
      const r = 0.19 + (-y / 0.46) * 0.075;
      oval(this.hips, dots, Math.sin(angle) * r, y, Math.cos(angle) * r, 0.026, 0.026, 0.026);
    }
    this.hips.add(this.torso);
    oval(this.torso, dress, 0, 0.22, 0, 0.16, 0.25, 0.12);
    oval(this.torso, dress, 0, 0.3, 0.05, 0.14, 0.1, 0.1);
    oval(this.torso, dots, 0.07, 0.31, 0.135, 0.022, 0.022, 0.01);
    oval(this.torso, dots, -0.08, 0.17, 0.11, 0.022, 0.022, 0.01);
    drum(this.torso, skin, 0, 0.52, 0, 0.045, 0.09);
    this.head.position.set(0, 0.58, 0);
    this.torso.add(this.head);
    oval(this.head, skin, 0, 0.1, 0.005, 0.095, 0.115, 0.098);
    // Big curly hair: a mop of balls round the top and back of the head.
    for (const [x, y, z, r] of [[0, 0.19, -0.02, 0.1], [-0.08, 0.15, -0.03, 0.08], [0.08, 0.15, -0.03, 0.08], [0, 0.12, -0.08, 0.1], [-0.09, 0.07, -0.05, 0.065], [0.09, 0.07, -0.05, 0.065], [0, 0.17, 0.05, 0.07]])
      oval(this.head, hair, x, y, z, r, r * 0.9, r);
    for (const side of [-1, 1]) oval(this.head, 0x1d1d1d, side * 0.035, 0.115, 0.09, 0.013, 0.016, 0.01);
    oval(this.head, 0xd2555f, 0, 0.055, 0.092, 0.036, 0.016, 0.012);
    for (const side of [-1, 1]) oval(this.head, 0xe9888a, side * 0.06, 0.08, 0.075, 0.025, 0.018, 0.01);
    if (winter) {
      const hat = santaHat();
      hat.position.set(0, 0.24, -0.01);
      hat.rotation.set(-0.15, 0, -0.3);
      hat.scale.setScalar(0.62);
      this.head.add(hat);
    }

    for (const side of [-1, 1]) {
      const arm = new Group();
      arm.position.set(side * 0.15, 0.41, 0);
      this.torso.add(arm);
      oval(arm, dress, 0, -0.03, 0, 0.06, 0.07, 0.06);
      rod(arm, skin, [0, 0, 0], [0, -0.26, 0], 0.042, true);
      const elbow = new Group();
      elbow.position.y = -0.26;
      arm.add(elbow);
      rod(elbow, skin, [0, 0, 0], [0, -0.24, 0], 0.035, true);
      oval(elbow, skin, 0, -0.27, 0, 0.038, 0.045, 0.035);
      if (side === 1) {
        // Held by the body: the pivot sits in her hand.
        this.grip.position.set(0, -0.27, 0.02);
        elbow.add(this.grip);
        const wine = bottle();
        wine.position.y = -0.1;
        this.grip.add(wine);
      }
      this.shoulders.push({ arm, elbow });
      const thigh = new Group();
      thigh.position.set(side * 0.09, -0.02, 0);
      this.hips.add(thigh);
      rod(thigh, skin, [0, 0, 0], [0, -0.4, 0], 0.06, true);
      const knee = new Group();
      knee.position.y = -0.4;
      thigh.add(knee);
      rod(knee, skin, [0, 0, 0], [0, -0.36, 0], 0.045, true);
      oval(knee, 0xc21f2f, 0, -0.38, 0.04, 0.045, 0.04, 0.1);
      this.legs.push({ thigh, knee });
    }
    this.traverse((object) => {
      if (object instanceof Mesh) object.castShadow = true;
    });
    this.update(0);
  }

  update(dt: number) {
    const t = (this.time += Math.min(dt, 0.1));
    const beat = t * Math.PI * 2 * 1.9;
    const sway = Math.sin(beat / 2);
    const [left, right] = this.shoulders;

    // Every 7 s a swig from the bottle (1.4 s); every 11 s a spin with a hop (0.9 s).
    const swigPhase = (t % 7) - 4.5;
    const swig = swigPhase > 0 && swigPhase < 1.4 ? Math.sin((Math.PI * swigPhase) / 1.4) : 0;
    const spinPhase = (t % 11) - 8;
    const spinning = spinPhase > 0 && spinPhase < 0.9;
    const dancing = 1 - swig;

    // Bouncing on the beat, hips swaying, shoulders the other way.
    const bounce = Math.abs(Math.sin(beat / 2));
    const hop = spinning ? Math.sin((Math.PI * spinPhase) / 0.9) * 0.28 : 0;
    this.dancer.position.y = 0.75 + hop;
    this.dancer.rotation.y = spinning ? MathUtils.smootherstep(spinPhase, 0, 0.9) * Math.PI * 2 : Math.sin(t * 0.7) * 0.35;
    this.hips.position.set(sway * 0.06 * dancing, 0.82 - bounce * 0.05 * dancing, 0);
    this.hips.rotation.z = sway * 0.16 * dancing;
    this.torso.rotation.z = -sway * 0.24 * dancing;
    this.torso.rotation.x = -swig * 0.25;
    this.head.rotation.z = sway * 0.12 * dancing;
    this.head.rotation.x = -swig * 0.55;
    // Legs: bent knees on the bounce, one foot kicking up now and then.
    for (const [i, { thigh, knee }] of this.legs.entries()) {
      const kick = Math.max(0, Math.sin(beat / 2 + i * Math.PI)) ** 3;
      thigh.rotation.x = -(bounce * 0.12 + kick * 0.45) * dancing - (spinning ? 0.4 : 0);
      knee.rotation.x = (bounce * 0.25 + kick * 0.9) * dancing + (spinning ? 0.9 : 0);
      thigh.rotation.z = -this.hips.rotation.z;
    }
    // Left arm waves above her head; in a swig it goes out to the side for balance.
    left.arm.rotation.z = -(2.5 + Math.sin(beat) * 0.35) * dancing - swig * 1.2;
    left.arm.rotation.x = -0.2;
    left.elbow.rotation.z = -(0.3 + Math.sin(beat) * 0.3) * dancing;
    // Right arm holds the bottle up high, or brings it to her mouth.
    right.arm.rotation.z = (2.3 + Math.sin(beat + 1) * 0.25) * dancing + swig * SWIG.arm;
    right.arm.rotation.x = swig * SWIG.forward;
    right.elbow.rotation.z = (0.4 + Math.sin(beat / 2) * 0.35) * dancing + swig * SWIG.elbow;
    // The bottle: neck to the sky while dancing, tipped to her lips in a swig.
    this.grip.rotation.set(swig * SWIG.tipX, 0, Math.PI * (1 - swig));
    if (spinning) left.arm.rotation.z = right.arm.rotation.z * -1;
  }

  /** The point above her head projected for `camera`, or null when she is far off or off screen. */
  quotePoint(camera: Camera) {
    this.head.localToWorld(this.headPoint.set(0, 0.42, 0));
    if (this.headPoint.distanceTo(camera.getWorldPosition(new Vector3())) > 26) return null;
    const point = this.headPoint.clone().project(camera);
    return point.z < 1 && Math.abs(point.x) < 0.95 && Math.abs(point.y) < 0.95 ? point : null;
  }
}

export const SWIG = { arm: 2.75, forward: 0.5, elbow: 1.0, tipX: -0.5 };

/** A dark green wine bottle with a label, standing on its base at y = 0. */
function bottle() {
  const g = new Group();
  const green = new MeshStandardMaterial({ color: 0x1f4a26, roughness: 0.25, metalness: 0.1 });
  drum(g, green, 0, 0.1, 0, 0.038, 0.2);
  oval(g, green, 0, 0.2, 0, 0.038, 0.035, 0.038);
  drum(g, green, 0, 0.26, 0, 0.014, 0.1);
  drum(g, 0x7a1430, 0, 0.31, 0, 0.016, 0.025);
  drum(g, 0xefe3c2, 0, 0.1, 0, 0.0395, 0.08);
  return g;
}

/** The classic white plastic garden chair. Faces +z. */
function gardenChair() {
  const g = new Group();
  const white = 0xf1f0ea;
  box(g, white, 0, 0.44, 0, 0.46, 0.04, 0.44);
  box(g, white, 0, 0.72, -0.21, 0.46, 0.5, 0.04);
  for (const [x, z] of [[-0.2, -0.19], [0.2, -0.19], [-0.2, 0.19], [0.2, 0.19]]) box(g, white, x, 0.21, z, 0.04, 0.44, 0.04);
  for (const side of [-1, 1]) box(g, white, side * 0.23, 0.62, 0, 0.04, 0.04, 0.42);
  return g;
}
