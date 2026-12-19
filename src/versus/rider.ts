import { Box3, ConeGeometry, Group, MathUtils, Mesh, MeshBasicMaterial, Quaternion, SpotLight, Vector3 } from 'three';
import { makeExhaustFlame } from '../art';
import type { Driver } from '../driver';
import { NitroTrail, type VehicleRig } from '../vehicles';
import type { KartPhysics } from './kart';

const yAxis = new Vector3(0, 1, 0);

/**
 * One racer's vehicle and driver on the road. It places them from the kart's state like the story's
 * `World.render` does for the single rider. Abilities can take over the driver's pose with `customPose`.
 */
export class RiderRig {
  /** Sits on the road and turns with it. */
  readonly group = new Group();
  /** Leans and tilts; the vehicle and the driver ride on it. */
  readonly body = new Group();
  /** World-space nitro particles; add it to the scene. */
  readonly trail = new NitroTrail();
  readonly flame = makeExhaustFlame();
  /** Floating arrow in the player's colour, seen only by the other player. */
  readonly marker: Mesh;
  readonly headlight = new SpotLight(0xfff0d2, 30, 46, 0.52, 0.65, 1);
  /** Replaces the riding pose while an ability plays; it gets the frame time. */
  customPose: ((dt: number) => void) | null = null;
  /** Adjusts the riding pose, e.g. an arm throwing; runs after the usual pose. */
  afterPose: ((dt: number) => void) | null = null;
  /** Visual shake, e.g. a weapon hit; decays by itself. */
  shake = 0;
  private readonly heading = new Quaternion();
  private ready = false;
  private steerNow = 0;
  private extent?: Box3;
  private current: Driver;
  private ride: VehicleRig;

  constructor(
    vehicle: VehicleRig,
    driver: Driver,
    color: number,
    markerLayer: number,
  ) {
    this.current = driver;
    this.ride = vehicle;
    this.group.add(this.body);
    this.body.add(vehicle.root, driver, this.flame, this.headlight, this.headlight.target);
    this.placeFittings(vehicle);
    this.flame.visible = false;
    this.headlight.visible = false;
    driver.position.copy(vehicle.seat);
    this.marker = new Mesh(
      new ConeGeometry(0.22, 0.42, 4),
      new MeshBasicMaterial({ color, toneMapped: false, transparent: true, opacity: 0.92 }),
    );
    this.marker.rotation.x = Math.PI;
    this.marker.position.y = 2.55;
    this.marker.layers.set(markerLayer);
    this.group.add(this.marker);
  }

  update(dt: number, kart: KartPhysics, clock: number) {
    const vehicle = this.vehicle;
    const point = kart.route.coord(kart.at, kart.lane, kart.height + 0.041);
    const yaw = point.yaw + (kart.sign < 0 ? Math.PI : 0);
    this.group.position.copy(point.position);
    const fishtail = kart.slide * 0.09 + (kart.onIce || kart.slipping > 0 ? Math.sin(clock * 17) * 0.025 : 0);
    const aim = new Quaternion().setFromAxisAngle(yAxis, yaw - kart.steer * 0.105 + fishtail);
    if (!this.ready) this.heading.copy(aim);
    this.heading.slerp(aim, 1 - Math.exp(-7 * dt));
    this.group.quaternion.copy(this.heading);
    this.ready = true;

    this.shake = Math.max(0, this.shake - dt);
    const wobble = Math.max(kart.recovery, this.shake);
    this.body.rotation.z =
      MathUtils.damp(this.body.rotation.z, kart.steer * vehicle.lean, 8, dt) + Math.sin(clock * 31) * wobble * 0.05;
    this.body.rotation.x = MathUtils.damp(this.body.rotation.x, -kart.slope, 10, dt);
    this.body.position.y = wobble * Math.sin(clock * 45) * 0.045 + vehicle.animate(clock, kart.speed, kart.steer);
    for (const wheel of vehicle.wheels) wheel.rotation.x += (kart.speed * dt) / vehicle.wheelRadius;
    for (const { node, factor } of vehicle.steering) node.rotation.y = kart.steer * factor;

    this.steerNow = kart.steer;
    if (this.customPose) this.customPose(dt);
    else {
      this.ridePose(dt);
      this.afterPose?.(dt);
    }

    this.flame.visible = kart.boosting && vehicle.nitro === 'flame';
    if (this.flame.visible) {
      this.flame.scale.set(
        0.91 + Math.sin(clock * 54) * 0.17,
        0.94 + Math.sin(clock * 46) * 0.14,
        0.9 + Math.sin(clock * 42) * 0.26,
      );
    }
    this.marker.position.y = 2.55 + Math.sin(clock * 3) * 0.08;
    this.marker.rotation.y = clock * 2;
    vehicle.root.updateMatrixWorld(true);
    const nozzle = vehicle.root.localToWorld(vehicle.exhaust.clone());
    const back = new Vector3(0, 0, -1).applyQuaternion(this.group.quaternion);
    const carry = back.clone().multiplyScalar(-kart.speed);
    this.trail.update(dt, kart.boosting ? vehicle.nitro : null, nozzle, back, carry);
  }

  /** The vehicle under the rider now; `setVehicle` can swap it (Zdenka's forklift). */
  get vehicle() {
    return this.ride;
  }

  /**
   * Puts the rider on another vehicle at once, e.g. a different skin for an ability, and returns the
   * one it replaces. The driver moves to the new seat; wheels, steering, lean, the exhaust flame, the
   * nitro trail and the headlight follow the new vehicle. Prepare the new rig like the race's own
   * (shadows, hidden carrier, the theme's look) before swapping it in.
   */
  setVehicle(vehicle: VehicleRig) {
    const previous = this.ride;
    if (vehicle === previous) return previous;
    previous.root.removeFromParent();
    this.body.add(vehicle.root);
    vehicle.root.visible = previous.root.visible;
    this.ride = vehicle;
    this.placeFittings(vehicle);
    // The wheels and the steering carry on from where the old ones were.
    const turn = previous.wheels[0]?.rotation.x ?? 0;
    for (const wheel of vehicle.wheels) wheel.rotation.x = turn;
    for (const { node } of previous.steering) node.rotation.y = 0;
    this.extent = undefined;
    // Seat the rider at once, so they never float a frame above the old seat.
    if (!this.customPose && this.driver.parent === this.body) {
      this.ridePose(0);
      this.afterPose?.(0);
    }
    return previous;
  }

  /** The flame and the headlight sit where this vehicle has its exhaust and its lamp. */
  private placeFittings(vehicle: VehicleRig) {
    this.flame.position.copy(vehicle.exhaust);
    this.headlight.position.copy(vehicle.headlight);
    this.headlight.target.position.set(vehicle.headlight.x, 0.1, vehicle.headlight.z + 12);
  }

  /** The rider on the seat now; `setDriver` can swap it (Mato turning into Elza). */
  get driver() {
    return this.current;
  }

  /**
   * Puts another driver model on the seat at once, e.g. a costume for an ability, and returns the one it
   * replaces. The new model takes over the riding pose, `customPose` and `afterPose` (they read `driver`).
   */
  setDriver(driver: Driver) {
    const previous = this.current;
    if (driver === previous) return previous;
    const parent = previous.parent ?? this.body;
    previous.removeFromParent();
    parent.add(driver);
    driver.position.copy(previous.position);
    driver.quaternion.copy(previous.quaternion);
    driver.scale.copy(previous.scale);
    // Driver models cast and receive shadows from their constructor.
    driver.visible = previous.visible;
    this.current = driver;
    // Pose it now, so it never shows a frame in its bind pose.
    if (!this.customPose && parent === this.body) {
      this.ridePose(0);
      this.afterPose?.(0);
    }
    return previous;
  }

  /** The usual riding pose: seated, hands on the handlebar while steering. */
  ridePose(dt: number) {
    const vehicle = this.vehicle;
    if (this.driver.parent !== this.body) this.body.add(this.driver);
    this.driver.position.copy(vehicle.seat);
    this.driver.rotation.set(0, 0, 0);
    this.driver.pose(dt, null, null, false);
    this.driver.straddle(vehicle.legSpread, vehicle.legDangle);
    if (vehicle.alwaysGrip || Math.abs(this.steerNow) > 0.02) {
      this.driver.updateMatrixWorld(true);
      this.driver.followHandlebar(vehicle.handlebar, vehicle.gripSpread);
    }
  }

  /** The vehicle's extent in the body's space, for abilities that walk around it. */
  get bounds() {
    if (!this.extent) {
      this.body.updateMatrixWorld(true);
      const inverse = this.body.matrixWorld.clone().invert();
      this.extent = new Box3().setFromObject(this.vehicle.root).applyMatrix4(inverse);
    }
    return this.extent;
  }

  /** Converts a point from the driver's space to the rig group's space. */
  driverToGroup(point: Vector3) {
    this.group.updateMatrixWorld(true);
    return this.group.worldToLocal(this.driver.localToWorld(point.clone()));
  }
}
