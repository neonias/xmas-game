import {
  AdditiveBlending, BoxGeometry, CircleGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, SphereGeometry, Vector3,
} from 'three';
import { setToon } from '../../cartoon-art';
import type { Driver } from '../../driver';
import type { DriverId } from '../../driver-options';
import { buildForklift } from '../../forklift';
import { bolt, rifle, zigzag } from '../../moat-ult-art';
import { Pikachu } from '../../pikachu';
import { elzaFor } from '../abilities/elza-model';
import { gavelMesh } from '../weapons/art';
import { flowerModel, seedMesh, type FlowerModel } from '../weapons/flower-art';
import { ARENA_Z, facingAngle, idleControls, type ArenaContext, type ArenaGame, type ArenaSound, type Controls, type PlayerStatus } from './arena';

const LIVES = 16;
const ULT_HITS = 3;
const SWING = 0.45;
const CONTACT = 0.2;
const REACH = 1.45;
const SPEED = 3;
const GRAVITY = 14;
const JUMP = 5.4;
/** A swing misses someone this high in the air. */
const DODGE = 0.4;
const smooth = MathUtils.smoothstep;
const forward = new Vector3(0, 0, 1);
const upward = new Vector3(0, 1, 0);

type UltKind = 'rifle' | 'ice' | 'forklift' | 'muscle' | 'hammer' | 'plant' | 'pikachu';
const ults: Record<DriverId, { kind: UltKind; name: string; line: string; busy: number }> = {
  janko: { kind: 'rifle', name: 'Vzduchovka', line: 'Teraz ťa mám!', busy: 1.6 },
  mato: { kind: 'ice', name: 'Ľadová kráľovná', line: 'Ľadová kráľovná je tu! ❄️', busy: 1.2 },
  zdenka: { kind: 'forklift', name: 'Vysokozdvižný vozík', line: 'Vozíííík! Nalož ho!', busy: 0.6 },
  mirka: { kind: 'muscle', name: 'Svalová sila', line: 'Teraz uvidíš! 💪', busy: 0.5 },
  patrik: { kind: 'hammer', name: 'Kladivo z neba', line: 'Zhyň, v mene Slovenskej republiky!', busy: 1.5 },
  luky: { kind: 'plant', name: 'Semienko', line: 'Kvetinka, chyť si ho! 🌱', busy: 0.8 },
  janka: { kind: 'pikachu', name: 'Pikachu', line: 'Pikachu, pomôž mi! ⚡', busy: 0.5 },
};
/** What each ultimate does here, for the briefing. */
const ultNotes: Record<UltKind, string> = {
  rifle: 'tri výstrely, každý za 1 život, nedajú sa zablokovať',
  ice: 'zmrazí súpera na 2,5 s a potom 6 s hádžeš ľad na diaľku',
  forklift: 'vozík drží súpera 3 s na vidliciach, potom spadne (2 životy)',
  muscle: '6 s svalov: každý úder za 2 životy a odhodí súpera na kraj',
  hammer: '1 život a súper je 3 s sploštený a pomalý',
  plant: 'kvet drží súpera 3 s, medzitým ho môžeš biť',
  pikachu: 'blesk za 2 životy a súper je 2 s pomalší',
};
const T = {
  rifleShots: [0.5, 0.85, 1.2],
  iceCast: 0.7,
  freeze: 2.5,
  elza: 6,
  scoop: 1.6,
  lifted: 3,
  muscle: 6,
  hammerHit: 1.45,
  flattened: 3,
  plantGrab: 1.4,
  grabbed: 3,
  zap: 1.9,
  zapSlow: 2,
};

class Fighter {
  x: number;
  y = 0;
  vy = 0;
  facing: number;
  pace = 0;
  stride = 0;
  hp = LIVES;
  charge = 0;
  swingTime = SWING;
  /** Can't act: recoiling from a block or from a hit. */
  stun = 0;
  hitFlash = 0;
  guard = 0;
  blocking = false;
  frozen = 0;
  /** Lifted on the forks or held by the flower. */
  held = 0;
  heldBy: UltKind | null = null;
  slowed = 0;
  flattened = 0;
  buff = 0;
  elza = 0;
  ultKind: UltKind | null = null;
  ultTime = 0;
  /** Seconds the ultimate's line stays over the head. */
  says = 0;

  constructor(readonly index: 0 | 1, readonly driver: Driver, readonly driverId: DriverId, x: number) {
    this.x = x;
    this.facing = index === 0 ? 1 : -1;
  }

  get ult() {
    return ults[this.driverId];
  }

  get busy() {
    return this.ultKind !== null && this.ultTime < this.ult.busy;
  }

  get helpless() {
    return this.stun > 0 || this.frozen > 0 || this.held > 0 || this.busy;
  }

  get ultReady() {
    return this.charge >= ULT_HITS && this.ultKind === null;
  }
}

/** The ultimate's props for one fighter: built once, shown while it plays. */
class UltProps {
  readonly group = new Group();
  readonly rifle = rifle();
  readonly pellets: Mesh[] = [];
  readonly flash = new Mesh(new SphereGeometry(0.06, 10, 8),
    new MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }));
  readonly shardMaterial = new MeshStandardMaterial({ color: 0xe6f8ff, emissive: 0x7cc8ff, emissiveIntensity: 0.8, roughness: 0.1 });
  readonly shards: Mesh[] = [];
  readonly spike = new Mesh(new OctahedronGeometry(1), this.shardMaterial);
  readonly beam = new Mesh(new CylinderGeometry(1, 1, 1, 12, 1, true), new MeshBasicMaterial({
    color: 0xaee6ff, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  readonly ice = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({
    color: 0xc4ecff, emissive: 0x3a7fa8, emissiveIntensity: 0.35, roughness: 0.08, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  readonly hammer = gavelMesh();
  readonly shadow = new Mesh(new CircleGeometry(1, 32), new MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.3, depthWrite: false }));
  readonly seed = seedMesh().group;
  readonly pikachu = new Pikachu();
  readonly bolts = [bolt(), bolt(), bolt()];
  forklift?: { root: Group; mast: Group; carriage: Group };
  flower?: FlowerModel;
  elza: Driver | null = null;
  boltTime = 0;

  constructor(cartoon: boolean) {
    for (let i = 0; i < 3; i++) {
      this.pellets.push(new Mesh(new SphereGeometry(0.025, 8, 6), new MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.7 })));
    }
    for (let i = 0; i < 10; i++) this.shards.push(new Mesh(new OctahedronGeometry(0.08), this.shardMaterial));
    this.spike.scale.set(0.11, 0.42, 0.11);
    this.ice.renderOrder = 2;
    this.hammer.scale.setScalar(3);
    this.shadow.rotation.x = -Math.PI / 2;
    this.pikachu.scale.setScalar(1.3);
    this.group.add(this.rifle, this.flash, ...this.pellets, ...this.shards, this.spike, this.beam, this.ice, this.hammer,
      this.shadow, this.seed, this.pikachu, ...this.bolts);
    if (cartoon) setToon(this.pikachu, true);
  }

  hide() {
    for (const child of this.group.children) child.visible = false;
  }
}

/** Sword fight: 16 lives each, block with ↓, jump with ↑, and an ultimate after three hits. */
export class SwordDuel implements ArenaGame {
  readonly id = 'duel';
  readonly title = 'Súboj mečmi';
  readonly goal = 'Zober súperovi všetkých 16 životov. ↓ blokuje, ↑ preskočí sek.';
  winner: 0 | 1 | null = null;
  private readonly fighters: [Fighter, Fighter];
  private readonly props: [UltProps, UltProps];
  private readonly half: number;
  private time = 0;
  /** The computer's reaction timers, by index. */
  private readonly brains = [0, 1].map(() => ({ think: 0.6, ult: 1 + Math.random() * 2, block: null as boolean | null }));

  constructor(private readonly context: ArenaContext) {
    this.half = Math.min(context.halfWidth + 0.6, 4.2);
    this.fighters = [0, 1].map((i) => new Fighter(i as 0 | 1, context.drivers[i], context.racers[i].driverId,
      (i ? 1 : -1) * Math.min(2, this.half - 0.6))) as [Fighter, Fighter];
    this.props = [new UltProps(context.cartoon), new UltProps(context.cartoon)];
    for (const props of this.props) {
      context.stage.add(props.group);
      props.hide();
    }
    if (context.early !== null) this.fighters[context.early].charge = 1.5;
  }

  readonly briefing = {
    goal: 'Poraz súpera',
    how: `Zober mu všetkých ${LIVES} životov mečom a svojou ultinou. Seky blokuj (zablokovaný útočník sa zapotáca) alebo ich preskoč. Ultina sa nabije po ${ULT_HITS} zásahoch (trochu aj z tých, ktoré dostaneš).`,
  };

  keys(keyboard: boolean) {
    return keyboard ? '←→ pohyb · ↑ skok · ↓ blok · E sek · Q ultina' : 'Páčka pohyb · ↑ skok · ↓ blok · X sek · Y ultina';
  }

  controls(keyboard: boolean): [string, string][] {
    return keyboard
      ? [['← →', 'pohyb'], ['↑', 'skok, preskočí sek'], ['↓', 'blok (drž)'], ['E', 'sek mečom'], ['Q', 'ultina']]
      : [['Páčka / kríž ← →', 'pohyb'], ['↑', 'skok, preskočí sek'], ['↓', 'blok (drž)'], ['X alebo A', 'sek mečom'], ['Y', 'ultina']];
  }

  playerNote(index: 0 | 1) {
    const ult = this.fighters[index].ult;
    return `Ultina: ${ult.name} – ${ultNotes[ult.kind]}`;
  }

  start() {}

  status(index: 0 | 1): PlayerStatus {
    const f = this.fighters[index];
    return { value: f.hp, max: LIVES, text: `${f.hp} / ${LIVES} ❤`, charge: Math.min(1, f.charge / ULT_HITS), ready: f.ultReady };
  }

  cue() {
    for (const f of this.fighters) {
      if (f.ultKind && f.ultTime < 1.4) return `Ultina: ${f.ult.name}!`;
    }
    return null;
  }

  speech(index: 0 | 1) {
    const f = this.fighters[index];
    return f.says > 0 ? f.ult.line : null;
  }

  music() {
    if (this.fighters.some((f) => f.elza > 0)) return 'elza' as const;
    if (this.fighters.some((f) => f.ultKind === 'pikachu' && f.ultTime < 4.5)) return 'pokemon' as const;
    return 'fight' as const;
  }

  /** The computer closes in and swings, sometimes blocks or jumps a swing, and uses its ultimate after a moment. */
  botControls(index: 0 | 1, dt: number): Controls {
    const c = idleControls();
    const f = this.fighters[index];
    const o = this.fighters[1 - index];
    const brain = this.brains[index];
    brain.think -= dt;
    if (f.helpless) return c;
    const dx = o.x - f.x;
    const distance = Math.abs(dx);
    const toward = Math.sign(dx) || 1;
    // A swing (or Elza's ice) is coming: block it about half the time, now and then jump it.
    const threat = o.swingTime < CONTACT && (o.elza > 0 || distance <= REACH + 0.25) && !o.helpless;
    if (threat) {
      brain.block ??= Math.random() < 0.35;
      if (brain.block) c.held.down = true;
      else if (o.elza <= 0 && Math.random() < 0.04) c.presses.up = true;
      return c;
    }
    brain.block = null;
    if (f.ultReady) {
      brain.ult -= dt;
      if (brain.ult <= 0) {
        brain.ult = 1 + Math.random() * 2;
        c.presses.ult = true;
        return c;
      }
    }
    // As Elza it keeps its distance and throws ice; otherwise it walks up to sword's reach.
    const want = f.elza > 0 ? 3 : 1.15;
    if (distance > want + 0.15) c.held[toward > 0 ? 'right' : 'left'] = true;
    else if (f.elza > 0 && distance < want - 0.6) c.held[toward > 0 ? 'left' : 'right'] = true;
    const inReach = f.elza > 0 || distance <= REACH;
    if (inReach && brain.think <= 0 && f.swingTime >= SWING && o.heldBy !== 'forklift') {
      c.presses.weaponFire = true;
      brain.think = (f.elza > 0 ? 0.8 : 0.5) + Math.random() * 0.5;
    }
    return c;
  }

  update(dt: number, controls: [Controls, Controls]) {
    const sounds: ArenaSound[] = [];
    this.time += dt;
    if (this.winner !== null) {
      for (const f of this.fighters) this.physics(f, dt, 0);
      return sounds;
    }
    for (const [i, f] of this.fighters.entries()) {
      const other = this.fighters[1 - i];
      const { held, presses } = controls[i];
      this.tick(f, dt);
      f.facing = Math.sign(other.x - f.x) || f.facing;
      f.blocking = held.down && f.y === 0 && !f.helpless && f.swingTime >= SWING;
      f.guard = MathUtils.damp(f.guard, Number(f.blocking), 18, dt);
      let direction = 0;
      if (!f.helpless) {
        direction = Number(held.right) - Number(held.left);
        if (presses.up && f.y === 0 && f.flattened <= 0) f.vy = JUMP;
        if ((presses.weaponFire || presses.confirm) && !f.blocking && f.swingTime >= SWING) {
          f.swingTime = 0;
          sounds.push(f.elza > 0 ? 'throw' : 'swing');
        }
        if (presses.ult && f.ultReady) this.startUlt(f, sounds);
      }
      const speed = SPEED * (f.blocking ? 0.3 : 1) * (f.slowed > 0 || f.flattened > 0 ? 0.45 : 1);
      this.physics(f, dt, direction * speed);
    }
    // They cannot walk through each other.
    const [a, b] = this.fighters;
    const gap = b.x - a.x;
    if (Math.abs(gap) < 0.7 && a.held <= 0 && b.held <= 0) {
      const push = (0.7 - Math.abs(gap)) / 2 * (Math.sign(gap) || 1);
      a.x = MathUtils.clamp(a.x - push, -this.half, this.half);
      b.x = MathUtils.clamp(b.x + push, -this.half, this.half);
    }
    for (const [i, f] of this.fighters.entries()) this.resolve(f, this.fighters[1 - i], dt, sounds);
    for (const [i, f] of this.fighters.entries()) {
      if (f.hp <= 0 && this.winner === null) this.winner = (1 - i) as 0 | 1;
    }
    return sounds;
  }

  private tick(f: Fighter, dt: number) {
    f.stun = Math.max(0, f.stun - dt);
    f.hitFlash = Math.max(0, f.hitFlash - dt);
    f.frozen = Math.max(0, f.frozen - dt);
    f.slowed = Math.max(0, f.slowed - dt);
    f.flattened = Math.max(0, f.flattened - dt);
    f.buff = Math.max(0, f.buff - dt);
    f.elza = Math.max(0, f.elza - dt);
    f.says = Math.max(0, f.says - dt);
    if (f.held > 0) {
      f.held = Math.max(0, f.held - dt);
      if (f.held === 0) f.heldBy = null;
    }
  }

  private physics(f: Fighter, dt: number, velocity: number) {
    const before = f.x;
    f.x = MathUtils.clamp(f.x + velocity * dt, -this.half, this.half);
    f.pace = MathUtils.damp(f.pace, Math.min(1, Math.abs(f.x - before) / (dt * SPEED)), 14, dt);
    f.stride += (f.x - before) * 5.2 * f.facing;
    if (f.y > 0 || f.vy > 0) {
      f.vy -= GRAVITY * dt;
      f.y = Math.max(0, f.y + f.vy * dt);
      if (f.y === 0) f.vy = 0;
    }
  }

  /** Damage to `target`; returns false if it was blocked. */
  private strike(attacker: Fighter, target: Fighter, amount: number, sounds: ArenaSound[], blockable: boolean) {
    if (blockable && target.blocking) {
      attacker.stun = 0.55;
      sounds.push('block');
      return false;
    }
    target.hp = Math.max(0, target.hp - amount);
    target.hitFlash = 0.42;
    sounds.push('hit');
    return true;
  }

  private resolve(f: Fighter, other: Fighter, dt: number, sounds: ArenaSound[]) {
    const before = f.swingTime;
    f.swingTime += dt;
    // A sword swing or, as Elza, a thrown ice spike, lands at CONTACT.
    if (before < CONTACT && f.swingTime >= CONTACT && !f.helpless) {
      const reach = f.elza > 0 ? Infinity : REACH;
      const inReach = Math.abs(other.x - f.x) <= reach && other.y < DODGE && other.heldBy !== 'forklift';
      if (inReach && this.strike(f, other, f.buff > 0 ? 2 : 1, sounds, true)) {
        f.charge = Math.min(ULT_HITS, f.charge + (f.ultKind ? 0 : 1));
        other.charge = Math.min(ULT_HITS, other.charge + 1 / 3);
        other.stun = Math.max(other.stun, f.buff > 0 ? 0.6 : 0.25);
        // Mirka's punch throws them to the edge; an ordinary hit pushes a little.
        const knock = f.buff > 0 ? this.half * 2 : 0.35;
        other.x = MathUtils.clamp(other.x + f.facing * knock, -this.half, this.half);
        if (f.buff > 0) sounds.push('thud');
      }
    }
    if (f.ultKind) {
      const was = f.ultTime;
      f.ultTime += dt;
      this.ultEvents(f, other, (t) => was < t && f.ultTime >= t, sounds);
    }
  }

  private startUlt(f: Fighter, sounds: ArenaSound[]) {
    f.charge = 0;
    f.ultKind = f.ult.kind;
    f.ultTime = 0;
    f.says = 1.8;
    sounds.push('ult');
  }

  private ultEvents(f: Fighter, other: Fighter, at: (t: number) => boolean, sounds: ArenaSound[]) {
    let length = f.ult.busy + 0.5;
    switch (f.ultKind) {
      case 'rifle':
        for (const shot of T.rifleShots) {
          if (at(shot - 0.12)) sounds.push('shot');
          if (at(shot)) this.strike(f, other, 1, sounds, false);
        }
        break;
      case 'ice':
        if (at(0.3)) f.elza = T.elza;
        if (at(T.iceCast)) {
          other.frozen = T.freeze;
          sounds.push('freeze');
        }
        length = 0.3 + T.elza;
        break;
      case 'forklift':
        if (at(T.scoop)) {
          other.held = T.lifted;
          other.heldBy = 'forklift';
          sounds.push('thud');
        }
        if (at(T.scoop + T.lifted)) this.strike(f, other, 2, sounds, false);
        length = T.scoop + T.lifted + 1.2;
        break;
      case 'muscle':
        if (at(0.001)) f.buff = T.muscle;
        length = T.muscle;
        break;
      case 'hammer':
        if (at(T.hammerHit)) {
          this.strike(f, other, 1, sounds, false);
          other.flattened = T.flattened;
          sounds.push('thud');
        }
        length = T.hammerHit + 1.4;
        break;
      case 'plant':
        if (at(T.plantGrab)) {
          other.held = T.grabbed;
          other.heldBy = 'plant';
          sounds.push('hit');
        }
        length = T.plantGrab + T.grabbed + 0.6;
        break;
      case 'pikachu':
        if (at(T.zap - 0.25)) sounds.push('zap');
        if (at(T.zap)) {
          this.strike(f, other, 2, sounds, false);
          other.slowed = T.zapSlow;
        }
        length = 4.5;
        break;
    }
    if (f.ultTime >= length) f.ultKind = null;
  }

  // ---------------------------------------------------------------- Drawing

  draw(dt: number) {
    for (const f of this.fighters) this.pose(f, dt);
    for (const [i, f] of this.fighters.entries()) this.drawUlt(f, this.fighters[1 - i], this.props[i], dt);
  }

  private pose(f: Fighter, dt: number) {
    const driver = f.driver;
    const lost = this.winner !== null && this.winner !== f.index;
    const hit = f.hitFlash / 0.42;
    const flat = f.flattened > 0 ? smooth(f.flattened, 0, 0.3) : 0;
    let y = f.y;
    let z = ARENA_Z;
    if (f.heldBy === 'forklift') {
      y = 1.05 * smooth(f.held, 0, 0.3) * smooth(T.lifted - f.held, 0, 0.4);
      z = ARENA_Z - 0.75 * smooth(T.lifted - f.held, 0, 0.3);
    } else if (f.heldBy === 'plant') {
      y = 0.45 * smooth(T.grabbed - f.held, 0, 0.3) * smooth(f.held, 0, 0.3);
    }
    driver.position.set(f.x - f.facing * hit * 0.2, y, z);
    driver.rotation.set(0, facingAngle(f.facing), (lost ? f.facing * 1.4 : hit * 0.15 * f.facing));
    driver.scale.set(1 + flat * 0.25, 1 - flat * 0.5, 1 + flat * 0.25);
    const swing = f.elza > 0 ? 1 : Math.min(1, f.swingTime / SWING);
    const wiggle = f.held > 0 ? Math.sin(this.time * 18) * 0.5 : 0;
    const aiming = f.ultKind === 'rifle' && f.ultTime < f.ult.busy + 0.15;
    driver.fightPose(dt, f.elza > 0 || aiming ? 0 : 1, swing, Math.min(1, f.y), hit, lost, f.pace, f.stride, f.guard);
    if (wiggle) driver.reach('left', new Vector3(0.3, 1.2 + wiggle * 0.3, 0.2), upward);
    driver.bulk(f.buff > 0 ? 1.5 * smooth(f.buff, 0, 0.4) * smooth(T.muscle - f.buff, 0, 0.4) : 0);
    driver.visible = f.elza <= 0;
  }

  /** A point in the driver's own space, in the stage's space. */
  private fromDriver(driver: Driver, local: Vector3) {
    return local.clone().applyQuaternion(driver.quaternion).add(driver.position);
  }

  private chest(f: Fighter) {
    return f.driver.position.clone().add(new Vector3(0, 1.15 * f.driver.scale.y, 0));
  }

  private drawUlt(f: Fighter, other: Fighter, props: UltProps, dt: number) {
    props.hide();
    // Frozen in a block of ice, whoever froze them.
    if (f.frozen > 0) {
      const melt = smooth(f.frozen, 0, 0.35);
      props.ice.visible = true;
      props.ice.position.copy(f.driver.position).add(new Vector3(0, 0.9, 0));
      props.ice.scale.set(0.8, 1.9 * (0.6 + 0.4 * melt), 0.8);
      props.ice.material.opacity = 0.5 * melt;
    }
    this.drawElza(f, other, props, dt);
    const t = f.ultTime;
    switch (f.ultKind) {
      case 'rifle': {
        if (t > f.ult.busy + 0.15) break;
        const raise = smooth(t, 0, 0.3);
        const driver = f.driver;
        driver.reach('right', new Vector3(-0.1, MathUtils.lerp(1.0, 1.3, raise), MathUtils.lerp(0.2, 0.08, raise)), forward);
        driver.reach('left', new Vector3(0.02, MathUtils.lerp(1.05, 1.33, raise), MathUtils.lerp(0.25, 0.42, raise)), forward);
        props.rifle.visible = true;
        props.rifle.position.copy(this.fromDriver(driver, new Vector3(-0.06, MathUtils.lerp(1.0, 1.32, raise), 0.02)));
        props.rifle.quaternion.copy(driver.quaternion);
        props.rifle.updateMatrixWorld(true);
        const muzzle = this.fromDriver(driver, new Vector3(-0.06, 1.35, 0.8));
        for (const [i, shot] of T.rifleShots.entries()) {
          const flight = (t - (shot - 0.12)) / 0.12;
          props.pellets[i].visible = flight >= 0 && flight < 1;
          if (props.pellets[i].visible) props.pellets[i].position.lerpVectors(muzzle, this.chest(other), flight);
          if (flight >= 0 && flight < 0.4) {
            props.flash.visible = true;
            props.flash.position.copy(muzzle);
          }
        }
        break;
      }
      case 'forklift': {
        const lift = this.forklift(props);
        lift.root.visible = t < T.scoop + T.lifted + 1.2;
        const from = -f.facing * (this.half + 4);
        const reachFork = 1.9;
        const scoopX = other.x - f.facing * reachFork;
        const x = t < T.scoop
          ? MathUtils.lerp(from, scoopX, 1 - (1 - smooth(t, 0.3, T.scoop)) ** 2)
          : t < T.scoop + T.lifted ? other.x - f.facing * reachFork
            : MathUtils.lerp(scoopX, from, smooth(t, T.scoop + T.lifted + 0.1, T.scoop + T.lifted + 1.2));
        lift.root.position.set(x, 0, ARENA_Z - 0.75);
        lift.root.rotation.y = f.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
        const up = other.heldBy === 'forklift' ? 1 : 0;
        lift.carriage.position.y = MathUtils.damp(lift.carriage.position.y, 0.04 + up * 0.95, 6, dt);
        break;
      }
      case 'hammer': {
        const point = other.driver.position.clone();
        this.raiseArms(f.driver, smooth(t, 0, 0.35) * (1 - smooth(t, 1.1, 1.4)));
        props.shadow.visible = t > 0.5 && t < 2.6;
        props.shadow.position.set(point.x, 0.03, point.z);
        props.shadow.scale.setScalar(0.15 + 0.4 * smooth(t, 0.5, T.hammerHit));
        const fall = smooth(t, 1.0, T.hammerHit) ** 2;
        const leave = smooth(t, 2.2, 2.8);
        props.hammer.visible = t > 1.0 && t < 2.8;
        props.hammer.position.set(point.x, MathUtils.lerp(8, 1.75 * other.driver.scale.y + 0.6, fall) + leave * 3, point.z);
        props.hammer.rotation.set(0, 0, Math.PI / 2 - 0.5 * (1 - fall));
        props.hammer.scale.setScalar(3 * (1 - leave * 0.8));
        break;
      }
      case 'plant': {
        const flower = this.flower(props);
        flower.root.visible = t > 0.8 && t < T.plantGrab + T.grabbed + 0.6;
        const throwing = smooth(t, 0, 0.25) * (1 - smooth(t, 0.35, 0.6));
        if (throwing > 0) f.driver.reach('right', new Vector3(-0.2, 1.0 + throwing * 0.6, 0.2 + throwing * 0.2), forward);
        const flight = (t - 0.3) / 0.5;
        const spot = new Vector3(other.x, 0, ARENA_Z - 0.85);
        props.seed.visible = flight >= 0 && flight < 1;
        if (props.seed.visible) {
          props.seed.position.lerpVectors(this.fromDriver(f.driver, new Vector3(-0.2, 1.6, 0.4)), spot, flight);
          props.seed.position.y += Math.sin(Math.PI * flight) * 1.2;
        }
        flower.root.position.copy(spot);
        // Facing the camera, over the one it holds.
        flower.root.rotation.set(0, Math.PI, 0);
        flower.mound.visible = true;
        for (const clod of flower.clods) clod.mesh.visible = false;
        flower.sprout.visible = t < 1.0;
        flower.sprout.scale.setScalar(smooth(t, 0.8, 0.95));
        const grown = smooth(t, 0.9, T.plantGrab) * (1 - smooth(t, T.plantGrab + T.grabbed, T.plantGrab + T.grabbed + 0.6));
        flower.plant.visible = grown > 0;
        flower.plant.scale.setScalar(Math.max(0.001, grown));
        flower.root.rotateX(-0.15 * smooth(t, 1.1, T.plantGrab) + Math.sin(this.time * 3) * 0.05);
        break;
      }
      case 'pikachu': {
        const pikachu = props.pikachu;
        const call = smooth(t, 0, 0.2) * (1 - smooth(t, 0.8, 1.1));
        if (call > 0) f.driver.reach('right', new Vector3(-0.2, 1.0 + call * 0.6, 0.35), upward);
        pikachu.visible = t > 0.3 && t < 4.4;
        const stopX = other.x - f.facing * 1.2;
        const from = -f.facing * (this.half + 3);
        const run = (t - 0.3) / 1.2;
        const leave = smooth(t, 3.4, 4.4);
        const x = MathUtils.lerp(MathUtils.lerp(from, stopX, Math.min(1, run)), from, leave);
        const zap = smooth(t, 1.55, 1.75) * (1 - smooth(t, 2.5, 2.75));
        const cheer = smooth(t, 2.8, 3.0) * (1 - leave);
        const hop = Math.sin(Math.PI * MathUtils.clamp((t - 1.6) / 0.5, 0, 1)) * 0.35;
        pikachu.position.set(x, hop, ARENA_Z + 0.6);
        pikachu.rotation.set(0, (leave > 0 ? -f.facing : f.facing) * Math.PI / 2, 0);
        pikachu.pose(this.time, run < 1 || leave > 0 ? 1 : 0, zap, cheer);
        if (zap > 0.5) {
          pikachu.updateMatrixWorld(true);
          const origin = pikachu.parent!.worldToLocal(pikachu.localToWorld(pikachu.sparkOrigin.clone()));
          props.boltTime -= dt;
          for (const [i, line] of props.bolts.entries()) {
            line.visible = true;
            if (props.boltTime <= 0) zigzag(line, origin, this.chest(other).add(new Vector3(0, (i - 1) * 0.3, 0)));
          }
          if (props.boltTime <= 0) props.boltTime = 0.05;
          other.driver.visible = Math.sin(this.time * 55) > -0.3;
        }
        break;
      }
    }
  }

  private drawElza(f: Fighter, other: Fighter, props: UltProps, dt: number) {
    if (f.elza <= 0) {
      if (props.elza) props.elza.visible = false;
      return;
    }
    const elza = (props.elza ??= elzaFor(this.context.racers[f.index].rig, this.context.cartoon));
    if (!elza) {
      f.driver.visible = true;
      return;
    }
    if (elza.parent !== this.context.stage) this.context.stage.add(elza);
    elza.visible = true;
    elza.position.copy(f.driver.position);
    elza.rotation.copy(f.driver.rotation);
    elza.fightPose(dt, 0, 1, Math.min(1, f.y), f.hitFlash / 0.42, false, f.pace, f.stride);
    const t = f.ultTime;
    const target = this.chest(other);
    const cast = smooth(t, 0.4, 0.6) * (1 - smooth(t, 1.0, 1.25));
    if (cast > 0) {
      for (const side of [-1, 1]) elza.reach(side < 0 ? 'right' : 'left', new Vector3(side * 0.1, 1.0 + cast * 0.28, 0.25 + cast * 0.38), forward);
    }
    const hand = this.fromDriver(elza, new Vector3(0, 1.28, 0.68));
    const beam = smooth(t, 0.6, 0.68) * (1 - smooth(t, 0.9, 1.05));
    if (beam > 0) {
      props.beam.visible = true;
      props.beam.position.lerpVectors(hand, target, 0.5);
      props.beam.quaternion.setFromUnitVectors(upward, target.clone().sub(hand).normalize());
      props.beam.scale.set(0.07 * beam, hand.distanceTo(target), 0.07 * beam);
    }
    // E throws an ice spike as long as she is Elza.
    const thrown = f.swingTime;
    if (thrown < 0.4) {
      const arm = Math.sin(Math.PI * Math.min(1, thrown / 0.3));
      elza.reach('right', new Vector3(-0.12, 1.05 + arm * 0.3, 0.1 + arm * 0.5), forward);
      const flight = (thrown - 0.05) / 0.15;
      if (flight >= 0 && flight < 1) {
        const from = this.fromDriver(elza, new Vector3(-0.12, 1.35, 0.6));
        props.spike.visible = true;
        props.spike.position.lerpVectors(from, target, flight);
        props.spike.quaternion.setFromUnitVectors(upward, target.clone().sub(from).normalize());
      }
    }
  }

  private raiseArms(driver: Driver, raise: number) {
    if (raise <= 0) return;
    driver.reach('right', new Vector3(-0.2, 1.0 + raise * 0.75, 0.25), upward);
    driver.reach('left', new Vector3(0.2, 1.0 + raise * 0.75, 0.25), upward);
  }

  private forklift(props: UltProps) {
    if (!props.forklift) {
      const rig = buildForklift();
      if (rig.carrier) rig.carrier.visible = false;
      if (this.context.cartoon) setToon(rig.root, true);
      props.group.add(rig.root);
      props.forklift = {
        root: rig.root,
        mast: rig.root.getObjectByName('Forklift mast') as Group,
        carriage: rig.root.getObjectByName('Forklift carriage') as Group,
      };
    }
    return props.forklift;
  }

  private flower(props: UltProps) {
    if (!props.flower) {
      props.flower = flowerModel(0.8);
      props.flower.patch.visible = false;
      props.flower.root.scale.setScalar(0.62);
      if (this.context.cartoon) setToon(props.flower.root, true);
      props.group.add(props.flower.root);
    }
    return props.flower;
  }

  dispose() {
    for (const props of this.props) {
      props.group.removeFromParent();
      props.elza?.removeFromParent();
    }
  }
}
