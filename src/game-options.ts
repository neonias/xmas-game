import { driverIds, drivers, type DriverId } from './driver-options';
import type { Upgrade } from './ride';
import type { World } from './world';

type OptionsPage = 'menu' | 'drivers' | 'rewards';
const titles: Record<OptionsPage, string> = {
  menu: 'Vodič a odmena',
  drivers: 'Vybrať vodiča',
  rewards: 'Zmeniť odmenu',
};

export class GameOptions {
  readonly dialog = document.querySelector<HTMLDialogElement>('#game-options')!;
  private readonly title = this.dialog.querySelector<HTMLElement>('#game-options-title')!;
  private readonly status = this.dialog.querySelector<HTMLElement>('#game-options-status')!;
  private readonly back = this.dialog.querySelector<HTMLButtonElement>('#game-options-back')!;
  private readonly pages = {
    menu: this.dialog.querySelector<HTMLElement>('#game-options-menu')!,
    drivers: this.dialog.querySelector<HTMLElement>('#game-options-drivers')!,
    rewards: this.dialog.querySelector<HTMLElement>('#game-options-rewards')!,
  };
  private readonly rewardLink = this.pages.menu.querySelector<HTMLButtonElement>('[data-options-page="rewards"]')!;
  private readonly rewardButtons = this.pages.rewards.querySelectorAll<HTMLButtonElement>('[data-change-upgrade]');
  private readonly portraits = new Map<DriverId, string>();
  private driverPageLoad = 0;

  constructor(
    private readonly getWorld: () => World,
    private readonly changeDriver: (id: DriverId) => Promise<void>,
    private readonly changeReward: (upgrade: Upgrade) => void,
  ) {
    this.pages.menu.querySelector('[data-options-page="drivers"]')!.addEventListener('click', () => this.showDrivers());
    this.rewardLink.addEventListener('click', () => this.showPage('rewards'));
    for (const button of this.rewardButtons) {
      button.addEventListener('click', () => {
        const upgrade = button.dataset.changeUpgrade as Upgrade;
        this.changeReward(upgrade);
        this.markReward(upgrade);
      });
    }
    this.back.addEventListener('click', () => this.showPage('menu'));
    this.dialog.querySelector('#game-options-close')!.addEventListener('click', () => this.dialog.close());
  }

  show(upgrade: Upgrade | null) {
    this.rewardLink.hidden = upgrade === null;
    this.markReward(upgrade);
    this.dialog.showModal();
    this.showPage('menu');
  }

  private markReward(upgrade: Upgrade | null) {
    for (const button of this.rewardButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.changeUpgrade === upgrade));
    }
  }

  private showPage(page: OptionsPage) {
    this.title.textContent = titles[page];
    for (const [name, element] of Object.entries(this.pages)) element.hidden = name !== page;
    this.back.hidden = page === 'menu';
    this.notice('');
    const active = this.pages[page].querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled');
    (active ?? this.pages[page].querySelector<HTMLButtonElement>('button:enabled:not([hidden])') ?? this.back).focus();
  }

  private notice(text: string) {
    this.status.textContent = text;
    this.status.hidden = !text;
  }

  private showDrivers() {
    const loadId = ++this.driverPageLoad;
    const world = this.getWorld();
    const tiles = driverIds.map((id) => {
      const tile = document.createElement('button');
      tile.className = 'driver-tile';
      tile.type = 'button';
      tile.dataset.driver = id;
      tile.setAttribute('aria-pressed', String(world.driverId === id));
      const portrait = document.createElement('img');
      portrait.alt = '';
      portrait.hidden = true;
      const label = document.createElement('strong');
      label.textContent = drivers[id].name;
      tile.append(portrait, label);
      const showPortrait = (url: string) => {
        portrait.src = url;
        portrait.hidden = false;
        tile.disabled = false;
      };
      const saved = this.portraits.get(id);
      if (saved) {
        showPortrait(saved);
      } else {
        tile.disabled = true;
        world.driverPortrait(id)
          .then((url) => {
            this.portraits.set(id, url);
            showPortrait(url);
            if (world.driverId === id && tile.isConnected && !this.pages.drivers.hidden &&
                document.activeElement === this.back) tile.focus();
          })
          .catch((error: unknown) => {
            console.warn('Portrét vodiča sa nepodarilo načítať.', error);
            if (loadId === this.driverPageLoad && this.dialog.open && !this.pages.drivers.hidden) {
              this.notice('Niektorých vodičov sa nepodarilo načítať. Otvor výber znova.');
            }
          });
      }
      tile.addEventListener('click', async () => {
        await this.changeDriver(id);
        for (const choice of tiles) {
          choice.setAttribute('aria-pressed', String(choice.dataset.driver === world.driverId));
        }
      });
      return tile;
    });
    this.pages.drivers.replaceChildren(...tiles);
    this.showPage('drivers');
  }
}
