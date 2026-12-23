import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  PCFShadowMap,
  MathUtils,
  ACESFilmicToneMapping,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import mayorUrl from '../assets/mayor.png?url';
import scooterUrl from '../assets/yamaha-xmax.glb?url';
import neighborUrl from '../assets/neighbor-alternative.glb?url';
import sisterUrl from '../assets/sister.glb?url';
import unicornUrl from '../assets/unicorn.glb?url';
import sisterCartoonUrl from '../assets/sister-cartoon.glb?url';
import neighborCartoonUrl from '../assets/neighbor-alternative-cartoon.glb?url';
import mayorModelUrl from '../assets/mayor.glb?url';
import homeModelUrl from '../assets/test-home.glb?url';
import { useHomeModel } from './home';
import mayorCartoonUrl from '../assets/mayor-cartoon.glb?url';

/** Janka at home and the neighbour, drawn for the cartoon theme; loaded when the theme is first used. */
type CartoonPeople = { sister: GLTF; neighbor: GLTF; mayor: GLTF };
const loadCartoonPeople = async (loader: GLTFLoader): Promise<CartoonPeople> => {
  const [sister, neighbor, mayor] = await Promise.all([
    loadModel(loader, sisterCartoonUrl),
    loadModel(loader, neighborCartoonUrl),
    loadModel(loader, mayorCartoonUrl),
  ]);
  return { sister, neighbor, mayor };
};
import {
  box,
  canvasMaterial,
  drum,
  EggBasket,
  eggMesh,
  fuelCanister,
  house,
  makeExhaustFlame,
  neighborHouse,
  oval,
  person,
  pizzaBox,
  rod,
  sidecar,
  signMaterial,
  tree,
  setCartoonHead,
  withCartoonArt,
  withWinterArt,
} from './art';
import { bulb, twinkle } from './lights';
import { cartoonSky, donutShop, drawCartoonPoster, setToon } from './cartoon-art';
import { eggHouses, eggRoutePoints, eggSideRoads, eggTrees } from './egg-map';
import { circuitHouses, circuitSideRoads, circuitTrees } from './circuit-map';
import { villageSpecies, villageSpeciesFor } from './village-trees';
import { insideFootprint, routeDistance, sideStreets, tracedVillage, type Footprint } from './village';
import buildingsData from './houses/buildings.json';
import type { Building, HouseSpec } from './houses/kit';
import { onDescribedLot, specMap, villageHouses as kitVillage, withExtras } from './houses/village-houses';
import { roadClearance } from './houses/roads';
import type { Theme } from './theme';
import {
  icePatch,
  MOON_DIRECTION,
  NIGHT_FOG,
  nightSky,
  poleLantern,
  Snowfall,
  snowman,
} from './winter-art';
import { Neighbor } from './neighbor';
import { MayorAmbush } from './mayor';
import { HarryParty } from './harry-party';
import { loadModel } from './packed-asset';
import { Hippo } from './hippo';
import { Driver } from './driver';
import { drivers, type DriverId } from './driver-options';
import { dogFor, loadDog } from './dogs';
import { Sister } from './sister';
import { sledCourse } from './sledding/sled-course';
import { GrandmotherRacer } from './grandmother-racer';
import { busDriver, hayStop, parkedBus, siphon } from './bus-art';
import { MoatStage } from './moat-art';
import { MOAT_FIGHT_SETBACK, type MoatEncounter } from './moat';
import { racerHeight, racerLane } from './egg-race';
import {
  circuitRoute,
  direction,
  eggRoute,
  fuelStation,
  fuelTurnout,
  hippoSpot,
  mayorSpot,
  icePatches,
  type Hazard,
  type Leg,
  legPlan,
  neighborStop,
  pizzaCoins,
  pizzaRoute,
  RAMP_HALF_WIDTH,
  RAMP_HEIGHT,
  RAMP_LENGTH,
  TREE_FALL_DISTANCE,
  type Route,
} from './route';
import { REQUIRED_EGGS, type Ride, type Upgrade } from './ride';
import { windscreenDamage } from './repair-art';
import { buildVehicle, NitroTrail, scooterRig, vehiclePortrait, type VehicleAssets, type VehicleRig } from './vehicles';
import type { VehicleId } from './vehicle-specs';

// The real buildings of the village (OpenStreetMap footprints, src/houses/buildings.json) and the specs
// that describe them in detail (src/houses/specs/*.json, built by src/houses/kit.ts).
const houseSpecs = specMap(Object.values(import.meta.glob<HouseSpec>('./houses/specs/*.json', { eager: true, import: 'default' })));
const osmBuildings = withExtras(buildingsData as Building[], houseSpecs);
/** Story landmarks whose own model gives way to a described real building. */
const describedLandmarks = new Set<string>([...houseSpecs.values()].flatMap((s) => (s.landmark && s.landmark !== 'home' ? [s.landmark] : [])));

// Where the dog sits inside the sidecar group.
const DOG_IN_SIDECAR = new Vector3(0.785, 0.548, -0.21);

function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function grain(color: number, strength: number, repeat: number) {
  const size = 128,
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = rng(8723 + color);
  const image = ctx.createImageData(size, size);
  const channels = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const value =
        (random() - 0.5) * strength +
        Math.sin((x / size) * Math.PI * 4) * Math.cos((y / size) * Math.PI * 2) * strength * 0.32;
      channels.forEach((v, c) => (image.data[i + c] = v + value));
      image.data[i + 3] = 255;
    }
  ctx.putImageData(image, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.setScalar(repeat);
  tex.anisotropy = 4;
  return tex;
}

// Meshes are instanced per ground cell, so off-screen cells can be culled.
function bake(group: Group, cell = 68) {
  const replacement = new Group();
  const batches = new Map<string, { mesh: Mesh; matrices: Matrix4[] }>();
  group.updateMatrixWorld(true);
  group.traverse((object) => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const center = object.matrixWorld.elements;
    const column = Math.floor(center[12] / cell);
    const row = Math.floor(center[14] / (cell * 1.09));
    const key = `${object.geometry.id}/${object.material.id}/${column}/${row}`;
    const batch = batches.get(key) ?? { mesh: object, matrices: [] as Matrix4[] };
    batch.matrices.push(object.matrixWorld.clone());
    batches.set(key, batch);
  });
  for (const { mesh, matrices } of batches.values()) {
    const batch = new InstancedMesh(mesh.geometry, mesh.material, matrices.length);
    batch.receiveShadow = true;
    matrices.forEach((matrix, index) => batch.setMatrixAt(index, matrix));
    batch.computeBoundingSphere();
    replacement.add(batch);
  }
  return replacement;
}

function surfaceStrip(
  route: Route,
  group: Group,
  start: number,
  end: number,
  material: MeshStandardMaterial,
  width: (s: number) => number,
  y: number,
  turnout?: (s: number) => number,
) {
  const vertices: number[] = [],
    indices: number[] = [],
    uvs: number[] = [];
  const sides = 8;
  const rows = Math.max(2, Math.ceil((end - start) / 2));
  for (let i = 0; i <= rows; i++) {
    const s = MathUtils.lerp(start, end, i / rows);
    const half = width(s);
    for (let j = 0; j <= sides; j++) {
      const t = j / sides;
      const lane = MathUtils.lerp(-half - (turnout?.(s) ?? 0), half, t);
      const { position } = route.coord(s, lane, y);
      vertices.push(...position.toArray());
      uvs.push(lane * 0.19, s * 0.19);
      const a = i * (sides + 1) + j;
      if (i < rows && j < sides) indices.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const road = new Mesh(geo, material);
  road.receiveShadow = true;
  group.add(road);
}

export function sky() {
  const mat = new ShaderMaterial({
    side: DoubleSide,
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
        vec3 sky=mix(vec3(.71,.80,.77),vec3(.27,.53,.73),smoothstep(-.04,.64,d.y));
        vec3 sunDirection=normalize(vec3(-.69,.55,.44));
        float sun=max(dot(d,sunDirection),0.);
        sky=mix(sky,vec3(1.,.88,.59),pow(sun,9.)*.45+pow(sun,300.)*.45);
        vec2 cell=d.xz/(max(d.y,.04)+.24)*4.;
        float n=noise(cell)*.56+noise(cell*2.08)*.29+noise(cell*4.21)*.15;
        float clouds=smoothstep(.57,.76,n)*smoothstep(.015,.26,d.y)*.87;
        sky=mix(sky,vec3(.97,.94,.85),clouds);
        gl_FragColor=vec4(sky,1.);
      }`,
  });
  const mesh = new Mesh(new SphereGeometry(800, 32, 12), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

const roadPaint = new MeshStandardMaterial({ color: 0xeee7c3, roughness: 0.9 });
const water = new MeshStandardMaterial({ color: 0x3e7e80, roughness: 0.4, metalness: 0.22 });
// The moats never freeze: the jump still has to be made in winter.
const nightWater = new MeshStandardMaterial({ color: 0x24525e, roughness: 0.18, metalness: 0.35 });
const beamColor = 0x9b6239;
const rampColor = 0xb47c48;
function moatAndRamp(staticGroup: Group, signs: Group, route: Route, winter: boolean) {
  const drawn: Vector3[] = [];
  for (const moat of route.moats) {
    // A route over the same stream twice (the sled course) draws it, its ramps and its signs once.
    const where = route.coord(moat.at).position;
    if (drawn.some((other) => other.distanceTo(where) < 3)) continue;
    drawn.push(where);
    const span = new Group();
    const placement = route.coord(moat.at, 0, -0.17);
    span.position.copy(placement.position);
    span.rotation.y = placement.yaw;
    const half = route.halfWidth(moat.at);
    box(span, winter ? nightWater : water, 0, -0.055, 0, half * 2 + 37, 0.12, moat.gap);
    for (let j = 0; j < 20; j++) {
      const x = -16 + j * 1.65;
      box(
        span,
        winter ? (j % 3 ? 0x4c7f8c : 0x8fb4c0) : j % 3 ? 0x71a1a0 : 0x98b1a3,
        x,
        0.014,
        Math.sin(j * 2.2) * moat.gap * 0.32,
        0.46 + (j % 4) * 0.43,
        0.006,
        0.04,
      );
    }
    for (const sign of [-1, 1]) {
      box(span, winter ? 0xe6edf3 : 0x92745b, 0, -0.01, sign * (moat.gap / 2 + 0.065), half * 2 + 38, 0.28, 0.22);
      for (const x of [-half - 1.6, -half - 0.3, half + 0.3, half + 1.6]) {
        for (let j = 0; j < 4; j++)
          rod(
            span,
            winter ? 0x8c8463 : 0x68845b,
            [x, -0.1, sign * moat.gap * 0.47],
            [x + (j - 2) * 0.13, 0.37 + (j % 2) * 0.26, sign * (moat.gap * 0.44 + j * 0.08)],
            0.025,
            true,
          );
      }
    }
    staticGroup.add(span);
    for (const dir of [-1, 1]) {
      for (let j = 0; j < 11; j++) {
        const t = (j + 0.5) / 11;
        const s = moat.at - dir * (moat.gap / 2 + RAMP_LENGTH * (1 - t));
        const loc = route.coord(s, 0, t * RAMP_HEIGHT);
        const plank = box(
          staticGroup,
          j % 2 ? rampColor : beamColor,
          ...loc.position.toArray(),
          RAMP_HALF_WIDTH * 2,
          0.105,
          RAMP_LENGTH / 11 + 0.012,
        );
        plank.rotation.order = 'YXZ';
        plank.rotation.y = loc.yaw;
        plank.rotation.x = -dir * Math.atan2(RAMP_HEIGHT, RAMP_LENGTH);
        if (j >= 8) {
          for (const side of [-1, 1]) {
            const edge = route.coord(s, side * (RAMP_HALF_WIDTH - 0.21), t * RAMP_HEIGHT + 0.066);
            const marking = box(
              staticGroup,
              0xf5c464,
              ...edge.position.toArray(),
              0.25,
              0.04,
              RAMP_LENGTH / 11 + 0.01,
            );
            marking.rotation.copy(plank.rotation);
          }
        }
      }
      const at = moat.at - dir * (moat.gap / 2 + 12);
      for (const sign of [-1, 1]) {
        const mark = new Group();
        const loc = route.coord(at, sign * (half + 0.36), 0);
        mark.position.copy(loc.position);
        mark.rotation.y = loc.yaw;
        box(mark, 0x524d43, 0, 0.68, 0, 0.08, 1.36, 0.08);
        box(mark, 0x342c28, 0, 1.37, 0, 0.74, 0.58, 0.115);
        box(
          mark,
          signMaterial('SKOK', { color: '#352513', background: '#efb647' }),
          0,
          1.37,
          -dir * 0.065,
          0.71,
          0.5,
          0.032,
        );
        signs.add(mark);
      }
    }
  }
}

function orient(group: Group, route: Route, at: number, lane: number, angle = 0) {
  const loc = route.coord(at, lane);
  group.position.copy(loc.position);
  group.rotation.y = loc.yaw + angle;
}

function makeMayorBillboard(winter: boolean, cartoon = false) {
  const at = 81;
  const billboard = new Group();
  orient(billboard, eggRoute, at, -eggRoute.halfWidth(at) - 2.8, Math.PI * 0.74);

  const poster = new Image();
  const posterWidth = 654;
  const posterHeight = 598;
  const panelHeight = posterHeight + 150;
  const material = canvasMaterial(posterWidth, panelHeight, (ctx) => {
    ctx.fillStyle = '#091f32';
    ctx.fillRect(0, 0, posterWidth, panelHeight);
    ctx.fillStyle = '#fff8e6';
    ctx.font = 'bold 50px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Veselá je dedina,', posterWidth / 2, posterHeight + 44);
    ctx.fillText('ktorá volí Andina!', posterWidth / 2, posterHeight + 103);
    if (cartoon) {
      drawCartoonPoster(ctx, posterWidth, posterHeight);
      return;
    }
    poster.onload = () => {
      ctx.drawImage(poster, 0, 0, posterWidth, posterHeight);
      material.map!.needsUpdate = true;
    };
  });
  if (!cartoon) poster.src = mayorUrl;

  const width = 4.5;
  const height = (width * panelHeight) / posterWidth;
  const bottom = 1.15;
  for (const x of [-1.6, 1.6]) box(billboard, 0x686b63, x, 1, -0.12, 0.16, 2, 0.18);
  box(billboard, 0x434a46, 0, bottom + height / 2, 0, width + 0.12, height + 0.12, 0.15);
  const face = new Mesh(new PlaneGeometry(width, height), material);
  face.position.set(0, bottom + height / 2, 0.11);
  billboard.add(face);
  if (winter) {
    // Christmas lights run around the frame.
    const corners = [
      [-width / 2 - 0.08, bottom - 0.08],
      [width / 2 + 0.08, bottom - 0.08],
      [width / 2 + 0.08, bottom + height + 0.08],
      [-width / 2 - 0.08, bottom + height + 0.08],
    ];
    let count = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = corners[i],
        [bx, by] = corners[(i + 1) % 4];
      const steps = Math.round(Math.hypot(bx - ax, by - ay) / 0.26);
      for (let j = 0; j < steps; j++) {
        const t = j / steps;
        bulb(billboard, count++, MathUtils.lerp(ax, bx, t), MathUtils.lerp(ay, by, t), 0.13, 0.065);
      }
    }
    box(billboard, 0xf2f6fa, 0, bottom + height + 0.12, 0, width + 0.3, 0.1, 0.32);
  }
  return billboard;
}

/**
 * Instead of a filling station: an old coach parked on the verge, its driver selling fuel he siphons from
 * its tank. The spare canister by the bus is the player's to take (for two coins).
 */
function addFuelStation(source: Group, actors: Group, route: Route) {
  const bus = parkedBus();
  // Its left side, with the tank and the canisters, faces the road; the take spot is just before it.
  orient(bus, route, fuelStation.at, fuelStation.lane - 1.45);
  const can = siphon(bus);
  // With the actors, not the static scenery: it is merged, and the bus and the tractor swap by vehicle.
  actors.add(bus);
  actors.attach(can);
  const seller = busDriver();
  orient(seller.group, route, fuelStation.at + 2.4, fuelStation.lane + 0.55, Math.PI / 2 - 0.5);
  actors.add(seller.group);
  // A unicorn eats hay, not fuel: a villager with a tractor sells that instead (shown in its place).
  const hay = hayStop();
  orient(hay.group, route, fuelStation.at, fuelStation.lane - 1.45);
  actors.add(hay.group);
  actors.attach(hay.forSale);
  const farmer = busDriver('farmer');
  orient(farmer.group, route, fuelStation.at + 2.4, fuelStation.lane + 0.55, Math.PI / 2 - 0.5);
  actors.add(farmer.group);
  return { can, seller, bus, hay: hay.group, bale: hay.forSale, farmer };
}

function addNeighbor(source: Group, actors: Group, route: Route, neighbor: Neighbor) {
  const building = neighborHouse();
  orient(building, route, neighborStop.at, 12.35, -Math.PI / 2);
  source.add(building);

  neighbor.name = 'neighbor';
  orient(neighbor, route, neighborStop.at, neighborStop.lane, -Math.PI / 2);
  neighbor.position.y -= 0.02;
  actors.add(neighbor);

  const speaker = new Group();
  orient(speaker, route, neighborStop.at + 2.45, 5.84, -Math.PI / 2 + 0.14);
  box(speaker, 0x222522, 0, 0.55, 0, 0.77, 1.38, 0.46);
  box(speaker, 0x151b18, 0, 0.55, 0.24, 0.68, 1.26, 0.067);
  for (const [y, radius] of [
    [0.38, 0.238],
    [0.87, 0.164],
  ]) {
    for (const [z, r, color] of [
      [0.284, radius, 0x747c72],
      [0.307, radius * 0.87, 0x2d3530],
      [0.33, radius * 0.37, 0x66726a],
    ]) {
      const cone = drum(speaker, color, 0, y, z, r, 0.045);
      cone.rotation.x = Math.PI / 2;
    }
  }
  box(speaker, 0x9ca895, 0, 1.124, 0.283, 0.29, 0.031, 0.025);
  box(speaker, 0x343b35, 0.222, 1.113, 0.267, 0.095, 0.097, 0.038);
  source.add(speaker);
  const waveField = new Group();
  waveField.position.copy(speaker.position);
  waveField.rotation.copy(speaker.rotation);
  actors.add(waveField);
  const light = box(
    waveField,
    new MeshStandardMaterial({ color: 0xb7e79e, emissive: 0x7cb455, emissiveIntensity: 1.4 }),
    0.222,
    1.113,
    0.294,
    0.041,
    0.041,
    0.018,
  );
  const control = light.getWorldPosition(new Vector3());
  const arc = new TorusGeometry(1, 0.037, 8, 56, Math.PI * 0.77);
  const waves = Array.from({ length: 5 }, () => {
    const wave = new Mesh(
      arc,
      new MeshBasicMaterial({
        color: 0xe7d995,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    wave.rotation.z = Math.PI * 0.115;
    waveField.add(wave);
    return wave;
  });
  return { neighbor, waves, light, control };
}

type SceneScenery = {
  group: Group;
  actors: Group;
  homeActor: Sister;
  mirkaAtHome?: Sister;
  mirkaAsset?: GLTF;
  moatForeground: Group;
  focus: Map<string, Vector3>;
  fuelCan?: Group;
  /** The bus driver who sells the fuel. */
  fuelSeller?: ReturnType<typeof busDriver>;
  /** For the unicorn: the tractor, the bale for sale and the villager selling it, instead of the bus. */
  hayStop?: { site: Group; bale: Group; farmer: ReturnType<typeof busDriver>; bus: Group };
  neighbor?: ReturnType<typeof addNeighbor>;
  mayor?: MayorAmbush;
  /** Harry dancing on her garden table at house no. 185 (the real village routes). */
  harry?: HarryParty;
};
function scenery(route: Route, sister: Sister, theme: Theme, neighborModel?: Neighbor, mayorModel?: GLTF) {
  const built = withWinterArt(theme === 'winter', () =>
    withCartoonArt(theme === 'cartoon', () =>
      buildScenery(route, sister, theme === 'winter', theme === 'cartoon', neighborModel, mayorModel),
    ),
  );
  if (theme === 'cartoon') setToon(built.group, true);
  return built;
}

// Winter additions draw from their own random streams so every shared tree, house
// and pole keeps exactly the same place in both themes.
function buildScenery(
  route: Route,
  sister: Sister,
  winter: boolean,
  cartoon: boolean,
  neighborModel?: Neighbor,
  mayorModel?: GLTF,
) {
  const group = new Group(),
    actors = new Group(),
    source = new Group(),
    foreground = new Group(),
    focus = new Map<string, Vector3>();
  const sceneryAt = (at: number) => route.moats.some((moat) =>
    Math.abs(Math.abs(at - moat.at) - (moat.gap / 2 + MOAT_FIGHT_SETBACK)) < 12,
  ) ? foreground : source;
  const asphalt = new MeshStandardMaterial({
    map: grain(winter ? 0x6b6e70 : cartoon ? 0x8d8696 : 0x929285, cartoon ? 10 : 27, 1),
    roughness: winter ? 0.55 : 0.98,
  });
  const shoulder = new MeshStandardMaterial({
    map: grain(winter ? 0xd0d7df : cartoon ? 0xd9d4ca : 0xa6a086, cartoon ? 8 : 33, 1),
    roughness: 1,
  });
  const groundMaterial = new MeshStandardMaterial({
    map: grain(winter ? 0xe4eaf0 : cartoon ? 0x6cc24a : 0x798c52, winter ? 16 : cartoon ? 12 : 45, 105),
    roughness: 1,
  });
  // The circuit reaches further east and north than the egg route.
  // The sled course (src/sledding/sled-course.ts) runs down the egg route's hill and round the circuit.
  const sled = route === sledCourse;
  const loop = route === circuitRoute || sled;
  const groundGeometry = loop ? new PlaneGeometry(900, 940, 1, 470) : new PlaneGeometry(670, 840, 1, 420);
  groundGeometry.rotateX(-Math.PI / 2).translate(loop ? 80 : 13, -0.275, loop ? 290 : 331);
  const positions = groundGeometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, positions.getY(i) + route.terrainHeight(positions.getZ(i)));
  }
  groundGeometry.computeVertexNormals();
  const ground = new Mesh(groundGeometry, groundMaterial);
  ground.receiveShadow = true;
  group.add(ground);
  let edge = 0;
  const turnout = route === pizzaRoute ? fuelTurnout : undefined;
  for (const moat of route.moats) {
    const bank = moat.at - moat.gap / 2;
    surfaceStrip(route, group, edge, bank, asphalt, (s) => route.halfWidth(s), 0.027, turnout);
    surfaceStrip(route, group, edge, bank, shoulder, (s) => route.halfWidth(s) + 0.72, -0.035, turnout);
    edge = moat.at + moat.gap / 2;
  }
  surfaceStrip(route, group, edge, route.paintedLength, asphalt, (s) => route.halfWidth(s), 0.027);
  surfaceStrip(route, group, edge, route.paintedLength, shoulder, (s) => route.halfWidth(s) + 0.72, -0.035);
  const fuelStop = turnout ? addFuelStation(source, actors, route) : undefined;
  const fuelCan = fuelStop?.can;
  const fuelSeller = fuelStop?.seller;
  const hayStopScenery = fuelStop && { site: fuelStop.hay, bale: fuelStop.bale, farmer: fuelStop.farmer, bus: fuelStop.bus };
  const neighbor = neighborModel ? addNeighbor(source, actors, route, neighborModel) : undefined;
  // The egg route and the race circuit are traced from the real map: their houses, side streets and trees.
  const real = route === eggRoute || loop;
  const villageHouses = loop ? [...eggHouses, ...circuitHouses] : eggHouses;
  const villageTrees = loop ? [...eggTrees, ...circuitTrees] : eggTrees;
  // On the circuit the egg route south of the stream is a side street like the others.
  const villageStreets: [number, ...[number, number][]][] = sled
    ? [...eggSideRoads, ...circuitSideRoads, [4.2, ...eggRoutePoints.slice(4, 11)]]
    : loop
      ? [...eggSideRoads, ...circuitSideRoads, [3.4, ...eggRoutePoints.slice(11)]]
      : eggSideRoads;
  const reserved: { x: number; z: number; r: number }[] = [];
  const reserve = (at: number, lane: number, r: number) => {
    const { position } = route.coord(at, lane);
    reserved.push({ x: position.x, z: position.z, r });
  };
  if (neighbor) reserve(neighborStop.at, 12.35, 9);
  if (real && !sled) {
    reserve(81, -route.halfWidth(81) - 2.8, 4);
    // Gabina grazes on either verge, so keep both clear.
    reserve(hippoSpot.at, hippoSpot.lane, 5);
    reserve(hippoSpot.at, -hippoSpot.lane, 5);
  }
  // Andrej Vanderflit waits for voters in a bush just past his billboard.
  const mayor = real && mayorModel ? new MayorAmbush(route, mayorSpot, mayorModel, winter) : undefined;
  if (mayor) {
    actors.add(mayor);
    reserve(mayorSpot.at, mayorSpot.bushLane, 3.5);
    reserve(mayorSpot.at + 8, mayorSpot.bushLane - 6, 6);
  }
  const random = rng(route === pizzaRoute ? 583 : 1277);
  const dashGeometry = new BoxGeometry(0.125, 0.01, 2.4);
  for (let s = 5; s < route.paintedLength - 3; s += 7.8) {
    if (
      route.moats.some((m) => Math.abs(s - m.at) < m.gap / 2 + RAMP_LENGTH + 1) ||
      (real && s > route.moats[0].at) ||
      sled
    )
      continue;
    const dash = new Mesh(dashGeometry, roadPaint);
    const loc = route.coord(s, 0, 0.036);
    dash.position.copy(loc.position);
    dash.rotation.y = loc.yaw;
    source.add(dash);
  }

  for (const landmark of route.landmarks) {
    const { at, side, kind } = landmark;
    if (kind === 'bridge') {
      for (const dir of [-1, 1]) {
        const g = new Group();
        orient(g, route, at, dir * (route.halfWidth(at) + 0.21));
        box(g, 0x91968b, 0, 0.03, 0, 0.33, 0.15, 9.1);
        for (let i = 0; i < 6; i++) box(g, 0x356d9e, 0, 0.48, -4.3 + i * 1.7, 0.095, 0.99, 0.095);
        for (let j = 0; j < 3; j++) box(g, 0x3f79a9, 0, 0.37 + 0.29 * j, 0, 0.086, 0.08, 8.85);
        source.add(g);
      }
    } else if (kind === 'fence') {
      const g = new Group();
      for (let i = 0; i < 36; i++) {
        const loc = route.coord(at - 13 + i * 0.79, side * (route.halfWidth(at) + 0.81), 0.84);
        const post = box(g, i % 4 === 0 ? 0x595d46 : 0x827a62, ...loc.position.toArray(), 0.15, 1.67, 0.76);
        post.rotation.y = loc.yaw;
      }
      source.add(g);
    } else if (kind === 'fork') {
      // Striped guide posts on the grass between the two roads (home-to-grandmother-8.png).
      for (const [dAt, lane] of [
        [3, route.halfWidth(at) + 1.4],
        [9, route.halfWidth(at) + 3.2],
      ]) {
        const g = new Group();
        orient(g, route, at + dAt, side * lane);
        for (let i = 0; i < 6; i++) drum(g, i % 2 ? 0x1f1f1f : 0xe58a26, 0, 0.12 + i * 0.22, 0, 0.05, 0.22);
        source.add(g);
      }
    } else if (kind === 'notice') {
      const g = new Group();
      orient(g, route, at, side * 5, Math.PI * 0.13);
      for (const dir of [-1, 1]) box(g, 0x5e4d3e, dir * 0.8, 1.05, 0, 0.13, 2.1, 0.13);
      box(g, 0x584536, 0, 1.63, 0, 1.68, 0.78, 0.14);
      box(g, 0xf2e5bf, 0.09, 1.65, 0.085, 0.57, 0.45, 0.024);
      box(g, 0x76604a, 0, 2.13, 0, 1.96, 0.14, 0.53);
      source.add(g);
    } else {
      // In the cartoon theme the church gives way to the donut shop and its statue.
      const g = cartoon && kind === 'church' ? donutShop() : house(kind);
      const lane =
        side *
        (kind === 'home'
          ? 11
          : kind === 'hubert'
            ? 13
            : kind === 'grandmother'
              ? 10.1
              : kind === 'busstop'
                ? route.halfWidth(at) + 2.6
                : kind === 'pavilion'
                  ? 15
                  : kind === 'hall'
                    ? 13.5
                    : 12.6);
      orient(g, route, at, lane, (-side * Math.PI) / 2);
      // On the traced routes a described real building can stand in for the landmark's own model.
      const described = real && describedLandmarks.has(kind) && !(cartoon && kind === 'church');
      if (described) {
        // Nothing to place or keep clear: the house kit builds it with the rest of the village.
      } else if (landmark.place) {
        const [x, z, yaw] = landmark.place;
        g.position.set(x, route.terrainHeight(z), z);
        g.rotation.y = yaw;
        reserved.push({ x, z, r: 13 });
      } else {
        reserve(at, lane, kind === 'busstop' ? 3.5 : kind === 'grandmother' ? 7 : 9);
      }
      if (!described) source.add(g);
      if (kind === 'home' || kind === 'hubert' || kind === 'grandmother') {
        const actor = kind === 'home' ? sister : person(kind === 'hubert' ? 'seller' : 'grandmother');
        const standingLane = side * (route.halfWidth(at) + (kind === 'home' ? -0.46 : 0.94));
        orient(
          actor,
          route,
          at + (kind === 'home' ? 2 : 0),
          standingLane,
          (-side * Math.PI) / 2 + (kind === 'grandmother' || kind === 'hubert' ? -0.28 : 0.2),
        );
        actor.name = kind;
        actor.userData.restYaw = actor.rotation.y;
        if (actor instanceof Sister) actor.homePosition.copy(actor.position);
        actors.add(actor);
        focus.set(kind, actor.position.clone().add(new Vector3(0, 1.02, 0)));
        const paving = new Group();
        orient(paving, route, at, side * (route.halfWidth(at) + 2.25), (-side * Math.PI) / 2);
        box(paving, winter ? shoulder : 0xb6ab8e, 0, -0.015, 0, kind === 'hubert' ? 16 : 6.4, 0.15, 3.8);
        source.add(paving);
      }
    }
  }
  if (route === pizzaRoute) {
    for (const entry of [
      { at: 49, text: 'Dolné Otrokovce', strike: true },
      { at: 520, text: 'Horné Otrokovce', strike: false },
    ]) {
      const marker = new Group();
      orient(marker, route, entry.at, -route.halfWidth(entry.at) - 1.2);
      for (const sign of [-1, 1]) box(marker, 0x70716a, sign * 0.91, 1.28, 0, 0.074, 2.56, 0.074);
      box(marker, 0x555854, 0, 2.28, 0, 3.32, 1.05, 0.1);
      box(
        marker,
        signMaterial(entry.text, { border: true, strike: entry.strike }),
        0,
        2.28,
        -0.056,
        3.26,
        1.0,
        0.035,
      );
      source.add(marker);
    }
  }

  let footprints: Footprint[] = [];
  let harry: HarryParty | undefined;
  const toRoad = routeDistance(route);
  const nearStreet = (() => {
    const points: [number, number, number][] = [];
    if (real) {
      for (const [halfWidth, ...line] of villageStreets) {
        for (let i = 1; i < line.length; i++) {
          const [ax, az] = line[i - 1],
            [bx, bz] = line[i];
          const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
          for (let j = 0; j <= steps; j++) points.push([MathUtils.lerp(ax, bx, j / steps), MathUtils.lerp(az, bz, j / steps), halfWidth]);
        }
      }
    }
    return (x: number, z: number, margin: number) =>
      points.some(([px, pz, halfWidth]) => (px - x) ** 2 + (pz - z) ** 2 < (halfWidth + margin) ** 2);
  })();
  let described = (_x: number, _z: number) => false;
  if (real) {
    const keepOut = (x: number, z: number, radius: number) =>
      reserved.some((zone) => Math.hypot(zone.x - x, zone.z - z) < zone.r + radius * 0.7);
    // The real buildings near this route, moved clear of the (wider) game road where needed; their fences
    // and garden trees keep off the route and the side streets.
    const road = roadClearance(route, villageStreets);
    const buildings = osmBuildings
      .filter((b) => b.number !== '130' && toRoad(b.frame.x, b.frame.z).distance < 170)
      .map((b) => road.clearOfRoad(b));
    const kit = kitVillage(buildings, houseSpecs, {
      // The ground mesh lies 0.275 m below the route's terrain height (see groundGeometry above).
      terrain: (z) => route.terrainHeight(z) - 0.27,
      road,
      winter,
      cartoon,
      // Landmarks are seen from afar (the church above the egg route): always in full detail.
      detail: (b) => (houseSpecs.get(b.id)?.landmark || toRoad(b.frame.x, b.frame.z).distance < 48 ? 'full' : 'low'),
      skip: (b, spec) => {
        if (spec?.landmark && describedLandmarks.has(spec.landmark) && !(cartoon && spec.landmark === 'church')) return false;
        return keepOut(b.frame.x, b.frame.z, Math.hypot(b.frame.width, b.frame.depth) / 2);
      },
    });
    source.add(kit.group);
    // Harry (house no. 185) dances on a table in her front garden, between the house and the fence.
    const harryHouse = buildings.find((b) => b.id === 'n185');
    if (harryHouse && !houseSpecs.get('n185')?.shift) {
      const { x, z, yaw } = harryHouse.frame;
      const [lx, lz] = [-3, 7.3];
      harry = new HarryParty(winter, cartoon);
      harry.position.set(x + lx * Math.cos(yaw) + lz * Math.sin(yaw), 0, z - lx * Math.sin(yaw) + lz * Math.cos(yaw));
      harry.position.y = route.terrainHeight(harry.position.z) - 0.275;
      harry.rotation.y = yaw;
      actors.add(harry);
    }
    footprints = kit.footprints;
    described = onDescribedLot(buildings, houseSpecs);
    // Christmas lights under the front eaves of the houses by the road.
    if (winter) {
      let lights = 0;
      for (const { line, street } of kit.eaves) {
        if (street > 30 || lights > 2600) continue;
        const [a, b] = line;
        const steps = Math.max(2, Math.round(a.distanceTo(b) / 0.5));
        for (let j = 0; j <= steps; j++) {
          const p = a.clone().lerp(b, j / steps);
          bulb(source, lights++, p.x, p.y - Math.abs(Math.sin((j / steps) * Math.PI * 5)) * 0.07, p.z);
        }
      }
    }
    // Traced buildings OpenStreetMap does not have (sheds, garages, barns) keep their simple boxes.
    const covered = (x: number, z: number) =>
      insideFootprint(footprints, x, z, 2.5) || buildings.some((b) => Math.hypot(b.frame.x - x, b.frame.z - z) < 6);
    const village = tracedVillage(
      route,
      villageHouses.filter(([x, z]) => !covered(x, z)),
      (x, z, radius) => keepOut(x, z, radius) || insideFootprint(footprints, x, z, radius * 0.5),
      winter,
      cartoon,
    );
    footprints = [...footprints, ...village.footprints];
    source.add(village.group);
    group.add(sideStreets(route, villageStreets, winter ? shoulder : asphalt));
    // A hedge before grandmother's gate (home-to-grandmother-9.png).
    for (let j = 0; j < (loop ? 0 : 12); j++) {
      const at = 652 + j * 2.6;
      const loc = route.coord(at, route.halfWidth(at) + 1.5);
      oval(source, winter ? 0xeef3f7 : 0x5f7d45, loc.position.x, loc.position.y + 0.55, loc.position.z, 1.0, 0.85, 1.5);
      oval(source, winter ? 0x52684f : 0x4d6b3b, loc.position.x + 0.3, loc.position.y + 0.5, loc.position.z - 0.4, 0.9, 0.8, 1.4);
    }
    // The old willow across from the notice board (home-to-grandmother-10.png).
    const roadside = new Group();
    orient(roadside, eggRoute, 700, -eggRoute.halfWidth(700) - 2.5);
    rod(roadside, 0x75624c, [0, 0, 0], [0.15, 7.6, 0.38], 0.45, true);
    for (const dir of [-1, 1]) {
      rod(roadside, 0x75624c, [0, 2.5, 0], [dir * 1.05, 5.25, 0.25], 0.21, true);
      rod(roadside, 0x776551, [dir * 1.05, 5.25, 0.25], [dir * 2.6, 7.55, -0.25], 0.12, true);
      rod(roadside, 0x776551, [dir * 1.05, 5.25, 0.25], [dir * 0.78, 7.9, 1.27], 0.11, true);
      rod(roadside, 0x786952, [dir * 0.78, 7.0, 0.95], [dir * 1.4, 8.35, 1.8], 0.068, true);
    }
    if (!loop || sled) source.add(roadside);
    // Tall pines on the right after the bend (home-to-grandmother-4.png).
    for (const [at, lane, height] of [
      [226, 6.6, 11.5],
      [233, 8.4, 13],
      [240, 6.9, 12],
    ]) {
      const pine = tree(height, 1.9, 3, true, winter && at === 233);
      orient(pine, sled ? eggRoute : route, at, -lane);
      source.add(pine);
    }
  }

  for (let at = 63; at < route.paintedLength - 13; at += 33) {
    if (
      route.landmarks.some((p) => Math.abs(p.at - at) < 14) ||
      route.moats.some((p) => Math.abs(p.at - at) < 15)
    )
      continue;
    const side = at % 2 > 0 ? 1 : -1;
    if (turnout && side < 0 && at >= fuelStation.entry - 8 && at <= fuelStation.exit + 4) continue;
    const loc = route.coord(at, side * (route.halfWidth(at) + 2.48));
    if (insideFootprint(footprints, loc.position.x, loc.position.z, 0.6)) continue;
    const pole = box(source, 0x797367, loc.position.x, loc.position.y + 2.9, loc.position.z, 0.157, 6, 0.156);
    pole.rotation.z = (random() - 0.5) * 0.045;
    box(source, 0x635c50, loc.position.x, loc.position.y + 5.75, loc.position.z, 1.38, 0.092, 0.1);
    for (const x of [-0.5, 0.5])
      drum(source, 0x666d60, loc.position.x + x, loc.position.y + 5.87, loc.position.z, 0.065, 0.16);
    if (winter) {
      const towardRoad = loc.side.clone().multiplyScalar(-side);
      poleLantern(source, loc.position.x, loc.position.y, loc.position.z, towardRoad);
    }
  }

  const trees = Array.from({ length: 10 }, (_, i) =>
    tree(4.0 + i * 0.38, 1.32 + (i % 3) * 0.29, i, winter ? i % 2 === 0 : i % 4 === 0, winter && (i === 0 || i === 6)),
  );
  if (real) {
    // Trees where the satellite shows canopy, thinned further from the road; some are fruit trees, walnuts,
    // spruces, thujas or birches (src/village-trees.ts), the rest the generic broadleaf.
    const species = villageSpecies(winter);
    for (const [i, [x, z, shade]] of villageTrees.entries()) {
      const near = toRoad(x, z);
      const hash = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      if (near.distance > 120 && hash > 0.45) continue;
      if (near.distance < route.halfWidth(near.at) + 3.4) continue;
      if (insideFootprint(footprints, x, z, 1.6) || nearStreet(x, z, 1.4) || described(x, z)) continue;
      if (reserved.some((zone) => Math.hypot(zone.x - x, zone.z - z) < zone.r)) continue;
      if (route.moats.some((moat) => Math.abs(near.at - moat.at) < 10 && near.distance < 20)) continue;
      const kind = villageSpeciesFor(i, shade, near.distance);
      const variants = kind ? species[kind] : trees;
      const sample = variants[Math.floor(hash * 997) % variants.length].clone();
      sample.position.set(x, route.terrainHeight(z), z);
      sample.rotation.y = hash * 6.28;
      sample.scale.setScalar((kind ? 0.8 + (1 - shade) * 0.25 : 0.75 + (1 - shade) * 0.45) + hash * 0.25);
      sceneryAt(near.at).add(sample);
    }
  }
  for (let s = 7; s < route.length - 5; s += 5.8) {
    if (real) break;
    for (const sign of [-1, 1]) {
      if (turnout && sign < 0 && s >= fuelStation.entry - 5 && s <= fuelStation.exit + 4) continue;
      const clear =
        route.landmarks.some((p) => Math.abs(p.at - s) < (p.kind === 'fence' ? 8 : 17)) ||
        route.moats.some((p) => Math.abs(p.at - s) < 12);
      if (!clear && random() > 0.3) {
        const sample = trees[Math.floor(random() * trees.length)].clone();
        const lane = sign * (route.halfWidth(s) + 3.6 + random() * 11);
        orient(sample, route, s, lane, random() * 6.28);
        sample.scale.setScalar(0.66 + random() * 0.72);
        sceneryAt(s).add(sample);
      }
      if (random() > 0.13) {
        const sample = trees[Math.floor(random() * trees.length)].clone();
        orient(sample, route, s, sign * (22 + random() * 46), random() * 6.28);
        sceneryAt(s).add(sample);
      }
      for (let j = 0; j < 3; j++) {
        const field = route.coord(s + random() * 5, sign * (route.halfWidth(s) + 0.9 + random() * 2), -0.02);
        const green = (winter ? [0xeef2f6, 0xe2e8ee, 0xf4f7fa, 0xe8edf2] : [0x8c9a59, 0x6a8147, 0xb6a76c, 0x738a4b])[
          Math.floor(random() * 4)
        ];
        const leaf = box(
          source,
          green,
          field.position.x,
          field.position.y + 0.04,
          field.position.z,
          0.065 + random() * 0.08,
          0.14 + random() * 0.18,
          0.075,
        );
        leaf.rotation.z = (random() - 0.5) * 0.8;
        // Grass tufts are buried under the snow. Their random draws above still
        // happen, so the rest of the layout matches the classic theme.
        if (winter) leaf.removeFromParent();
      }
    }
  }

  for (let s = 0; s < route.length; s += 13) {
    const onVillage = !real && (s < 77 || s > 507);
    if (!onVillage || route.landmarks.some((p) => Math.abs(p.at - s) < 20)) continue;
    if (random() > 0.28) {
      const sign = random() > 0.47 ? 1 : -1;
      const g = house('village');
      orient(g, route, s, sign * (10.3 + random() * 5), -sign * Math.PI * 0.48);
      g.scale.setScalar(0.79 + random() * 0.2);
      sceneryAt(s).add(g);
    }
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 20; i++) {
      // The traced village spans about 600 m, so the egg route's hills stand beyond it.
      const x = real ? 25 + sign * ((loop && sign > 0 ? 500 : 390) + random() * 120) : sign * (sign < 0 ? 120 : 174) + sign * random() * 100;
      const z = real ? -220 + i * 48 : -30 + i * 39;
      oval(
        source,
        (winter
          ? [0xcdd6df, 0xc3ccd6, 0xd6dee6, 0xbfc9d3]
          : cartoon
            ? [0x7cc25a, 0x8ccf62, 0x70b552, 0x93d46c]
            : [0x788365, 0x748468, 0x818b6d, 0x829077])[i % 4],
        x,
        -9 + route.terrainHeight(z),
        z,
        30 + random() * 40,
        14 + random() * 21,
        42 + random() * 75,
      );
    }
  }
  if (real) {
    for (let i = 0; i < 14; i++) {
      const x = -280 + i * 50 + random() * 20;
      for (const z of [-260, 760]) {
        oval(
          source,
          (winter ? [0xcdd6df, 0xc3ccd6, 0xd6dee6] : cartoon ? [0x7cc25a, 0x8ccf62, 0x70b552] : [0x788365, 0x748468, 0x818b6d])[i % 3],
          x,
          -9 + route.terrainHeight(z),
          z,
          40 + random() * 30,
          16 + random() * 20,
          30 + random() * 30,
        );
      }
    }
  }
  if (winter) {
    const festive = rng(route === pizzaRoute ? 4211 : 7703);
    const hazards = Object.values(legPlan).filter((plan) => plan.route === route).flatMap((plan) => plan.hazards);
    let count = 0;
    for (let at = 38; at < route.paintedLength - 20; at += 41 + festive() * 14) {
      const side = count % 2 ? 1 : -1;
      if (
        route.landmarks.some((p) => Math.abs(p.at - at) < 15) ||
        route.moats.some((p) => Math.abs(p.at - at) < 17) ||
        hazards.some((h) => Math.abs(h.at - at) < 5 && Math.sign(h.lane) === side) ||
        (turnout && side < 0 && at >= fuelStation.entry - 8 && at <= fuelStation.exit + 4)
      )
        continue;
      const lane = side * (route.halfWidth(at) + 1.55 + festive() * 1.2);
      const spot = route.coord(at, lane).position;
      if (insideFootprint(footprints, spot.x, spot.z, 1) || nearStreet(spot.x, spot.z, 1)) continue;
      const figure = snowman(count++);
      orient(figure, route, at, lane, -side * Math.PI / 2 + (festive() - 0.5) * 0.9);
      figure.position.y -= 0.12;
      figure.scale.setScalar(0.9 + festive() * 0.25);
      sceneryAt(at).add(figure);
    }
    for (const [i, patch] of (icePatches.get(route) ?? []).entries()) {
      const ice = icePatch(patch.length, patch.halfWidth, i);
      orient(ice, route, patch.at, patch.lane);
      ice.rotation.order = 'YXZ';
      ice.rotation.x = -Math.atan(route.grade(patch.at));
      source.add(ice);
    }
  }
  moatAndRamp(source, foreground, route, winter);
  const moatForeground = bake(foreground);
  // The traced village spreads trees over the whole map: larger cells keep draw calls down.
  group.add(bake(source, real ? 150 : 68), moatForeground, actors);
  return { group, actors, homeActor: sister, moatForeground, focus, fuelCan, fuelSeller, hayStop: hayStopScenery, neighbor, mayor, harry } satisfies SceneScenery;
}

export function eventScenery(leg: Leg, theme: Theme) {
  return hazardScenery(legPlan[leg].route, legPlan[leg].hazards, theme, leg === 'outbound');
}

/** Potholes and falling trees along a route, and the pizza route's coins. */
export function hazardScenery(route: Route, hazards: Hazard[], theme: Theme, withCoins = false) {
  const stage = new Group();
  const holes: Group[] = [];
  const trees: { log: Group; at: number; side: number }[] = [];
  for (const hazard of hazards) {
    if (hazard.kind === 'tree') {
      const base = new Group(),
        log = withWinterArt(theme === 'winter', () => tree(5.25, 0.98, 2));
      const sign = Math.sign(hazard.lane);
      const baseLane = sign * (Math.abs(hazard.lane) + hazard.width + 0.54);
      orient(base, route, hazard.at, baseLane);
      log.rotation.z = 0.023 * sign;
      base.add(log);
      stage.add(base);
      trees.push({ log, at: hazard.at, side: sign });
    } else {
      const hole = new Group();
      orient(hole, route, hazard.at, hazard.lane);
      const x = hazard.width;
      oval(hole, 0x56514a, 0, 0.041, 0, x * 1.16, 0.016, 1.04);
      oval(hole, 0x282e2a, 0, 0.057, 0, x, 0.011, 0.89);
      oval(hole, 0x363a36, x * 0.09, 0.065, -0.14, x * 0.72, 0.008, 0.52);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const mark = box(
          hole,
          0x534e46,
          Math.cos(a) * x * 0.97,
          0.06,
          Math.sin(a) * 0.95,
          0.11 + (i % 3) * 0.08,
          0.015,
          0.11,
        );
        mark.rotation.y = -a;
      }
      holes.push(hole);
      stage.add(hole);
    }
  }
  const coins = new Map<string, Group>();
  if (withCoins) {
    const gold = new MeshStandardMaterial({
      color: 0xffbc41,
      emissive: 0x6b3511,
      emissiveIntensity: 0.42,
      metalness: 0.38,
      roughness: 0.37,
    });
    const edgeGold = new MeshStandardMaterial({
      color: 0xffe094,
      emissive: 0x9b5817,
      emissiveIntensity: 0.44,
      metalness: 0.28,
      roughness: 0.3,
    });
    for (const coin of pizzaCoins) {
      const g = new Group();
      const mesh = drum(g, gold, 0, 0, 0, 0.27, 0.078);
      mesh.rotation.x = Math.PI / 2;
      for (const d of [-1, 1]) {
        const rim = new Mesh(new TorusGeometry(0.221, 0.022, 8, 24), edgeGold);
        rim.position.z = d * 0.047;
        g.add(rim);
        box(g, edgeGold, 0, 0, d * 0.047, 0.073, 0.253, 0.023);
      }
      orient(g, route, coin.at, coin.lane);
      g.position.y = 0.54;
      stage.add(g);
      coins.set(coin.id, g);
    }
  }
  if (theme === 'cartoon') setToon(stage, true);
  return { stage, trees, coins, holes };
}

export const EGG_HANDOFF_GROWTH_END = 6.35;
export const EGG_HANDOFF_DURATION = 9.1;
export const SPEAKER_OFF_TIME = 2.16;
/** How long Gabina takes to gallop across the road. */
export const HIPPO_RUN_TIME = 1.7;
export type Shot =
  | 'ride'
  | 'home'
  | 'hubert'
  | 'grandmother'
  | 'upgrade'
  | 'home-gift'
  | 'home-handoff'
  | 'eggs-handoff'
  | 'egg-race-intro'
  | 'street'
  | 'tasting'
  | 'neighbor';

type LoadDriverAsset = (id: DriverId, cartoon?: boolean) => Promise<GLTF>;
export type RealmKind = 'pizza' | 'eggs' | 'circuit' | 'sled';
const realmKind = (leg: Leg): RealmKind => (legPlan[leg].route === eggRoute ? 'eggs' : 'pizza');
const SUN_OFFSET = new Vector3(-15, 23, 11);
const MOON_OFFSET = MOON_DIRECTION.clone().multiplyScalar(32);

/** Sky, fog and light colours of a theme; the story world and the race scene share them. */
export function themeAtmosphere(theme: Theme) {
  const winter = theme === 'winter';
  const cartoon = theme === 'cartoon';
  return {
    haze: winter ? NIGHT_FOG : cartoon ? 0xa9d6f0 : 0xbdd2d3,
    fogDensity: winter ? 0.0068 : cartoon ? 0.0024 : 0.0036,
    sky: (winter ? 'night' : cartoon ? 'cartoon' : 'day') as 'night' | 'cartoon' | 'day',
    sun: winter ? 0xa8bde6 : cartoon ? 0xfff7e6 : 0xffe5b3,
    sunIntensity: winter ? 1.15 : cartoon ? 2.3 : 2.5,
    ambient: winter ? 0x5a6c9c : cartoon ? 0xe0f0ff : 0xc0d9e8,
    ground: winter ? 0x262c3c : cartoon ? 0xa8c890 : 0xa19976,
    ambientIntensity: winter ? 1.45 : cartoon ? 2.3 : 2.05,
    fill: winter ? 0x7b8cc0 : 0xfff0d7,
    fillIntensity: winter ? 0.42 : cartoon ? 0.35 : 0.24,
    lightOffset: winter ? MOON_OFFSET : SUN_OFFSET,
  };
}

async function makeDriver(id: DriverId, loadAsset: LoadDriverAsset, cartoon = false) {
  const [asset, mirka] = await Promise.all([
    loadAsset(id, cartoon),
    id === 'janka' ? loadAsset('mirka', cartoon) : null,
  ]);
  return { id, model: new Driver(asset, id), mirka };
}

export class World {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(65, 1, 0.045, 790);
  private readonly sky = sky();
  private readonly winterSky = nightSky();
  private readonly cartoonSky = cartoonSky();
  private readonly snowfall = new Snowfall();
  private readonly sunlight = new DirectionalLight(0xffe5b3, 2.5);
  private readonly ambient = new HemisphereLight(0xc0d9e8, 0xa19976, 2.05);
  private readonly fill = new AmbientLight(0xfff0d7, 0.24);
  private readonly lightOffset = SUN_OFFSET.clone();
  private readonly headlight = new SpotLight(0xfff0d2, 30, 46, 0.52, 0.65, 1);
  private theme: Theme;
  private readonly rig = new Group();
  private readonly body = new Group();
  private driver: Driver;
  private currentDriver: DriverId;
  private dogRequest = 0;
  private readonly driverModels = new Map<string, ReturnType<typeof makeDriver>>();
  private upgrade: Upgrade | null = null;
  private readonly grandmotherRacer = new GrandmotherRacer();
  private readonly hippo = new Hippo();
  // Gabina's side of the road (her lane) and her run across it.
  private hippoLane = hippoSpot.lane;
  private hippoRunning: { from: number; to: number; t: number } | null = null;
  private hippoYaw = 0;
  private readonly driverPosition = new Vector3();
  private readonly cargo = pizzaBox();
  private readonly eggs = new EggBasket();
  private readonly heldBasket = new EggBasket();
  private readonly snack = eggMesh();
  private readonly fallenEgg = eggMesh();
  private readonly dropOrigin = new Vector3();
  private readonly dropDirection = new Vector3();
  private dropTime = 2;
  private readonly exhaustFlame = makeExhaustFlame();
  private readonly wrappedGift = new Group();
  private readonly ray = new Raycaster();
  private projectionShot: Shot | null = null;
  private vehicle: VehicleRig;
  /** An untouched copy of the scooter for the race mode, which needs one per player. */
  private readonly scooterTemplate: Object3D;
  private readonly vehicleRigs = new Map<VehicleId, VehicleRig>();
  private readonly frontRest = { position: new Vector3(), scale: new Vector3(1, 1, 1) };
  private readonly trail = new NitroTrail();
  private readonly windscreen = windscreenDamage();
  private readonly passenger;
  private readonly moatStage;
  private readonly billboards: Partial<Record<Theme, Group>> = {};
  private readonly realms: Partial<Record<Theme, Partial<Record<RealmKind, SceneScenery>>>> = {};
  private readonly assetUses = new Map<GLTF, number>();
  private cartoonPeople?: CartoonPeople;
  private mirka: GLTF | null = null;
  private reactions: ReturnType<typeof eventScenery>;
  private activeLeg: Leg = 'outbound';
  private active: SceneScenery;
  private readonly look = new Vector3();
  private heading = new Quaternion();
  private ready = false;
  private clock = 0;
  private lastShot: Shot | null = null;
  private orbitAngle = 0;

  static async create(canvas: HTMLCanvasElement, preferredDriver: DriverId, theme: Theme, vehicle: VehicleId) {
    const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const assets = new Map<string, Promise<GLTF>>();
    const loadAsset: LoadDriverAsset = (id, cartoon = false) => {
      const url = (cartoon && drivers[id].cartoon) || drivers[id].url;
      const cached = assets.get(url);
      if (cached) return cached;
      const pending = loadModel(loader, url).catch((error: unknown) => {
        assets.delete(url);
        throw error;
      });
      assets.set(url, pending);
      return pending;
    };
    const [scooter, driver, neighbor, sister, unicorn, mayor, cartoonPeople, home] = await Promise.all([
      loadModel(loader, scooterUrl),
      makeDriver(preferredDriver, loadAsset, theme === 'cartoon').catch((error: unknown) => {
        if (preferredDriver === 'janko') throw error;
        console.warn('Vybraného vodiča sa nepodarilo načítať.', error);
        return makeDriver('janko', loadAsset, theme === 'cartoon');
      }),
      loadModel(loader, neighborUrl),
      loadModel(loader, sisterUrl),
      loadModel(loader, unicornUrl),
      loadModel(loader, mayorModelUrl),
      theme === 'cartoon' ? loadCartoonPeople(loader) : undefined,
      // Our house; if it cannot be loaded, the house built in code stands in.
      loadModel(loader, homeModelUrl).catch((error: unknown) => {
        console.warn('Model domu sa nepodarilo načítať.', error);
        return null;
      }),
    ]);
    if (home) useHomeModel(home.scene);
    const world = new World(renderer, scooter.scene, driver, neighbor, sister, mayor, loadAsset, theme, { unicorn }, cartoonPeople);
    try {
      world.selectVehicle(vehicle);
    } catch (error) {
      // A vehicle that fails to build should not stop the game: ride the scooter instead.
      console.warn('Vybrané vozidlo sa nepodarilo pripraviť.', error);
    }
    return world;
  }

  private constructor(
    renderer: WebGLRenderer,
    scooter: Object3D,
    driver: Awaited<ReturnType<typeof makeDriver>>,
    private readonly neighborAsset: GLTF,
    private readonly sisterAsset: GLTF,
    private readonly mayorAsset: GLTF,
    private readonly loadDriverAsset: LoadDriverAsset,
    theme: Theme,
    private readonly vehicleAssets: VehicleAssets,
    cartoonPeople?: CartoonPeople,
  ) {
    this.renderer = renderer;
    this.cartoonPeople = cartoonPeople;
    this.theme = theme;
    this.scooterTemplate = clone(scooter);
    this.vehicle = scooterRig(scooter);
    this.vehicleRigs.set('scooter', this.vehicle);
    this.driver = driver.model;
    this.currentDriver = driver.id;
    this.driverModels.set(this.driverKey(driver.id), Promise.resolve(driver));
    const nodes = new Map<string, Object3D>();
    scooter.traverse((node) => nodes.set(node.userData.name ?? node.name, node));
    const named = (name: string) => {
      const node = nodes.get(name);
      if (!node) throw new Error(`Scooter asset is missing "${name}"`);
      return node;
    };
    this.passenger = sidecar(named('Sidecar front mount').position, named('Sidecar rear mount').position);
    this.moatStage = new MoatStage(this.rig, this.passenger);
    void this.syncDog();
    this.scene.add(this.moatStage);
    this.realmSetup();
    this.mirka = driver.mirka;
    this.realm(theme, 'eggs');
    this.active = this.realm(theme, 'pizza');
    this.reactions = eventScenery('outbound', theme);
    this.moatStage.setFestive(theme === 'winter');
    this.moatStage.cartoon = theme === 'cartoon';
    this.hippo.setFestive(theme === 'winter');
    this.applyAtmosphere();
    this.scene.add(this.active.group, this.reactions.stage);
    new ResizeObserver(() => this.resize()).observe(this.renderer.domElement);
    this.resize();
  }

  private realmSetup() {
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene.background = new Color(0xbdd2d3);
    this.scene.fog = new FogExp2(0xbdd2d3, 0.0036);
    this.scene.add(
      this.sky,
      this.winterSky,
      this.cartoonSky,
      this.snowfall,
      this.ambient,
      this.fill,
      this.sunlight,
      this.sunlight.target,
    );
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sunlight.shadow.camera, {
      left: -14,
      right: 14,
      top: 14,
      bottom: -14,
      near: 0.5,
      far: 78,
    });
    this.sunlight.shadow.normalBias = 0.035;
    this.sunlight.shadow.bias = -0.00015;
    this.scene.add(this.rig, this.grandmotherRacer, this.hippo);
    this.scene.add(this.heldBasket, this.snack, this.fallenEgg);
    this.rig.add(this.body);
    this.body.add(this.vehicle.root, this.driver, this.passenger.group);
    this.body.traverse((node) => {
      if (node instanceof Mesh) {
        const mat = node.material;
        node.castShadow = !(mat instanceof MeshStandardMaterial && mat.transparent);
        node.receiveShadow = true;
      }
    });
    box(this.cargo, 0x595343, -0.13, 0.076, 0, 0.023, 0.007, 0.365);
    box(this.cargo, 0x595343, 0.13, 0.076, 0, 0.023, 0.007, 0.365);
    this.cargo.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    this.eggs.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    this.body.add(this.cargo, this.eggs, this.exhaustFlame, this.headlight, this.headlight.target);
    this.scene.add(this.trail);
    this.mountVehicle();

    const wrapping = 0xb43e42,
      ribbon = 0xf5c969;
    box(this.wrappedGift, 0x2d443a, 0, 0.1, 0, 0.84, 0.2, 0.84);
    box(this.wrappedGift, wrapping, 0, 0.45, 0, 0.58, 0.48, 0.54);
    box(this.wrappedGift, 0xc84846, 0, 0.676, 0, 0.61, 0.09, 0.57);
    box(this.wrappedGift, ribbon, 0, 0.727, 0, 0.63, 0.018, 0.116);
    box(this.wrappedGift, ribbon, 0, 0.729, 0, 0.12, 0.02, 0.59);
    box(this.wrappedGift, ribbon, 0, 0.46, 0.277, 0.12, 0.46, 0.015);
    box(this.wrappedGift, ribbon, 0.296, 0.46, 0, 0.014, 0.46, 0.12);
    for (const dir of [-1, 1]) {
      const bow = oval(this.wrappedGift, ribbon, dir * 0.088, 0.774, 0, 0.103, 0.045, 0.04);
      bow.rotation.z = dir * 0.44;
    }
    this.scene.add(this.wrappedGift);
    this.wrappedGift.visible = false;
  }

  private resize() {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.85 ? 73 : 63;
    this.camera.updateProjectionMatrix();
    this.projectionShot = null;
  }

  setLeg(leg: Leg, upgrade: Upgrade | null) {
    this.moatStage.finish();
    this.active.moatForeground.visible = this.reactions.stage.visible = true;
    this.dropTime = 2;
    const prepared = this.realm(this.theme, realmKind(leg));
    if (this.active !== prepared) {
      this.active.group.removeFromParent();
      this.active = prepared;
      this.scene.add(prepared.group);
    }
    if (this.activeLeg !== leg) {
      this.reactions.stage.removeFromParent();
      this.reactions = eventScenery(leg, this.theme);
      this.scene.add(this.reactions.stage);
      this.activeLeg = leg;
    }
    this.placeBillboard();
    this.active.mayor?.reset();
    this.hippoRunning = null;
    this.hippoLane = leg === 'eggs-return' ? -hippoSpot.lane : hippoSpot.lane;
    this.hippoYaw = eggRoute.coord(hippoSpot.at).yaw + (leg === 'eggs-return' ? 0.18 : Math.PI - 0.18);
    this.setUpgrade(upgrade);
    this.orbitAngle = 0;
    this.ready = false;
  }

  get currentTheme() {
    return this.theme;
  }

  /** Swaps the environment in place. The ride, the camera and every character stay as they are. */
  async setTheme(theme: Theme) {
    if (theme === this.theme) return;
    if (theme === 'cartoon') this.cartoonPeople ??= await loadCartoonPeople(new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
    this.theme = theme;
    const next = this.realm(theme, realmKind(this.activeLeg));
    next.moatForeground.visible = this.active.moatForeground.visible;
    this.active.group.removeFromParent();
    this.active = next;
    this.scene.add(next.group);
    const stageVisible = this.reactions.stage.visible;
    this.reactions.stage.removeFromParent();
    this.reactions = eventScenery(this.activeLeg, theme);
    this.reactions.stage.visible = stageVisible;
    this.scene.add(this.reactions.stage);
    this.placeBillboard();
    this.moatStage.setFestive(theme === 'winter');
    this.moatStage.cartoon = theme === 'cartoon';
    this.hippo.setFestive(theme === 'winter');
    this.applyAtmosphere();
    void this.syncDog();
    // Switch to or from the driver's cartoon model; the rest of the ride carries on meanwhile.
    void this.selectDriver(this.currentDriver, this.upgrade).catch((error: unknown) =>
      console.warn('Vodiča pre túto tému sa nepodarilo načítať.', error),
    );
  }

  private realm(theme: Theme, kind: RealmKind) {
    const realms = (this.realms[theme] ??= {});
    let realm = realms[kind];
    if (!realm) {
      const cartoon = theme === 'cartoon' && this.cartoonPeople;
      let neighbor: Neighbor | undefined;
      if (kind !== 'pizza' && kind !== 'sled') neighbor = new Neighbor(this.useAsset(cartoon ? cartoon.neighbor : this.neighborAsset));
      const sister = new Sister(cartoon ? cartoon.sister : this.sisterAsset);
      const mayor = kind === 'eggs' ? this.useAsset(cartoon ? cartoon.mayor : this.mayorAsset) : undefined;
      const route = kind === 'eggs' ? eggRoute : kind === 'circuit' ? circuitRoute : kind === 'sled' ? sledCourse : pizzaRoute;
      realm = scenery(route, sister, theme, neighbor, mayor);
      realms[kind] = realm;
      this.placeResident(realm, theme);
      if (theme === 'cartoon') setToon(realm.actors, true);
    }
    return realm;
  }

  private placeBillboard() {
    for (const board of Object.values(this.billboards)) board.removeFromParent();
    if (this.activeLeg !== 'eggs' && this.activeLeg !== 'eggs-return') return;
    let board = this.billboards[this.theme];
    if (!board) {
      board = makeMayorBillboard(this.theme === 'winter', this.theme === 'cartoon');
      if (this.theme === 'cartoon') setToon(board, true);
      this.billboards[this.theme] = board;
    }
    this.active.group.add(board);
  }

  private applyAtmosphere() {
    const look = themeAtmosphere(this.theme);
    (this.scene.background as Color).setHex(look.haze);
    const fog = this.scene.fog as FogExp2;
    fog.color.setHex(look.haze);
    fog.density = look.fogDensity;
    this.sky.visible = look.sky === 'day';
    this.cartoonSky.visible = look.sky === 'cartoon';
    this.winterSky.visible = this.snowfall.visible = this.headlight.visible = look.sky === 'night';
    this.sunlight.color.setHex(look.sun);
    this.sunlight.intensity = look.sunIntensity;
    this.ambient.color.setHex(look.ambient);
    this.ambient.groundColor.setHex(look.ground);
    this.ambient.intensity = look.ambientIntensity;
    this.fill.color.setHex(look.fill);
    this.fill.intensity = look.fillIntensity;
    this.lightOffset.copy(look.lightOffset);
    this.syncToon();
  }

  /** Characters, vehicles and props shared by all themes take toon shading in the cartoon theme. */
  private syncToon() {
    const on = this.theme === 'cartoon';
    for (const part of [
      this.rig,
      this.driver,
      this.grandmotherRacer,
      this.hippo,
      this.moatStage,
      this.wrappedGift,
      this.heldBasket,
      this.snack,
      this.fallenEgg,
    ])
      setToon(part, on);
    setCartoonHead(this.grandmotherRacer.head, on);
  }

  private atmosphere(camera: Vector3) {
    this.sky.position.copy(camera);
    this.winterSky.position.copy(camera);
    this.cartoonSky.position.copy(camera);
    if (this.theme !== 'winter') return;
    this.winterSky.material.uniforms.time.value = this.clock;
    this.snowfall.update(this.clock, camera, this.renderer.domElement.clientHeight || 600);
    twinkle(this.clock);
  }

  get vehicleId() {
    return this.vehicle.id;
  }

  get vehicleSound() {
    return this.vehicle.sound;
  }

  private vehicleRig(id: VehicleId) {
    let rig = this.vehicleRigs.get(id);
    if (!rig) {
      rig = buildVehicle(id as Exclude<VehicleId, 'scooter'>, this.vehicleAssets);
      this.vehicleRigs.set(id, rig);
    }
    return rig;
  }

  /** A new driver model of its own, for the race mode; it matches the current theme. */
  async createDriver(id: DriverId) {
    return (await makeDriver(id, this.loadDriverAsset, this.theme === 'cartoon' && !!drivers[id].cartoon)).model;
  }

  /** A new vehicle of its own, for the race mode. */
  createVehicle(id: VehicleId) {
    const rig =
      id === 'scooter' ? scooterRig(clone(this.scooterTemplate)) : buildVehicle(id, this.vehicleAssets);
    rig.root.traverse((node) => {
      if (node instanceof Mesh) {
        node.castShadow = true;
        node.receiveShadow = true;
      }
    });
    if (rig.carrier) rig.carrier.visible = false;
    return rig;
  }

  /** A copy of the neighbour for the race mode, in the current theme's look. */
  createNeighbor(): GLTF {
    const asset = this.theme === 'cartoon' && this.cartoonPeople ? this.cartoonPeople.neighbor : this.neighborAsset;
    return { ...asset, scene: clone(asset.scene) as Group };
  }

  /** A copy of the mayor for the race mode, in the current theme's look. */
  createMayor(): GLTF {
    const asset = this.theme === 'cartoon' && this.cartoonPeople ? this.cartoonPeople.mayor : this.mayorAsset;
    return { ...asset, scene: clone(asset.scene) as Group };
  }

  /** A copy of the sister (Mirka if she is loaded) for the race mode, in the current theme's look. */
  createSister() {
    const cartoon = this.theme === 'cartoon' && this.cartoonPeople;
    return new Sister(this.mirka ?? (cartoon ? cartoon.sister : this.sisterAsset));
  }

  private borrowed: { realm: SceneScenery; foreground: boolean } | null = null;

  /** Lends a route's scenery, without its people, to the race scene. Give it back with `returnScenery`. */
  borrowScenery(kind: Exclude<RealmKind, 'pizza'> = 'eggs', theme: Theme = this.theme) {
    const realm = this.realm(theme, kind);
    this.borrowed = { realm, foreground: realm.moatForeground.visible };
    realm.actors.visible = false;
    realm.moatForeground.visible = true;
    return realm.group;
  }

  returnScenery() {
    if (!this.borrowed) return;
    const { realm, foreground } = this.borrowed;
    realm.actors.visible = true;
    realm.moatForeground.visible = foreground;
    realm.group.removeFromParent();
    if (realm === this.active) this.scene.add(realm.group);
    this.borrowed = null;
    this.ready = false;
  }

  /** Brings the canvas size and pixel ratio back after the race mode drew on it. */
  refreshSize() {
    this.renderer.setScissorTest(false);
    this.resize();
    const canvas = this.renderer.domElement;
    this.renderer.setViewport(0, 0, canvas.clientWidth, canvas.clientHeight);
  }

  vehiclePortrait(id: VehicleId) {
    return vehiclePortrait(this.renderer, this.vehicleRig(id));
  }

  /** Swaps the vehicle under the driver; the ride, cargo and dog carry over. */
  selectVehicle(id: VehicleId) {
    if (id === this.vehicle.id) return;
    const next = this.vehicleRig(id);
    this.vehicle.root.removeFromParent();
    this.restoreFrontWheel();
    this.body.add(next.root);
    this.vehicle = next;
    this.mountVehicle();
    this.showCarrier();
    this.syncToon();
  }

  /** The tractor's trailer and the vacuum's bag appear only while the dog rides along. */
  private showCarrier() {
    if (this.vehicle.carrier) this.vehicle.carrier.visible = this.passenger.group.visible;
  }

  private restoreFrontWheel() {
    const wheel = this.vehicle.frontWheel;
    if (!wheel) return;
    wheel.position.copy(this.frontRest.position);
    wheel.scale.copy(this.frontRest.scale);
    wheel.rotation.z = 0;
  }

  private mountVehicle() {
    const v = this.vehicle;
    v.glass.add(this.windscreen.cracks, this.windscreen.patch);
    this.cargo.position.copy(v.pizza.position);
    this.cargo.rotation.x = v.pizza.tilt;
    this.eggs.position.copy(v.eggs);
    this.exhaustFlame.position.copy(v.exhaust);
    this.headlight.position.copy(v.headlight);
    this.headlight.target.position.set(v.headlight.x, 0.1, v.headlight.z + 12);
    if (v.dogSeat) this.passenger.group.position.copy(v.dogSeat).sub(DOG_IN_SIDECAR);
    else this.passenger.group.position.set(0, 0, 0);
    this.passenger.shell.visible = !v.dogSeat;
    this.moatStage.seat.copy(v.seat);
    if (v.frontWheel) {
      this.frontRest.position.copy(v.frontWheel.position);
      this.frontRest.scale.copy(v.frontWheel.scale);
    }
  }

  /** The mayor leaps out of his bush towards a rider coming from `sign`. */
  mayorOut(sign: number) {
    this.active.mayor?.jumpOut(sign);
  }

  /** The rider caught the mayor: he sails into the field. */
  mayorHit() {
    this.active.mayor?.knockOver();
  }

  /** The rider got by; the mayor's leaflet is now on their screen. */
  mayorMiss() {
    this.active.mayor?.handOver();
  }

  /** Gabina gallops across the road to the other verge. */
  hippoRun() {
    if (this.hippoRunning) return;
    this.hippoRunning = { from: this.hippoLane, to: -this.hippoLane, t: 0 };
  }

  private animateHippo(dt: number) {
    const run = this.hippoRunning;
    if (run) {
      run.t = Math.min(1, run.t + dt / HIPPO_RUN_TIME);
      this.hippoLane = MathUtils.lerp(run.from, run.to, run.t);
      if (run.t >= 1) this.hippoRunning = null;
    }
    const spot = eggRoute.coord(hippoSpot.at, this.hippoLane);
    // Past the shoulder the field lies lower than the road.
    const verge = MathUtils.smoothstep(Math.abs(this.hippoLane), eggRoute.halfWidth(hippoSpot.at) + 0.4, eggRoute.halfWidth(hippoSpot.at) + 1);
    // Running: face across the road. Grazing: face the rider coming towards her, along the verge.
    const across = spot.yaw + (run ? Math.sign(run.to - run.from) : 1) * (Math.PI / 2);
    const graze = spot.yaw + (this.activeLeg === 'eggs-return' ? 0.18 : Math.PI - 0.18);
    const target = run ? across : graze;
    const turn = Math.atan2(Math.sin(target - this.hippoYaw), Math.cos(target - this.hippoYaw));
    this.hippoYaw += turn * (1 - Math.exp(-dt * (run ? 14 : 4)));
    this.hippo.rotation.y = this.hippoYaw;
    this.hippo.setGrass(!run);
    const gap = spot.position.distanceTo(this.rig.position);
    const bounce = this.hippo.pose(this.clock, 1 - MathUtils.smoothstep(gap, 9, 24), run ? 1 : 0);
    this.hippo.position.copy(spot.position);
    this.hippo.position.y += bounce - 0.25 * verge;
  }

  setUpgrade(upgrade: Upgrade | null) {
    this.upgrade = upgrade;
    this.driver.setHelmet(upgrade === 'helmet' && (this.activeLeg !== 'neighbor' || this.currentDriver === 'janka'));
    this.passenger.group.visible = upgrade === 'sidecar';
    this.showCarrier();
  }

  get driverId() {
    return this.currentDriver;
  }

  /** Drivers with a cartoon model use it in the cartoon theme. */
  private driverKey(id: DriverId) {
    return this.theme === 'cartoon' && drivers[id].cartoon ? `${id}/cartoon` : id;
  }

  private loadDriver(id: DriverId) {
    const key = this.driverKey(id);
    const cached = this.driverModels.get(key);
    if (cached) return cached;
    const model = makeDriver(id, this.loadDriverAsset, key.endsWith('/cartoon')).catch((error: unknown) => {
      this.driverModels.delete(key);
      throw error;
    });
    this.driverModels.set(key, model);
    return model;
  }

  async driverPortrait(id: DriverId) {
    return (await this.loadDriver(id)).model.portrait(this.renderer);
  }

  async selectDriver(id: DriverId, upgrade: Upgrade | null) {
    const { model: next, mirka } = await this.loadDriver(id);
    if (next === this.driver) return;
    next.position.copy(this.driver.position);
    // Only the heading carries over, as a plain yaw. Copying the quaternion would let three.js read a
    // heading past 90° back as (π, y', π), and the frame, which sets only rotation.y, would then leave
    // the new driver mirrored: facing backwards on the seat and walking the wrong way.
    next.rotation.set(0, this.driver.rotation.y, 0);
    this.driver.parent?.add(next);
    this.driver.removeFromParent();
    this.driver = next;
    this.currentDriver = id;
    this.mirka = mirka;
    void this.syncDog();
    for (const [theme, realms] of Object.entries(this.realms)) {
      for (const realm of Object.values(realms)) {
        this.placeResident(realm, theme as Theme);
        if (theme === 'cartoon') setToon(realm.actors, true);
      }
    }
    this.setUpgrade(upgrade);
    this.syncToon();
  }

  /** Mato brings Ela and Luky brings Penny to the sidecar; the others ride with Raya. */
  private async syncDog() {
    const request = ++this.dogRequest;
    const dog = await loadDog(dogFor(this.currentDriver), this.theme === 'cartoon').catch((error: unknown) => {
      console.warn('Psa sa nepodarilo načítať.', error);
      return null;
    });
    if (request !== this.dogRequest) return;
    this.passenger.setDog(dog);
    this.syncToon();
  }

  /** The first user of a model takes its scene; later users get a skeleton-aware copy. */
  private useAsset(asset: GLTF): GLTF {
    const uses = this.assetUses.get(asset) ?? 0;
    this.assetUses.set(asset, uses + 1);
    return uses ? { ...asset, scene: clone(asset.scene) as Group } : asset;
  }

  private placeResident(realm: SceneScenery, theme: Theme) {
    const home = realm.homeActor;
    let resident = home;
    if (this.mirka) {
      // The loaded Mirka matches the current theme; other themes keep theirs until shown again.
      const stale = theme === this.theme && realm.mirkaAsset !== this.mirka;
      if (!realm.mirkaAtHome || stale) {
        realm.mirkaAtHome?.removeFromParent();
        realm.mirkaAsset = this.mirka;
        const alternate = new Sister(this.mirka);
        alternate.name = home.name;
        alternate.homePosition.copy(home.homePosition);
        alternate.position.copy(home.homePosition);
        alternate.userData.restYaw = home.userData.restYaw;
        alternate.rotation.y = home.userData.restYaw;
        realm.mirkaAtHome = alternate;
      }
      resident = realm.mirkaAtHome;
    }
    if (resident.parent === realm.actors) return;
    realm.actors.getObjectByName('home')?.removeFromParent();
    realm.actors.add(resident);
  }

  quotePoint(speaker: 'home' | 'grandmother' | 'driver' | 'racer' | 'dog' | 'mayor' | 'busdriver' | 'farmer' | 'harry') {
    if (speaker === 'harry') return this.active.harry?.quotePoint(this.camera) ?? null;
    if (speaker === 'mayor') {
      const mayor = this.active.mayor?.speaker;
      if (!mayor?.visible) return null;
      // Lying in the grass, his voice comes from his head, wherever that ended up.
      const head = mayor.getObjectByName('Head');
      const point = head ? head.getWorldPosition(new Vector3()).add(new Vector3(0, 0.45, 0)) : mayor.localToWorld(new Vector3(0, 1.95, 0));
      point.project(this.camera);
      // Once he is behind the camera his bubble would wander across the screen.
      return point.z < 1 ? point : null;
    }
    // Whoever sells fuel (or hay to unicorn riders) at the stop.
    if (speaker === 'busdriver' && this.vehicleId === 'unicorn') speaker = 'farmer';
    if (speaker === 'racer') return this.grandmotherRacer.localToWorld(new Vector3(0, 1.59, 0)).project(this.camera);
    if (speaker === 'dog') {
      return this.passenger.dog.localToWorld(new Vector3(0, 0.62, 0.05))
        .project(this.moatStage.visible ? this.moatStage.camera : this.camera);
    }
    const actor = speaker === 'driver' ? this.driver : this.active.actors.getObjectByName(speaker);
    // At the moat the fight has its own camera.
    const camera = this.moatStage.visible ? this.moatStage.camera : this.camera;
    return actor ? actor.localToWorld(new Vector3(0, 1.79, 0)).project(camera) : null;
  }

  get cruiserDistance() {
    return this.grandmotherRacer.position.distanceTo(this.driver.getWorldPosition(this.driverPosition));
  }

  private animateRacer(ride: Ride, shot: Shot, introTime: number, handoffTime: number | null, driving: boolean) {
    const racer = this.grandmotherRacer;
    const race = ride.race;
    const celebrating = shot === 'eggs-handoff' && !!race?.finished;
    racer.visible = !!race && (shot === 'ride' || shot === 'egg-race-intro' || celebrating);
    const grandmother = this.active.actors.getObjectByName('grandmother');
    if (grandmother) grandmother.visible = !race;
    if (!racer.visible || !race) return;
    racer.setNitro(driving && shot === 'ride' ? race.boost : 0, this.clock);
    const route = ride.data.route;
    if (race.finished || celebrating) {
      const parked = route.coord(ride.data.finish - 1.28, -0.7, 0.036);
      racer.position.copy(parked.position);
      racer.rotation.set(0, parked.yaw + 0.52, -0.075);
      const driver = route.coord(ride.at, ride.lane).position;
      racer.pose(0, 0, Math.max(0, (handoffTime ?? 0) - 4.12), racer.worldToLocal(driver));
      return;
    }

    const entering = shot === 'egg-race-intro';
    const start = ride.data.start;
    const approach = 1 - MathUtils.smoothstep(introTime, 0.24, 2.82);
    const at = entering ? start + approach * 11.6 : race.at;
    const lane = racerLane(at) + (entering ? approach * 1.04 : 0);
    const height = racerHeight(at);
    const point = route.coord(at, lane, height + 0.038);
    const pitch = (racerHeight(at - 0.35) - racerHeight(at + 0.35)) / 0.7 - route.grade(at);
    racer.position.copy(point.position);
    racer.rotation.set(-Math.atan(pitch), point.yaw + Math.PI, 0, 'YXZ');
    racer.pose(entering ? (1 - approach) * 11.6 : start - at, 0);
  }

  private animateNeighbor(route: Route, dt: number, time: number | null, speakerOn: boolean) {
    const setup = this.active.neighbor;
    if (!setup) return;
    const { neighbor, light, control } = setup;
    light.visible = speakerOn;
    const step = MathUtils.smoothstep(time ?? 0, 0.08, 1.62);
    const walking = step > 0 && step < 1;
    const pace = walking ? Math.sin(Math.PI * step) * 0.45 + 0.55 : 0;
    const spot = route.coord(neighborStop.at + step * 2.59, neighborStop.lane - step * 0.24, -0.02);
    neighbor.position.copy(spot.position);
    const turnToWalk = MathUtils.smoothstep(time ?? 0, 0, 0.32);
    const turnToSwitch = MathUtils.smoothstep(time ?? 0, 1.33, 1.77);
    const faceSwitch = Math.atan2(control.x - spot.position.x, control.z - spot.position.z);
    neighbor.rotation.y = MathUtils.lerp(
      spot.yaw - (Math.PI / 2) * (1 - turnToWalk),
      faceSwitch,
      turnToSwitch,
    );
    neighbor.updateMatrixWorld(true);
    const press =
      MathUtils.smoothstep(time ?? 0, 1.7, SPEAKER_OFF_TIME) *
      (1 - MathUtils.smoothstep(time ?? 0, SPEAKER_OFF_TIME + 0.12, 2.77));
    neighbor.pose(dt, step * 22, pace, control, press);
  }

  dropEgg(ride: Ride) {
    this.eggs.getWorldPosition(this.dropOrigin);
    const side = ride.data.route.coord(ride.at).side;
    this.dropDirection.copy(side).multiplyScalar(ride.eggs % 2 ? -0.78 : 0.78);
    this.dropDirection.addScaledVector(ride.data.route.coord(ride.at).tangent, ride.sign * 1.65);
    this.dropTime = 0;
  }

  private animateHandoff(daughter: Sister, ride: Ride, time: number, camera: Vector3, dt: number) {
    const home = daughter.homePosition;
    const source = this.eggs.getWorldPosition(new Vector3());
    const side = ride.data.route.coord(ride.at).side;
    const destination = source.clone().addScaledVector(side, -0.51);
    destination.z += 0.11;
    destination.y = home.y + 0.026;
    const walk = MathUtils.smoothstep(time, 0.05, 2.45);
    daughter.position.copy(home).lerp(destination, walk);
    const walking = walk > 0 && walk < 1;
    const path = destination.clone().sub(home);
    const walkYaw = Math.atan2(path.x, path.z);
    const pickYaw = Math.atan2(source.x - destination.x, source.z - destination.z);
    const showYaw = Math.atan2(camera.x - daughter.position.x, camera.z - daughter.position.z);
    const pickTurn = MathUtils.smoothstep(time, 1.85, 2.65);
    const showTurn = MathUtils.smoothstep(time, 3.18, 3.95) * 0.75;
    daughter.rotation.y =
      walkYaw +
      Math.atan2(Math.sin(pickYaw - walkYaw), Math.cos(pickYaw - walkYaw)) * pickTurn +
      Math.atan2(Math.sin(showYaw - pickYaw), Math.cos(showYaw - pickYaw)) * showTurn;
    daughter.updateMatrixWorld(true);

    const reach = MathUtils.smoothstep(time, 2.3, 2.92);
    const lift = MathUtils.smoothstep(time, 2.92, 3.65);
    const handBasket = daughter.worldToLocal(source.clone()).lerp(new Vector3(0, 0.99, 0.27), lift);
    const raising = MathUtils.smoothstep(time, 3.98, 4.65);
    const lowering = MathUtils.smoothstep(time, 4.88, 5.34);
    const bite = raising * (1 - lowering);
    const chew = time > 4.68 && time < 5.62 ? Math.sin((time - 4.68) * 24) : 0;
    const growth =
      MathUtils.smoothstep(time, 5.15, 5.9) +
      Math.sin((time - 5.15) * 12) *
        MathUtils.smoothstep(time, 5.15, 5.35) *
        (1 - MathUtils.smoothstep(time, 5.38, EGG_HANDOFF_GROWTH_END)) *
        0.14;
    const pace = walking
      ? MathUtils.smoothstep(time, 0.05, 0.36) * (1 - MathUtils.smoothstep(time, 2.06, 2.45))
      : 0;
    daughter.pose(dt, walk * 28, pace, growth, { basket: handBasket, reach, lift, bite, chew });
    this.eggs.visible = time < 2.92;
    this.heldBasket.visible = time >= 2.92;
    this.heldBasket.position.copy(daughter.localToWorld(handBasket));
    this.heldBasket.rotation.y = MathUtils.lerp(this.rig.rotation.y, daughter.rotation.y, lift);
    this.heldBasket.setCount(ride.eggs - Number(time >= 4.04));
    this.snack.visible = time >= 4.04 && time < 4.72;
    if (this.snack.visible) this.snack.position.copy(daughter.localToWorld(daughter.eggGrip(new Vector3())));
  }

  isGiftAt(x: number, y: number) {
    if (!this.wrappedGift.visible) return false;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(
      new Vector2((2 * (x - rect.left)) / rect.width - 1, 1 - (2 * (y - rect.top)) / rect.height),
      this.camera,
    );
    return this.ray.intersectObject(this.wrappedGift, true).length > 0;
  }

  splash(encounter: MoatEncounter) {
    this.moatStage.splash(encounter);
  }

  renderMoat(ride: Ride, encounter: MoatEncounter, dt: number) {
    this.grandmotherRacer.visible = false;
    this.active.moatForeground.visible = encounter.dog;
    this.reactions.stage.visible = encounter.dog;
    this.exhaustFlame.visible = this.fallenEgg.visible = false;
    this.body.rotation.set(0, 0, 0);
    this.body.position.y = 0;
    this.setUpgrade(encounter.dog || encounter.withDog ? 'sidecar' : ride.upgrade && 'helmet');
    this.moatStage.render(ride, encounter, dt, this.camera.aspect, this.driver);
    this.clock += Math.min(0.1, dt);
    this.atmosphere(this.moatStage.camera.position);
    this.sunlight.target.position.copy(this.rig.position);
    this.sunlight.position.copy(this.rig.position).add(this.lightOffset);
    this.renderer.render(this.scene, this.moatStage.camera);
  }

  render(
    ride: Ride,
    shot: Shot,
    dt: number,
    {
      carryingPizza,
      carryingEggs,
      handoffTime,
      raceIntroTime,
      speakerOn,
      speakerSwitchTime,
      cakeBite,
      driving,
      cameraTurn,
    }: {
      carryingPizza: boolean;
      carryingEggs: boolean;
      handoffTime: number | null;
      raceIntroTime: number;
      speakerOn: boolean;
      speakerSwitchTime: number | null;
      cakeBite: { time: number; homemade: boolean } | null;
      driving: boolean;
      cameraTurn: number;
    },
  ) {
    if (this.moatStage.visible) {
      this.moatStage.finish();
      this.setUpgrade(ride.upgrade);
      this.active.moatForeground.visible = this.reactions.stage.visible = true;
      this.ready = false;
    }
    this.clock += Math.min(0.1, dt);
    this.animateRacer(ride, shot, raceIntroTime, handoffTime, driving);
    // Gabina grazes beside the egg route only when the dog rides along.
    this.hippo.visible =
      (this.activeLeg === 'eggs' || this.activeLeg === 'eggs-return') && this.passenger.group.visible;
    if (this.hippo.visible) this.animateHippo(dt);
    this.active.mayor?.update(dt);
    this.active.harry?.update(dt);
    this.animateNeighbor(ride.data.route, dt, speakerSwitchTime, speakerOn);
    for (const [i, wave] of (this.active.neighbor?.waves ?? []).entries()) {
      wave.visible = speakerOn;
      if (!speakerOn) continue;
      const pulse = (this.clock * 0.77 + i / 5) % 1;
      wave.position.set(0, 0.59, 0.37 + pulse * 4.8);
      wave.scale.set(0.34 + pulse * 1.25, 0.28 + pulse * 1.24, 1);
      wave.material.opacity = Math.sin(Math.PI * pulse) * (1 - 0.42 * pulse) * 0.92;
    }
    this.cargo.visible = carryingPizza;
    this.eggs.visible = carryingEggs;
    this.eggs.setCount(ride.eggs);
    this.heldBasket.visible = this.snack.visible = false;
    if (driving) this.dropTime += dt;
    this.fallenEgg.visible = this.dropTime < 1.25;
    if (this.fallenEgg.visible) {
      const t = this.dropTime;
      this.fallenEgg.position.copy(this.dropOrigin).addScaledVector(this.dropDirection, Math.min(t, 0.62));
      const floor = ride.data.route.terrainHeight(this.fallenEgg.position.z) + 0.056;
      const fall = this.dropOrigin.y + 0.12 + t * 1.1 - 4.9 * t * t;
      this.fallenEgg.position.y = Math.max(
        floor + (fall < floor ? Math.max(0, 0.075 - (t - 0.58) ** 2 * 1.6) : 0),
        fall,
      );
      this.fallenEgg.rotation.set(t * 7, t * 2.8, t * 9);
    }
    // The unicorn's stop is the hay seller with his tractor; every other vehicle's is the bus.
    const hay = this.vehicleId === 'unicorn';
    const forSale = ride.leg !== 'outbound' || (ride.needsFuel && !ride.carryingFuel);
    if (this.active.fuelCan) this.active.fuelCan.visible = !hay && forSale;
    const stop = this.active.hayStop;
    if (stop) {
      stop.site.visible = stop.farmer.group.visible = hay;
      stop.bus.visible = this.active.fuelSeller!.group.visible = !hay;
      stop.bale.visible = hay && forSale;
    }
    // The seller beckons while the player could still buy from him.
    (hay ? stop?.farmer : this.active.fuelSeller)?.wave(ride.fuelOffer ? 1 : 0, this.clock);
    this.driver.carryHay = hay;
    const grandmotherBasket = this.active.actors.getObjectByName(this.eggs.name);
    if (grandmotherBasket) grandmotherBasket.visible = !carryingEggs;
    const sellerCargo = this.active.actors.getObjectByName('Krabica s pizzou');
    if (sellerCargo) sellerCargo.visible = !carryingPizza;
    this.exhaustFlame.visible = driving && ride.boosting && this.vehicle.nitro === 'flame';
    if (this.exhaustFlame.visible) {
      this.exhaustFlame.scale.set(
        0.91 + Math.sin(this.clock * 54) * 0.17,
        0.94 + Math.sin(this.clock * 46) * 0.14,
        0.9 + Math.sin(this.clock * 42) * 0.26,
      );
    }
    const momentum = (ride.speed * dt) / 0.28;
    for (const wheel of this.vehicle.wheels) wheel.rotation.x += (ride.speed * dt) / this.vehicle.wheelRadius;
    const repair = ride.repair;
    const wheelDamage =
      ride.damage === 'wheel' ? 1 - (repair ? MathUtils.smoothstep(repair.progress, 0.66, 0.85) : 0) : 0;
    const bent = this.vehicle.frontWheel;
    if (bent) {
      bent.rotation.z = wheelDamage * 0.29;
      bent.scale.copy(this.frontRest.scale).multiply(new Vector3(1, 1 - wheelDamage * 0.33, 1 - wheelDamage * 0.13));
      bent.position.copy(this.frontRest.position);
      bent.position.y -= wheelDamage * 0.047;
    }
    this.windscreen.cracks.visible = ride.damage === 'glass' || ride.glassPatched;
    this.windscreen.patch.visible =
      ride.damage !== 'glass' ? ride.glassPatched : !!repair && repair.progress >= 0.81;
    this.passenger.wheel.rotation.x += momentum;
    for (const { node, factor } of this.vehicle.steering) node.rotation.y = ride.steer * factor;
    const road = ride.data.route,
      sign = direction(ride.leg);
    const routePoint = road.coord(ride.at, ride.lane, ride.height + 0.041);
    const riderYaw = routePoint.yaw + (sign < 0 ? Math.PI : 0);
    const foot = ride.foot;
    const driverParent = foot ? this.scene : this.body;
    if (this.driver.parent !== driverParent) driverParent.add(this.driver);
    let walkingPoint: typeof routePoint | undefined;
    if (foot) {
      const turnout = road === pizzaRoute && foot.lane < 0 ? fuelTurnout(foot.at) : 0;
      const verge = Math.abs(foot.lane) - road.halfWidth(foot.at) - turnout;
      const floor =
        0.027 -
        0.062 * MathUtils.smoothstep(verge, -0.07, 0.18) -
        0.24 * MathUtils.smoothstep(verge, 0.6, 0.9);
      walkingPoint = road.coord(foot.at, foot.lane, floor);
      this.driver.position.copy(walkingPoint.position);
      this.driver.rotation.y = walkingPoint.yaw + (sign < 0 ? Math.PI : 0) + foot.facing;
    } else {
      this.driver.position.copy(this.vehicle.seat);
      this.driver.rotation.y = 0;
    }
    this.rig.position.copy(routePoint.position);
    const fishtail = ride.slide * 0.09 + (ride.onIce ? Math.sin(this.clock * 17) * 0.025 : 0);
    const aimYaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), riderYaw - ride.steer * 0.105 + fishtail);
    if (!this.ready) this.heading.copy(aimYaw);
    this.heading.slerp(aimYaw, 1 - Math.exp(-7 * dt));
    this.rig.quaternion.copy(this.heading);
    this.body.rotation.z = MathUtils.damp(
      this.body.rotation.z,
      ride.steer * (this.passenger.group.visible && !this.vehicle.dogSeat ? 0.08 : this.vehicle.lean),
      8,
      dt,
    );
    this.body.rotation.x = MathUtils.damp(this.body.rotation.x, -ride.slope, 10, dt);
    this.body.position.y =
      ride.recovery * Math.sin(this.clock * 45) * 0.045 + this.vehicle.animate(this.clock, ride.speed, ride.steer);
    this.driver.pose(driving || cakeBite ? dt : 0, foot, repair, ride.carryingFuel);
    if (!foot) {
      this.driver.straddle(this.vehicle.legSpread, this.vehicle.legDangle);
      if (this.vehicle.alwaysGrip || Math.abs(ride.steer) > 0.02) {
        this.driver.followHandlebar(this.vehicle.handlebar, this.vehicle.gripSpread);
      }
    }
    this.vehicle.root.updateMatrixWorld(true);
    const nozzle = this.vehicle.root.localToWorld(this.vehicle.exhaust.clone());
    const back = new Vector3(0, 0, -1).applyQuaternion(this.rig.quaternion);
    const carry = back.clone().multiplyScalar(-ride.speed);
    this.trail.update(dt, driving && ride.boosting ? this.vehicle.nitro : null, nozzle, back, carry);
    if (cakeBite) {
      const treat = this.theme === 'winter' ? 'drink' : this.theme === 'cartoon' ? 'donut' : 'cake';
      this.driver.eatCake(cakeBite.time, cakeBite.homemade, treat);
    }
    for (const [id, coin] of this.reactions.coins) {
      coin.visible = !ride.collected.has(id);
      coin.rotation.y = this.clock * 2.5;
      coin.position.y = 0.63 + Math.sin(this.clock * 4 + coin.position.z * 0.14) * 0.085;
    }
    for (const fall of this.reactions.trees) {
      const distance = (fall.at - ride.at) * sign;
      const bend = MathUtils.smoothstep(TREE_FALL_DISTANCE - distance, 0, 31);
      fall.log.rotation.z = fall.side * (bend * 1.45 + Math.sin(this.clock * 5) * 0.025 * bend);
    }

    const forward = routePoint.tangent.clone().multiplyScalar(sign);
    const right = routePoint.side.clone().multiplyScalar(sign);
    const camera = routePoint.position.clone();
    const look = routePoint.position.clone();
    let orbitFocus = 0;
    const mobile = this.camera.aspect < 0.87;
    const roadHeight = walkingPoint?.position.y ?? routePoint.position.y - ride.height - 0.041;
    const giftSide = ride.leg === 'neighbor' ? -1 : 1;
    const rewardPlace = routePoint.position
      .clone()
      .addScaledVector(right, 1.65 * giftSide)
      .addScaledVector(forward, 0.48 * giftSide);
    if (shot === 'street' && walkingPoint) {
      const direction = ride.streetReturning ? -1 : 1;
      camera
        .copy(walkingPoint.position)
        .addScaledVector(walkingPoint.side, -3.55 * direction)
        .addScaledVector(walkingPoint.tangent, (mobile ? 0.2 : 0.65) * direction);
      camera.y = 2.3;
      look.copy(walkingPoint.position).addScaledVector(walkingPoint.side, 1.23 * direction);
      look.y = 1.18;
    } else if (shot === 'tasting' && walkingPoint) {
      camera
        .copy(walkingPoint.position)
        .addScaledVector(walkingPoint.side, -2.0)
        .addScaledVector(walkingPoint.tangent, -2.15);
      camera.y = 1.74;
      look.copy(walkingPoint.position);
      look.y = 1.04;
      this.driver.rotation.y = Math.atan2(camera.x - look.x, camera.z - look.z) - 0.54;
    } else if (shot === 'neighbor') {
      const door = road.coord(neighborStop.at, neighborStop.lane);
      const angle = speakerSwitchTime === null ? -1 : 1;
      camera
        .copy(door.position)
        .addScaledVector(door.side, mobile ? -4.1 : -4.4)
        .addScaledVector(door.tangent, (mobile ? 1.65 : 3.15) * angle);
      camera.y = 1.88;
      look.copy(door.position).addScaledVector(door.side, mobile ? -0.07 : -0.3);
      look.y = 1.1;
      if (speakerSwitchTime !== null) {
        const pan = MathUtils.smoothstep(speakerSwitchTime, 0.23, 1.65);
        camera.addScaledVector(door.tangent, pan * (mobile ? 3.8 : 2.4));
        look.addScaledVector(door.tangent, pan * 1.95);
      }
    } else if (shot === 'ride' && repair) {
      camera.addScaledVector(right, mobile ? -1.22 : -1.48).addScaledVector(forward, mobile ? 3.55 : 3.18);
      camera.y = repair.damage === 'wheel' ? 1.28 : 1.65;
      look.addScaledVector(right, -0.31).addScaledVector(forward, 0.57);
      look.y = repair.damage === 'wheel' ? 0.75 : 1.12;
    } else if (shot === 'ride') {
      this.orbitAngle = cameraTurn
        ? MathUtils.euclideanModulo(this.orbitAngle + cameraTurn * 1.85 * dt + Math.PI, 2 * Math.PI) - Math.PI
        : MathUtils.damp(this.orbitAngle, 0, 4.7, dt);
      const cosine = Math.cos(this.orbitAngle);
      const sine = Math.sin(this.orbitAngle);
      const followDistance = walkingPoint ? 3.8 : 4.65 + ride.speed * 0.045;
      const followOffset = !walkingPoint && (carryingPizza || carryingEggs) ? 0.88 : 0.46;
      const followForward = walkingPoint ? walkingPoint.tangent.multiplyScalar(sign) : forward;
      const followRight = walkingPoint ? walkingPoint.side.multiplyScalar(sign) : right;
      if (walkingPoint) {
        camera.copy(walkingPoint.position);
        look.copy(walkingPoint.position);
      }
      camera
        .addScaledVector(followForward, -followDistance * cosine + followOffset * sine)
        .addScaledVector(followRight, followDistance * -sine + followOffset * cosine);
      camera.y = walkingPoint ? 2.28 : (carryingPizza || carryingEggs ? 2.86 : 2.55) + ride.height * 0.43;

      orbitFocus = MathUtils.smoothstep(Math.abs(this.orbitAngle), 0.04, 0.72);
      const lookAhead = (walkingPoint ? 0.8 : 9 + ride.speed * 0.15) * (1 - orbitFocus);
      look.addScaledVector(followForward, lookAhead);
      look.y = walkingPoint
        ? 1.02
        : 1.03 + ride.height * orbitFocus + road.elevation(ride.at + sign * lookAhead) - roadHeight;
    } else if (shot === 'egg-race-intro') {
      // Hover behind and above grandmother as she rides in, over the road itself: a camera off to the side
      // would pass through the houses by the road.
      const subject = this.grandmotherRacer.position;
      camera.copy(subject)
        .addScaledVector(right, mobile ? -0.6 : -0.9)
        .addScaledVector(forward, mobile ? 5.6 : 5.0);
      camera.y = mobile ? 2.9 : 2.7;
      look.copy(subject).lerp(routePoint.position, MathUtils.smoothstep(raceIntroTime, 1.7, 3.1) * 0.18);
      look.y = 0.9;
    } else if (shot === 'eggs-handoff') {
      const focus = MathUtils.smoothstep(handoffTime ?? 0, 0.7, 3.4);
      camera.addScaledVector(routePoint.side, mobile ? MathUtils.lerp(4.0, 2.15, focus) : 2.9 - focus * 0.75);
      camera.addScaledVector(routePoint.tangent, mobile ? 3.85 - focus * 0.6 : 3.1 - focus * 0.4);
      camera.y = 1.98 - focus * 0.24;
      const daughter = this.active.actors.getObjectByName('home');
      if (daughter instanceof Sister && handoffTime !== null) {
        this.animateHandoff(daughter, ride, handoffTime, camera, dt);
        look.lerp(daughter.position, mobile ? MathUtils.lerp(0.49, 0.63, focus) : 0.56);
      }
      if (ride.race?.finished) {
        camera.addScaledVector(routePoint.side, mobile ? 0.87 : 0.55).addScaledVector(routePoint.tangent, mobile ? 1 : 0.67);
        look.lerp(this.grandmotherRacer.position, mobile ? 0.29 : 0.19);
      }
      look.y = 0.88 + focus * 0.18;
    } else if (shot === 'upgrade') {
      camera.addScaledVector(forward, mobile ? 2.45 : 2.35).addScaledVector(right, mobile ? 3.65 : 3.5);
      camera.y = mobile ? 2.25 : 2.27;
      look.addScaledVector(right, this.passenger.group.visible ? 0.44 : 0.12);
      look.y = 0.9;
    } else if (shot === 'grandmother') {
      camera.addScaledVector(forward, mobile ? 4.25 : 3.82).addScaledVector(right, mobile ? 0.33 : 0.95);
      camera.y = mobile ? 2.22 : 2.47;
      const actor = this.active.focus.get(shot);
      if (actor) look.lerp(actor, mobile ? 0.57 : 0.48);
      look.y = 1.21;
    } else if (shot === 'hubert') {
      const actor = this.active.focus.get('hubert');
      camera.addScaledVector(forward, -4.65).addScaledVector(right, -sign * (mobile ? 1.8 : 3.25));
      camera.y = mobile ? 2.55 : 2.95;
      if (actor) look.lerp(actor, mobile ? 0.39 : 0.57);
      look.addScaledVector(forward, mobile ? 2.8 : 3.8);
      look.y = mobile ? 1.09 : 1.55;
    } else {
      const actor = this.active.focus.get('home');
      camera.addScaledVector(routePoint.tangent, -5.7).addScaledVector(routePoint.side, mobile ? 1.8 : 3.25);
      camera.y = mobile ? 2.55 : 2.95;
      if (actor) look.lerp(actor, mobile ? 0.55 : 0.62);
      look.addScaledVector(routePoint.tangent, mobile ? 2.8 : 3.5);
      look.y = mobile ? 1.09 : 1.55;
    }
    camera.y += roadHeight;
    look.y += roadHeight;
    const change = this.lastShot !== shot;
    const weight = !this.ready || change || shot === 'egg-race-intro' ? 1 : 1 - Math.exp(-dt * (shot === 'ride' ? 7 : 4));
    if (this.projectionShot !== shot) {
      this.camera.clearViewOffset();
      const width = this.renderer.domElement.clientWidth,
        height = this.renderer.domElement.clientHeight;
      if (shot === 'upgrade') {
        this.camera.setViewOffset(
          width,
          height,
          mobile ? 0 : -width * 0.17,
          mobile ? height * 0.08 : 0,
          width,
          height,
        );
      }
      this.projectionShot = shot;
    }
    this.camera.position.lerp(camera, weight);
    this.look.lerp(look, MathUtils.lerp(weight, 1, orbitFocus));
    this.camera.lookAt(this.look);
    for (const speaker of ['home', 'grandmother'] as const) {
      const actor = this.active.actors.getObjectByName(speaker);
      if (!actor) continue;
      if (actor instanceof Sister) {
        if (shot === 'eggs-handoff') continue;
        actor.position.copy(actor.homePosition);
        actor.pose(
          dt,
          0,
          0,
          (ride.leg === 'eggs-return' &&
            ride.eggs >= REQUIRED_EGGS &&
            (shot === 'home-gift' || shot === 'home-handoff')) ||
            ride.leg === 'neighbor'
            ? 1
            : 0,
        );
      }
      const turnsToCamera =
        speaker === 'grandmother'
          ? shot === 'grandmother'
          : shot === 'home' || shot === 'home-handoff' || shot === 'home-gift';
      const target = turnsToCamera
        ? Math.atan2(this.camera.position.x - actor.position.x, this.camera.position.z - actor.position.z)
        : (actor.userData.restYaw as number);
      const delta = target - actor.rotation.y;
      actor.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-dt * 8));
    }
    this.atmosphere(this.camera.position);
    this.lastShot = shot;
    this.ready = true;
    this.wrappedGift.visible = shot === 'home-gift';
    if (this.wrappedGift.visible) {
      this.wrappedGift.position.copy(rewardPlace);
      this.wrappedGift.rotation.y = riderYaw - 0.35;
    }
    this.sunlight.target.position.copy(this.rig.position);
    this.sunlight.position.copy(this.rig.position).add(this.lightOffset);
    this.renderer.render(this.scene, this.camera);
  }
}
