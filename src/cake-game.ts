import type { Cake } from './cake-art';
import type { Theme } from './theme';
type Round = 'preview' | 'shuffling' | 'choose' | 'chosen';

const texts = {
  classic: {
    title: 'Bábovková skúška',
    preview: 'Dve bábovky sú z obchodu. Zapamätaj si, kde je tá pokazená.',
    choose: 'Vyber jednu pokrievku. Bábovku pod ňou musíš zjesť.',
    badPick: 'Vybral si susedovu pokazenú bábovku. Tak dobrú chuť!',
    goodPick: 'Vybral si bábovku z obchodu.',
    eat: 'Zjesť bábovku',
    covered: 'Zakrytá bábovka',
    bad: 'Pokazená bábovka s larvami',
    good: 'Bábovka z obchodu',
  },
  cartoon: {
    title: 'Donutová skúška',
    preview: 'Dva donuty sú z obchodu. Zapamätaj si, kde je ten susedov.',
    choose: 'Vyber jednu pokrievku. Donut pod ňou musíš zjesť.',
    badPick: 'Vybral si susedov pokazený donut. Tak dobrú chuť!',
    goodPick: 'Vybral si donut z obchodu.',
    eat: 'Zjesť donut',
    covered: 'Zakrytý donut',
    bad: 'Pokazený donut s plesňou',
    good: 'Donut z obchodu',
  },
  winter: {
    title: 'Čokoládová skúška',
    preview: 'Dve horúce čokolády sú z kaviarne. Zapamätaj si, kde je tá susedova.',
    choose: 'Vyber jednu pokrievku. Čokoládu pod ňou musíš vypiť.',
    badPick: 'Vybral si susedovu pokazenú čokoládu. Tak na zdravie!',
    goodPick: 'Vybral si čokoládu z kaviarne.',
    eat: 'Vypiť čokoládu',
    covered: 'Zakrytá čokoláda',
    bad: 'Pokazená čokoláda s larvami',
    good: 'Horúca čokoláda z kaviarne',
  },
};

export class CakeGame {
  private readonly table = document.querySelector<HTMLElement>('#cake-table')!;
  private readonly instruction = document.querySelector<HTMLElement>('#cake-instruction')!;
  private readonly action = document.querySelector<HTMLButtonElement>('#cake-action')!;
  private readonly title = document.querySelector<HTMLElement>('#cake-title')!;
  private theme: Theme = 'classic';
  private plates: HTMLButtonElement[] = [];
  private round: Round = 'preview';
  private motions: Animation[] = [];
  private paused = false;
  private selected: Cake | null = null;
  private onEat?: (homemade: boolean) => void;

  constructor() {
    this.action.addEventListener('click', () => {
      if (this.round === 'preview') void this.shuffle();
      else if (this.round === 'chosen' && this.selected) this.onEat?.(this.selected === 'homemade');
    });
  }

  private get text() {
    return texts[this.theme];
  }

  /** Swaps cakes for hot chocolate, or back, without interrupting the round. */
  setTheme(images: Record<Cake, string>, theme: Theme) {
    this.theme = theme;
    this.title.textContent = this.text.title;
    for (const plate of this.plates) {
      plate.querySelector('img')!.src = images[plate.dataset.cake as Cake];
    }
    const { text } = this;
    if (this.round === 'preview') {
      this.instruction.textContent = text.preview;
      for (const plate of this.plates) {
        plate.setAttribute('aria-label', plate.dataset.cake === 'homemade' ? text.bad : text.good);
      }
    } else if (this.round === 'shuffling') {
      for (const plate of this.plates) plate.setAttribute('aria-label', text.covered);
    } else if (this.round === 'choose') {
      this.instruction.textContent = text.choose;
    } else {
      this.instruction.textContent = this.selected === 'homemade' ? text.badPick : text.goodPick;
      this.action.textContent = text.eat;
    }
  }

  open(images: Record<Cake, string>, onEat: (homemade: boolean) => void, theme: Theme = 'classic') {
    this.theme = theme;
    this.title.textContent = this.text.title;
    this.onEat = onEat;
    this.selected = null;
    this.round = 'preview';
    const cakes: Cake[] = ['vanilla', 'cocoa', 'homemade'];
    for (let i = cakes.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [cakes[i], cakes[j]] = [cakes[j], cakes[i]];
    }
    this.plates = cakes.map((cake, i) => {
      const plate = document.createElement('button');
      plate.type = 'button';
      plate.className = 'cake-plate';
      plate.dataset.slot = String(i);
      plate.dataset.cake = cake;
      plate.disabled = true;
      const pastry = document.createElement('img');
      pastry.className = 'cake-pastry';
      pastry.src = images[cake];
      pastry.alt = '';
      pastry.draggable = false;
      const cover = document.createElement('span');
      cover.className = 'cake-cover';
      plate.append(pastry, cover);
      plate.setAttribute('aria-label', cake === 'homemade' ? this.text.bad : this.text.good);
      plate.addEventListener('click', () => this.choose(plate, cake));
      return plate;
    });
    this.table.dataset.covered = 'false';
    this.table.replaceChildren(...this.plates);
    this.instruction.textContent = this.text.preview;
    this.action.textContent = 'Zamiešať';
    this.action.disabled = false;
    this.action.focus({ preventScroll: true });
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    for (const motion of this.motions) {
      if (paused) motion.pause();
      else motion.play();
    }
  }

  private async waitForMotions(motions: Animation[]) {
    this.motions = motions;
    if (this.paused) this.setPaused(true);
    await Promise.all(motions.map(({ finished }) => finished));
    this.motions = [];
  }

  private async shuffle() {
    this.round = 'shuffling';
    this.table.dataset.covered = 'true';
    this.action.disabled = true;
    this.instruction.textContent = 'Sleduj pokrievky.';
    for (const plate of this.plates) plate.setAttribute('aria-label', this.text.covered);
    await this.waitForMotions([this.table.animate([], 290)]);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const pairs = [
      [0, 1],
      [1, 2],
      [0, 2],
    ];
    let last = -1;
    for (let i = 0; i < 5; i++) {
      const choices = pairs.filter((_, index) => index !== last);
      const pair = choices[Math.floor(Math.random() * choices.length)];
      last = pairs.indexOf(pair);
      const [a, b] = pair.map((slot) => this.plates.find((plate) => Number(plate.dataset.slot) === slot)!);
      const dx = b.offsetLeft - a.offsetLeft;
      const duration = reduced ? 320 : 550 - 31 * i;
      const move = (plate: HTMLButtonElement, x: number, y: number) =>
        plate.animate(
          reduced
            ? [{ opacity: 1 }, { opacity: 0.45 }, { opacity: 1 }]
            : [{ translate: '0px 0px' }, { translate: `${x / 2}px ${y}px` }, { translate: `${x}px 0px` }],
          { duration, easing: 'ease-in-out', fill: 'both' },
        );
      const motions = [move(a, dx, -29), move(b, -dx, 29)];
      await this.waitForMotions(motions);
      [a.dataset.slot, b.dataset.slot] = [b.dataset.slot, a.dataset.slot];
      for (const motion of motions) motion.cancel();
    }
    this.round = 'choose';
    this.instruction.textContent = this.text.choose;
    const ordered = [...this.plates].sort((a, b) => Number(a.dataset.slot) - Number(b.dataset.slot));
    this.table.append(...ordered);
    for (const [i, plate] of ordered.entries()) {
      plate.disabled = false;
      plate.setAttribute('aria-label', `Pokrievka ${i + 1}`);
    }
    ordered[0].focus({ preventScroll: true });
  }

  private choose(plate: HTMLButtonElement, cake: Cake) {
    if (this.round !== 'choose') return;
    this.round = 'chosen';
    this.selected = cake;
    plate.dataset.revealed = 'true';
    for (const item of this.plates) item.disabled = true;
    this.instruction.textContent = cake === 'homemade' ? this.text.badPick : this.text.goodPick;
    this.action.disabled = false;
    this.action.textContent = this.text.eat;
    this.action.focus({ preventScroll: true });
  }
}
