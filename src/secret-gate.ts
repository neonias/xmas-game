// The "Prísne tajné" password screen shown on the very first start.
// This keeps the gift a surprise; it is not real security, as the game runs in the browser.
const unlockedKey = 'xmas-scooter.unlocked';
// FNV-1a of the password, so the password itself does not appear in the page source.
const passwordHash = 0xdfdd5840;

function fnv(text: string) {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0)!;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function alreadyUnlocked() {
  try {
    return localStorage.getItem(unlockedKey) === '1';
  } catch {
    return false;
  }
}

function remember() {
  try {
    localStorage.setItem(unlockedKey, '1');
  } catch {
    // Without storage the screen returns on the next visit.
  }
}

/** Resolves once the player has entered the password, now or on an earlier visit. */
export function secretGate(): Promise<void> {
  const gate = document.querySelector<HTMLElement>('#secret-gate')!;
  if (alreadyUnlocked()) {
    gate.remove();
    return Promise.resolve();
  }
  const form = gate.querySelector<HTMLFormElement>('form')!;
  const input = gate.querySelector<HTMLInputElement>('#secret-password')!;
  const status = gate.querySelector<HTMLElement>('#secret-status')!;
  const dossier = gate.querySelector<HTMLElement>('.dossier')!;
  gate.hidden = false;
  document.body.classList.add('secret-locked');
  // The game's own shortcuts must not react while the password is being typed.
  gate.addEventListener('keydown', (event) => event.stopPropagation());
  requestAnimationFrame(() => input.focus({ preventScroll: true }));
  let attempts = 0;
  return new Promise((resolve) => {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (gate.dataset.state === 'granted') return;
      if (fnv(input.value.trim().toLowerCase()) !== passwordHash) {
        attempts++;
        status.textContent =
          attempts < 3 ? 'Prístup zamietnutý.' : `Prístup zamietnutý. Pokus č. ${attempts} bol zaznamenaný.`;
        gate.dataset.state = 'denied';
        dossier.classList.remove('shake');
        void dossier.offsetWidth;
        dossier.classList.add('shake');
        input.select();
        return;
      }
      remember();
      gate.dataset.state = 'granted';
      status.textContent = 'Prístup povolený. Spis sa odtajňuje…';
      input.blur();
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      setTimeout(() => {
        gate.dataset.state = 'leaving';
        setTimeout(
          () => {
            gate.remove();
            document.body.classList.remove('secret-locked');
            resolve();
          },
          reduced ? 0 : 900,
        );
      }, reduced ? 400 : 1700);
    });
  });
}
