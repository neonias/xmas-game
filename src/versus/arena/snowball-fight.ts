import { Group, MathUtils, Mesh, Vector3 } from 'three';
import { oval } from '../../art';
import { setToon } from '../../cartoon-art';
import { snowballMesh } from '../weapons/art';
import { ARENA_Z, facingAngle, idleControls, type ArenaContext, type ArenaGame, type ArenaSound, type Controls, type PlayerStatus } from './arena';

const TARGET = 5;
const AMMO = 3;
const RELOAD = 0.7;
const FLIGHT = 0.8;
const COOLDOWN = 0.45;
const WALL = 1.1;
const SPEED = 2.6;
/** How close to your snow wall you must be to hide behind it and make snowballs. */
const AT_WALL = 1.0;
const forward = new Vector3(0, 0, 1);

type Thrower = {
  x: number;
  facing: number;
  ammo: number;
  reload: number;
  cooldown: number;
  throwTime: number;
  duck: number;
  ducking: boolean;
  score: number;
  hitFlash: number;
  pace: number;
  stride: number;
};
type Ball = { mesh: Group; from: Vector3; to: Vector3; time: number; target: 0 | 1 };
type Puff = { mesh: Mesh; velocity: Vector3; time: number };

/** A snowball fight over two snow walls: ↓ ducks behind yours and makes new snowballs. First to five hits wins. */
export class SnowballFight implements ArenaGame {
  readonly id = 'snowball';
  readonly title = 'Guľovačka';
  readonly goal = `Kto prvý trafí súpera ${TARGET}×, vyhráva. Pri kope gúľ ↓ skrčí za val a uguľuje nové gule.`;
  winner: 0 | 1 | null = null;
  private readonly players: [Thrower, Thrower];
  private readonly balls: Ball[] = [];
  private readonly puffs: Puff[] = [];
  private readonly props = new Group();
  private readonly half: number;
  /** The computer's plans, by index. */
  private readonly brains = [0, 1].map(() => ({ think: 1, reloading: false, wander: 0, dodged: new WeakMap<Ball, boolean>() }));

  constructor(private readonly context: ArenaContext) {
    this.half = Math.min(context.halfWidth + 0.6, 4.2);
    this.players = [0, 1].map((i) => ({
      x: (i ? 1 : -1) * (WALL + 0.6), facing: i ? -1 : 1, ammo: AMMO, reload: 0, cooldown: 0, throwTime: 1,
      duck: 0, ducking: false, score: 0, hitFlash: 0, pace: 0, stride: 0,
    })) as [Thrower, Thrower];
    if (context.early !== null) this.players[context.early].ammo = AMMO + 1;
    // A snow wall before each player.
    for (const side of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 5 - row; i++) {
          oval(this.props, row % 2 ? 0xe8eef3 : 0xf6f9fc, side * WALL + (Math.random() - 0.5) * 0.06, 0.2 + row * 0.27,
            ARENA_Z - 0.6 + (i + row * 0.5) * 0.3, 0.26, 0.2, 0.24);
        }
      }
    }
    // A heap of snowballs at the foot of each wall, where new ones are made.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const ball = snowballMesh(0.09);
        ball.position.set(side * (WALL + 0.3 + (i % 3) * 0.14), 0.09 + (i > 4 ? 0.14 : 0), ARENA_Z + 0.45 + Math.floor(i / 3) * 0.12);
        this.props.add(ball);
      }
    }
    if (context.cartoon) setToon(this.props, true);
    context.stage.add(this.props);
  }

  readonly briefing = {
    goal: `Traf súpera ${TARGET}×`,
    how: 'Hádž gule, letia tam, kde súper práve stojí, tak sa hýb. Keď letí jeho guľa, skrč sa za svoj val. Pri vale si skrčený uguľuješ nové gule (najviac 3).',
  };

  controls(keyboard: boolean): [string, string][] {
    return keyboard
      ? [['← →', 'pohyb za valom'], ['↓', 'skrčiť sa: kryt a nové gule (drž)'], ['E', 'hodiť guľu']]
      : [['Páčka / kríž ← →', 'pohyb za valom'], ['↓', 'skrčiť sa: kryt a nové gule (drž)'], ['X alebo A', 'hodiť guľu']];
  }

  keys(keyboard: boolean) {
    return keyboard ? '←→ pohyb · ↓ skrčiť sa a guľovať · E hodiť' : 'Páčka pohyb · ↓ skrčiť sa · X hodiť';
  }

  start() {}

  status(index: 0 | 1): PlayerStatus {
    const p = this.players[index];
    return { value: p.score, max: TARGET, text: `Zásahy ${p.score} / ${TARGET} · ${'●'.repeat(p.ammo)}${'○'.repeat(Math.max(0, AMMO - p.ammo))}` };
  }

  /** Can hide behind the wall and make snowballs here. */
  private atWall(p: Thrower) {
    return Math.abs(p.x) <= WALL + AT_WALL;
  }

  cue() {
    if (this.winner !== null) return null;
    // Only people need the hint, not the computer.
    const empty = this.players.flatMap((p, i) =>
      p.ammo === 0 && !p.ducking && !this.context.racers[i].isBot ? [this.context.racers[i]] : []);
    if (!empty.length) return null;
    const solo = this.context.racers.some((racer) => racer.isBot);
    const who = solo ? 'Došli ti gule!' : `${empty.map((racer) => racer.name).join(' a ')}: došli gule!`;
    return `${who} Choď ku kope gúľ pri vale a zohni sa (↓).`;
  }

  /** The computer throws every second or so, ducks some incoming balls and reloads at its wall when it runs out. */
  botControls(index: 0 | 1, dt: number): Controls {
    const c = idleControls();
    const p = this.players[index];
    const brain = this.brains[index];
    brain.think -= dt;
    const wall = (index === 0 ? -1 : 1) * (WALL + 0.6);
    const go = (x: number) => {
      if (Math.abs(x - p.x) > 0.12) c.held[x > p.x ? 'right' : 'left'] = true;
    };
    if (p.ammo === 0) brain.reloading = true;
    if (p.ammo >= AMMO) brain.reloading = false;
    if (brain.reloading) {
      if (this.atWall(p)) c.held.down = true;
      else go(wall);
      return c;
    }
    const incoming = this.balls.find((ball) => ball.target === index && ball.time > FLIGHT * 0.3 && Math.abs(ball.to.x - p.x) < 0.6);
    if (incoming) {
      if (!brain.dodged.has(incoming)) brain.dodged.set(incoming, Math.random() < 0.4);
      if (brain.dodged.get(incoming)) {
        if (this.atWall(p)) c.held.down = true;
        else go(wall);
        return c;
      }
    }
    // Shuffle about a little so its balls are harder to aim at.
    brain.wander -= dt;
    if (brain.wander <= 0) brain.wander = 0.8 + Math.random();
    else if (brain.wander < 0.35) go(wall + (index === 0 ? -1 : 1) * 0.9);
    if (brain.think <= 0 && p.cooldown <= 0 && p.ammo > 0) {
      c.presses.weaponFire = true;
      brain.think = 1.1 + Math.random() * 1.0;
    }
    return c;
  }

  speech(index: 0 | 1) {
    const p = this.players[index];
    if (p.ammo === 0 && !p.ducking) return 'Nemám gule!';
    return p.ducking && !this.atWall(p) ? 'Tu nie je sneh, musím k valu!' : null;
  }

  music() {
    return 'fight' as const;
  }

  update(dt: number, controls: [Controls, Controls]) {
    const sounds: ArenaSound[] = [];
    for (const [i, p] of this.players.entries()) {
      p.hitFlash = Math.max(0, p.hitFlash - dt);
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.throwTime += dt;
      const { held, presses } = controls[i];
      const playing = this.winner === null;
      p.ducking = playing && held.down;
      p.duck = MathUtils.damp(p.duck, Number(p.ducking), 14, dt);
      if (p.ducking && this.atWall(p)) {
        p.reload += dt;
        if (p.reload >= RELOAD && p.ammo < AMMO) {
          p.ammo++;
          p.reload = 0;
          sounds.push('puff');
        }
      } else p.reload = 0;
      const direction = playing && !p.ducking ? Number(held.right) - Number(held.left) : 0;
      const before = p.x;
      const [low, high] = i === 0 ? [-this.half, -WALL - 0.4] : [WALL + 0.4, this.half];
      p.x = MathUtils.clamp(p.x + direction * SPEED * dt, low, high);
      p.pace = MathUtils.damp(p.pace, Math.min(1, Math.abs(p.x - before) / (dt * SPEED)), 14, dt);
      p.stride += (p.x - before) * 5.2 * p.facing;
      if (playing && (presses.weaponFire || presses.confirm) && !p.ducking && p.ammo > 0 && p.cooldown <= 0) {
        p.ammo--;
        p.cooldown = COOLDOWN;
        p.throwTime = 0;
        const other = this.players[1 - i];
        const mesh = snowballMesh();
        this.props.add(mesh);
        this.balls.push({
          mesh,
          from: new Vector3(p.x + p.facing * 0.3, 1.7, ARENA_Z),
          to: new Vector3(other.x, 1.25, ARENA_Z),
          time: -0.15,
          target: (1 - i) as 0 | 1,
        });
        sounds.push('throw');
      }
    }
    for (const ball of [...this.balls]) {
      ball.time += dt;
      if (ball.time < 1 * FLIGHT) continue;
      this.balls.splice(this.balls.indexOf(ball), 1);
      ball.mesh.removeFromParent();
      const target = this.players[ball.target];
      // Ducking only helps behind the wall.
      const ducked = target.duck > 0.5 && this.atWall(target);
      const at = ducked ? new Vector3(Math.sign(ball.to.x) * WALL, 0.6, ARENA_Z) : ball.to;
      if (!ducked && Math.abs(target.x - ball.to.x) < 0.45 && this.winner === null) {
        target.hitFlash = 0.45;
        this.players[1 - ball.target].score++;
        sounds.push('hit');
        if (this.players[1 - ball.target].score >= TARGET) this.winner = (1 - ball.target) as 0 | 1;
      } else sounds.push('puff');
      this.burst(ducked || Math.abs(target.x - ball.to.x) >= 0.45 ? at.setY(ducked ? 0.6 : 0.1) : at);
    }
    for (const puff of [...this.puffs]) {
      puff.time += dt;
      puff.velocity.y -= 6 * dt;
      puff.mesh.position.addScaledVector(puff.velocity, dt);
      puff.mesh.scale.setScalar(Math.max(0.001, 0.06 * (1 - puff.time / 0.6)));
      if (puff.time > 0.6) {
        puff.mesh.removeFromParent();
        this.puffs.splice(this.puffs.indexOf(puff), 1);
      }
    }
    return sounds;
  }

  private burst(at: Vector3) {
    for (let i = 0; i < 8; i++) {
      const mesh = oval(this.props, 0xffffff, at.x, at.y, at.z, 1, 1, 1);
      const angle = i * 0.8;
      this.puffs.push({ mesh, velocity: new Vector3(Math.cos(angle) * 1.5, 1.5 + (i % 3) * 0.5, Math.sin(angle) * 1.2), time: 0 });
    }
  }

  draw(dt: number) {
    for (const [i, p] of this.players.entries()) {
      const driver = this.context.drivers[i];
      const lost = this.winner !== null && this.winner !== i;
      const hit = p.hitFlash / 0.45;
      driver.position.set(p.x - p.facing * hit * 0.2, -p.duck * 0.6, ARENA_Z);
      driver.rotation.set(0, facingAngle(p.facing), lost ? p.facing * 1.4 : 0);
      driver.fightPose(dt, 0, 1, p.duck, hit, lost, p.pace, p.stride);
      if (p.throwTime < 0.5) {
        const t = p.throwTime / 0.5;
        const windUp = new Vector3(-0.3, 1.5, -0.25);
        const release = new Vector3(-0.18, 1.35, 0.55);
        const swing = MathUtils.smoothstep(t, 0.15, 0.45);
        const back = 1 - MathUtils.smoothstep(t, 0.7, 1);
        driver.reach('right', new Vector3(-0.22, 1.0, 0.25).lerp(windUp.lerp(release, swing), back), forward);
      } else if (p.ducking) {
        // Patting a new snowball together.
        const pat = Math.abs(Math.sin(p.reload * 9)) * 0.06;
        driver.reach('right', new Vector3(-0.1, 0.62 + pat, 0.42), new Vector3(0, -1, 0));
        driver.reach('left', new Vector3(0.1, 0.62 - pat, 0.42), new Vector3(0, -1, 0));
      }
    }
    for (const ball of this.balls) {
      const t = MathUtils.clamp(ball.time / FLIGHT, 0, 1);
      ball.mesh.visible = ball.time >= 0;
      ball.mesh.position.lerpVectors(ball.from, ball.to, t);
      ball.mesh.position.y += Math.sin(Math.PI * t) * 1.3;
    }
  }

  dispose() {
    this.props.removeFromParent();
  }
}
