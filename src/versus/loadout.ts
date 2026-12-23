import type { AbilityDef, AbilityRun } from './abilities/ability';
import type { RaceWorld } from './entities';
import type { Racer } from './racer';
import type { WeaponDef } from './weapons';

export type Slot =
  | { kind: 'weapon'; weapon: WeaponDef; wait: number }
  | { kind: 'ability'; ability: AbilityDef; wait: number }
  | { kind: 'bonus'; weapon: WeaponDef; charges: number };

/** What the HUD shows for one slot. */
export type SlotView = {
  /** Symbol id of the icon (see icon.ts). */
  icon: string;
  name: string;
  active: boolean;
  /** 0–1 charged. */
  ready: number;
  kind: Slot['kind'];
  charges?: number;
  /** 0–1 of a running ability left. */
  running?: number;
};

/**
 * A player's weapons in the order W/Y cycles them: the driver's weapons, the driver's ability, the
 * vehicle's slick and, after a weapon box, the bonus weapon. E/X uses the active one.
 */
export class Loadout {
  readonly slots: Slot[];
  active = 0;
  running: AbilityRun | null = null;
  private bonus: Extract<Slot, { kind: 'bonus' }> | null = null;

  /** A sled leaves no slick behind: `slick` is left out in the sled race. */
  constructor(weapons: WeaponDef[], ability: AbilityDef, slick?: WeaponDef) {
    this.slots = [
      ...weapons.map((weapon) => ({ kind: 'weapon' as const, weapon, wait: 0 })),
      { kind: 'ability', ability, wait: 0 },
      ...(slick ? [{ kind: 'weapon' as const, weapon: slick, wait: 0 }] : []),
    ];
  }

  /** The ability slot, whatever slot is active (a sled's trick has its own button). */
  get ability() {
    return this.slots.find((slot): slot is Extract<Slot, { kind: 'ability' }> => slot.kind === 'ability') ?? null;
  }

  /** Uses the ability directly, without making it the active slot; returns false if it is not ready. */
  useAbility(owner: Racer, world: RaceWorld) {
    const index = this.slots.findIndex((slot) => slot.kind === 'ability');
    if (index < 0) return false;
    const active = this.active;
    this.active = index;
    const used = this.fire(owner, world);
    this.active = active;
    return used;
  }

  /** Every slot in W/Y order, the bonus last. */
  get all(): Slot[] {
    return this.bonus ? [...this.slots, this.bonus] : this.slots;
  }

  get hasBonus() {
    return !!this.bonus;
  }

  /** A weapon box: the bonus slot fills; the active slot stays, W/Y reaches the bonus. */
  grant(weapon: WeaponDef) {
    if (this.bonus) return false;
    this.bonus = { kind: 'bonus', weapon, charges: weapon.charges ?? 1 };
    return true;
  }

  next() {
    this.active = (this.active + 1) % this.all.length;
  }

  update(dt: number) {
    if (this.running && !this.running.update(dt)) this.running = null;
    for (const slot of this.slots) {
      if (slot.kind === 'bonus') continue;
      // An ability recharges only once its effect is over.
      if (slot.kind === 'ability' && this.running) continue;
      slot.wait = Math.max(0, slot.wait - dt);
    }
  }

  /** Uses the active slot; returns false if it is not ready. */
  fire(owner: Racer, world: RaceWorld) {
    const slot = this.all[this.active];
    if (!slot) return false;
    if (this.running?.busyHands) return false;
    if (slot.kind === 'bonus') {
      if (!slot.weapon.fire(owner, world)) return false;
      slot.charges--;
      if (slot.charges <= 0) {
        this.bonus = null;
        this.active = 0;
      }
      return true;
    }
    if (slot.wait > 0) return false;
    if (slot.kind === 'ability') {
      if (this.running || (slot.ability.canUse && !slot.ability.canUse(owner, world))) return false;
      this.running = slot.ability.start(owner, world);
      slot.wait = slot.ability.cooldown;
      return true;
    }
    if (!slot.weapon.fire(owner, world)) return false;
    slot.wait = slot.weapon.cooldown ?? 5;
    return true;
  }

  cancel() {
    this.running?.cancel();
    this.running = null;
  }

  view(): SlotView[] {
    return this.all.map((slot, index) => {
      const active = index === this.active;
      if (slot.kind === 'bonus') {
        return { icon: slot.weapon.icon, name: slot.weapon.name, active, ready: 1, kind: slot.kind, charges: slot.charges };
      }
      if (slot.kind === 'ability') {
        const running = this.running?.remaining;
        return {
          icon: slot.ability.icon,
          name: slot.ability.name,
          active,
          ready: this.running ? 0 : 1 - slot.wait / slot.ability.cooldown,
          kind: slot.kind,
          running,
        };
      }
      return {
        icon: slot.weapon.icon,
        name: slot.weapon.name,
        active,
        ready: 1 - slot.wait / (slot.weapon.cooldown ?? 5),
        kind: slot.kind,
      };
    });
  }
}
