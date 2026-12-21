import { MathUtils, Vector3 } from 'three';
import { ARENA_Z, facingAngle, idleControls, type ArenaContext, type ArenaGame, type ArenaSound, type Controls, type PlayerStatus } from './arena';

const WALK = 2.4;
const SHOVE = 5.2;
const PUSH = 6.2;
const BRACED = 0.3;
const COOLDOWN = 0.8;
const BODY = 0.72;
const FALL = 1.1;

type Wrestler = {
  x: number;
  vx: number;
  facing: number;
  shove: number;
  cooldown: number;
  landed: boolean;
  bracing: boolean;
  stun: number;
  hitFlash: number;
  fall: number;
  pace: number;
  stride: number;
};

/** Sumo on the road: shove the other off into the ditch. ↓ braces you against their shove. */
export class RoadSumo implements ArenaGame {
  readonly id = 'sumo';
  readonly title = 'Sumo na ceste';
  readonly goal = 'Vytlač súpera z cesty do priekopy! E strčí, ↓ sa zaprie.';
  winner: 0 | 1 | null = null;
  private readonly players: [Wrestler, Wrestler];
  private readonly edge: number;
  private splashed = false;
  /** The computer's reaction timers, by index. */
  private readonly brains = [0, 1].map(() => ({ think: 0.5, brace: null as boolean | null }));

  constructor(private readonly context: ArenaContext) {
    this.edge = context.halfWidth + 0.25;
    this.players = [0, 1].map((i) => ({
      x: (i ? 1 : -1) * 1.1, vx: 0, facing: i ? -1 : 1, shove: 0, cooldown: 0, landed: false, bracing: false,
      stun: 0, hitFlash: 0, fall: 0, pace: 0, stride: 0,
    })) as [Wrestler, Wrestler];
  }

  readonly briefing = {
    goal: 'Vytlač súpera z cesty',
    how: 'Kto vypadne z cesty do priekopy, prehral. Strč doňho, keď je blízko. Keď strká on, zaprí sa a skoro sa nepohneš.',
  };

  controls(keyboard: boolean): [string, string][] {
    return keyboard
      ? [['← →', 'pohyb a tlačenie'], ['E', 'strčiť'], ['↓', 'zaprieť sa (drž)']]
      : [['Páčka / kríž ← →', 'pohyb a tlačenie'], ['X alebo A', 'strčiť'], ['↓', 'zaprieť sa (drž)']];
  }

  keys(keyboard: boolean) {
    return keyboard ? '←→ tlač · E strčiť · ↓ zaprieť sa' : 'Páčka tlač · X strčiť · ↓ zaprieť sa';
  }

  start() {}

  status(index: 0 | 1): PlayerStatus {
    const p = this.players[index];
    // How far from falling off on their own side.
    const room = MathUtils.clamp((this.edge - Math.abs(p.x)) / this.edge, 0, 1);
    return { value: room, max: 1, text: room < 0.25 ? 'Na okraji!' : 'Na ceste' };
  }

  cue() {
    return null;
  }

  speech(index: 0 | 1) {
    const p = this.players[index];
    return p.fall > 0 ? 'Áááá!' : null;
  }

  grounded(index: 0 | 1) {
    return this.players[index].fall <= 0;
  }

  music() {
    return 'fight' as const;
  }

  /** The computer walks in and shoves, braces against some shoves, and steps back from its own edge. */
  botControls(index: 0 | 1, dt: number): Controls {
    const c = idleControls();
    const p = this.players[index];
    const o = this.players[1 - index];
    const brain = this.brains[index];
    brain.think -= dt;
    if (p.fall > 0 || p.stun > 0) return c;
    const dx = o.x - p.x;
    const toward = Math.sign(dx) || 1;
    if (o.shove > 0 && Math.abs(dx) < 1.4) {
      brain.brace ??= Math.random() < 0.35;
      if (brain.brace) {
        c.held.down = true;
        return c;
      }
    } else brain.brace = null;
    c.held[toward > 0 ? 'right' : 'left'] = true;
    // Its back to the ditch: shove at once to get away from it.
    const cornered = Math.abs(p.x) > this.edge - 0.9 && Math.sign(p.x) === -toward;
    if (Math.abs(dx) < 1.05 && p.cooldown <= 0 && (brain.think <= 0 || cornered)) {
      c.presses.weaponFire = true;
      brain.think = 0.55 + Math.random() * 0.7;
    }
    return c;
  }

  update(dt: number, controls: [Controls, Controls]) {
    const sounds: ArenaSound[] = [];
    for (const [i, p] of this.players.entries()) {
      const other = this.players[1 - i];
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.shove = Math.max(0, p.shove - dt);
      p.stun = Math.max(0, p.stun - dt);
      p.hitFlash = Math.max(0, p.hitFlash - dt);
      if (p.fall > 0) {
        p.fall += dt;
        continue;
      }
      p.facing = Math.sign(other.x - p.x) || p.facing;
      const { held, presses } = controls[i];
      const free = this.winner === null && p.stun <= 0;
      p.bracing = free && held.down;
      const direction = free && !p.bracing ? Number(held.right) - Number(held.left) : 0;
      p.vx = MathUtils.damp(p.vx, direction * WALK, p.bracing ? 14 : p.shove > 0 ? 1.5 : 7, dt);
      if (free && !p.bracing && (presses.weaponFire || presses.confirm) && p.cooldown <= 0) {
        p.vx = p.facing * SHOVE;
        p.shove = 0.3;
        p.cooldown = COOLDOWN;
        p.landed = false;
        sounds.push('swing');
      }
    }
    const [a, b] = this.players;
    for (const p of this.players) {
      const before = p.x;
      if (p.fall <= 0) p.x += p.vx * dt;
      p.pace = MathUtils.damp(p.pace, Math.min(1, Math.abs(p.x - before) / (dt * WALK)), 12, dt);
      p.stride += (p.x - before) * 5.2 * p.facing;
    }
    // Bodies touch: a shove sends the other flying; otherwise the stronger push wins.
    const gap = b.x - a.x;
    if (Math.abs(gap) < BODY && a.fall <= 0 && b.fall <= 0) {
      const dir = Math.sign(gap) || 1;
      const overlap = BODY - Math.abs(gap);
      const resistA = a.bracing ? 4 : 1;
      const resistB = b.bracing ? 4 : 1;
      a.x -= dir * overlap * resistB / (resistA + resistB);
      b.x += dir * overlap * resistA / (resistA + resistB);
      for (const [pusher, target] of [[a, b], [b, a]] as const) {
        if (pusher.shove > 0 && !pusher.landed) {
          pusher.landed = true;
          target.vx = pusher.facing * PUSH * (target.bracing ? BRACED : 1);
          target.stun = target.bracing ? 0.1 : 0.4;
          target.hitFlash = 0.35;
          pusher.vx *= 0.2;
          sounds.push(target.bracing ? 'block' : 'thud');
        }
      }
      const approach = (a.vx - b.vx) * dir;
      if (approach > 0) {
        const mean = (a.vx * resistA + b.vx * resistB) / (resistA + resistB);
        a.vx = b.vx = mean;
      }
    }
    for (const [i, p] of this.players.entries()) {
      if (p.fall <= 0 && Math.abs(p.x) > this.edge && this.winner === null) {
        p.fall = 0.001;
        this.winner = (1 - i) as 0 | 1;
      }
      if (p.fall > 0.45 && !this.splashed) {
        this.splashed = true;
        sounds.push('splash');
      }
    }
    return sounds;
  }

  draw(dt: number) {
    for (const [i, p] of this.players.entries()) {
      const driver = this.context.drivers[i];
      const fall = MathUtils.clamp(p.fall / FALL, 0, 1);
      const out = Math.sign(p.x) || 1;
      const hit = p.hitFlash / 0.35;
      driver.position.set(p.x + out * fall * 0.6, -fall * fall * 1.4 - (p.bracing ? 0.15 : 0), ARENA_Z);
      driver.rotation.set(0, facingAngle(p.facing), -out * fall * 1.2 + hit * 0.2 * p.facing);
      driver.fightPose(dt, 0, 1, p.bracing ? 0.45 : 0, hit, false, p.pace, p.stride);
      // Hands out in front, pushing.
      const push = p.shove > 0 ? 0.25 : 0;
      for (const [side, x] of [['right', -0.16], ['left', 0.16]] as const) {
        driver.reach(side, new Vector3(x, 1.2 + (fall ? 0.4 : 0), 0.38 + push), new Vector3(0, 0.3, 1).normalize());
      }
      driver.visible = p.fall < FALL + 0.6;
    }
  }

  dispose() {}
}
