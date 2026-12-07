import {
  BoxGeometry,
  CanvasTexture,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { box, fuelCanister, helmet, oval, rod } from './art';
import { rucksack, tapeRoll, wrench } from './repair-art';
import type { OnFoot, Repair } from './ride';

function camouflage() {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 128;
  const ctx = tile.getContext('2d')!;
  const colors = ['#49503d', '#777354', '#8e7c63', '#5b5e46', '#393e32'];
  ctx.fillStyle = '#767760';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.ellipse((i * 43) % 128, (i * 73) % 128, 8 + (i % 5) * 3, 5 + (i % 3) * 3, i * 0.49, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = new CanvasTexture(tile);
  map.colorSpace = SRGBColorSpace;
  return new MeshStandardMaterial({ map, roughness: 0.92 });
}

function pivot(parent: Group, x: number, y: number) {
  const joint = new Group();
  joint.position.set(x, y, 0);
  parent.add(joint);
  return joint;
}

const down = new Vector3(0, -1, 0);

function reach(shoulder: Group, elbow: Group, grip: Vector3) {
  const upperLength = 0.278;
  const lowerLength = 0.285;
  const direction = grip.clone().sub(shoulder.position);
  const distance = MathUtils.clamp(direction.length(), 0.12, upperLength + lowerLength - 0.005);
  direction.normalize();
  const bend = new Vector3(Math.sign(shoulder.position.x) * 0.6, -0.75, -0.25);
  bend.addScaledVector(direction, -bend.dot(direction)).normalize();
  const along = (upperLength ** 2 + distance ** 2 - lowerLength ** 2) / (2 * distance);
  const upper = direction
    .clone()
    .multiplyScalar(along)
    .addScaledVector(bend, Math.sqrt(upperLength ** 2 - along ** 2));
  shoulder.quaternion.setFromUnitVectors(down, upper.clone().normalize());
  const lower = direction
    .multiplyScalar(distance)
    .sub(upper)
    .applyQuaternion(shoulder.quaternion.clone().invert());
  elbow.quaternion.setFromUnitVectors(down, lower.normalize());
}

export class Walker {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly head: Object3D;
  private readonly headgear = helmet();
  private readonly canister = fuelCanister();
  private readonly wrench = wrench();
  private readonly tape = tapeRoll();
  private readonly strip = box(this.body, 0xc3cbd1, 0, 0, 0, 1, 1, 1);
  private readonly cake = new Group();
  private readonly limbs;

  constructor(riderHead: Object3D) {
    this.root.name = 'Driver on foot';
    this.root.visible = false;
    this.root.add(this.body);
    this.body.add(this.cake);
    this.cake.add(
      new Mesh(new BoxGeometry(0.11, 0.063, 0.08), new MeshStandardMaterial({ color: 0xbf7c3b })),
    );

    const skin = 0xc79578;
    const shirt = 0x333237;
    const trousers = camouflage();

    this.head = riderHead.clone(true);
    // Keep the same face and hair. Reposition the head from its seated coordinates.
    this.head.position.set(0, 0.207, 0.077);
    this.headgear.position.set(0, 1.557, 0);
    this.body.add(this.head, this.headgear);
    oval(this.body, skin, 0, 1.444, 0, 0.059, 0.088, 0.062);
    oval(this.body, 0x444246, 0, 1.408, 0, 0.088, 0.023, 0.076);
    oval(this.body, shirt, 0, 1.183, 0.012, 0.198, 0.244, 0.119);
    oval(this.body, trousers, 0, 0.943, 0, 0.161, 0.103, 0.112);
    const pack = rucksack();
    pack.position.set(0, 1.204, -0.141);
    this.body.add(pack);

    this.limbs = [-1, 1].map((side) => {
      const thigh = pivot(this.body, side * 0.091, 0.898);
      const shin = pivot(thigh, 0, -0.407);
      const shoe = pivot(shin, 0, -0.384);
      oval(thigh, trousers, 0, -0.181, 0, 0.086, 0.231, 0.087);
      oval(shin, trousers, 0, -0.177, 0, 0.068, 0.227, 0.065);
      oval(shoe, 0x191c1e, 0, -0.072, 0.061, 0.067, 0.028, 0.119);
      oval(shoe, 0x282b2e, 0, -0.046, 0.051, 0.067, 0.05, 0.114);

      const shoulder = pivot(this.body, side * 0.167, 1.363);
      const elbow = pivot(shoulder, 0, -0.278);
      oval(shoulder, shirt, 0, -0.055, 0, 0.075, 0.122, 0.072);
      oval(shoulder, skin, 0, -0.198, 0, 0.053, 0.118, 0.054);
      oval(elbow, skin, 0, -0.126, 0, 0.042, 0.161, 0.042);
      oval(elbow, skin, 0, -0.285, 0.01, 0.041, 0.064, 0.034);
      rod(elbow, skin, [side * -0.025, -0.25, 0.018], [side * -0.034, -0.293, 0.032], 0.014);
      shoulder.rotation.z = side * 0.12;
      if (side < 0) {
        this.canister.position.set(-0.027, -0.5, 0.02);
        this.tape.position.set(0, -0.29, 0.048);
        elbow.add(this.canister, this.tape);
      } else {
        this.wrench.position.set(0, -0.28, 0.043);
        this.wrench.rotation.x = -1.02;
        elbow.add(this.wrench);
      }
      return { thigh, shin, shoe, shoulder, elbow, side };
    });
    this.root.traverse((object) => {
      if (object instanceof Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
  }

  setHelmet(wearingHelmet: boolean) {
    this.head.visible = !wearingHelmet;
    this.headgear.visible = wearingHelmet;
  }

  pose(foot: OnFoot, carryingFuel: boolean, repair: Repair | null) {
    this.cake.visible = false;
    this.body.rotation.x = 0;
    this.body.position.z = 0;
    const p = repair?.progress ?? 0;
    const working = p > 0.17 && p < 0.94;
    this.canister.visible = carryingFuel && !repair;
    this.wrench.visible = working && repair?.damage === 'wheel';
    this.tape.visible = working && repair?.damage === 'glass';
    this.strip.visible = working && repair?.damage === 'glass' && p >= 0.4 && p < 0.81;
    const step = MathUtils.smoothstep(foot.transition, 0, 1);
    const rise = foot.mode === 'dismounting' ? step : foot.mode === 'mounting' ? 1 - step : 1;
    this.body.scale.y = MathUtils.lerp(0.82, 1, rise);
    this.body.position.y = Math.abs(Math.sin(foot.stride)) * foot.pace * 0.031;
    this.body.rotation.z = Math.sin(foot.stride) * foot.pace * 0.022;
    const crouch =
      repair?.damage === 'wheel'
        ? MathUtils.smoothstep(p, 0.23, 0.43) * (1 - MathUtils.smoothstep(p, 0.82, 0.99))
        : 0;
    this.body.position.y -= crouch * 0.45;

    for (const { thigh, shin, shoe, shoulder, elbow, side } of this.limbs) {
      const swing = Math.sin(foot.stride + (side < 0 ? Math.PI : 0)) * foot.pace;
      thigh.rotation.x = swing * 0.45 - (1 - rise) * 0.27 - crouch * 1.25;
      shin.rotation.x = Math.max(0, -swing) * 0.64 + (1 - rise) * 0.34 + crouch * 2.26;
      shoe.rotation.x = -(thigh.rotation.x + shin.rotation.x) * 0.62;
      shoulder.rotation.set(-swing * 0.34 - (1 - rise) * 0.18, 0, side * 0.12);
      elbow.rotation.set(-0.1 - Math.max(0, swing) * 0.4, 0, 0);
      if (carryingFuel && side < 0) {
        shoulder.rotation.x = -0.1 - swing * 0.1;
        elbow.rotation.x = -0.06;
      }
    }
    if (!repair || p < 0.09) return;
    const [left, right] = this.limbs;
    const use = MathUtils.smoothstep(p, 0.22, 0.44);
    const release = MathUtils.smoothstep(p, 0.86, 1);
    if (repair.damage === 'wheel') {
      const turn =
        Math.sin((p - 0.47) * 45) *
        MathUtils.smoothstep(p, 0.43, 0.52) *
        (1 - MathUtils.smoothstep(p, 0.76, 0.84));
      const grip = new Vector3(0.23, 1.16, -0.27).lerp(new Vector3(0.055, 0.91 + turn * 0.06, 0.39), use);
      grip.lerp(new Vector3(0.18, 0.81, 0.02), release);
      reach(right.shoulder, right.elbow, grip);
      reach(left.shoulder, left.elbow, new Vector3(-0.17, 0.82 + crouch * 0.23, 0.26 * crouch));
      this.wrench.rotation.z = turn * 0.58;
      return;
    }

    const roll = new Vector3(-0.18, 1.12, -0.27).lerp(new Vector3(-0.18, 1.17, 0.32), use);
    const pull = MathUtils.smoothstep(p, 0.39, 0.59);
    const press = MathUtils.smoothstep(p, 0.6, 0.81);
    const end = new Vector3(-0.12 + pull * 0.38, 1.17 + pull * 0.08, 0.27 + pull * 0.08);
    end.lerp(new Vector3(0.06 - press * 0.21, 1.29, 0.51), press);
    reach(left.shoulder, left.elbow, roll.clone().lerp(new Vector3(-0.17, 0.81, 0.02), release));
    reach(right.shoulder, right.elbow, end.clone().lerp(new Vector3(0.17, 0.81, 0.02), release));
    if (this.strip.visible) {
      const span = end.clone().sub(roll);
      this.strip.position.copy(roll).lerp(end, 0.5);
      this.strip.quaternion.setFromUnitVectors(down, span.clone().normalize());
      this.strip.scale.set(0.039, span.length(), 0.007);
    }
  }

  eatCake(time: number, homemade: boolean) {
    const bite = MathUtils.smoothstep(time, 0.1, 0.74);
    const reaction = MathUtils.smoothstep(time, 0.94, 1.48) * (1 - MathUtils.smoothstep(time, 2.57, 3.04));
    const [left, right] = this.limbs;
    const mouth = new Vector3(0.035, 1.46, 0.14);
    const belly = new Vector3(
      0.018 + Math.sin(time * 10) * 0.048,
      1.072 + Math.cos(time * 10) * 0.033,
      0.135,
    );
    const wrist = new Vector3(0.175, 0.811, 0.035);
    const grip = new Vector3(0.22, 1.11, 0.26).lerp(mouth, bite);
    grip.lerp(wrist, MathUtils.smoothstep(time, 0.93, 1.3));
    grip.lerp(homemade ? mouth : belly, reaction);
    reach(right.shoulder, right.elbow, grip);
    const brace = new Vector3(-0.2, 0.88, 0.03);
    if (homemade) {
      const bow = reaction * (0.33 + Math.sin(time * 13) * 0.046);
      this.body.rotation.x = bow;
      this.body.position.z = -bow * 0.63;
      this.body.position.y -= reaction * 0.06;
      left.thigh.rotation.x -= reaction * 0.24;
      right.thigh.rotation.x -= reaction * 0.24;
      brace.lerp(new Vector3(-0.135, 0.86, 0.17), reaction);
    }
    reach(left.shoulder, left.elbow, brace);
    this.cake.visible = time < 0.91;
    this.cake.position.copy(grip).add(new Vector3(-0.02, 0.05, 0.041));
    const slice = this.cake.children[0] as Mesh<BoxGeometry, MeshStandardMaterial>;
    slice.material.color.setHex(homemade ? 0x86a24d : 0xbf7c3b);
  }
}
