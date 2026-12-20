import {
  CatmullRomCurve3, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, OrthographicCamera, RingGeometry, Vector3,
} from 'three';
import { box, oval, rod, sidecar } from './art';
import type { Driver } from './driver';
import { DOG, MOAT_FIGHT_SETBACK, MOAT_INTRO, MoatEncounter } from './moat';
import { UltShow } from './moat-ult-art';
import type { Ride } from './ride';
import { santaHat } from './winter-art';

class Crocodile extends Group {
  readonly head = new Group();
  private readonly jaw = new Group();
  private readonly tail = new Group();
  private readonly legs: Group[] = [];
  readonly hat = santaHat();

  constructor() {
    super();
    const scales = 0x426442;
    const dark = 0x2d4d38;
    const pale = 0x9a9b5b;
    oval(this, pale, 0, 0.25, 0.02, 0.33, 0.19, 0.67);
    oval(this, scales, 0, 0.42, 0.03, 0.35, 0.23, 0.74);
    for (const x of [-0.16, 0, 0.16]) {
      for (let i = 0; i < 7; i++) {
        const scute = box(this, i % 2 ? dark : 0x56794a, x, 0.625 - Math.abs(x) * 0.22, -0.5 + i * 0.16, 0.105, 0.08, 0.13);
        scute.rotation.y = Math.PI / 4;
      }
    }
    this.head.position.set(0, 0.415, 0.46);
    this.add(this.head);
    oval(this.head, scales, 0, 0.015, 0.19, 0.255, 0.16, 0.32);
    oval(this.head, scales, 0, -0.04, 0.47, 0.215, 0.10, 0.34);
    oval(this.head, dark, 0, -0.015, 0.71, 0.164, 0.077, 0.105);
    this.hat.position.set(0, 0.165, 0.12);
    this.hat.rotation.set(-0.12, 0, 0.16);
    this.hat.visible = false;
    this.head.add(this.hat);
    this.jaw.position.set(0, -0.105, 0.08);
    this.head.add(this.jaw);
    oval(this.jaw, pale, 0, -0.016, 0.365, 0.217, 0.068, 0.382);
    oval(this.jaw, 0x654954, 0, 0.027, 0.36, 0.16, 0.028, 0.29);
    for (const side of [-1, 1]) {
      oval(this.head, scales, side * 0.175, 0.134, 0.23, 0.103, 0.077, 0.103);
      oval(this.head, 0xeec256, side * 0.243, 0.147, 0.26, 0.041, 0.042, 0.049);
      oval(this.head, 0x19261a, side * 0.274, 0.149, 0.269, 0.012, 0.036, 0.014);
      oval(this.head, 0x233d30, side * 0.108, 0.04, 0.749, 0.035, 0.012, 0.026);
      for (let i = 0; i < 6; i++) {
        const x = side * (0.18 - i * 0.011);
        const z = 0.3 + i * 0.074;
        rod(this.head, 0xf1edd4, [x, -0.087, z], [x, -0.167 + i * 0.004, z + 0.006], 0.022, true);
        rod(this.jaw, 0xdcd9b4, [x * 0.91, 0.027, z - 0.051], [x * 0.91, 0.071, z - 0.045], 0.016, true);
      }
      for (const z of [-0.44, 0.38]) {
        const leg = new Group();
        leg.position.set(side * 0.23, 0.31, z);
        rod(leg, scales, [0, 0, 0], [side * 0.29, -0.17, -0.03], 0.081);
        oval(leg, dark, side * 0.31, -0.205, 0.045, 0.12, 0.05, 0.16);
        for (let toe = -1; toe <= 1; toe++)
          rod(leg, 0x908b65, [side * 0.31 + toe * 0.065, -0.192, 0.13],
            [side * 0.32 + toe * 0.076, -0.215, 0.213], 0.018, true);
        this.legs.push(leg);
        this.add(leg);
      }
    }
    this.tail.position.set(0, 0.32, -0.43);
    this.add(this.tail);
    rod(this.tail, scales, [0, 0, 0], [0.07, -0.12, -0.65], 0.215, true);
    rod(this.tail, dark, [0.07, -0.12, -0.57], [0.27, -0.17, -1.18], 0.112, true);
    rod(this.tail, scales, [0.26, -0.17, -1.14], [0.39, -0.19, -1.55], 0.062, true);
    this.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = true;
    });
  }

  pose(encounter: MoatEncounter, gait: number) {
    const { strike, windup, time } = encounter;
    const slide = encounter.attack.kind === 'slide';
    const snap = encounter.attack.kind === 'bite';
    const brace = Math.sin(Math.PI * windup);
    const lunge = Math.sin(Math.PI * strike);
    const skid = slide ? MathUtils.smoothstep(strike, 0.34, 0.61)
      * (1 - MathUtils.smoothstep(encounter.recovery, 0, 0.24)) : 0;
    const flinch = encounter.crocodileHit / 0.33;
    const growl = encounter.growl;
    this.head.rotation.x = -brace * 0.21 + lunge * (slide ? 0.22 : -0.12) - flinch * 0.26 - growl * 0.3;
    this.jaw.rotation.x = 0.16 + 0.6 * brace + (snap ? 0.85 : 0.39) * lunge
      * (1 - MathUtils.smoothstep(strike, 0.5, 0.72)) + growl * (0.75 + Math.sin(time * 40) * 0.08);
    this.rotation.x = encounter.dog ? 0 : -0.17 * lunge + skid * 0.22;
    this.position.y -= skid * 0.1;
    this.tail.rotation.y = Math.sin(time * (encounter.dog ? 12 : 7)) * 0.23;
    for (const [i, leg] of this.legs.entries()) {
      leg.rotation.x = Math.sin(time * 23 + i * Math.PI * 0.65)
        * (encounter.dog ? 0.47 : (slide ? 0.69 * (1 - skid) : 0.23) * lunge + gait * 0.55) - skid * 0.62;
    }
  }
}

export class MoatStage extends Group {
  readonly camera = new OrthographicCamera(-4, 4, 3, -3, 0.1, 180);
  private readonly crocodile = new Crocodile();
  private readonly ult = new UltShow();
  /** The cartoon theme, for Elza's model. */
  cartoon = false;
  private readonly hatHome = { position: new Vector3(), rotation: new Vector3() };
  private readonly hatFlight = { from: new Vector3(), velocity: new Vector3(), at: 0, flying: false };
  private readonly bridge = new Group();
  /** The dog darts about in front of the crocodile's head, barking. */
  private readonly dogChase = new CatmullRomCurve3([
    new Vector3(-1.95, 0.02, 0.7),
    new Vector3(-1.6, 0.02, 0.95),
    new Vector3(-1.78, 0.02, 0.6),
    new Vector3(-1.55, 0.02, 0.85),
  ]);
  /** After the growl it runs back to the scooter. */
  private readonly dogReturn = new CatmullRomCurve3([
    new Vector3(-1.85, 0.02, 0.85),
    new Vector3(-2.25, 0.02, 0.95),
    new Vector3(-2.46, 0.02, 0.01),
  ]);
  private readonly ripples: Mesh<RingGeometry, MeshBasicMaterial>[] = [];
  private readonly spray = new Group();
  private impactTime = -2;
  /** Where the current vehicle seats the driver. */
  readonly seat = new Vector3();
  private impactX = 0;

  constructor(private readonly rig: Group, private readonly carrier: ReturnType<typeof sidecar>) {
    super();
    this.add(this.crocodile, this.bridge, this.spray, this.ult);
    const { hat } = this.crocodile;
    this.hatHome.position.copy(hat.position);
    this.hatHome.rotation.set(hat.rotation.x, hat.rotation.y, hat.rotation.z);
    for (let i = 0; i < 21; i++) {
      box(this.bridge, i % 3 === 0 ? 0x997355 : 0x856448, (i - 10) / 21, 0.63, 0, 0.045, 0.09, 0.87);
    }
    for (const z of [-0.32, 0.32]) {
      box(this.bridge, 0x614d3c, 0, 0.51, z, 1, 0.19, 0.13);
      for (const x of [-0.43, 0.43]) box(this.bridge, 0x6a513e, x, 0.13, z, 0.022, 0.81, 0.13);
    }
    for (let i = 0; i < 3; i++) {
      const ring = new Mesh(
        new RingGeometry(0.94, 1, 48),
        new MeshBasicMaterial({ color: 0xbbdfd6, side: DoubleSide, transparent: true, depthWrite: false }),
      );
      ring.rotation.x = -Math.PI / 2;
      this.ripples.push(ring);
      this.add(ring);
    }
    for (let i = 0; i < 17; i++)
      oval(this.spray, 0xc3e6e1, 0, 0, 0, 0.033, 0.075, 0.035);
    this.visible = false;
  }

  setFestive(festive: boolean) {
    this.crocodile.hat.visible = festive;
  }

  splash(encounter: MoatEncounter) {
    this.impactTime = encounter.time;
    this.impactX = Math.max(0.58, encounter.crocodileX);
  }

  finish() {
    if (!this.visible) return;
    this.visible = false;
    const { group, dog, dogPose } = this.carrier;
    group.add(dog);
    dog.position.set(0.785, 0.548, -0.21);
    dog.rotation.set(0, 0, 0);
    dog.scale.setScalar(1);
    dogPose(0, 0);
    this.impactTime = -2;
    this.ult.reset();
    this.hatOn();
  }

  /** Puts the Santa hat back on the crocodile's head. */
  private hatOn() {
    const { hat, head } = this.crocodile;
    this.hatFlight.flying = false;
    if (hat.parent === head) return;
    head.add(hat);
    hat.position.copy(this.hatHome.position);
    hat.rotation.set(this.hatHome.rotation.x, this.hatHome.rotation.y, this.hatHome.rotation.z);
  }

  /** The first hit knocks the hat off; it tumbles to the road and stays there. */
  private flyHat(encounter: MoatEncounter, ground: (x: number) => number) {
    const { hat } = this.crocodile;
    if (encounter.hatOffAt === null) {
      this.hatOn();
      return;
    }
    const flight = this.hatFlight;
    if (!flight.flying) {
      flight.flying = true;
      flight.at = encounter.hatOffAt;
      this.crocodile.updateMatrixWorld(true);
      flight.from.copy(this.worldToLocal(hat.getWorldPosition(new Vector3())));
      flight.velocity.set(1.3, 2.7, 0.35);
      this.add(hat);
    }
    const t = encounter.time - flight.at;
    const floor = ground(flight.from.x + flight.velocity.x * t) + 0.03;
    const landed = flight.from.y + flight.velocity.y * t - 4.9 * t * t <= floor && t > 0.2;
    const time = landed ? Math.min(t, (flight.velocity.y + Math.sqrt(flight.velocity.y ** 2 + 19.6 * Math.max(0, flight.from.y - floor))) / 9.8) : t;
    hat.position.set(flight.from.x + flight.velocity.x * time, Math.max(floor, flight.from.y + flight.velocity.y * time - 4.9 * time * time),
      flight.from.z + flight.velocity.z * time);
    hat.rotation.set(time * 6, 0, landed ? Math.PI / 2 : time * 9);
  }

  render(ride: Ride, encounter: MoatEncounter, dt: number, aspect: number, driver: Driver) {
    this.visible = true;
    const route = ride.data.route;
    const sidecar = encounter.dog;
    const lip = encounter.moat.at - ride.sign * encounter.moat.gap / 2;
    const arenaAt = sidecar ? lip : lip - ride.sign * MOAT_FIGHT_SETBACK;
    const lane = -ride.sign * (sidecar ? 3 : 1.15);
    const point = route.coord(arenaAt, lane);
    this.position.copy(point.position);
    this.rotation.y = point.yaw - ride.sign * Math.PI / 2;
    const bank = this.worldToLocal(route.coord(lip, -ride.sign * 3).position);
    const ground = (x: number) => route.coord(arenaAt + x * ride.sign, lane).position.y - point.position.y;
    const { time } = encounter;
    const roadEntrance = MathUtils.smoothstep(time, 1.03, MOAT_INTRO - 0.18);
    // An ultimate that knocks the crocodile out plays its own ending instead of the walk back to the water.
    const winning = encounter.outcome === 'win' && !encounter.finisher;
    const waterReturn = MathUtils.smoothstep(encounter.resultTime, 0.4, 1.99) * Number(winning);
    const hit = encounter.playerHit / 0.42;
    const fall = encounter.outcome === 'loss' ? MathUtils.smoothstep(encounter.resultTime, 0, 0.65) : 0;
    const scooterX = sidecar ? -2.87 : -5.15;
    this.rig.position.copy(this.localToWorld(new Vector3(scooterX, ground(scooterX) + 0.036, sidecar ? -0.29 : -1.03)));
    this.rig.rotation.set(0, this.rotation.y + (sidecar ? Math.PI * 0.39 : Math.PI * 0.42), 0);
    if (sidecar) {
      driver.position.copy(this.seat);
      driver.rotation.set(0, 0, 0);
      driver.pose(dt, null, null, false);
      this.animateDog(time, encounter.crocodileX);
    } else {
      if (driver.parent !== this) this.add(driver);
      const swingReach = 0.36 * (1 - Math.abs(encounter.swing * 2 - 1));
      driver.position.set(encounter.playerX + swingReach - hit * 0.29,
        ground(encounter.playerX) + Math.max(0.045, encounter.jumpHeight - fall), 0.06);
      driver.rotation.set(0, Math.PI * 0.46, hit * 0.18 + fall * Math.PI * 0.47);
      if (encounter.withDog) {
        // The dog watches from the sidecar and cheers every hit.
        const { dog, dogPose, group } = this.carrier;
        if (dog.parent !== group) group.add(dog);
        const cheer = encounter.crocodileHit / 0.33;
        dog.position.set(0.785, 0.548, -0.21);
        dog.rotation.set(0, -0.5, 0);
        dogPose(time, 0.3 + cheer * 0.5, cheer);
      }
      driver.fightPose(dt, MathUtils.smoothstep(time, 1.05, MOAT_INTRO), encounter.swing,
        encounter.jumpHeight, hit, !!fall, encounter.playerPace, encounter.playerStride);
    }
    this.bridge.position.set(bank.x + encounter.moat.gap / 2, bank.y, bank.z - 1.32);
    this.bridge.scale.x = encounter.moat.gap + 1.05;
    // With the dog it stays out on the bank; after a fight it goes back under the bridge.
    const surface = MathUtils.smoothstep(time, 0.37, 1.52) * (encounter.finisher || sidecar ? 1
      : 1 - MathUtils.smoothstep(encounter.resultTime, 0.86, 1.78));
    const atWater = sidecar ? 1 : Math.max(1 - roadEntrance, waterReturn);
    const crocX = sidecar ? encounter.crocodileX : MathUtils.lerp(encounter.crocodileX, bank.x + 2.45, atWater);
    const crocGround = sidecar ? 0 : MathUtils.lerp(ground(crocX), bank.y, atWater);
    this.crocodile.position.set(crocX + encounter.crocodileHit * 0.37,
      crocGround + encounter.crocodileHeight - 0.12 * atWater * MathUtils.smoothstep(crocX - bank.x, -0.3, 0.55),
      MathUtils.lerp(-1.3, 0.16, surface) + bank.z * atWater);
    this.crocodile.rotation.y = -Math.PI / 2 - Math.PI * MathUtils.smoothstep(encounter.resultTime, 0.25, 0.89)
      * Number(winning);
    this.crocodile.scale.setScalar(1);
    this.crocodile.rotation.z = 0;
    this.crocodile.visible = true;
    this.crocodile.pose(encounter, Math.sin(Math.PI * roadEntrance) + Math.sin(Math.PI * waterReturn)
      + encounter.crocodilePace * 0.8);

    const waterHeight = route.coord(encounter.moat.at).position.y - point.position.y - 0.16;
    if (sidecar) {
      this.ult.reset();
    } else {
      this.ult.update({ encounter, dt, driver, crocodile: this.crocodile, ground, bank, waterY: waterHeight, cartoon: this.cartoon });
      if (this.crocodile.hat.visible || this.crocodile.hat.parent !== this.crocodile.head) this.flyHat(encounter, ground);
    }
    const impactX = sidecar ? this.impactX : bank.x + 2.4;
    const elapsed = time - this.impactTime;
    this.spray.visible = elapsed >= 0 && elapsed < 0.87;
    if (this.spray.visible) {
      this.spray.position.set(impactX, waterHeight, bank.z + 0.15);
      for (const [i, drop] of this.spray.children.entries()) {
        const angle = i * 2.39996;
        const radius = elapsed * (1 + i % 5 * 0.19);
        const y = elapsed * (2.24 + i % 4 * 0.42) - elapsed ** 2 * 4.1;
        drop.visible = y >= 0;
        drop.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      }
    }
    for (const [i, ripple] of this.ripples.entries()) {
      const phase = (elapsed - i * 0.12) / 1.26;
      ripple.visible = phase >= 0 && phase < 1;
      if (!ripple.visible) continue;
      ripple.position.set(impactX, waterHeight + 0.019 + i * 0.002, bank.z + 0.15);
      ripple.scale.setScalar(0.21 + phase * 1.82);
      ripple.material.opacity = (1 - phase) * 0.63;
    }

    const wide = Math.max(aspect < 0.9 ? 4.85 : 5.2, aspect * 1.95);
    const halfWidth = MathUtils.lerp(Math.max(aspect < 0.9 ? 3.8 : 4.05, aspect * 1.66), wide, sidecar ? 0 : roadEntrance);
    this.camera.left = -halfWidth;
    this.camera.right = halfWidth;
    this.camera.top = halfWidth / aspect;
    this.camera.bottom = -this.camera.top;
    this.camera.updateProjectionMatrix();
    const panToWater = encounter.finisher ? this.ult.pan
      : MathUtils.smoothstep(encounter.resultTime, 0.62, 1.99) * Number(winning);
    const cameraX = sidecar ? -0.16 : MathUtils.lerp(-1.25, bank.x + 0.75, Math.max(1 - roadEntrance, panToWater));
    const distance = Math.max(8.4, this.camera.top * 6.5);
    this.camera.position.copy(this.localToWorld(new Vector3(cameraX, 0.82 + distance * 0.186, distance)));
    this.camera.lookAt(this.localToWorld(new Vector3(cameraX, 0.82, 0)));
  }

  /**
   * The dog jumps out, darts about barking at the crocodile until it growls, cowers, runs back and jumps
   * into the sidecar, where it asks the driver for help (see DOG).
   */
  private animateDog(time: number, crocodileX: number) {
    const { dog, dogPose, group } = this.carrier;
    if (time < 0.78 || time >= DOG.seated) {
      if (dog.parent !== group) group.add(dog);
      const crouch = time < 0.78 ? MathUtils.smoothstep(time, 0.55, 0.78) : 0;
      // Asking for help: sitting up, mouth going.
      const asking = MathUtils.smoothstep(time, DOG.speakFrom - 0.1, DOG.speakFrom + 0.2)
        * (1 - MathUtils.smoothstep(time, DOG.speakTo, DOG.speakTo + 0.3));
      dog.position.set(0.785, 0.548 - crouch * 0.1, -0.21);
      dog.rotation.set(crouch * 0.13, -asking * 0.6, 0);
      dogPose(time, crouch * 0.29 + asking * 0.45, asking * Math.abs(Math.sin(time * 9)) * 0.6);
      return;
    }
    const seat = this.worldToLocal(group.localToWorld(new Vector3(0.785, 0.548, -0.21)));
    if (dog.parent !== this) this.add(dog);
    const seatYaw = Math.PI * 0.39;
    const facing = (direction: Vector3) => Math.atan2(direction.x, direction.z);
    const blendYaw = (from: number, to: number, amount: number) => {
      const turn = to - from;
      return from + Math.atan2(Math.sin(turn), Math.cos(turn)) * amount;
    };
    const bark = DOG.barks.reduce((power, at) => Math.max(power, 1 - Math.abs(time - at - 0.09) / 0.15), 0);
    const chaseEnd = DOG.growl - 0.1;
    const cowerEnd = DOG.whine + 0.1;
    const fleeEnd = DOG.seated - 0.53;
    const toward = (position: Vector3) => Math.atan2(crocodileX - 0.9 - position.x, 0.16 - position.z);
    if (time < 1.29) {
      const leap = (time - 0.78) / 0.51;
      const start = seat.clone().add(new Vector3(0, -0.1, 0));
      const landing = this.dogChase.points[0];
      dog.position.copy(start).lerp(landing, leap);
      dog.position.y += 0.59 * 4 * leap * (1 - leap);
      dog.rotation.set(MathUtils.lerp(-0.15, 0.24, leap),
        blendYaw(seatYaw, facing(landing.clone().sub(start)), MathUtils.smoothstep(leap, 0, 0.34)), 0);
      dogPose(time, MathUtils.lerp(0.29, 1, MathUtils.smoothstep(leap, 0, 0.42)), bark, 0, leap);
    } else if (time < chaseEnd) {
      const t = (time - 1.29) / (chaseEnd - 1.29);
      this.dogChase.getPointAt(t, dog.position);
      dog.position.y += 0.058 * Math.abs(Math.sin((time - 1.29) * 22));
      const yaw = facing(this.dogChase.getTangentAt(t));
      dog.rotation.set(0, blendYaw(yaw, toward(dog.position), Math.max(bark * 0.9, 0.35)), 0);
      dogPose(time, 1, bark, 0.85);
    } else if (time < cowerEnd) {
      // The growl: it shrinks back from the jaws.
      const k = MathUtils.smoothstep(time, chaseEnd, chaseEnd + 0.15);
      const from = this.dogChase.points.at(-1)!;
      dog.position.copy(from).lerp(this.dogReturn.points[0], k);
      dog.rotation.set(0.15 * k, toward(dog.position), 0);
      dogPose(time, 1 - 0.55 * k, 0, 0);
    } else if (time < fleeEnd) {
      const t = (time - cowerEnd) / (fleeEnd - cowerEnd);
      this.dogReturn.getPointAt(t, dog.position);
      dog.position.y += 0.058 * Math.abs(Math.sin(time * 24));
      dog.rotation.set(0, facing(this.dogReturn.getTangentAt(t)), 0);
      dogPose(time, 1, 0, 1);
    } else {
      const leap = (time - fleeEnd) / 0.53;
      const start = this.dogReturn.points.at(-1)!;
      dog.position.copy(start).lerp(seat, leap);
      dog.position.y += 0.48 * 4 * leap * (1 - leap);
      dog.rotation.set(Math.sin(leap * Math.PI) * -0.17,
        blendYaw(facing(seat.clone().sub(start)), seatYaw, MathUtils.smoothstep(leap, 0.57, 1)), 0);
      dogPose(time, 1 - MathUtils.smoothstep(leap, 0.54, 1), 0, 0, leap);
    }
  }
}
