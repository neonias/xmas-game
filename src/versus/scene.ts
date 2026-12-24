import {
  AmbientLight,
  CanvasTexture,
  Color,
  DirectionalLight,
  FogExp2,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  type PerspectiveCamera,
  type Vector3,
  type WebGLRenderer,
} from 'three';
import { cartoonSky, setToon } from '../cartoon-art';
import { twinkle } from '../lights';
import { TREE_FALL_DISTANCE } from '../route';
import type { Theme } from '../theme';
import { nightSky, Snowfall } from '../winter-art';
import { hazardScenery, sky, themeAtmosphere, type World } from '../world';
import { Obstacles } from './obstacles';
import type { Racer } from './racer';
import { trackSign, type Track } from './tracks';
import { loudspeakerPole } from './village-folk';

function checkered() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 2; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#1d1d1d' : '#f4f4f0';
      ctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/**
 * The race's own scene: the story's egg-route scenery (borrowed from the world, without its people),
 * the track's hazards, sky and light for the theme, and the racers. Draws one half of the screen per player.
 */
export class VersusScene {
  readonly scene = new Scene();
  /** Snowballs, slicks, portals and boxes go here. */
  readonly effects = new Group();
  private readonly sky = sky();
  private readonly winterSky = nightSky();
  private readonly cartoonSky = cartoonSky();
  private readonly snowfall = new Snowfall();
  private readonly sunlight = new DirectionalLight(0xffe5b3, 2.5);
  private readonly ambient = new HemisphereLight(0xc0d9e8, 0xa19976, 2.05);
  private readonly fill = new AmbientLight(0xfff0d7, 0.24);
  private readonly hazards;
  readonly obstacles: Obstacles;
  private readonly treeBend: number[];
  private readonly look;
  readonly winter: boolean;

  constructor(
    private readonly world: World,
    readonly track: Track,
    readonly theme: Theme,
    racers: readonly Racer[],
  ) {
    this.winter = theme === 'winter';
    this.look = themeAtmosphere(theme);
    this.scene.background = new Color(this.look.haze);
    this.scene.fog = new FogExp2(this.look.haze, this.look.fogDensity);
    this.sky.visible = this.look.sky === 'day';
    this.cartoonSky.visible = this.look.sky === 'cartoon';
    this.winterSky.visible = this.snowfall.visible = this.look.sky === 'night';
    this.sunlight.color.setHex(this.look.sun);
    this.sunlight.intensity = this.look.sunIntensity;
    this.ambient.color.setHex(this.look.ambient);
    this.ambient.groundColor.setHex(this.look.ground);
    this.ambient.intensity = this.look.ambientIntensity;
    this.fill.color.setHex(this.look.fill);
    this.fill.intensity = this.look.fillIntensity;
    this.sunlight.castShadow = true;
    this.sunlight.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sunlight.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 0.5, far: 78 });
    this.sunlight.shadow.normalBias = 0.035;
    this.sunlight.shadow.bias = -0.00015;
    this.scene.add(
      this.sky,
      this.winterSky,
      this.cartoonSky,
      this.snowfall,
      this.ambient,
      this.fill,
      this.sunlight,
      this.sunlight.target,
      this.effects,
    );
    this.scene.add(world.borrowScenery(track.scenery, theme));
    this.hazards = hazardScenery(track.route, track.hazards, theme);
    this.scene.add(this.hazards.stage);
    this.treeBend = this.hazards.trees.map(() => 0);
    this.obstacles = new Obstacles(world, track, theme === 'cartoon', (object) => setToon(object, true));
    this.scene.add(this.obstacles.group);
    // A circuit starts and finishes in the same place: one line under the finish banner.
    const start = track.route.coord(track.start).position,
      finish = track.route.coord(track.finish).position;
    if (start.distanceTo(finish) > 4) this.addLine(track.start, false);
    this.addLine(track.finish, true);
    this.addLoudspeakers(theme === 'cartoon');
    for (const racer of racers) {
      if (theme === 'cartoon') setToon(racer.rig.group, true);
      racer.rig.headlight.visible = this.winter;
      this.scene.add(racer.rig.group, racer.rig.trail);
    }
  }

  private addLine(at: number, finish: boolean) {
    const route = this.track.route;
    const point = route.coord(at, 0, 0.05);
    const width = route.halfWidth(at) * 2;
    const material = new MeshStandardMaterial({ map: checkered(), roughness: 0.8 });
    const line = new Mesh(new PlaneGeometry(width, finish ? 1.6 : 0.8), material);
    line.rotation.order = 'YXZ';
    line.rotation.y = point.yaw;
    line.rotation.x = -Math.PI / 2;
    line.position.copy(point.position);
    line.receiveShadow = true;
    this.scene.add(line);
    if (!finish) return;
    // A banner over the finish.
    const banner = new Group();
    banner.position.copy(route.coord(at, 0).position);
    banner.rotation.y = point.yaw;
    const pole = new MeshStandardMaterial({ color: 0x3a3a3a });
    for (const side of [-1, 1]) {
      const post = new Mesh(new PlaneGeometry(0.12, 4.2), pole);
      post.position.set(side * (width / 2 + 0.3), 2.1, 0);
      post.rotation.y = Math.PI / 2;
      banner.add(post);
      const back = post.clone();
      back.rotation.y = 0;
      banner.add(back);
    }
    const cloth = new Mesh(new PlaneGeometry(width + 0.6, 0.7), new MeshStandardMaterial({ map: checkered(), side: 2 }));
    cloth.position.y = 3.9;
    banner.add(cloth);
    this.scene.add(banner);
  }

  /**
   * Poles with the village loudspeakers on the verge: one by the start, then about every 130 m,
   * alternating sides and kept clear of obstacles, hazards, boxes, bridges and the finish.
   */
  private addLoudspeakers(cartoon: boolean) {
    const { route, start, finish } = this.track;
    const sign = trackSign(this.track);
    const busy = [
      finish,
      ...this.track.hazards.map((hazard) => hazard.at),
      ...this.track.weaponBoxes.map((row) => row.at),
      ...route.moats.map((moat) => moat.at),
      ...(this.track.obstacles ?? []).flatMap((spec) => ('at' in spec ? [spec.at] : [spec.from, spec.to])),
    ];
    const length = Math.abs(finish - start);
    let side = 1;
    for (let d = 14; d < length - 20; d += 130) {
      // Nudged forward past whatever is in the way.
      let at = start + sign * d;
      for (let tries = 0; tries < 6 && busy.some((b) => Math.abs(b - at) < 12); tries++) at += sign * 8;
      if (busy.some((b) => Math.abs(b - at) < 12)) continue;
      const point = route.coord(at, side * sign * (route.halfWidth(at) + 1.4));
      const pole = loudspeakerPole();
      pole.position.copy(point.position);
      pole.rotation.y = point.yaw;
      if (cartoon) setToon(pole, true);
      this.scene.add(pole);
      side = -side;
    }
  }

  /** Trees fall across the road as the leading racer comes near, and stay down. */
  updateHazards(racers: readonly Racer[], clock: number) {
    for (const [i, fall] of this.hazards.trees.entries()) {
      for (const racer of racers) {
        const distance = (fall.at - racer.kart.at) * racer.kart.sign;
        this.treeBend[i] = Math.max(this.treeBend[i], MathUtils.smoothstep(TREE_FALL_DISTANCE - distance, 0, 31));
      }
      const bend = this.treeBend[i];
      fall.log.rotation.z = fall.side * (bend * 1.45 + Math.sin(clock * 5) * 0.025 * bend);
    }
  }

  /** Draws each viewer's view into its share of the canvas (all of it when there is one viewer). */
  render(renderer: WebGLRenderer, viewers: readonly Racer[], racers: readonly Racer[], clock: number) {
    const canvas = renderer.domElement;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    const half = width / viewers.length;
    renderer.setScissorTest(true);
    for (const [i, racer] of viewers.entries()) {
      const camera = racer.camera;
      camera.aspect = half / height;
      camera.fov = (camera.aspect < 0.75 ? 78 : 70) + racer.fovExtra;
      camera.updateProjectionMatrix();
      camera.layers.set(0);
      // Each player sees the other's marker, not their own.
      for (const other of racers) if (other !== racer) camera.layers.enable(2 + other.index);
      renderer.setViewport(i * half, 0, half, height);
      renderer.setScissor(i * half, 0, half, height);
      this.sky.position.copy(camera.position);
      this.winterSky.position.copy(camera.position);
      this.cartoonSky.position.copy(camera.position);
      if (this.winter) {
        this.winterSky.material.uniforms.time.value = clock;
        this.snowfall.update(clock, camera.position, height);
        twinkle(clock);
      }
      const focus = racer.rig.group.position;
      this.sunlight.target.position.copy(focus);
      this.sunlight.position.copy(focus).add(this.look.lightOffset);
      renderer.render(this.scene, camera);
    }
    renderer.setScissorTest(false);
  }

  /** Draws one view over the whole canvas, for the barrier minigames. */
  renderArena(renderer: WebGLRenderer, camera: PerspectiveCamera, focus: Vector3, clock: number) {
    const canvas = renderer.domElement;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    camera.layers.set(0);
    this.sky.position.copy(camera.position);
    this.winterSky.position.copy(camera.position);
    this.cartoonSky.position.copy(camera.position);
    if (this.winter) {
      this.winterSky.material.uniforms.time.value = clock;
      this.snowfall.update(clock, camera.position, height);
      twinkle(clock);
    }
    this.sunlight.target.position.copy(focus);
    this.sunlight.position.copy(focus).add(this.look.lightOffset);
    renderer.render(this.scene, camera);
  }

  dispose() {
    this.world.returnScenery();
    this.scene.clear();
  }
}
