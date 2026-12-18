import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { box, drum, oval, rod } from './art';

export const MOON_DIRECTION = new Vector3(0.3, 0.27, 0.92).normalize();
export const NIGHT_FOG = 0x0b1322;

export function nightSky() {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { moon: { value: MOON_DIRECTION.clone() }, time: { value: 0 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      }`,
    fragmentShader: `
      varying vec3 world;
      uniform vec3 moon;
      uniform float time;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        float a=hash(vec3(i,0.)), b=hash(vec3(i+vec2(1.,0.),0.)), c=hash(vec3(i+vec2(0.,1.),0.)), d=hash(vec3(i+1.,0.));
        return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
      }
      void main() {
        vec3 d=normalize(world-cameraPosition);
        vec3 sky=mix(vec3(.045,.075,.14),vec3(.008,.016,.05),smoothstep(-.03,.55,d.y));
        // A faint warm glow from the villages along the horizon.
        sky+=vec3(.09,.06,.05)*exp(-abs(d.y)*22.)*.6;
        vec3 p=d*420.;
        vec3 cell=floor(p);
        float h=hash(cell);
        float star=step(.9935,h)*smoothstep(.22,.05,length(fract(p)-.5))*smoothstep(.03,.22,d.y);
        star*=.55+.45*sin(time*(1.5+h*3.)+h*40.);
        sky+=vec3(.9,.93,1.)*star*(.6+fract(h*91.)*1.2);
        float m=max(dot(d,moon),0.);
        // Lunar disc with a few darker maria, a soft halo and a wide glow.
        vec3 east=normalize(cross(vec3(0.,1.,0.),moon));
        vec3 north=cross(moon,east);
        vec2 face=vec2(dot(d,east),dot(d,north))*90.;
        float maria=noise(face*1.3+3.)*.6+noise(face*3.1)*.4;
        float disc=smoothstep(.99965,.99975,m);
        vec3 lunar=mix(vec3(1.,.98,.9),vec3(.78,.78,.74),smoothstep(.45,.75,maria));
        sky=mix(sky,lunar*1.25,disc);
        sky+=vec3(.55,.62,.8)*(pow(m,900.)*.55+pow(m,60.)*.18+pow(m,8.)*.06);
        vec2 cloud=d.xz/(max(d.y,.04)+.24)*3.;
        float n=noise(cloud+time*.01)*.6+noise(cloud*2.3)*.4;
        float clouds=smoothstep(.62,.8,n)*smoothstep(.02,.3,d.y)*.5;
        sky=mix(sky,vec3(.12,.14,.2)+vec3(.25,.28,.35)*pow(m,6.),clouds);
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(780, 32, 16), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

export class Snowfall extends Points<BufferGeometry, ShaderMaterial> {
  constructor(count = 2600, extent = 44, height = 22) {
    const positions: number[] = [];
    const phases: number[] = [];
    let seed = 91;
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      positions.push(random() * extent, random() * height, random() * extent);
      phases.push(random());
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('phase', new Float32BufferAttribute(phases, 1));
    super(
      geometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          time: { value: 0 },
          origin: { value: new Vector3() },
          extent: { value: new Vector3(extent, height, extent) },
          pixelScale: { value: 600 },
        },
        vertexShader: `
          attribute float phase;
          uniform float time;
          uniform vec3 origin;
          uniform vec3 extent;
          uniform float pixelScale;
          varying float fade;
          void main() {
            vec3 p=position;
            p.y-=time*(1.05+phase*.8);
            p.x+=time*.35+sin(time*.9+phase*6.283)*.45;
            p.z+=cos(time*.7+phase*9.)*.35;
            vec3 corner=origin-vec3(extent.x*.5,extent.y*.35,extent.z*.5);
            p=corner+mod(p-corner,extent);
            vec4 view=modelViewMatrix*vec4(p,1.);
            gl_Position=projectionMatrix*view;
            float size=.045+phase*.04;
            gl_PointSize=size*pixelScale/-view.z;
            fade=smoothstep(36.,6.,-view.z)*smoothstep(.2,1.2,-view.z);
          }`,
        fragmentShader: `
          varying float fade;
          void main() {
            float r=length(gl_PointCoord-.5);
            float a=smoothstep(.5,.15,r)*fade*.9;
            if(a<.01) discard;
            gl_FragColor=vec4(vec3(.92,.95,1.),a);
          }`,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  update(time: number, camera: Vector3, viewportHeight: number) {
    this.material.uniforms.time.value = time;
    this.material.uniforms.origin.value.copy(camera);
    this.material.uniforms.pixelScale.value = viewportHeight;
  }
}

export function snowman(seed: number) {
  const g = new Group();
  const snow = 0xf1f5fa;
  const coal = 0x1d1d20;
  const scarf = [0xc8312c, 0x2f8a4a, 0x2f5fb4][seed % 3];
  oval(g, snow, 0, 0.42, 0, 0.5, 0.45, 0.5);
  oval(g, snow, 0, 1.04, 0, 0.36, 0.33, 0.36);
  oval(g, snow, 0, 1.51, 0, 0.25, 0.24, 0.25);
  for (const side of [-1, 1]) oval(g, coal, side * 0.085, 1.58, 0.212, 0.032, 0.034, 0.024);
  rod(g, 0xe9772a, [0, 1.52, 0.22], [0.02, 1.5, 0.47], 0.038, true);
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.32;
    oval(g, coal, Math.sin(a) * 0.13, 1.42 - Math.cos(a) * 0.035, 0.205, 0.018, 0.018, 0.016);
  }
  for (const y of [0.92, 1.05, 1.18]) oval(g, coal, 0, y, 0.335 - Math.abs(y - 1.05) * 0.4, 0.035, 0.035, 0.024);
  drum(g, scarf, 0, 1.3, 0, 0.25, 0.085);
  box(g, scarf, 0.13, 1.14, 0.2, 0.09, 0.3, 0.035).rotation.z = 0.2;
  if (seed % 2) {
    drum(g, 0x18181c, 0, 1.72, 0, 0.27, 0.03);
    drum(g, 0x18181c, 0, 1.87, 0, 0.17, 0.3);
    drum(g, scarf, 0, 1.76, 0, 0.175, 0.05);
  } else {
    const bucket = drum(g, 0x8a8d90, 0, 1.79, -0.02, 0.17, 0.26, true);
    bucket.rotation.x = -0.15;
  }
  for (const side of [-1, 1]) {
    const start: [number, number, number] = [side * 0.3, 1.1, 0];
    const end: [number, number, number] = [side * 0.78, 1.38 + (seed % 3) * 0.06, 0.08];
    rod(g, 0x5a4330, start, end, 0.022, true);
    rod(g, 0x5a4330, [side * 0.65, 1.31, 0.06], [side * 0.74, 1.5, 0.05], 0.013, true);
  }
  return g;
}

export function santaHat() {
  const hat = new Group();
  const red = new MeshStandardMaterial({ color: 0xc8202a, roughness: 0.8 });
  const fur = new MeshStandardMaterial({ color: 0xf6f3ee, roughness: 1 });
  const cone = new Mesh(new ConeGeometry(0.2, 0.42, 18), red);
  cone.position.set(0, 0.21, -0.05);
  cone.rotation.x = -0.55;
  hat.add(cone);
  const brim = new Mesh(new TorusGeometry(0.19, 0.055, 10, 24), fur);
  brim.rotation.x = Math.PI / 2;
  brim.scale.set(1.05, 1, 1);
  hat.add(brim);
  const pompom = new Mesh(new SphereGeometry(0.065, 12, 10), fur);
  pompom.position.set(0, 0.36, -0.28);
  hat.add(pompom);
  hat.traverse((part) => {
    if (part instanceof Mesh) part.castShadow = true;
  });
  return hat;
}

export const iceMaterial = new MeshStandardMaterial({
  color: 0xcfeaf8,
  emissive: 0x2a5878,
  emissiveIntensity: 0.55,
  roughness: 0.05,
  metalness: 0.35,
  transparent: true,
  opacity: 0.82,
});

export function icePatch(length: number, halfWidth: number, seed: number) {
  const g = new Group();
  oval(g, iceMaterial, 0, 0.03, 0, halfWidth, 0.008, length / 2);
  for (let i = 0; i < 4; i++) {
    const z = ((i - 1.5) / 2) * length * 0.55;
    const x = Math.sin(seed * 3.1 + i * 2.3) * halfWidth * 0.45;
    oval(g, iceMaterial, x, 0.033, z, halfWidth * (0.55 + (i % 2) * 0.2), 0.006, length * 0.22);
  }
  for (let i = 0; i < 6; i++) {
    const streak = box(
      g,
      0xf4fbff,
      Math.sin(seed + i * 1.9) * halfWidth * 0.55,
      0.041,
      ((i - 2.5) / 3) * length * 0.42,
      0.04,
      0.004,
      0.5 + (i % 3) * 0.3,
    );
    streak.rotation.y = 0.35 + Math.sin(i * 4.2 + seed) * 0.3;
  }
  return g;
}

function glowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const lampPoolMaterial = new MeshBasicMaterial({
  map: glowTexture(),
  color: new Color(0xffb866).multiplyScalar(0.55),
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
});
const lampPoolGeometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const lampMaterial = new MeshStandardMaterial({
  color: 0xffe2a6,
  emissive: 0xffc15e,
  emissiveIntensity: 3,
});

// A lantern on the utility pole with a fake pool of light on the ground below.
export function poleLantern(parent: Group, x: number, y: number, z: number, towardRoad: Vector3) {
  const head = new Vector3(x, y + 5.3, z).addScaledVector(towardRoad, 0.85);
  rod(parent, 0x4a4842, [x, y + 5.55, z], [head.x, head.y + 0.25, head.z], 0.035);
  box(parent, 0x2e2d2a, head.x, head.y + 0.12, head.z, 0.4, 0.09, 0.3);
  box(parent, lampMaterial, head.x, head.y, head.z, 0.26, 0.11, 0.2);
  const pool = new Mesh(lampPoolGeometry, lampPoolMaterial);
  const ground = new Vector3(x, y, z).addScaledVector(towardRoad, 2.4);
  pool.position.set(ground.x, y + 0.06, ground.z);
  pool.scale.set(8.5, 1, 8.5);
  pool.renderOrder = 2;
  parent.add(pool);
}
