import type { Devices } from '../versus/devices';
import type { VersusKind } from '../versus/versus';

type Option = { kind: VersusKind; label: string; text: string };

const options: Option[] = [
  { kind: 'duel', label: 'Dvaja hráči', text: 'Jeden proti druhému na rozdelenej obrazovke. Každý potrebuje svoje zariadenie.' },
  { kind: 'solo', label: 'Proti počítaču', text: 'Ty na celej obrazovke proti jazdcovi, ktorého vedie počítač.' },
];

/** The first screen of "Sánkovačka z kopca": two players, or one against the computer. */
export class SledChoice {
  readonly root: HTMLElement;
  private focus = 0;
  private readonly buttons: HTMLButtonElement[];

  constructor(
    parent: HTMLElement,
    private readonly onChoose: (kind: VersusKind) => void,
    private readonly onExit: () => void,
    initial: VersusKind = 'duel',
  ) {
    this.root = document.createElement('section');
    this.root.className = 'vs-panel vs-menu vs-sled-choice';
    const title = document.createElement('h2');
    title.textContent = 'Sánkovačka z kopca';
    const text = document.createElement('p');
    text.className = 'vs-menu-text';
    text.textContent = 'Od babkinej brány dolu kopcom, skokom cez potok až na lúku. Odrážaj sa nohami, zatáčaj a použi trik svojich saní.';
    const actions = document.createElement('div');
    actions.className = 'vs-menu-actions';
    this.buttons = options.map((option, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'action';
      button.innerHTML = `${option.label}<small>${option.text}</small>`;
      button.addEventListener('click', () => this.onChoose(option.kind));
      button.addEventListener('mouseenter', () => this.setFocus(i));
      actions.append(button);
      return button;
    });
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'action secondary';
    back.textContent = 'Späť do hry';
    back.addEventListener('click', () => this.onExit());
    actions.append(back);
    this.buttons.push(back);
    this.root.append(title, text, actions);
    parent.append(this.root);
    this.setFocus(Math.max(0, options.findIndex((option) => option.kind === initial)));
  }

  private setFocus(index: number) {
    this.focus = (index + this.buttons.length) % this.buttons.length;
    for (const [i, button] of this.buttons.entries()) button.classList.toggle('focused', i === this.focus);
  }

  update(devices: Devices) {
    for (const device of devices.list()) {
      const presses = devices.presses(device);
      if (presses.up || presses.left) this.setFocus(this.focus - 1);
      else if (presses.down || presses.right) this.setFocus(this.focus + 1);
      else if (presses.confirm) {
        if (this.focus < options.length) this.onChoose(options[this.focus].kind);
        else this.onExit();
        return;
      } else if (presses.back) {
        this.onExit();
        return;
      }
    }
  }

  dispose() {
    this.root.remove();
  }
}
