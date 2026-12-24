import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { DriverId } from '../driver-options';
import type { SledDesign } from '../sledding/sleds';
import { vehicles, type VehicleId } from '../vehicle-specs';
import type { DeviceId } from './devices';
import type { RaceWorld } from './entities';
import type { KartPhysics } from './kart';
import type { Loadout } from './loadout';
import { versusDrivers } from './profiles';
import type { RiderRig } from './rider';

const THROW_TIME = 0.5;

/** One player in the race: their device, kart, rig, weapons and camera. */
export class Racer {
  readonly camera = new PerspectiveCamera(70, 1, 0.045, 790);
  /** Set by the race once it starts. */
  world!: RaceWorld;
  finishTime: number | null = null;
  place = 1;
  hitsGiven = 0;
  hitsTaken = 0;
  crashes = 0;
  slicked = 0;
  /** Eggs picked up; each takes a second off the finishing time. */
  eggs = 0;
  /** Jump the camera to its place next frame instead of gliding, e.g. after a teleport. */
  snapCamera = false;
  /** Where the chase camera sits and looks, in the rig's frame; the sled run moves them with speed (src/sledding/feel.ts). */
  readonly chase = new Vector3(0, 2.2, -5.3);
  readonly aim = new Vector3(0, 1.05, 4.6);
  /** Degrees added to the view's field of view, and a camera shake as pitch / yaw / roll in radians (both 0 outside the sled run). */
  fovExtra = 0;
  readonly kick = new Vector3();
  private throwTime = THROW_TIME;
  private readonly look = new Vector3();
  private cameraReady = false;

  constructor(
    readonly index: 0 | 1,
    readonly device: DeviceId,
    readonly driverId: DriverId,
    readonly vehicleId: VehicleId,
    readonly kart: KartPhysics,
    readonly rig: RiderRig,
    readonly loadout: Loadout,
  ) {
    rig.afterPose = (dt) => this.poseThrow(dt);
  }

  /** Set for a race against the computer: 'Ty' for the player, the driver's name for the computer. */
  label?: string;
  /** The sled the racer rides on a sled track (Sánkovačka z kopca). */
  sled?: SledDesign;

  /** The name of what the racer rides: the sled or the vehicle. */
  get vehicleName() {
    return this.sled?.name ?? vehicles[this.vehicleId].name;
  }

  get name() {
    return this.label ?? `Hráč ${this.index + 1}`;
  }

  get isBot() {
    return this.device === 'bot';
  }

  get profile() {
    return versusDrivers[this.driverId];
  }

  get halfWidth() {
    return this.kart.vehicle.halfWidth;
  }

  /** A weapon hit this racer; returns false if it bounced off. */
  hit(seconds: number, by?: { hitsGiven: number }) {
    if (!this.kart.applyHit(seconds)) return false;
    this.hitsTaken++;
    if (by) by.hitsGiven++;
    this.rig.shake = 0.7;
    this.world?.screen(this, 'hit', 0.35);
    return true;
  }

  /** Swings the right arm forward, as when throwing a snowball. */
  throwAnimation() {
    this.throwTime = 0;
  }

  private poseThrow(dt: number) {
    if (this.throwTime >= THROW_TIME) return;
    this.throwTime += dt;
    const t = this.throwTime / THROW_TIME;
    const windUp = new Vector3(-0.3, 1.5, -0.25);
    const release = new Vector3(-0.18, 1.35, 0.55);
    const swing = MathUtils.smoothstep(t, 0.25, 0.6);
    const back = 1 - MathUtils.smoothstep(t, 0.7, 1);
    const target = windUp.lerp(release, swing);
    const rest = new Vector3(-0.22, 1.0, 0.25);
    this.rig.driver.updateMatrixWorld(true);
    this.rig.driver.reach('right', rest.lerp(target, back), new Vector3(0, 0, 1));
  }

  /** The chase camera behind the racer. */
  updateCamera(dt: number, snap = false) {
    const group = this.rig.group;
    group.updateMatrixWorld(true);
    const desired = group.localToWorld(this.chase.clone());
    const look = group.localToWorld(this.aim.clone());
    if (!this.cameraReady || snap) {
      this.camera.position.copy(desired);
      this.look.copy(look);
      this.cameraReady = true;
    } else {
      this.camera.position.lerp(desired, 1 - Math.exp(-dt * 7));
      this.look.lerp(look, 1 - Math.exp(-dt * 10));
    }
    const shake = this.rig.shake;
    const jitter = shake > 0 ? new Vector3(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(shake * 0.25) : null;
    if (jitter) this.camera.position.add(jitter);
    this.camera.lookAt(this.look);
    if (jitter) this.camera.position.sub(jitter);
    if (this.kick.x || this.kick.y || this.kick.z) {
      this.camera.rotateX(this.kick.x);
      this.camera.rotateY(this.kick.y);
      this.camera.rotateZ(this.kick.z);
    }
  }
}
