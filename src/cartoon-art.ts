import {
  BackSide,
  DataTexture,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  type Object3D,
} from 'three';
import { box, canvasMaterial, drum, oval, rod } from './art';

// ---------------------------------------------------------------- Toon shading
// Three flat bands of light, like an animated series.
const bands = new DataTexture(new Uint8Array([90, 175, 255]), 3, 1, RedFormat);
bands.minFilter = bands.magFilter = NearestFilter;
bands.needsUpdate = true;

const toonVersions = new WeakMap<Material, Material>();
/** Each toon copy's original, to switch back. Kept here, not in userData, which clone() turns into JSON. */
const standardVersions = new WeakMap<Material, Material>();
/** A toon copy of a standard material with flatter, brighter colours. */
function toonOf(material: Material): Material {
  if (!(material instanceof MeshStandardMaterial)) return material;
  let toon = toonVersions.get(material);
  if (!toon) {
    const color = material.color.clone();
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl);
    // Cartoon colours: more saturated and a little lighter, but whites stay white.
    if (!material.vertexColors && !material.map) color.setHSL(hsl.h, Math.min(1, hsl.s * 1.35), Math.min(0.92, hsl.l * 1.06 + 0.02));
    toon = new MeshToonMaterial({
      name: material.name,
      color,
      map: material.map,
      vertexColors: material.vertexColors,
      emissive: material.emissive,
      emissiveIntensity: material.emissiveIntensity,
      emissiveMap: material.emissiveMap,
      transparent: material.transparent,
      opacity: material.opacity,
      side: material.side,
      alphaTest: material.alphaTest,
      gradientMap: bands,
    });
    toonVersions.set(material, toon);
    standardVersions.set(toon, material);
  }
  return toon;
}

/** Switches every standard material under `root` to toon shading, or back. */
export function setToon(root: Object3D, on: boolean) {
  const swap = (material: Material) => {
    const standard = standardVersions.get(material) ?? material;
    return on ? toonOf(standard) : standard;
  };
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    const material = node.material as Material | Material[];
    node.material = Array.isArray(material) ? material.map(swap) : swap(material);
  });
}

// ---------------------------------------------------------------- Sky
/** A bright cartoon sky with fat, flat-bottomed clouds. */
export function cartoonSky() {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 world;
      float hash(vec2 p) { return fract(sin(dot(p,vec2(12.9898,78.233))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main() {
        vec3 d=normalize(world-cameraPosition);
        vec3 sky=mix(vec3(.62,.84,.95),vec3(.27,.62,.9),smoothstep(-.02,.5,d.y));
        // Puffy clouds: bumpy tops, flat lavender bottoms, hard cartoon edges.
        vec2 cell=d.xz/(max(d.y,.03)+.18)*1.1;
        float n=noise(cell)*.7+noise(cell*2.3)*.22+noise(cell*5.)*.08;
        float band=smoothstep(.03,.12,d.y)*(1.-smoothstep(.3,.48,d.y));
        float cloud=step(.64,n)*band;
        float shade=step(.69,n);
        vec3 puff=mix(vec3(.86,.86,.97),vec3(1.),shade);
        sky=mix(sky,puff,cloud);
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(780, 32, 16), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- Donut shop and statue
function donutSign() {
  const size = 512;
  return canvasMaterial(size, size, (ctx) => {
    ctx.clearRect(0, 0, size, size);
    ctx.font = 'bold 84px Arial Black, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const arc = (text: string, color: string, radius: number, top: boolean) => {
      ctx.fillStyle = color;
      const step = 0.27;
      const start = top ? -Math.PI / 2 - (step * (text.length - 1)) / 2 : Math.PI / 2 + (step * (text.length - 1)) / 2;
      [...text].forEach((char, i) => {
        const angle = start + (top ? step : -step) * i;
        ctx.save();
        ctx.translate(size / 2 + Math.cos(angle) * radius, size / 2 + Math.sin(angle) * radius);
        ctx.rotate(angle + (top ? Math.PI / 2 : -Math.PI / 2));
        ctx.fillText(char, 0, 0);
        ctx.restore();
      });
    };
    arc('DONUTY', '#c8202a', 196, true);
    arc('ŠIŠKY', '#1d3fb0', 196, false);
  });
}

/** A small donut shop with a giant fibreglass mascot holding a donut over his head. */
export function donutShop() {
  const g = new Group();
  // The shop: glazed lavender front and an orange side wing, flat roof with a vent box.
  box(g, 0x8f8aa0, 0, 0.12, 0, 13, 0.24, 8);
  box(g, 0x9b93c9, -2.6, 1.8, 0, 6.4, 3.4, 6.4);
  box(g, 0xe8692e, 3.4, 1.8, 0, 5.6, 3.4, 6.4);
  box(g, 0xd7d0c0, 0.4, 3.6, 0, 12.4, 0.25, 6.8);
  box(g, 0x8c8f93, -1.5, 4.25, -1, 3, 1.1, 2.2);
  box(g, 0xa3a6aa, -1.5, 4.85, -1, 2, 0.6, 1.6);
  for (let i = 0; i < 3; i++) {
    box(g, 0x7a75a6, -4.9 + i * 2, 2.15, 3.22, 1.9, 1.7, 0.08);
    box(g, 0xbfe9ee, -4.9 + i * 2, 2.15, 3.25, 1.7, 1.5, 0.05);
  }
  box(g, 0x6e6aa0, 1.25, 1.35, 3.22, 1.2, 2.5, 0.08);
  box(g, 0xa9e2ea, 1.25, 1.35, 3.26, 1.0, 2.3, 0.04);
  for (const [x, y] of [
    [3.0, 2.5],
    [4.2, 1.6],
    [3.6, 0.9],
  ])
    box(g, 0xb8471c, x, y, 3.22, 0.6, 0.14, 0.05);
  box(g, 0x8c84b8, 4.6, 1.2, 3.22, 0.9, 2.2, 0.06);

  // The statue on its plinth, in front of the shop.
  const statue = new Group();
  statue.position.set(4.5, 0, 7.5);
  statue.rotation.y = -0.35;
  g.add(statue);
  box(statue, 0x9c99a8, 0, 0.15, 0, 4.2, 0.3, 3.2);
  const skin = 0xf7d23e,
    overalls = 0x4a40b8,
    shirt = 0xffffff,
    hair = 0xe5571b,
    shoe = 0x8a4b22;
  for (const s of [-1, 1]) {
    drum(statue, overalls, s * 0.62, 1.25, 0, 0.55, 1.9);
    oval(statue, shoe, s * 0.7, 0.45, 0.22, 0.55, 0.32, 0.8);
  }
  oval(statue, overalls, 0, 3.1, 0, 1.55, 1.7, 1.35);
  oval(statue, shirt, 0, 4.35, -0.05, 1.3, 0.95, 1.05);
  box(statue, overalls, 0, 3.95, 0.9, 1.7, 0.9, 0.35);
  for (const s of [-1, 1]) {
    rod(statue, overalls, [s * 0.65, 3.9, 0.95], [s * 0.75, 4.9, 0.7], 0.12);
    oval(statue, 0xf0c64a, s * 0.62, 3.9, 1.12, 0.12, 0.12, 0.06);
  }
  // Bow tie.
  for (const s of [-1, 1]) {
    const wing = oval(statue, 0xd21f2a, s * 0.22, 5.05, 0.78, 0.24, 0.15, 0.09);
    wing.rotation.z = s * 0.3;
  }
  oval(statue, 0xb5141e, 0, 5.05, 0.84, 0.1, 0.1, 0.08);
  // Head with big round eyes, a beaming smile and a red quiff.
  const head = new Group();
  head.position.set(0, 5.85, 0.25);
  statue.add(head);
  oval(head, skin, 0, 0, 0, 0.85, 0.82, 0.8);
  oval(head, skin, 0, -0.32, 0.42, 0.62, 0.42, 0.5);
  for (const s of [-1, 1]) {
    oval(head, 0xffffff, s * 0.27, 0.18, 0.68, 0.24, 0.27, 0.12);
    oval(head, 0x15151a, s * 0.24, 0.16, 0.79, 0.08, 0.09, 0.03);
    oval(head, skin, s * 0.86, 0.02, -0.05, 0.16, 0.24, 0.12);
  }
  oval(head, skin, 0, -0.05, 0.86, 0.17, 0.15, 0.17);
  // A wide open grin: dark mouth with a red tongue.
  const smile = oval(head, 0x2a0d12, 0, -0.4, 0.72, 0.36, 0.16, 0.14);
  smile.rotation.x = 0.35;
  oval(head, 0xd9424c, 0, -0.47, 0.78, 0.18, 0.07, 0.08);
  // Red hair: a cap over the back of the head and one big quiff swept up at the front.
  oval(head, hair, 0, 0.42, -0.18, 0.84, 0.55, 0.72);
  for (const s of [-1, 1]) oval(head, hair, s * 0.62, 0.22, -0.25, 0.3, 0.42, 0.5);
  const quiff = oval(head, hair, 0.05, 0.92, 0.3, 0.34, 0.5, 0.62);
  quiff.rotation.x = -0.75;
  const curl = oval(head, hair, 0.08, 1.24, 0.62, 0.2, 0.28, 0.26);
  curl.rotation.x = 0.6;
  // Right arm raised with the giant donut; left hand pointing down at the shop.
  rod(statue, shirt, [1.15, 4.65, 0], [1.55, 6.4, 0.15], 0.38, true);
  drum(statue, shirt, 1.6, 6.55, 0.17, 0.3, 0.3).rotation.z = -0.2;
  oval(statue, skin, 1.66, 6.95, 0.2, 0.34, 0.38, 0.3);
  const donut = new Group();
  donut.position.set(1.85, 8.35, 0.25);
  donut.rotation.z = -0.12;
  statue.add(donut);
  const dough = new Mesh(new TorusGeometry(1.25, 0.5, 18, 48), new MeshStandardMaterial({ color: 0xd88a3a, roughness: 0.8 }));
  donut.add(dough);
  const sign = donutSign();
  sign.transparent = true;
  sign.side = DoubleSide;
  // The lettering rides on a flat ring just in front of each face of the donut.
  for (const z of [0.53, -0.53]) {
    const face = new Mesh(new RingGeometry(0.78, 1.72, 48), sign);
    face.position.z = z;
    if (z < 0) face.rotation.y = Math.PI;
    donut.add(face);
  }
  rod(statue, shirt, [-1.15, 4.55, 0], [-1.35, 3.75, 0.55], 0.36, true);
  oval(statue, skin, -1.3, 3.5, 0.85, 0.3, 0.3, 0.32);
  rod(statue, skin, [-1.2, 3.4, 1.0], [-1.0, 3.15, 1.35], 0.08);
  g.traverse((part) => {
    if (part instanceof Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
  return g;
}

/** A frosted donut for the neighbour's shuffle, pink, chocolate or his own mouldy green. */
export function donutTreat(kind: 'vanilla' | 'cocoa' | 'homemade') {
  const g = new Group();
  const dough = new Mesh(new TorusGeometry(0.5, 0.24, 16, 40), new MeshStandardMaterial({ color: 0xd6964a, roughness: 0.75 }));
  dough.rotation.x = Math.PI / 2;
  dough.scale.z = 0.8;
  dough.position.y = 0.2;
  g.add(dough);
  const frostingColor = kind === 'vanilla' ? 0xf58fc0 : kind === 'cocoa' ? 0x5b3020 : 0x7d9a4a;
  const frosting = new Mesh(new TorusGeometry(0.5, 0.25, 16, 40, Math.PI * 2), new MeshStandardMaterial({ color: frostingColor, roughness: 0.35 }));
  frosting.rotation.x = Math.PI / 2;
  frosting.scale.set(1.02, 1.02, 0.55);
  frosting.position.y = 0.3;
  g.add(frosting);
  const sprinkles = kind === 'homemade' ? [0x3d4a2a, 0x5c6b3a] : [0xffffff, 0xf6d94a, 0x5fc3f0, 0x8ee06a, 0xe8413b];
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4;
    const r = 0.5 + Math.sin(i * 7.1) * 0.17;
    const piece = box(g, sprinkles[i % sprinkles.length], Math.cos(a) * r, 0.43, Math.sin(a) * r, 0.07, 0.02, 0.022);
    piece.rotation.y = a * 1.7;
  }
  if (kind === 'homemade') {
    // Fuzzy mould spots on the frosting.
    for (let i = 0; i < 8; i++) {
      const a = i * 0.8 + 0.3;
      oval(g, i % 2 ? 0xc9d3b0 : 0x45603a, Math.cos(a) * 0.52, 0.44, Math.sin(a) * 0.52, 0.1, 0.02, 0.08);
    }
  }
  return g;
}

/** The mayor's election poster redrawn as a cartoon (same layout and texts as assets/mayor.png). */
export function drawCartoonPoster(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const ink = '#1b1a1f';
  const outline = (width = 4) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = ink;
    ctx.stroke();
  };
  // Sky, fat clouds and the cartoon village with its church spire.
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#5aa7e6');
  sky.addColorStop(1, '#a9d8f2');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  for (const [x, y, r] of [
    [470, 70, 46],
    [530, 60, 38],
    [580, 80, 34],
    [90, 120, 30],
    [140, 110, 36],
  ]) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#7cc25a';
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
  for (const [x, wall, roof] of [
    [20, '#f2a7c3', '#c0523b'],
    [120, '#f4e38a', '#6b5ca8'],
    [215, '#f2f0e6', '#c0523b'],
  ] as const) {
    ctx.fillStyle = wall;
    ctx.fillRect(x, h * 0.58, 90, 70);
    ctx.beginPath();
    ctx.moveTo(x - 8, h * 0.58);
    ctx.lineTo(x + 45, h * 0.58 - 38);
    ctx.lineTo(x + 98, h * 0.58);
    ctx.closePath();
    ctx.fillStyle = roof;
    ctx.fill();
    outline(3);
  }
  ctx.fillStyle = '#f2f0e6';
  ctx.fillRect(266, h * 0.36, 40, 140);
  ctx.beginPath();
  ctx.moveTo(258, h * 0.36);
  ctx.lineTo(286, h * 0.36 - 70);
  ctx.lineTo(314, h * 0.36);
  ctx.closePath();
  ctx.fillStyle = '#e06a2c';
  ctx.fill();
  outline(3);
  // Headline, date and tagline.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#163052';
  ctx.font = 'bold 40px Arial Black, Arial, sans-serif';
  ctx.fillText('DOLNÉ', 36, 66);
  ctx.fillText('OTROKOVCE', 36, 110);
  ctx.fillStyle = '#3f8a2a';
  ctx.fillText('MAJÚ NA VIAC!', 36, 156);
  ctx.fillStyle = '#3f8a2a';
  ctx.fillRect(36, 206, 214, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText('24. OKTÓBRA 2026', 50, 233);
  ctx.fillStyle = '#163052';
  ctx.font = 'bold 21px Arial, sans-serif';
  ctx.fillText('Naša šanca na', 36, 282);
  ctx.fillText('reálnu zmenu.', 36, 308);
  // The candidate: dark jacket over an open white shirt.
  const cx = 470;
  ctx.beginPath();
  ctx.moveTo(cx - 190, h);
  ctx.quadraticCurveTo(cx - 180, 330, cx - 60, 300);
  ctx.lineTo(cx + 60, 300);
  ctx.quadraticCurveTo(cx + 180, 330, cx + 190, h);
  ctx.closePath();
  ctx.fillStyle = '#20263a';
  ctx.fill();
  outline();
  ctx.beginPath();
  ctx.moveTo(cx - 55, 300);
  ctx.lineTo(cx, 470);
  ctx.lineTo(cx + 55, 300);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  outline(3);
  // Neck, ears and a tall yellow head.
  const yellow = '#ffd61a';
  ctx.fillStyle = yellow;
  ctx.fillRect(cx - 34, 250, 68, 70);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(cx - 34, 250, 68, 0.01);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + side * 72, 180, 16, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = yellow;
    ctx.fill();
    outline(3);
  }
  ctx.beginPath();
  ctx.ellipse(cx, 160, 72, 112, 0, 0, Math.PI * 2);
  ctx.fillStyle = yellow;
  ctx.fill();
  outline();
  // Short dark hair.
  ctx.beginPath();
  ctx.moveTo(cx - 72, 140);
  ctx.quadraticCurveTo(cx - 80, 40, cx - 20, 48);
  for (let i = 0; i < 6; i++) ctx.lineTo(cx - 20 + i * 18, 40 + (i % 2) * 12);
  ctx.quadraticCurveTo(cx + 82, 50, cx + 72, 140);
  ctx.quadraticCurveTo(cx + 40, 92, cx - 10, 96);
  ctx.quadraticCurveTo(cx - 50, 100, cx - 72, 140);
  ctx.fillStyle = '#3a2a22';
  ctx.fill();
  outline(3);
  // Stubble muzzle, smile, nose and big eyes.
  ctx.beginPath();
  ctx.ellipse(cx, 225, 56, 40, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#d6bc80';
  ctx.fill();
  outline(3);
  ctx.beginPath();
  ctx.moveTo(cx - 30, 225);
  ctx.quadraticCurveTo(cx, 248, cx + 30, 225);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#5c2e26';
  ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * 28, 150, 26, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    outline(3);
    ctx.beginPath();
    ctx.arc(cx + side * 24, 152, 5, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(cx + 4, 188, 16, 22, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = yellow;
  ctx.fill();
  outline(3);
  // Banner with the name.
  ctx.fillStyle = '#0e2440';
  ctx.beginPath();
  ctx.moveTo(0, h - 150);
  ctx.lineTo(w, h - 175);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3f8a2a';
  ctx.fillRect(30, h - 182, 320, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('KANDIDÁT NA STAROSTU OBCE', 42, h - 157);
  ctx.font = 'bold 62px Arial Black, Arial, sans-serif';
  ctx.fillText('ANDREJ', 30, h - 82);
  ctx.fillText('VANDERFLIT', 30, h - 16);
}
