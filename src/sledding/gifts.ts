import { Group } from 'three';
import type { RaceWorld } from '../versus/entities';
import { giftMesh } from './gift-art';
import { pickGift } from './gift-items';

const RESPAWN = 8;

type Gift = { at: number; lane: number; mesh: Group; inner: Group; wait: number };

/**
 * The sled course's weapon boxes: wrapped Christmas presents bobbing over the snow (rows from the track's
 * `weaponBoxes`, see ./gift-rows.ts). Riding through one fills the bonus slot with a present chosen by place
 * (./gift-items.ts). Same interface as the race's `WeaponBoxes`, which the other tracks keep.
 */
export class GiftBoxes {
  readonly group = new Group();
  private readonly gifts: Gift[] = [];

  constructor(private readonly world: RaceWorld) {
    addGiftIcons();
    const { track } = world;
    let variant = 0;
    for (const row of track.weaponBoxes) {
      for (const lane of row.lanes) {
        const { group: mesh, inner } = giftMesh(variant++);
        const point = track.route.coord(row.at, lane, 0.95);
        mesh.position.copy(point.position);
        mesh.rotation.y = point.yaw;
        this.group.add(mesh);
        this.gifts.push({ at: row.at, lane, mesh, inner, wait: 0 });
      }
    }
  }

  /** Presents on the road now, for the computer driver. */
  available() {
    return this.gifts.filter((gift) => gift.wait === 0).map(({ at, lane }) => ({ at, lane }));
  }

  update(dt: number) {
    const clock = this.world.clock;
    for (const [i, gift] of this.gifts.entries()) {
      gift.wait = Math.max(0, gift.wait - dt);
      gift.mesh.visible = gift.wait === 0;
      // A slow sway and a hop, as if someone were shaking it to guess what is inside.
      gift.inner.rotation.y = Math.sin(clock * 1.3 + i) * 0.5;
      gift.inner.rotation.z = Math.sin(clock * 3.1 + i * 2) * 0.08;
      gift.inner.position.y = Math.abs(Math.sin(clock * 2.2 + i)) * 0.16;
      if (gift.wait > 0) continue;
      for (const racer of this.world.racers) {
        const kart = racer.kart;
        if (Math.abs(kart.at - gift.at) < 1.1 && Math.abs(kart.lane - gift.lane) < racer.halfWidth + 0.45 && kart.height < 1.6) {
          gift.wait = RESPAWN;
          const item = pickGift(racer, this.world);
          if (racer.loadout.grant(item)) {
            this.world.sound('pickup', racer);
            this.world.say(racer, `🎁 ${item.name}!`, 1.6);
          }
          break;
        }
      }
    }
  }
}

/** The presents' HUD icons, added to the page's icon sprite (see ../versus/icon.ts) once. */
const ICONS = `
<symbol id="gf-butter" viewBox="0 0 24 24">
<path d="M2 15.5 6 12h16l-4 3.5z" fill="#e9eef2" stroke="#8d99a3" stroke-width=".9" stroke-linejoin="round"/>
<path d="M4.5 15.5h14v1.4h-14z" fill="#d3202a"/>
<path d="M6.5 13.6 9 7.2h10.5L17 13.6z" fill="#f7dc6f" stroke="#c49a1a" stroke-width="1" stroke-linejoin="round"/>
<path d="M17 13.6V8.4l2.5-1.2v5.2z" fill="#e6c34a" stroke="#c49a1a" stroke-width="1" stroke-linejoin="round"/>
<path d="M11 7.2 8.7 13.6h2.6l2.3-6.4z" fill="#fff7dc"/>
<path d="M3 20c2.5-1 6-1.2 9-.6 3-.7 6-.3 8.5.6" fill="none" stroke="#ffe98a" stroke-width="1.4" stroke-linecap="round"/>
</symbol>
<symbol id="gf-rollball" viewBox="0 0 24 24">
<path d="M1.5 21.5h21" stroke="#cfe6f7" stroke-width="1.4" stroke-linecap="round"/>
<circle cx="4" cy="19.6" r="1.4" fill="#f4f8fb"/><circle cx="7.6" cy="18.4" r="2.2" fill="#f4f8fb"/>
<circle cx="15" cy="13" r="8.2" fill="#f4f8fb"/>
<path d="M22.4 10.4A8.2 8.2 0 0 1 9 20.6a7.4 7.4 0 0 0 13.4-10.2z" fill="#b9d3ea"/>
<path d="M11 9.5c2-2.4 5.5-2.8 8-1" fill="none" stroke="#b9d3ea" stroke-width="1.1" stroke-linecap="round"/>
<circle cx="12.2" cy="9.6" r="1.6" fill="#fff"/>
</symbol>
<symbol id="gf-carols" viewBox="0 0 24 24">
<path d="M5 4.5v7.3" stroke="#ffd45a" stroke-width="1.2"/>
<path d="m5 1.5.9 1.9 2 .2-1.5 1.3.5 2-1.9-1-1.9 1 .5-2-1.5-1.3 2-.2z" fill="#ffd45a" stroke="#c98a12" stroke-width=".6" stroke-linejoin="round"/>
<path d="M10 17.5V6.5l10-2.5v11" fill="none" stroke="#f4f1e8" stroke-width="1.6" stroke-linejoin="round"/>
<ellipse cx="8" cy="17.6" rx="2.4" ry="1.8" transform="rotate(-20 8 17.6)" fill="#f4f1e8"/>
<ellipse cx="18" cy="15.1" rx="2.4" ry="1.8" transform="rotate(-20 18 15.1)" fill="#f4f1e8"/>
<path d="M3 15.5c1.6 1.3 1.6 3.7 0 5M1.2 14c2.6 2 2.6 6.6 0 8.6" fill="none" stroke="#e33b2e" stroke-width="1.2" stroke-linecap="round"/>
<path d="m14 21.6 1.6-2.2 1.6 2.2M19.2 21.6l1.6-2.2 1.6 2.2" fill="none" stroke="#e33b2e" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
</symbol>
<symbol id="gf-snowballs" viewBox="0 0 24 24">
<path d="M3 13h18l-2 8H5z" fill="#a06a3a" stroke="#5e3a1c" stroke-width="1" stroke-linejoin="round"/>
<path d="M4 16h16M4.6 18.6h14.8" stroke="#5e3a1c" stroke-width=".8"/>
<circle cx="7.5" cy="10.5" r="3.6" fill="#f4f8fb" stroke="#b9d3ea" stroke-width=".8"/>
<circle cx="16.5" cy="10.5" r="3.6" fill="#f4f8fb" stroke="#b9d3ea" stroke-width=".8"/>
<circle cx="12" cy="7" r="3.8" fill="#f4f8fb" stroke="#b9d3ea" stroke-width=".8"/>
<circle cx="10.8" cy="5.8" r="1" fill="#fff"/>
</symbol>`;

function addGiftIcons() {
  if (document.getElementById('gf-butter')) return;
  const sprite = document.getElementById('wp-snowball')?.parentNode;
  if (!sprite) return;
  const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  holder.innerHTML = ICONS;
  sprite.append(...Array.from(holder.children));
}
