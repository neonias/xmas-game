// The preview scene for tools/houses/render.mjs: the egg route, its side streets, trees and every house
// (specs or plain), seen from a photo's camera or around one house. Data comes in window.__DATA.
import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import { circuitRoute, eggRoute, villageTerrain } from '../../../src/route';
import { eggRoutePoints, eggSideRoads, eggTrees } from '../../../src/egg-map';
import { circuitSideRoads, circuitTrees } from '../../../src/circuit-map';
import { sideStreets, insideFootprint } from '../../../src/village';
import { villageHouses, specMap, withExtras, onDescribedLot } from '../../../src/houses/village-houses';
import { roadClearance } from '../../../src/houses/roads';
import type { Building, HouseSpec } from '../../../src/houses/kit';

type Data = {
  buildings: Building[];
  specs: HouseSpec[];
  camera: { x: number; z: number; y: number; yaw: number; pitch: number; fov: number };
  width: number;
  height: number;
  focus?: string;
  map?: 'eggs' | 'circuit';
};
const data = (window as unknown as { __DATA: Data }).__DATA;
const { width, height } = data;
const loop = data.map === 'circuit';
const route = loop ? circuitRoute : eggRoute;
// As in src/world.ts: on the circuit the egg route south of the stream is a side street.
const streetsList: [number, ...[number, number][]][] = loop ? [...eggSideRoads, ...circuitSideRoads, [3.4, ...eggRoutePoints.slice(11)]] : eggSideRoads;
const treeList = loop ? [...eggTrees, ...circuitTrees] : eggTrees;

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(width, height);
document.body.appendChild(renderer.domElement);
const scene = new Scene();
scene.background = new Color(0xa9c6e3);
scene.fog = new Fog(0xb9cfe3, 160, 520);
scene.add(new HemisphereLight(0xdfeaf7, 0x6f7a55, 1.25));
scene.add(new AmbientLight(0xffffff, 0.25));
const sun = new DirectionalLight(0xfff3dc, 2.2);
sun.position.set(-120, 160, 80);
scene.add(sun);

// Ground following the village terrain.
const ground = new PlaneGeometry(1400, 1400, 1, 350);
ground.rotateX(-Math.PI / 2).translate(0, -0.06, 250);
const pos = ground.getAttribute('position');
for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + villageTerrain(pos.getZ(i)));
ground.computeVertexNormals();
scene.add(new Mesh(ground, new MeshStandardMaterial({ color: 0x7d9157, roughness: 1 })));

// The level's route as a ribbon.
{
  const v: number[] = [], idx: number[] = [];
  let n = 0;
  for (let s = 0; s <= route.length; s += 1) {
    const hw = route.halfWidth(s);
    const l = route.coord(s, -hw).position, r = route.coord(s, hw).position;
    v.push(l.x, l.y + 0.03, l.z, r.x, r.y + 0.03, r.z);
    if (n) idx.push(2 * n - 2, 2 * n - 1, 2 * n, 2 * n - 1, 2 * n + 1, 2 * n);
    n++;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  scene.add(new Mesh(g, new MeshStandardMaterial({ color: 0x6f6d69, roughness: 0.95, side: 2 })));
}
scene.add(sideStreets(route, streetsList, new MeshStandardMaterial({ color: 0x84817b, roughness: 0.95 })));

const specs = specMap(data.specs);
const near = (b: Building) => Math.hypot(b.frame.x - data.camera.x, b.frame.z - data.camera.z) < 420;
const all = withExtras(data.buildings, specs);
// As in the game: buildings step back from the wider game road, fences and trees keep off the roads.
const road = roadClearance(route, streetsList);
const placed = all.map((b) => road.clearOfRoad(b));
const village = villageHouses(placed, specs, { terrain: (z) => villageTerrain(z) - 0.06, road, skip: (b) => !near(b) });
const described = onDescribedLot(placed, specs);
scene.add(village.group);

// Traced tree cover, as plain round trees, away from the houses and the road.
{
  const geo = new IcosahedronGeometry(1, 1);
  const trees = treeList.filter(([x, z]) => !insideFootprint(village.footprints, x, z, 1.5) && !described(x, z));
  const mesh = new InstancedMesh(geo, new MeshStandardMaterial({ color: 0x55743c, roughness: 1 }), trees.length);
  const m = new Matrix4();
  trees.forEach(([x, z, shade], i) => {
    const s = 2.2 + (1 - shade) * 1.4;
    m.makeScale(s, s * 1.2, s).setPosition(x, villageTerrain(z) + s * 1.3, z);
    mesh.setMatrixAt(i, m);
  });
  scene.add(mesh);
}

const c = data.camera;
const vfov = (2 * Math.atan(Math.tan((c.fov * Math.PI) / 360) / (width / height)) * 180) / Math.PI;
const camera = new PerspectiveCamera(vfov, width / height, 0.1, 1500);
camera.position.set(c.x, c.y, c.z);
camera.rotation.order = 'YXZ';
camera.rotation.set(c.pitch, c.yaw, 0);
renderer.render(scene, camera);
(window as unknown as { __DONE: boolean }).__DONE = true;
document.title = 'done';
