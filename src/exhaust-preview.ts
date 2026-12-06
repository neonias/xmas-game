import {
  ACESFilmicToneMapping,
  AmbientLight,
  DirectionalLight,
  Group,
  HemisphereLight,
  OrthographicCamera,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { exhaust } from './art';

export class ExhaustPreview {
  private readonly renderer: WebGLRenderer;
  private readonly camera = new OrthographicCamera(-1, 1, 0.5, -0.5, 0.1, 12);
  private readonly scene = new Scene();
  private readonly turntable = new Group();
  private readonly environment;
  private readonly resize: ResizeObserver;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0, 0);

    const room = new RoomEnvironment();
    const pmrem = new PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.84;
    room.dispose();
    pmrem.dispose();

    const key = new DirectionalLight(0xffe6c6, 2.65);
    key.position.set(1, 3, 3);
    const edge = new DirectionalLight(0xabdbe5, 2.2);
    edge.position.set(-2.2, 1.3, -2);
    this.scene.add(key, edge, new HemisphereLight(0xc9dce6, 0x7d6c51, 1.4), new AmbientLight(0xffffff, 0.33));

    const model = exhaust();
    model.position.set(0, 0.045, -0.065);
    model.rotation.z = 0.18;
    model.rotation.x = -0.17;
    this.turntable.add(model);
    this.turntable.rotation.y = -Math.PI / 2.6;
    this.scene.add(this.turntable);
    this.camera.position.set(0, 0.75, 4.3);
    this.camera.lookAt(0, 0, 0);

    this.resize = new ResizeObserver(() => this.resizeCanvas(canvas));
    this.resize.observe(canvas);
    this.resizeCanvas(canvas);
  }

  private resizeCanvas(canvas: HTMLCanvasElement) {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    const ratio = width / height;
    const horizontal = Math.max(1.0, ratio * 0.42);
    this.camera.left = -horizontal;
    this.camera.right = horizontal;
    this.camera.top = horizontal / ratio;
    this.camera.bottom = -this.camera.top;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    this.renderer.setSize(width, height, false);
  }

  render(dt: number) {
    if (!this.reducedMotion.matches) this.turntable.rotation.y += dt * 0.69;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.resize.disconnect();
    this.environment.dispose();
    this.renderer.dispose();
  }
}
