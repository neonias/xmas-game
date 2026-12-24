import { MathUtils, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { Driver } from '../driver';
import type { VehicleRig } from '../vehicles';
import type { KartPhysics } from '../versus/kart';
import { RiderRig } from '../versus/rider';
import { SledPhysics } from './sled-physics';
import type { SledDesign, SledRig } from './sleds';

const up = new Vector3(0, 1, 0);
const v1 = new Vector3();
const v2 = new Vector3();
const q1 = new Quaternion();
const q2 = new Quaternion();

/** Turns `bone` so that `child` (a joint further down) points at `target` (world space). */
function aim(bone: Object3D, child: Object3D, target: Vector3) {
  bone.updateMatrixWorld(true);
  const from = bone.getWorldPosition(v1);
  const current = child.getWorldPosition(v2).sub(from).normalize();
  const wanted = target.clone().sub(from).normalize();
  const turn = new Quaternion().setFromUnitVectors(current, wanted);
  const world = bone.getWorldQuaternion(q1).premultiply(turn);
  const parent = bone.parent ? bone.parent.getWorldQuaternion(q2).invert() : new Quaternion();
  bone.quaternion.copy(parent.multiply(world));
  bone.updateMatrixWorld(true);
}

/** Turns `bone` by `angle` about an axis given in world space. */
function turnBone(bone: Object3D, worldAxis: Vector3, angle: number) {
  const parent = bone.parent ? bone.parent.getWorldQuaternion(new Quaternion()).invert() : new Quaternion();
  const axis = worldAxis.clone().applyQuaternion(parent).normalize();
  bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis, angle));
}

/**
 * A sled dressed up as a race vehicle, so the race's rider rig, camera, headlight and sounds work with it.
 * `state.special` feeds the sled's own `animate` (rocket flame, spinning reindeer, rattling churn).
 */
function sledVehicle(sled: SledRig, design: SledDesign, state: { special: number }): VehicleRig {
  const handlebar = new Object3D();
  handlebar.position.copy(sled.grip);
  sled.root.add(handlebar);
  return {
    // The race only reads the id for vehicle-specific sounds and swaps; a sled has neither.
    id: 'scooter',
    root: sled.root,
    wheels: [],
    wheelRadius: 1,
    frontWheel: null,
    steering: sled.steering,
    handlebar,
    gripSpread: sled.gripSpread / 2,
    alwaysGrip: true,
    seat: sled.seat.clone(),
    legSpread: 0,
    legDangle: 0,
    glass: new Object3D(),
    pizza: { position: new Vector3(), tilt: 0 },
    eggs: new Vector3(),
    exhaust: new Vector3(0, 0.25, -design.length / 2),
    // The Sánkostroj's rocket brings its own flame and smoke; the race's trail only adds a sparkle.
    nitro: 'sparkles',
    dogSeat: null,
    carrier: null,
    lean: 0.09,
    headlight: new Vector3(0, 0.45, design.length / 2),
    // A soft hiss of the runners on the snow.
    sound: 'broom',
    animate(time, speed) {
      sled.animate(time, speed, state.special);
      return 0;
    },
  };
}

type Leg = { upper: Object3D; lower: Object3D; foot: Object3D; side: number };

/**
 * A race character sitting on a sled: hips on the seat, legs stretched forward onto the sled (or kicking
 * off the snow and digging the heels in to brake), hands on the steering wheel, bar or horns, and the body
 * leaning into the turns. The Lopár's pirouette turns the sled and the rider together.
 */
export class SledRiderRig extends RiderRig {
  private readonly state: { special: number };
  private readonly hands: { left: Object3D; right: Object3D };
  private readonly legs: Leg[];
  private readonly hips: Object3D;
  private readonly spine: Object3D;
  private kick = 0;
  private brake = 0;
  private stride = 0;
  private lean = 0;
  /** 0–1: stretched out as „Superman“ in a jump. */
  private superman = 0;
  private clock = 0;

  constructor(
    readonly design: SledDesign,
    readonly sled: SledRig,
    driver: Driver,
    color: number,
    markerLayer: number,
  ) {
    const state = { special: 0 };
    super(sledVehicle(sled, design, state), driver, color, markerLayer);
    this.state = state;
    sled.root.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.receiveShadow = true;
      // The tub and the trolley come without shadows of their own.
      if (design.id === 'vana' || design.id === 'vozik') {
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        node.castShadow = !materials.some((material) => material.transparent);
      }
    });
    this.hands = { left: this.handHold(1), right: this.handHold(-1) };
    const bone = (name: string) => {
      const found = driver.getObjectByName(name);
      if (!found) throw new Error(`The driver model is missing the "${name}" bone.`);
      return found;
    };
    this.hips = bone('Hips');
    this.spine = bone('Spine');
    this.legs = (['Right', 'Left'] as const).map((side) => ({
      upper: bone(`${side}UpperLeg`),
      lower: bone(`${side}LowerLeg`),
      foot: bone(`${side}Foot`),
      side: side === 'Left' ? 1 : -1,
    }));
    this.ridePose(0);
  }

  /** A point the hand on `side` (+1 left, −1 right) holds, carried by the nearest steering part. */
  private handHold(side: number) {
    const sled = this.sled;
    sled.root.updateMatrixWorld(true);
    const point = sled.grip.clone().add(new Vector3((side * sled.gripSpread) / 2, 0, 0));
    const world = sled.root.localToWorld(point.clone());
    let carrier: Object3D = sled.root;
    let best = Infinity;
    for (const { node } of sled.steering) {
      const distance = node.getWorldPosition(new Vector3()).distanceTo(world);
      if (distance < best) {
        best = distance;
        carrier = node;
      }
    }
    const hold = new Object3D();
    carrier.add(hold);
    carrier.updateMatrixWorld(true);
    hold.position.copy(carrier.worldToLocal(world));
    return hold;
  }

  override update(dt: number, kart: KartPhysics, clock: number) {
    const sled = kart instanceof SledPhysics ? kart : null;
    this.state.special = sled?.special ?? 0;
    this.kick = MathUtils.damp(this.kick, sled ? sled.pushing : 0, 10, dt);
    this.brake = MathUtils.damp(this.brake, sled?.braking ? 1 : 0, 8, dt);
    this.stride += dt * (6 + Math.min(kart.speed, 6) * 0.9) * (this.kick > 0.05 ? 1 : 0);
    this.lean = MathUtils.damp(this.lean, kart.steer, 6, dt);
    this.superman = MathUtils.smoothstep(sled?.superman ?? 0, 0, 1);
    this.clock = clock;
    super.update(dt, kart, clock);
    // The pirouette spins the sled and the rider; the camera stays on the road.
    // … and a slide (./sled-drift.ts) swings them sideways.
    this.body.rotation.y = (sled?.spinAngle ?? 0) + (sled?.drift.yaw ?? 0) + (sled?.trickSpin ?? 0);
    // A somersault over the hill's hump turns the sled and the rider about a point half a metre up.
    const flip = sled?.flip ?? 0;
    if (flip !== 0) this.body.rotation.x = -kart.slope + flip;
    this.body.position.z = flip !== 0 ? -0.5 * Math.sin(flip) : 0;
    if (flip !== 0) this.body.position.y += 0.5 * (1 - Math.cos(flip));
  }

  /** Seated on the sled instead of astride a vehicle. */
  override ridePose(dt: number) {
    const driver = this.driver;
    // Called once by the base class before this class has its bones.
    if (!this.legs) return;
    if (driver.parent !== this.body) this.body.add(driver);
    driver.rotation.set(0, 0, 0);
    driver.position.set(0, 0, 0);
    driver.pose(dt, null, null, false);

    // Hips onto the seat.
    this.body.updateMatrixWorld(true);
    const hips = this.body.worldToLocal(this.hips.getWorldPosition(new Vector3()));
    driver.position.copy(this.sled.seat).sub(hips).add(new Vector3(0, 0.06, 0));
    driver.updateMatrixWorld(true);
    // „Superman“ in a jump (./hill-tricks.ts): up off the seat and stretched out flat behind, holding on.
    const stretch = this.superman;
    if (stretch > 0) {
      driver.rotation.x = stretch * 1.35;
      driver.position.set(0, 0, 0);
      this.body.updateMatrixWorld(true);
      const lifted = this.body.worldToLocal(this.hips.getWorldPosition(new Vector3()));
      driver.position.copy(this.sled.seat).sub(lifted).add(new Vector3(0, 0.06 + 0.42 * stretch, -0.4 * stretch));
      driver.updateMatrixWorld(true);
    }

    // Lean into the turn and back a little against the speed.
    const forward = new Vector3(0, 0, 1).transformDirection(this.body.matrixWorld);
    const sideways = new Vector3(1, 0, 0).transformDirection(this.body.matrixWorld);
    turnBone(this.spine, forward, this.lean * 0.28 * (1 - stretch));
    turnBone(this.spine, sideways, (-0.12 + this.kick * 0.22) * (1 - stretch));
    driver.updateMatrixWorld(true);

    for (const leg of this.legs) this.placeLeg(leg);

    // Hands on the wheel, the bar or the horns.
    for (const side of ['left', 'right'] as const) {
      const hold = this.hands[side].getWorldPosition(new Vector3());
      driver.reach(side, driver.worldToLocal(hold), new Vector3(0, -0.3, 1).normalize());
    }
  }

  /** One leg: stretched forward on the sled, or kicking off / braking in the snow beside it (two-bone IK). */
  private placeLeg(leg: Leg) {
    const { seat } = this.sled;
    const body = this.body;
    const hip = leg.upper.getWorldPosition(new Vector3());
    const knee = leg.lower.getWorldPosition(new Vector3());
    const ankle = leg.foot.getWorldPosition(new Vector3());
    const thigh = hip.distanceTo(knee),
      shin = knee.distanceTo(ankle);
    const reach = thigh + shin;
    const front = this.design.length / 2 - 0.12;
    const x = leg.side * 0.13;
    // Resting on the sled: feet forward, as far as the legs or the sled allow.
    const rest = new Vector3(x, seat.y + 0.02, Math.min(front, seat.z + reach * 0.86));
    // Kicking off: the foot steps down beside the sled and sweeps back, the two legs taking turns.
    const phase = this.stride + (leg.side > 0 ? 0 : Math.PI);
    const outside = leg.side * (this.design.width / 2 + 0.1);
    const kickFoot = new Vector3(outside, Math.max(0, Math.sin(phase)) * 0.14 + 0.03, seat.z + 0.22 + Math.cos(phase) * 0.32);
    // Braking: heels dug into the snow in front, beside the runners.
    const brakeFoot = new Vector3(outside * 0.9, 0.02, Math.min(front + 0.15, seat.z + reach * 0.8));
    const target = rest.lerp(kickFoot, this.kick).lerp(brakeFoot, this.brake * (1 - this.kick));
    const foot = body.localToWorld(target);
    if (this.superman > 0) {
      // Superman: the legs fly out straight behind, kicking a little.
      const down = new Vector3(0, -1, 0).transformDirection(this.driver.matrixWorld);
      const out = new Vector3(leg.side * 0.12, 0, 0).transformDirection(this.driver.matrixWorld);
      const flutter = Math.sin(this.clock * 14 + leg.side * 1.5) * 0.08;
      const behind = hip.clone().addScaledVector(down, reach * 0.97).addScaledVector(out, 1).add(new Vector3(0, flutter, 0));
      foot.lerp(behind, this.superman);
    }
    // Keep the foot within reach of the hip.
    const span = foot.clone().sub(hip);
    const distance = Math.min(span.length(), reach * 0.995);
    span.setLength(distance);
    foot.copy(hip).add(span);
    // The knee bends up (and a little outwards) in the plane of the leg.
    const along = (thigh * thigh - shin * shin + distance * distance) / (2 * distance);
    const rise = Math.sqrt(Math.max(0, thigh * thigh - along * along));
    const direction = span.clone().normalize();
    const bendUp = new Vector3(0, 1, 0).transformDirection(body.matrixWorld).add(
      new Vector3(leg.side * 0.25, 0, 0).transformDirection(body.matrixWorld),
    );
    bendUp.sub(direction.clone().multiplyScalar(bendUp.dot(direction))).normalize();
    if (!Number.isFinite(bendUp.x) || bendUp.lengthSq() < 0.5) bendUp.copy(up);
    const kneeTarget = hip.clone().addScaledVector(direction, along).addScaledVector(bendUp, rise);
    aim(leg.upper, leg.lower, kneeTarget);
    aim(leg.lower, leg.foot, foot);
  }
}
