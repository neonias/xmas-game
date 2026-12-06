import { CanvasTexture, Group, MathUtils, Mesh, MeshStandardMaterial, Object3D, SRGBColorSpace } from 'three';
import { fuelCanister, helmet, oval, rod } from './art';
import type { OnFoot } from './ride';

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

export class Walker {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly head: Object3D;
  private readonly headgear = helmet();
  private readonly canister = fuelCanister();
  private readonly limbs;

  constructor(riderHead: Object3D) {
    this.root.name = 'Driver on foot';
    this.root.visible = false;
    this.root.add(this.body);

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
        elbow.add(this.canister);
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

  pose(foot: OnFoot, carryingFuel: boolean) {
    this.canister.visible = carryingFuel;
    const step = MathUtils.smoothstep(foot.transition, 0, 1);
    const rise = foot.mode === 'dismounting' ? step : foot.mode === 'mounting' ? 1 - step : 1;
    this.body.scale.y = MathUtils.lerp(0.82, 1, rise);
    this.body.position.y = Math.abs(Math.sin(foot.stride)) * foot.pace * 0.031;
    this.body.rotation.z = Math.sin(foot.stride) * foot.pace * 0.022;

    for (const { thigh, shin, shoe, shoulder, elbow, side } of this.limbs) {
      const swing = Math.sin(foot.stride + (side < 0 ? Math.PI : 0)) * foot.pace;
      thigh.rotation.x = swing * 0.45 - (1 - rise) * 0.27;
      shin.rotation.x = Math.max(0, -swing) * 0.64 + (1 - rise) * 0.34;
      shoe.rotation.x = -(thigh.rotation.x + shin.rotation.x) * 0.62;
      shoulder.rotation.x = -swing * 0.34 - (1 - rise) * 0.18;
      elbow.rotation.x = -0.1 - Math.max(0, swing) * 0.4;
      if (carryingFuel && side < 0) {
        shoulder.rotation.x = -0.1 - swing * 0.1;
        elbow.rotation.x = -0.06;
      }
    }
  }
}
