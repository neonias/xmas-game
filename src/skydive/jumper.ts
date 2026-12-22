import { Euler, Group, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { aimArm } from '../arm-pose';
import type { Driver } from '../driver';
import { Canopy, reservePack } from './canopy';

export type JumperPose =
  | 'sit'
  | 'stand'
  | 'freefall'
  | 'flail'
  | 'canopy'
  | 'hang'
  | 'ride'
  | 'hay'
  | 'land'
  /** Lying under a hang glider, hands on its bar (`grip`). */
  | 'prone'
  /** Standing or running with a hang glider held up on the shoulders (`grip`). */
  | 'carry'
  | 'run';

/** How high the middle of the body is over the feet: the body turns about it in free fall. */
const CENTER = 1.0;
const SHOULDERS = 1.42;

/**
 * One of the two jumpers: their model, their canopies, where they are and how they move. The game sets
 * `position`, `heading`, `pose` and the steering, and calls `update` once a frame.
 */
export class Jumper {
  /** At the middle of the body; turns with the heading. */
  readonly root = new Group();
  /** Tilts for free fall, banking and tumbling. */
  readonly body = new Group();
  readonly camera = new PerspectiveCamera(70, 1, 0.1, 9000);
  readonly main: Canopy;
  /** The spare canopy: in the other jumper's pack until it is handed over. Can be swapped before the jump. */
  reserve: Canopy;
  /** The spare canopy's pack, held in a hand while it is handed over. */
  readonly pack: Group;
  readonly position = new Vector3();
  /** Horizontal velocity. */
  readonly velocity = new Vector3();
  heading = 0;
  pose: JumperPose = 'sit';
  /** -1…1, left or right. */
  steer = 0;
  /** -1…1, back or forward. */
  push = 0;
  /** 0…1, both toggles pulled down: the flare before landing. */
  flare = 0;
  /** A visual knock: spins the body for a moment. */
  dizzy = 0;
  /** The canopy flying over this jumper now, if any. */
  canopy: Canopy | null = null;
  holdingPack = false;
  /** Where the hands hold on, in `root` space: a hang glider's bar. */
  grip: [right: Vector3, left: Vector3] | null = null;
  /** For a hand to the chest: 0 off, 1 there (Mima reaching into her clothes). */
  chestReach = 0;
  private time = Math.random() * 10;
  private bank = 0;
  private pitch = 0;
  private tilt = 0;
  private tumble = new Quaternion();
  private readonly camPos = new Vector3();
  private readonly camLook = new Vector3();
  private cameraReady = false;

  constructor(
    readonly index: 0 | 1,
    readonly model: Driver,
    readonly color: string,
  ) {
    this.root.add(this.body);
    this.body.add(model);
    model.position.y = -CENTER;
    model.setHelmet(false);
    model.setRucksack(true);
    this.main = new Canopy(color);
    this.reserve = new Canopy(index === 0 ? '#f2b33d' : '#8bd46a');
    for (const canopy of [this.main, this.reserve]) {
      canopy.position.y = SHOULDERS - CENTER;
      this.root.add(canopy);
    }
    this.pack = reservePack('#f2b33d');
    this.pack.visible = false;
    model.add(this.pack);
    model.traverse((part) => {
      part.castShadow = true;
    });
  }

  /** The point between the feet, in world space. */
  get feet() {
    return this.root.localToWorld(new Vector3(0, -CENTER, 0));
  }

  get head() {
    return this.model.skeleton.head.getWorldPosition(new Vector3());
  }

  /** How the body leans now: forward (+) or back, right (+) or left, and how far it lies flat (0–1). */
  get lean() {
    return { pitch: this.pitch, bank: this.bank, flat: this.tilt };
  }

  forward(out = new Vector3()) {
    return out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  update(dt: number) {
    this.time += dt;
    this.dizzy = Math.max(0, this.dizzy - dt);
    this.root.position.copy(this.position);
    this.root.rotation.set(0, this.heading, 0);
    const falling = this.pose === 'freefall' || this.pose === 'flail';
    // Leaning with the controls: head down going forward, back when braking, into the turn. The roll is
    // about the direction of flight (the outer Z of the 'ZXY' order), so it leans in free fall too.
    const prone = this.pose === 'prone';
    const leans = this.pose === 'freefall' || this.pose === 'canopy' || prone;
    const under = this.pose === 'canopy';
    this.tilt = MathUtils.damp(this.tilt, falling ? 1 : prone ? 0.95 : 0, prone ? 2.5 : 4, dt);
    this.pitch = MathUtils.damp(this.pitch, leans ? this.push * (under ? 0.22 : prone ? 0.26 : 0.32) - this.flare * 0.15 : 0, 4, dt);
    this.bank = MathUtils.damp(this.bank, leans ? this.steer * (under ? 0.32 : prone ? 0.38 : 0.5) : 0, 4, dt);
    this.body.rotation.set(this.tilt * (Math.PI / 2) * 0.92 + this.pitch, 0, this.bank, 'ZXY');
    if (this.pose === 'flail' || this.dizzy > 0) {
      const spin = new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, 0.2).normalize(), dt * (this.pose === 'flail' ? 3 : 9));
      this.tumble.premultiply(spin);
      this.body.quaternion.premultiply(this.tumble);
    } else this.tumble.slerp(new Quaternion(), 1 - Math.exp(-6 * dt));
    if (this.pose === 'hay') this.body.rotation.set(Math.PI, 0, 0.15, 'ZXY');
    // The canopy swings with the jumper, a little less; its lines stay on the shoulders.
    const swing = new Quaternion().setFromEuler(new Euler(this.pitch * 0.6, 0, this.bank * 0.6, 'ZXY'));
    const shoulders = new Vector3(0, SHOULDERS - CENTER, 0).applyQuaternion(this.body.quaternion);
    for (const canopy of [this.main, this.reserve]) {
      // A canopy that was cut away belongs to the scene now.
      if (canopy.parent !== this.root) continue;
      canopy.position.copy(shoulders);
      canopy.quaternion.copy(swing);
      canopy.update(dt);
    }
    this.posture(dt);
  }

  private posture(dt: number) {
    const model = this.model;
    model.standPose(dt);
    const { hips, spine, head, arms, legs } = model.skeleton;
    const t = this.time;
    model.updateMatrixWorld(true);
    const world = (x: number, y: number, z: number) => model.localToWorld(new Vector3(x, y, z));
    const [right, left] = arms;
    const hand = (arm: (typeof arms)[number], x: number, y: number, z: number, px: number, py: number, pz: number) =>
      aimArm(arm, world(x * -arm.side, y, z), world(px * -arm.side, py, pz));
    this.pack.visible = this.holdingPack;
    switch (this.pose) {
      case 'sit': {
        hips.position.y -= 0.42;
        for (const { upper, lower } of legs) {
          upper.rotateX(-1.45);
          lower.rotateX(1.45);
        }
        model.updateMatrixWorld(true);
        for (const arm of arms) hand(arm, -0.2, 0.62, 0.36, -0.5, 0.8, 0.1);
        head.rotateY(Math.sin(t * 0.7) * 0.3);
        break;
      }
      case 'stand':
      case 'land': {
        const cheer = this.pose === 'land' ? 1 : 0;
        if (cheer) for (const arm of arms) hand(arm, -0.45, 2.0 + Math.sin(t * 6) * 0.05, 0.1, -0.9, 1.6, -0.2);
        break;
      }
      case 'freefall': {
        spine.rotateX(-0.22);
        head.rotateX(-0.55);
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(0.3);
          upper.rotateZ((i ? 1 : -1) * 0.18);
          lower.rotateX(1.05 + this.push * -0.4);
        }
        model.updateMatrixWorld(true);
        for (const arm of arms) {
          const turn = -arm.side * this.steer * 0.12;
          hand(arm, -0.52, 1.62 + turn, 0.1, -0.7, 1.3, 0.4);
        }
        break;
      }
      case 'flail': {
        head.rotateX(-0.3);
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(Math.sin(t * 9 + i * 3) * 0.6);
          lower.rotateX(0.6 + Math.sin(t * 11 + i) * 0.5);
        }
        model.updateMatrixWorld(true);
        for (const [i, arm] of arms.entries()) {
          const wave = Math.sin(t * 12 + i * 2.5);
          hand(arm, -0.55, 1.5 + wave * 0.35, 0.2 + Math.cos(t * 10 + i) * 0.25, -0.8, 1.2, 0.5);
        }
        break;
      }
      case 'canopy': {
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(-0.55 + Math.sin(t * 1.3 + i) * 0.06);
          lower.rotateX(0.65 - this.flare * 0.5);
        }
        model.updateMatrixWorld(true);
        // Each hand on its toggle; steering pulls one down, the flare both.
        for (const arm of arms) {
          const pull = Math.max(this.flare, Math.max(0, this.steer * -arm.side));
          hand(arm, -0.3, 2.05 - pull * 0.75, 0.08 + pull * 0.12, -1.0, 1.6, -0.3);
        }
        break;
      }
      case 'hang': {
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(Math.sin(t * 2.1 + i * 1.5) * 0.25);
          lower.rotateX(0.3 + Math.sin(t * 2.7 + i) * 0.2);
        }
        model.updateMatrixWorld(true);
        for (const arm of arms) hand(arm, -0.14, 2.2, 0.05, -0.6, 1.8, -0.2);
        break;
      }
      case 'ride': {
        hips.position.y -= 0.35;
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(-1.2);
          upper.rotateZ((i ? 1 : -1) * 0.35);
          lower.rotateX(1.3 + Math.sin(t * 3 + i) * 0.15);
        }
        model.updateMatrixWorld(true);
        for (const arm of arms) hand(arm, -0.2, 1.05, 0.42, -0.6, 0.9, 0.2);
        break;
      }
      case 'hay': {
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(Math.sin(t * 5 + i * 3) * 0.35);
          lower.rotateX(0.4 + Math.sin(t * 6 + i) * 0.4);
        }
        break;
      }
      case 'prone': {
        spine.rotateX(-0.12);
        head.rotateX(-0.7);
        for (const [i, { upper, lower }] of legs.entries()) {
          upper.rotateX(0.08 + Math.sin(t * 1.7 + i) * 0.04);
          upper.rotateZ((i ? 1 : -1) * 0.06);
          lower.rotateX(0.2 + Math.sin(t * 2.1 + i) * 0.06);
        }
        this.holdGrip(1.0, -0.2);
        break;
      }
      case 'carry':
      case 'run': {
        if (this.pose === 'run') {
          for (const [i, { upper, lower }] of legs.entries()) {
            const swing = Math.sin(t * 13 + i * Math.PI);
            upper.rotateX(-swing * 0.75);
            lower.rotateX(0.35 + Math.max(0, swing) * 0.9);
          }
          spine.rotateX(0.15);
        }
        this.holdGrip(-0.2, 0.25);
        break;
      }
    }
    // Mima reaching into her clothes for the spare "canopy".
    if (this.chestReach > 0.01) {
      model.updateMatrixWorld(true);
      const chest = world(-0.05 * -right.side, 1.25, 0.12);
      const now = right.hand.getWorldPosition(new Vector3());
      aimArm(right, now.lerp(chest, this.chestReach), world(-0.5 * -right.side, 1.0, 0.3));
    }
    // The pack for the handover sits in the right hand.
    if (this.holdingPack) {
      model.updateMatrixWorld(true);
      const at = model.worldToLocal(right.hand.getWorldPosition(new Vector3()));
      this.pack.position.copy(at);
    }
    void left;
  }

  /** Both hands on the grip points; the elbows go out to the side, `up` above and `out` ahead of the hands. */
  private holdGrip(up: number, out: number) {
    if (!this.grip) return;
    const model = this.model;
    model.updateMatrixWorld(true);
    this.root.updateMatrixWorld(true);
    for (const [k, arm] of [this.model.skeleton.arms[0], this.model.skeleton.arms[1]].entries()) {
      const at = this.root.localToWorld(this.grip[k].clone());
      const local = this.grip[k];
      const pole = this.root.localToWorld(new Vector3(local.x * 2.4, local.y + up, local.z + out));
      aimArm(arm, at, pole);
    }
  }

  /**
   * A chase camera: above and behind in free fall, behind and a little below the canopy under it.
   * `blend` moves it towards a given shot (the plane's door, the landing) instead.
   */
  updateCamera(dt: number, snap = false) {
    const forward = this.forward();
    const falling = this.pose === 'freefall' || this.pose === 'flail';
    const want = new Vector3();
    const look = new Vector3();
    if (falling) {
      want.copy(this.position).addScaledVector(forward, -6.5).add(new Vector3(0, 4.2, 0));
      look.copy(this.position).addScaledVector(forward, 6).add(new Vector3(0, -4, 0));
    } else if (this.pose === 'hay') {
      want.copy(this.position).add(new Vector3(7, 4, 9));
      look.copy(this.position);
    } else {
      const near = MathUtils.clamp(this.position.y / 30, 0, 1);
      want.copy(this.position).addScaledVector(forward, -10.5).add(new Vector3(0, 1.6 + near * 1.5, 0));
      look.copy(this.position).addScaledVector(forward, 10).add(new Vector3(0, 2.6 - near * 5.5, 0));
    }
    // Never under the ground.
    want.y = Math.max(want.y, 0.8);
    if (snap || !this.cameraReady) {
      this.camPos.copy(want);
      this.camLook.copy(look);
      this.cameraReady = true;
    } else {
      const k = 1 - Math.exp(-4 * dt);
      this.camPos.lerp(want, k);
      this.camLook.lerp(look, 1 - Math.exp(-6 * dt));
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }
}
