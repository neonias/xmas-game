import {
  AmbientLight,
  BufferGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { box, oval } from './art';
import type { Theme } from './theme';
import { donutTreat } from './cartoon-art';

export type Cake = 'vanilla' | 'cocoa' | 'homemade';

const crusts = {
  vanilla: [0x9d4b1d, 0xd89043, 0xffe6bc],
  cocoa: [0x532c20, 0xa2623b, 0xe9bc89],
  homemade: [0x4f3423, 0x85804a, 0xb8bca3],
} satisfies Record<Cake, number[]>;

// The profile crosses the bottom, rises over the flutes and folds into the center chimney.
const profile = [
  [0.26, 0.02, 0.01],
  [0.7, 0.02, 0.066],
  [0.77, 0.055, 0.1],
  [0.795, 0.12, 0.115],
  [0.78, 0.2, 0.112],
  [0.755, 0.29, 0.104],
  [0.72, 0.4, 0.093],
  [0.668, 0.5, 0.075],
  [0.613, 0.56, 0.058],
  [0.547, 0.584, 0.043],
  [0.477, 0.59, 0.029],
  [0.411, 0.576, 0.022],
  [0.345, 0.545, 0.01],
  [0.293, 0.5, 0.004],
  [0.26, 0.435, 0.003],
  [0.252, 0.23, 0],
  [0.25, 0.08, 0],
];

const moldPatches = [
  [0.25, 8, 0.42, 4.1],
  [1.32, 10, 0.56, 4.2],
  [2.28, 7, 0.39, 3.8],
  [3.05, 11, 0.48, 3.3],
  [4.23, 8, 0.58, 4.6],
  [5.51, 10, 0.47, 3.4],
];

export function cakeMaggot() {
  const maggot = new Group();
  for (let segment = 0; segment < 9; segment++) {
    const along = segment / 8;
    const thickness = 0.012 + Math.sin(along * Math.PI) * 0.015;
    const color = segment === 0 ? 0x9c7450 : segment % 2 ? 0xefe3b5 : 0xe6d6a5;
    const body = oval(maggot, color, (along - 0.5) * 0.2, 0.014, Math.sin(along * Math.PI) * 0.044,
      0.021, thickness, thickness);
    body.rotation.y = Math.atan(-0.69 * Math.cos(along * Math.PI));
  }
  return maggot;
}

function babovka(cake: Cake) {
  const segments = 192;
  const vertices: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const [base, gold, dust] = crusts[cake].map((hex) => new Color(hex));
  const rot = new Color(0x263e2b);
  const mildew = new Color(0x648671);
  const color = new Color();
  for (const [ring, [radius, height, depth]] of profile.entries()) {
    for (let i = 0; i < segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      const flutes = Math.cos(12 * t + height * 2.4);
      const ripples = Math.sin(t * 3 - height * 5) * 0.009;
      const raised = Math.max(0, flutes);
      const r = radius + flutes * depth + ripples;
      vertices.push(Math.cos(t) * r, height + raised * depth * 0.15, Math.sin(t) * r);
      const grain = 0.5 + 0.5 * Math.sin(i * 42.741 + ring * 71.19);
      color.copy(base).lerp(gold, Math.min(1, 0.16 + height * 0.77 + raised * 0.16 + grain * 0.26));
      if (cake === 'homemade') {
        let distance = 2;
        for (const [angle, center, width, spread] of moldPatches) {
          const arc = Math.atan2(Math.sin(t - angle), Math.cos(t - angle));
          distance = Math.min(distance, Math.hypot(arc / width, (ring - center) / spread));
        }
        distance += (grain - 0.5) * 0.36 + Math.sin(t * 41 - ring) * 0.09;
        const patch = 1 - MathUtils.smoothstep(distance, 0.53, 1.12);
        const core = 1 - MathUtils.smoothstep(distance, 0.22, 0.68);
        color.lerp(mildew, patch * 0.9).lerp(rot, core * 0.93);
        const fringe = patch * (1 - core) * grain * grain;
        color.lerp(dust, fringe * 0.86);
      } else {
        const bloom = Math.max(0, (raised * 0.3 + grain * 0.44) * (1 - Math.abs(ring - 9) / 5));
        color.lerp(dust, bloom * (cake === 'vanilla' ? 0.85 : 0.36));
      }
      colors.push(color.r, color.g, color.b);
      const a = ring * segments + i;
      const b = ring * segments + ((i + 1) % segments);
      const c = (a + segments) % (segments * profile.length);
      const d = (b + segments) % (segments * profile.length);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.93 }));
  if (cake === 'homemade') {
    for (const [angle, radius, size, turn] of [
      [0.18, 0.46, 0.86, 0.4],
      [1.05, 0.51, 1.08, 0.1],
      [1.98, 0.49, 0.89, -0.3],
      [3.02, 0.48, 1.04, 0.35],
      [4.16, 0.52, 0.88, -0.14],
    ]) {
      const maggot = cakeMaggot();
      maggot.position.set(radius * Math.cos(angle), 0.592, radius * Math.sin(angle));
      maggot.rotation.y = -angle - Math.PI / 2 + turn;
      maggot.scale.setScalar(size);
      mesh.add(maggot);
    }
  }
  return mesh;
}

const mugProfile = [
  [0, 0],
  [0.44, 0],
  [0.47, 0.02],
  [0.5, 0.1],
  [0.52, 0.6],
  [0.5, 0.64],
  [0.46, 0.64],
  [0.445, 0.58],
  [0.43, 0.08],
  [0, 0.08],
].map(([x, y]) => new Vector2(x, y));
const mugGeometry = new LatheGeometry(mugProfile, 48);
const handleGeometry = new TorusGeometry(0.17, 0.045, 10, 24, Math.PI * 1.2);
const surfaceGeometry = new CircleGeometry(0.44, 40).rotateX(-Math.PI / 2);

// Hot chocolate for the Christmas theme: two from the café and the neighbour's own brew.
function hotChocolate(drink: Cake) {
  const group = new Group();
  const nasty = drink === 'homemade';
  const mugColor = drink === 'vanilla' ? 0xb92b2f : drink === 'cocoa' ? 0xf2efe8 : 0xa59a7d;
  const glaze = new MeshStandardMaterial({ color: mugColor, roughness: nasty ? 0.85 : 0.35 });
  const mug = new Mesh(mugGeometry, glaze);
  group.add(mug);
  const handle = new Mesh(handleGeometry, glaze);
  handle.position.set(0.5, 0.34, 0);
  handle.rotation.z = -Math.PI * 0.6;
  group.add(handle);
  const stripe = drink === 'vanilla' ? 0xf6f2ea : drink === 'cocoa' ? 0x2f7d4a : 0x6c6146;
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2;
    const dot = oval(group, stripe, Math.cos(angle) * 0.515, 0.33 + (i % 2) * 0.12, Math.sin(angle) * 0.515, 0.045, 0.045, 0.02);
    dot.rotation.y = -angle + Math.PI / 2;
  }
  const liquid = new Mesh(
    surfaceGeometry,
    new MeshStandardMaterial({ color: nasty ? 0x4a4a2a : 0x4b2618, roughness: nasty ? 0.9 : 0.25 }),
  );
  liquid.position.y = 0.56;
  group.add(liquid);
  if (drink === 'vanilla') {
    // A swirl of whipped cream with red and green sprinkles.
    for (let i = 0; i < 5; i++) {
      const r = 0.3 - i * 0.06;
      oval(group, 0xfbf8f1, 0, 0.6 + i * 0.07, 0, r, 0.07, r);
    }
    for (let i = 0; i < 16; i++) {
      const angle = i * 2.4;
      const radius = 0.05 + (i % 5) * 0.045;
      const sprinkle = box(group, i % 2 ? 0xd4303a : 0x3a9b52, Math.cos(angle) * radius, 0.68 + (4 - (i % 5)) * 0.045, Math.sin(angle) * radius, 0.06, 0.015, 0.018);
      sprinkle.rotation.y = angle;
    }
  } else if (drink === 'cocoa') {
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.1 + 0.3;
      const radius = i === 0 ? 0 : 0.17 + (i % 3) * 0.06;
      const mallow = box(group, i % 3 ? 0xfbf7f2 : 0xf6c9d6, Math.cos(angle) * radius, 0.6, Math.sin(angle) * radius, 0.12, 0.1, 0.12);
      mallow.rotation.set(0.2 * (i % 2), angle, 0.15);
    }
  } else {
    // A wrinkled skin, mould islands, bubbles and maggots.
    for (const [x, z, w, d] of [
      [-0.15, 0.08, 0.16, 0.11],
      [0.18, -0.12, 0.12, 0.1],
      [0.06, 0.24, 0.09, 0.07],
      [-0.22, -0.18, 0.08, 0.06],
    ]) {
      oval(group, 0x6f8b55, x, 0.565, z, w, 0.012, d);
      oval(group, 0xc7cfb0, x + 0.02, 0.575, z - 0.01, w * 0.45, 0.01, d * 0.4);
    }
    for (let i = 0; i < 7; i++) {
      const angle = i * 1.9;
      oval(group, 0x5d5a35, Math.cos(angle) * 0.3, 0.57, Math.sin(angle) * 0.3, 0.035, 0.03, 0.035);
    }
    for (const [angle, radius, turn] of [
      [0.4, 0.2, 0.3],
      [2.3, 0.28, -0.4],
      [4.2, 0.12, 0.8],
    ]) {
      const maggot = cakeMaggot();
      maggot.position.set(radius * Math.cos(angle), 0.565, radius * Math.sin(angle));
      maggot.rotation.y = -angle + turn;
      maggot.scale.setScalar(1.1);
      group.add(maggot);
    }
    // A chip in the rim and a brown drip down the side.
    oval(group, 0x5e5235, 0.36, 0.63, 0.36, 0.07, 0.04, 0.07);
    box(group, 0x4a3a22, -0.36, 0.43, 0.38, 0.05, 0.3, 0.02).rotation.y = Math.PI / 4;
  }
  return group;
}

export function renderCakes(renderer: WebGLRenderer, theme: Theme = 'classic'): Record<Cake, string> {
  const size = 240;
  const stage = new Scene();
  const camera = new OrthographicCamera(-1.04, 1.04, 1.04, -1.04, 0.05, 12);
  camera.position.set(0.0, 3.15, 1.83);
  camera.lookAt(new Vector3(0, 0.24, 0));
  const key = new DirectionalLight(0xffe5c4, 2.5);
  key.position.set(-2.2, 4, -1.7);
  const fill = new DirectionalLight(0xf4f8ff, 0.56);
  fill.position.set(2, 2, 3);
  stage.add(new AmbientLight(0xfff0ce, 0.94), key, fill);
  const target = new WebGLRenderTarget(size, size);
  target.texture.colorSpace = SRGBColorSpace;
  const previous = renderer.getRenderTarget();
  const clearColor = renderer.getClearColor(new Color());
  const clearAlpha = renderer.getClearAlpha();
  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);

  function render(cake: Cake) {
    if (theme === 'cartoon') {
      const treat = donutTreat(cake);
      treat.scale.setScalar(1.25);
      treat.position.y = 0.05;
      stage.add(treat);
      renderer.render(stage, camera);
      treat.removeFromParent();
      return capture();
    }
    if (theme === 'winter') {
      const drink = hotChocolate(cake);
      drink.scale.setScalar(1.3);
      drink.position.y = -0.05;
      stage.add(drink);
      renderer.render(stage, camera);
      drink.removeFromParent();
      return capture();
    }
    const mesh = babovka(cake);
    stage.add(mesh);
    renderer.render(stage, camera);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    return capture();
  }

  function capture() {
    renderer.readRenderTargetPixels(target, 0, 0, size, size, pixels);
    for (let y = 0; y < size; y++) {
      const start = (size - y - 1) * size * 4;
      image.data.set(pixels.subarray(start, start + size * 4), y * size * 4);
    }
    context.putImageData(image, 0, 0);
    return canvas.toDataURL();
  }

  renderer.setRenderTarget(target);
  renderer.setClearColor(0, 0);
  try {
    return { vanilla: render('vanilla'), cocoa: render('cocoa'), homemade: render('homemade') };
  } finally {
    renderer.setRenderTarget(previous);
    renderer.setClearColor(clearColor, clearAlpha);
    target.dispose();
  }
}
