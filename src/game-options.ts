import { achievements, achievementTitle, earned, type AchievementGroup } from './achievements';
import { driverIds, drivers, type DriverId } from './driver-options';
import type { Upgrade } from './ride';
import type { Theme } from './theme';
import { vehicleIds, vehicles, type VehicleId } from './vehicle-specs';
import type { World } from './world';

type OptionsPage = 'menu' | 'drivers' | 'vehicles' | 'rewards' | 'themes' | 'achievements';
const titles: Record<OptionsPage, string> = {
  menu: 'Nastavenia',
  drivers: 'Vybrať vodiča',
  vehicles: 'Vybrať vozidlo',
  rewards: 'Zmeniť odmenu',
  themes: 'Zmeniť prostredie',
  achievements: 'Úspechy',
};

export class GameOptions {
  readonly dialog = document.querySelector<HTMLDialogElement>('#game-options')!;
  private readonly title = this.dialog.querySelector<HTMLElement>('#game-options-title')!;
  private readonly status = this.dialog.querySelector<HTMLElement>('#game-options-status')!;
  private readonly back = this.dialog.querySelector<HTMLButtonElement>('#game-options-back')!;
  private readonly pages = {
    menu: this.dialog.querySelector<HTMLElement>('#game-options-menu')!,
    drivers: this.dialog.querySelector<HTMLElement>('#game-options-drivers')!,
    vehicles: this.dialog.querySelector<HTMLElement>('#game-options-vehicles')!,
    rewards: this.dialog.querySelector<HTMLElement>('#game-options-rewards')!,
    themes: this.dialog.querySelector<HTMLElement>('#game-options-themes')!,
    achievements: this.dialog.querySelector<HTMLElement>('#game-options-achievements')!,
  };
  private readonly themeButtons = this.pages.themes.querySelectorAll<HTMLButtonElement>('[data-theme]');
  private readonly rewardLink = this.pages.menu.querySelector<HTMLButtonElement>('[data-options-page="rewards"]')!;
  private readonly rewardButtons = this.pages.rewards.querySelectorAll<HTMLButtonElement>('[data-change-upgrade]');
  private readonly portraits = new Map<DriverId, string>();
  private readonly vehiclePortraits = new Map<VehicleId, string>();
  private driverPageLoad = 0;

  constructor(
    private readonly getWorld: () => World,
    private readonly changeDriver: (id: DriverId) => Promise<void>,
    private readonly changeReward: (upgrade: Upgrade) => void,
    private readonly changeTheme: (theme: Theme) => Promise<void>,
    private readonly changeVehicle: (vehicle: VehicleId) => void,
  ) {
    this.pages.menu.querySelector('[data-options-page="vehicles"]')!.addEventListener('click', () => this.showVehicles());
    this.pages.menu.querySelector('[data-options-page="themes"]')!.addEventListener('click', () => {
      this.markTheme();
      this.showPage('themes');
    });
    for (const button of this.themeButtons) {
      button.addEventListener('click', async () => {
        const theme = button.dataset.theme as Theme;
        if (theme === this.getWorld().currentTheme) return;
        for (const choice of this.themeButtons) choice.disabled = true;
        this.notice(
          theme === 'winter' ? 'Zasnežujem dedinu…' : theme === 'cartoon' ? 'Prekresľujem dedinu…' : 'Vraciam dedinu do skutočnosti…',
        );
        try {
          await this.changeTheme(theme);
          this.forgetPortraits();
          this.notice('');
        } catch (error) {
          console.error(error);
          this.notice('Prostredie sa nepodarilo zmeniť.');
        } finally {
          for (const choice of this.themeButtons) choice.disabled = false;
          this.markTheme();
          button.focus();
        }
      });
    }
    this.pages.menu.querySelector('[data-options-page="drivers"]')!.addEventListener('click', () => this.showDrivers());
    this.rewardLink.addEventListener('click', () => this.showPage('rewards'));
    for (const button of this.rewardButtons) {
      button.addEventListener('click', () => {
        const upgrade = button.dataset.changeUpgrade as Upgrade;
        this.changeReward(upgrade);
        this.markReward(upgrade);
      });
    }
    this.pages.menu.querySelector('[data-options-page="achievements"]')!.addEventListener('click', () =>
      this.showAchievements(this.getWorld().driverId));
    this.back.addEventListener('click', () => this.showPage('menu'));
    this.dialog.querySelector('#game-options-close')!.addEventListener('click', () => this.dialog.close());
  }

  /** Driver portraits change with the theme (cartoon models), so they are rendered again. */
  forgetPortraits() {
    this.portraits.clear();
  }

  show(upgrade: Upgrade | null) {
    this.rewardLink.hidden = upgrade === null;
    this.markReward(upgrade);
    this.dialog.showModal();
    this.showPage('menu');
  }

  private markTheme() {
    const theme = this.getWorld().currentTheme;
    for (const button of this.themeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.theme === theme));
    }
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

  /** Every achievement for one character: earned ones with their date, the rest with how to get them. */
  private showAchievements(driver: DriverId) {
    const page = this.pages.achievements;
    const own = earned(driver);
    const tabs = page.querySelector<HTMLElement>('.achievement-drivers')!;
    tabs.replaceChildren(...driverIds.map((id) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-pressed', String(id === driver));
      tab.setAttribute('aria-selected', String(id === driver));
      const count = achievements.filter((entry) => earned(id)[entry.id]).length;
      tab.innerHTML = `<strong></strong><small>${count}/${achievements.length}</small>`;
      tab.querySelector('strong')!.textContent = drivers[id].name;
      tab.addEventListener('click', () => {
        this.showAchievements(id);
        page.querySelector<HTMLButtonElement>(`.achievement-drivers button:nth-child(${driverIds.indexOf(id) + 1})`)?.focus();
      });
      return tab;
    }));
    const done = achievements.filter((entry) => own[entry.id]).length;
    page.querySelector<HTMLElement>('.achievement-count')!.textContent =
      `${drivers[driver].name}: ${done} z ${achievements.length}${done === achievements.length ? ' – všetky! 🎉' : ''}`;
    const groups = new Map<AchievementGroup, HTMLElement[]>();
    for (const entry of achievements) {
      const when = own[entry.id];
      const item = document.createElement('div');
      item.className = 'achievement';
      item.toggleAttribute('data-earned', !!when);
      const icon = document.createElement('span');
      icon.className = 'achievement-icon';
      icon.textContent = when ? entry.icon : '🔒';
      const text = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = achievementTitle(entry, driver);
      const detail = document.createElement('small');
      detail.textContent = when ? `Získané ${new Date(when).toLocaleDateString('sk-SK')}` : entry.hint;
      text.append(title, detail);
      item.append(icon, text);
      groups.set(entry.group, [...(groups.get(entry.group) ?? []), item]);
    }
    page.querySelector<HTMLElement>('.achievement-list')!.replaceChildren(...[...groups].flatMap(([group, items]) => {
      const heading = document.createElement('h3');
      heading.textContent = group;
      return [heading, ...items];
    }));
    if (page.hidden) this.showPage('achievements');
  }

  private showVehicles() {
    const world = this.getWorld();
    const tiles = vehicleIds.map((id) => {
      const tile = document.createElement('button');
      tile.className = 'driver-tile';
      tile.type = 'button';
      tile.dataset.vehicle = id;
      tile.setAttribute('aria-pressed', String(world.vehicleId === id));
      const portrait = document.createElement('img');
      portrait.alt = '';
      let url = this.vehiclePortraits.get(id);
      if (!url) {
        url = world.vehiclePortrait(id);
        this.vehiclePortraits.set(id, url);
      }
      portrait.src = url;
      const label = document.createElement('strong');
      label.textContent = vehicles[id].name;
      tile.append(portrait, label);
      tile.addEventListener('click', () => {
        this.changeVehicle(id);
        for (const choice of tiles) choice.setAttribute('aria-pressed', String(choice.dataset.vehicle === id));
      });
      return tile;
    });
    this.pages.vehicles.replaceChildren(...tiles);
    this.showPage('vehicles');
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
