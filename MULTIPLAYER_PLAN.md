# Plán: Preteky pre dvoch (samostatný pretekársky režim)

Stav: **verzia 1 je implementovaná** (2026-12-19) v [src/versus/](src/versus/). Pozri „Stav implementácie“ na konci.

## Cieľ

Čisto pretekárska hra pre dvoch hráčov na jednom počítači, **bez príbehu**. Nemá misie, dialógy, odmeny, opravy ani zosadanie z vozidla. Režim je od príbehu oddelený zámerne, aby mohol rásť samostatne: pribúdať budú nové trate (levely), zbrane a schopnosti jazdcov.

### Verzia 1
- Vstup z úvodnej obrazovky a z menu ako „Preteky pre dvoch“. Režim nezávisí od postupu v príbehu, neukladá checkpoint a nemení príbehové záznamy.
- Zariadenia: klávesnica + ovládač alebo ovládač + ovládač. **Na klávesnici môže hrať najviac jeden hráč.**
- Lobby: hore sú zariadenia, vľavo Hráč 1 a vpravo Hráč 2. Každý si vyberie stranu, postavu a vozidlo (predvolené je vozidlo postavy). Potom sa spoločne vyberie trať.
- **Dve trate:** „Ku babke“ (dom → babka) a „Od babky“ (babka → dom), obe na trase z 2. levelu príbehu.
- **Zbrane:** základné zbrane sa dobíjajú časom. Silnejšie zbrane sú v krabiciach na trati. Kaluž-nástraha závisí od vozidla. Ikona aktívnej zbrane je v paneli každého hráča.
- **Profily jazdcov:** každá postava má predvolené vozidlo a **vlastnú aktívnu schopnosť** s animáciou (Zdenka hádže riad, Janko privolá psa, Mirka tlačí vysávač, Janka teleportuje). Základnú zbraň, snehovú guľu, majú všetky postavy.
- Split screen **vedľa seba**: Hráč 1 vľavo, Hráč 2 vpravo. Každý má vlastný HUD.
- Všetky vozidlá majú na začiatku **rovnakú rýchlosť a ovládateľnosť**. Štruktúra však už rozdielne vlastnosti podporuje.
- **Bez psa a sajdkáry.**
- Výsledky s možnosťami Odveta, Zmeniť výber a Koniec.

### Neskôr, mimo verzie 1
Ďalšie trate, ďalšie zbrane a schopnosti, pasívne vlastnosti postáv, rozdielne vlastnosti vozidiel, kolá na okruhu, AI súperi, viac ako 2 hráči.

## Princíp oddelenia od príbehu

Versus režim **neupravuje** príbehovú fyziku (`Ride`) ani príbehový render (`World.render()`). Z existujúceho kódu len **importuje stavebné bloky**:

| Prevzaté | Odkiaľ | Úprava v pôvodnom súbore |
|---|---|---|
| Trasa, výška terénu, priekopy, ľad | `eggRoute`, `Route`, `iceAt` v [src/route.ts](src/route.ts) | žiadna |
| Prostredie (domy, stromy, cesta) podľa témy | `scenery()` v [src/world.ts](src/world.ts) | `export`, prípadne vyčlenenie do `src/scenery.ts` |
| Obloha, svetlá, hmla, sneženie | `sky()`, `nightSky()`, `cartoonSky()`, `Snowfall`, nastavenia z `applyAtmosphere()` | vyčlenenie nastavení témy do zdieľanej funkcie |
| Vozidlá | `scooterRig()`, `buildVehicle()`, `vehicles`, `vehicleIds` | pridanie `cloneVehicle(id)` (druhá kópia) |
| Postavy | `makeDriver()`, `drivers` | žiadna (už klonuje cez `SkeletonUtils`) |
| Nitro stopa a plameň | `NitroTrail`, `makeExhaustFlame()` | `export` |
| Vstup z ovládača | [src/gamepad.ts](src/gamepad.ts) | pridanie `readGamepads()` (všetky ovládače) a tlačidiel X/Y |
| Zvuk motora | [src/audio.ts](src/audio.ts) | podpora viacerých motorov naraz |

Fyzika jazdy sa **skopíruje** z jazdnej časti `Ride.step()` do vlastnej triedy `KartPhysics`, aby ladenie pretekov nemenilo príbeh.

## Architektúra

```
src/versus/
  main-versus.ts       // vstup/výstup z režimu, hlavná slučka, stavový automat
  devices.ts           // zariadenia: 'keyboard' (max. 1 hráč) | gamepad (pad.index) → RacerInput
  lobby.ts             // overlay: zariadenie → strana → postava → vozidlo → trať → pripravený
  tracks.ts            // trate (levely) – dáta
  profiles.ts          // profily jazdcov a vozidiel – dáta
  abilities/
    ability.ts         // AbilityDef, AbilityContext, spoločné typy
    dish-throw.ts      // Zdenka – hádzanie riadu
    dog-tow.ts         // Janko – pes na lane
    muscle-push.ts     // Mirka – tlačenie vysávača
    teleport.ts        // Janka – dvojica teleportov
  weapons/
    weapon.ts          // WeaponDef, WeaponContext, spoločné typy
    snowball.ts        // základná strela
    slick.ts           // kaluž: olej / prach / dúha podľa vozidla
    box-weapons.ts     // silnejšie zbrane z krabíc
    projectiles.ts     // správa aktívnych striel a nástrah, zásahy
  loadout.ts           // Loadout: sloty zbraní hráča, prepínanie, dobíjanie, bonus z krabice
  weapon-boxes.ts      // krabice na trati, zber, obnova
  kart-physics.ts      // jazda: at, lane, speed, steer, nitro, skoky, ľad, náraz, efekty zásahov
  racer.ts             // Racer = profil + KartPhysics + Loadout + schopnosť + rig + kamera
  rider-rig.ts         // umiestnenie vozidla a vodiča na trať, náklon, kolesá, nitro efekt
  versus-scene.ts      // scéna trate, svetlá, obloha; render pre dva viewporty
  versus-hud.ts        // dva HUD panely
  versus.css
```

### Trate (levely) ako dáta: `tracks.ts`

```ts
type Track = {
  id: 'to-grandma' | 'from-grandma' | string;
  name: string;                     // „Ku babke“, „Od babky“
  route: Route;                     // eggRoute
  start: number; finish: number;    // úsek trasy (at); smer vyplýva z poradia
  hazards: Hazard[];                // výmoly, stromy
  weaponBoxes: { at: number; lanes: number[] }[];  // rady krabíc
  scenery: 'eggs' | 'pizza';
  theme?: Theme;                    // vynútená téma, inak podľa nastavenia
  // neskôr: laps, boostPads, shortcuts …
};
```

Nový level znamená novú trasu (`Route`) a záznam v zozname. Lobby zobrazí všetky trate zo zoznamu.

### Profily jazdcov a vozidiel: `profiles.ts`

Hráč si postavu a vozidlo vyberá **nezávisle**. Jeho sloty sa skladajú zo štyroch zdrojov:

```
Loadout = zbrane postavy + schopnosť postavy + nástraha vozidla + (dočasná) zbraň z krabice
          (profil jazdca)  (profil jazdca)     (profil vozidla)   (weapon-boxes)
```

```ts
type VehicleStats = { topSpeed: number; accel: number; grip: number; nitroPower: number; hitResistance: number };
const BASE_STATS: VehicleStats = { … };   // v1: všetky vozidlá rovnaké

type VersusVehicle = {
  id: VehicleId;
  stats: VehicleStats;              // v1 = BASE_STATS
  slick: SlickKind;                 // aká kaluž padá z tohto vozidla
};

type VersusDriver = {
  id: DriverId;
  defaultVehicle: VehicleId;        // predvolený výber v lobby
  weapons: WeaponId[];              // vlastné zbrane postavy (v1: ['snowball'])
  ability: AbilityId;               // schopnosť postavy
};

export const versusDrivers: Record<DriverId, VersusDriver> = {
  janko:  { id: 'janko',  defaultVehicle: 'scooter', weapons: ['snowball'], ability: 'dog-tow' },
  zdenka: { id: 'zdenka', defaultVehicle: 'tractor', weapons: ['snowball'], ability: 'dish-throw' },
  janka:  { id: 'janka',  defaultVehicle: 'unicorn', weapons: ['snowball'], ability: 'teleport' },
  mirka:  { id: 'mirka',  defaultVehicle: 'vacuum',  weapons: ['snowball'], ability: 'muscle-push' },
};

export const versusVehicles: Record<VehicleId, VersusVehicle> = {
  scooter: { id: 'scooter', stats: BASE_STATS, slick: 'oil' },
  tractor: { id: 'tractor', stats: BASE_STATS, slick: 'oil' },
  vacuum:  { id: 'vacuum',  stats: BASE_STATS, slick: 'dust' },
  unicorn: { id: 'unicorn', stats: BASE_STATS, slick: 'rainbow' },
};
```

- Vozidlá, ktoré profil nemajú (Fabia, metla), sa v lobby nezobrazia.
- Schopnosti a zbrane jazdca sa môžu meniť bez zásahu do kódu pretekov. Stačí upraviť dáta, prípadne pridať nový `WeaponDef` alebo `AbilityDef`.

### Schopnosti: `abilities/`

Schopnosť je **aktívna**, má dlhé dobíjanie a vlastnú animáciu. V `Loadout` je to špeciálny slot. Hráč ho vyberá tým istým W/Y a spúšťa tým istým E/X, takže nepribudne ďalšie tlačidlo.

```ts
type AbilityDef = {
  id: AbilityId; name: string; icon: string; description: string;
  cooldown: number;                    // s, v1 9–12 s, každá zvlášť; plynie až po skončení efektu
  duration: number;                    // s, 0 = okamžitá
  canUse?(ctx: AbilityContext): boolean;   // napr. nie vo vzduchu, nie tesne pred cieľom
  start(ctx: AbilityContext): AbilityRun;  // spustí efekt a animáciu
};
type AbilityRun = { update(dt: number): boolean /* true = beží ďalej */; cancel(): void };
type AbilityContext = WeaponContext & { rig: RiderRig; physics: KartPhysics };
```

`KartPhysics` dostane všeobecné „efekty“, ktoré schopnosti a zbrane iba skladajú:
`addSpeedBoost(multiplier, seconds)`, `applyHit(seconds)`, `applySlick(strength)`, `warpTo(at, lane)`, `setImmune(seconds)`.
Rig dostane „pózy“, ktoré schopnosti prepínajú: `riding`, `throwing`, `towed`, `pushing`, `warping`.

**Schopnosti postáv:**

| Postava | Vozidlo | Schopnosť | Herný efekt (návrh) | Vizuál a animácia |
|---|---|---|---|---|
| **Zdenka** | Traktor | **Hádže riad** | Vrhne 3 taniere oblúkom dopredu. Ide o útok: zásah súpera rozbije tanier, spomalí ho na 1,5 s a rozkýve. Taniere padajúce na cestu ešte 3 s fungujú ako črepy, ktoré súpera pri prejdení mierne spomalia. Dobíjanie približne 9 s. | Hod rukou (`aimArm`), taniere (biely disk s modrým okrajom) letia po parabole, po dopade sa rozbijú na črepy. |
| **Janko** | Skúter | **Pes na lane** | Zapíska, z boku trate pribehne pes, Janko mu hodí lano a pes ho **5 s ťahá** (rýchlosť približne ×1,35, vozidlo ide stabilne v pruhu). Dobíjanie približne 11 s. | Pes z príbehu (`passenger.dog`, samostatná kópia) dobehne zboku, lano (ohnutá krivka `TubeGeometry` medzi rukou a obojkom), pes cvála pred vozidlom a na konci odbehne nabok. |
| **Mirka** | Vysávač | **Svalová sila** | Na 5 s zoskočí a tlačí vysávač pred sebou (rýchlosť približne ×1,35, odolnosť voči kalužiam). Dobíjanie približne 11 s. | Postava sa zväčší v ramenách a rukách (škálovanie kostí ramien a predlaktí), zoskočí, beží s klipom chôdze zrýchleným na beh, ruky sú na rúčke vysávača. Na konci späť naskočí a svaly splasnú. |
| **Janka** | Jednorožec | **Teleport** | Pred ňou sa naraz objavia 2 portály. Bližší je približne 1,3 s jazdy pred ňou (18 – 32 m podľa rýchlosti, aby si ho obaja hráči stihli všimnúť; tesne pred cieľom 7 m), vzdialenejší približne 35 m ďalej. Prejde bližším a vyjde zo vzdialenejšieho so zachovanou rýchlosťou. Vzdialenejší portál sa automaticky umiestni na bezpečné miesto (nie v priekope, výmole ani strome a nie za cieľom). Dobíjanie približne 12 s. | Dva dúhové prstence (torus a iskry), pri prechode záblesk a krátke rozmazanie obrazu. |
| **Patrik** | Skúter | **Kladivko** | Hodí kladivko, ktoré sa samo navádza na súpera pred ním; zásah ho spomalí na 1,8 s. Pri hode povie v bubline „V mene Slovenskej republiky, stoj!“ (vidia ju obaja hráči). Dobíjanie približne 10 s. | Kladivko sa pri lete prevracia; bublina nad hlavou v oboch polovičkách obrazovky. |

Hodnoty sú v dátach (`ability.ts` a jednotlivé súbory), aby sa dali ladiť hraním. Rýchlostné schopnosti (Janko, Mirka) majú rovnakú silu, líšia sa vizuálom a vedľajším efektom (Mirka odolá kalužiam). Teleport je výhoda na vzdialenosť, riad je útok.

V lobby sa pri výbere postavy zobrazí ikona schopnosti a jedna veta, napríklad „Zdenka: hádže riad po súperovi“.

### Zbrane: `weapons/`

```ts
type WeaponTier = 'basic' | 'box';
type WeaponDef = {
  id: WeaponId; name: string; icon: string; tier: WeaponTier;
  cooldown?: number;               // basic: dobíjanie v sekundách
  charges?: number;                // box: počet použití
  fire(ctx: WeaponContext): void;  // vytvorí strelu/nástrahu/efekt
};
type WeaponContext = { owner: Racer; rivals: Racer[]; spawn: Projectiles; scene: VersusScene; audio: Audio };
```

**Základné zbrane (tier `basic`, dobíjanie časom):**
1. **Snehová guľa.** Strela dopredu, rýchlosť `speed + 25 m/s`. Zásah spomalí súpera na 1,2 s, rozkýve ho a krátko zatrasie jeho kamerou. Guľa zmizne po 80 m alebo pri náraze do stromu. Dobíjanie trvá približne 6 s.
2. **Kaluž (nástraha dozadu), podoba podľa vozidla:**

   | Vozidlo | Nástraha | Vzhľad |
   |---|---|---|
   | Skúter, traktor | **Olejová škvrna** | tmavá lesklá škvrna s dúhovým odleskom |
   | Vysávač | **Kopa prachu** | sivý kopček a obláčik prachu pri prejdení |
   | Jednorožec | **Dúhová mláka** | farebná lesklá mláka s iskrami |

   Vo verzii 1 majú všetky kaluže **rovnaký efekt**: šmyk podobný príbehovému ľadu (`slide`). Kopa prachu navyše na chvíľu zakalí obraz súpera. Štruktúra (`SlickKind` → vlastný `onHit`) dovoľuje neskôr odlíšiť aj efekty. Kaluž zmizne po 20 s alebo po prvom prejdení a dobíja sa približne 10 s.

**Krabice so zbraňami (tier `box`, silnejšie, jednorazové):**
- Na trati je 3–4 rady krabíc. Prejazd krabicou dá náhodnú silnejšiu zbraň do **bonusového slotu**. Krabica sa po 8 s obnoví.
- Kým je bonusový slot plný, hráč ďalšiu krabicu nezoberie. Krabica prejde bez efektu, ako v kart hrách.
- Zbrane v krabiciach (verzia 1):
  - **Navádzaná guľa:** väčšia snehová guľa, ktorá sa sama stáča k súperovi pred hráčom. Zásah spomalí na 2 s. Ak je súper za hráčom, letí rovno ako bežná guľa.
  - **Mega nitro:** 3 s plného nitra bez spotreby a počas neho odolnosť voči zásahom a kalužiam.

**Loadout (`loadout.ts`):** obsahuje sloty `[...zbrane postavy, schopnosť, nástraha vozidla, bonus?]`. Drží index aktívneho slotu a stav dobíjania každého slotu. `next()` (W/Y) preskočí prázdny bonusový slot. Keď hráč zoberie krabicu, aktívny slot sa automaticky prepne na bonus. `fire()` (E/X) použije zbraň alebo schopnosť, ak je nabitá a `canUse` to dovolí. Počas behu schopnosti (5 s) sa dajú ostatné zbrane ďalej používať, okrem Mirky, ktorá vtedy tlačí vysávač oboma rukami.

**HUD:** slot aktívnej položky s veľkou ikonou a kruhovým ukazovateľom dobíjania. Vedľa sú menšie stlmené ikony ostatných slotov. Schopnosť má farebný rámik postavy a po nabití sa rozžiari. Bonusový slot má zlatý rámik a počet použití. Neplatná akcia spôsobí krátke bliknutie. Počas behu schopnosti ukazuje pás pod ikonou zostávajúci čas.

## Ovládanie

| Akcia | Klávesnica (max. 1 hráč) | Xbox ovládač |
|---|---|---|
| Plyn / brzda | ↑ / ↓ | ľavá páčka / D-pad, LT brzda |
| Zatáčanie | ← / → | ľavá páčka / D-pad |
| Nitro | Medzerník / Shift | RT |
| Prepnúť zbraň / schopnosť | **W** | **Y** |
| Aktivovať zbraň / schopnosť | **E** | **X** |
| Pauza | Esc | Menu |

V príbehu je W plyn. Vo versus režime je plyn len na šípke ↑, aby W mohlo prepínať zbrane.

## Fázy

### Fáza 1: vstupy podľa zariadenia (asi 0,5 dňa)
- `readGamepads()` a tlačidlá X/Y v `gamepad.ts`. Príbeh ďalej používa `readGamepad()` bez zmeny.
- `devices.ts`: `RacerInput { throttle, brake, steer, nitro, weaponNext, weaponFire, pause }` pre každé zariadenie. Klávesnicu môže mať priradenú najviac jeden hráč.
- Odpojenie ovládača: pauza a hláška „Pripoj ovládač“.

### Fáza 2: lobby a vstup do režimu (asi 1–1,5 dňa)
- Položka „Preteky pre dvoch“ na úvodnej obrazovke a v menu. Ak nie sú aspoň 2 zariadenia, z toho 1 ovládač, je neaktívna.
- Kroky každého hráča: strana → postava (s ikonou schopnosti a popisom) → vozidlo (predvolené z profilu, s náhľadom nástrahy) → pripravený.
- Výber trate (karty „Ku babke“ a „Od babky“) robí **Hráč 1**.
- „Koniec“ vráti hru do príbehu presne tam, kde bola.

### Fáza 3: scéna, fyzika a dvaja jazdci (asi 2 dni)
- Exporty a vyčlenenia zo `world.ts` (len presuny) a krátka kontrola príbehu.
- `tracks.ts` (obe trate) a `profiles.ts` (vozidlá s `BASE_STATS`).
- `versus-scene.ts`: prostredie bez príbehových postáv a mincí.
- `kart-physics.ts`: jazdná časť `Ride.step()`, parametre z `VehicleStats`. Náraz iba spomalí a rozkýve. Pridá sa rozhranie pre efekty (`applyHit`, `applySlick`, `applyBoost`), ktoré budú volať zbrane.
- `rider-rig.ts` bez sajdkáry. Štart vedľa seba v pruhoch −1,2 a +1,2.

### Fáza 4: split screen a HUD (asi 1–1,5 dňa)
- Vertikálne delenie, dve kamery, `setViewport`/`setScissor`. Pred vykreslením každej polovice sa presunie slnko a tiene, obloha a sneženie.
- `versus-hud.ts`: rýchlosť, nitro, poradie, čas, ukazovateľ postupu, slot zbrane a ikona schopnosti.
- Odpočítavanie 3-2-1-ŠTART.

### Fáza 5: základné zbrane a profily (asi 2 dni)
- `weapon.ts`, `loadout.ts` a `projectiles.ts`, efekty v `KartPhysics`.
- Snehová guľa a tri podoby kaluže (olej, prach, dúha): 3D objekty, efekt zásahu a zvuky.
- `profiles.ts`: štyri postavy s predvoleným vozidlom.
- HUD zbraní (ikony, dobíjanie, bliknutie).
- Ladenie: dobíjanie, sila spomalenia a tolerancia zásahu. Hráč vo vzduchu pri skoku cez priekopu nemôže dostať šmyk z kaluže.

### Fáza 6: schopnosti postáv (asi 4 dni)
- `ability.ts`, slot schopnosti v `Loadout` a HUD, pózy v `RiderRig`.
- **Zdenka, riad (asi 0,5 dňa):** hod, parabola, rozbitie a črepy. Využije kód projektilov z Fázy 5.
- **Janka, teleport (asi 0,5–1 deň):** umiestnenie portálov na bezpečné miesto, prechod, efekty.
- **Janko, pes na lane (asi 1–1,5 dňa):** samostatná kópia psa, dobehnutie zboku, lano, cval pred vozidlom a odchod.
- **Mirka, svalová sila (asi 1–1,5 dňa):** zoskočenie, beh s vysávačom, škálovanie svalov, naskočenie späť. Najviac práce s animáciou postavy.
- Ladenie síl a dobíjania hraním.

### Fáza 7: krabice so zbraňami (asi 1–1,5 dňa)
- `weapon-boxes.ts`: rady krabíc podľa trate, zber, obnova a náhodná zbraň.
- Navádzaná guľa a Mega nitro, bonusový slot v `Loadout` a HUD.

### Fáza 8: priebeh pretekov a výsledky (asi 1 deň)
- Stavy: `lobby → loading → countdown → racing → finished(p) → results`.
- Výsledky: poradie, časy, zásahy dané a prijaté, nárazy. Ponúknu Odvetu, Zmeniť výber a Koniec.
- Rekord pre každú trať v `localStorage`.

### Fáza 9: zvuk, výkon a doladenie (asi 1–1,5 dňa)
- Dva motory s panorámou (Hráč 1 vľavo, Hráč 2 vpravo).
- Meranie FPS na notebooku. Pri nízkom výkone: `pixelRatio` 1, menšia tieňová mapa a menej sneženia.
- Overenie všetkých tém, `npm run build` a handoff log v `IMPLEMENTATION_PLAN.md`.

## Rozhodnuté

- Schopnosť je ďalší slot v rade zbraní: W/Y ju vyberie, E/X spustí.
- Schopnosť patrí postave a funguje s každým vozidlom. Mirka tlačí aj skúter a pes ťahá aj jednorožca. Animácie sa preto prispôsobia rozmerom vozidla (`VehicleSpec`: sedadlo, riadidlá, šírka).
- Hodnoty schopností podľa tabuľky, dobíjanie skrátené na polovicu (9–12 s). Dobíjanie začína plynúť až po skončení efektu. Pri 5 s efekte je teda schopnosť znova k dispozícii približne každých 16 s.

Žiadne otvorené otázky. Ďalší krok: začať Fázou 1.

## Riziká

- **Výkon:** dva rendery s tieňmi na integrovanej grafike. Treba to zmerať v praxi.
- **Kopírovaná fyzika:** oprava v príbehovej jazde sa neprenesie automaticky. Je to vedomá cena za nezávislosť.
- **Vyváženie:** zbrane a schopnosti treba ladiť hraním. Hodnoty budú v dátových súboroch, aby sa ľahko menili.
- **Ovládače v prehliadači:** ovládač sa objaví až po stlačení tlačidla, indexy sa po odpojení môžu zmeniť a mapovanie tlačidiel sa líši podľa prehliadača a OS (napríklad View ešte čaká na overenie).
- **Pamäť:** dve kópie postáv a vozidiel (GLB), unicorn a kreslené modely treba overiť.

## Odhad

| Fáza | Dni |
|---|---|
| 1 Vstupy | 0,5 |
| 2 Lobby (aj výber trate) | 1–1,5 |
| 3 Scéna, fyzika, dvaja jazdci | 2 |
| 4 Split screen a HUD | 1–1,5 |
| 5 Základné zbrane a profily | 2 |
| 6 Schopnosti postáv | 4 |
| 7 Krabice so zbraňami | 1–1,5 |
| 8 Priebeh pretekov a výsledky | 1 |
| 9 Zvuk, výkon, doladenie | 1–1,5 |
| **Spolu** | **asi 13,5–15,5 dňa** |

Prvá hrateľná verzia so základnými zbraňami (pevne nastavené zariadenia a trať, bez lobby, schopností, krabíc a výsledkov) je reálna po fázach 1, 3, 4 a 5, teda asi za 5,5–6 dní. Schopnosti sa potom dajú pridávať po jednej.

## Stav implementácie (2026-12-19)

Hotové sú všetky fázy 1–9 v rozsahu verzie 1. Vstup do režimu je len v menu nastavení (`` ` `` / View) cez položku „Preteky pre dvoch“.

| Súbor | Čo robí |
|---|---|
| `versus.ts` | Otvorenie a zatvorenie režimu, lobby → preteky → výsledky; dva zvukové zdroje (Hráč 1 vľavo, Hráč 2 vpravo). |
| `devices.ts` | Klávesnica a každý ovládač zvlášť; rýchle ťuknutia medzi snímkami sa nestratia. |
| `lobby.ts` | Strany, postava, vozidlo, trať (vyberá Hráč 1), rekordy tratí. |
| `race.ts` | Odpočítavanie, fyzika v krokoch 1/120 s, zbrane, poradie, pauza, výsledky, rekord v `localStorage`. |
| `kart.ts` | Jazda skopírovaná z `Ride.step` plus efekty `addBoost`, `applyHit`, `applySlick`, `warpTo`, `setImmune`, `slickProof`. |
| `rider.ts`, `racer.ts` | Model jazdca na trati, kamera, animácia hodu. |
| `scene.ts` | Požičaná scenéria trasy z `World`, prekážky, štart a cieľ, split screen s tieňmi pre každého hráča. |
| `weapons/`, `abilities/`, `loadout.ts`, `boxes.ts` | Snehová guľa, kaluže podľa vozidla, krabice (navádzaná guľa, mega nitro), štyri schopnosti. |
| `hud.ts`, `versus.css` | HUD oboch hráčov, efekty cez obrazovku, panely. |

Zmeny mimo `src/versus/` (príbeh sa nimi nemení): `World` má `borrowScenery/returnScenery`, `createDriver`, `createVehicle`, `refreshSize` a exportované `themeAtmosphere`, `sky`, `eventScenery`; `Driver` má `reach`, `handPosition`, `bulk`; `ScooterAudio` má `pan` a `jingle`; `gamepad.ts` má `readGamepads`.

Odchýlky od plánu:
- Položka „Preteky pre dvoch“ nie je neaktívna bez ovládača: prehliadač ovládač ukáže až po stlačení tlačidla, preto lobby ukazuje pokyn „Pripoj ovládač a stlač na ňom tlačidlo“.
- Na ovládači pridáva plyn aj A (popri páčke a D-pade); na klávesnici potvrdzuje Enter aj E.
- Štart: Hráč 1 vľavo, Hráč 2 vpravo, 1,7 m od stredu.

Overené automatickým testom v Chromiu so simulovaným ovládačom (softvérové vykresľovanie, asi 1,5 FPS): lobby, obe trate, všetky tri témy, všetky štyri schopnosti, snehová guľa, kaluže, krabice, dojazd do cieľa, výsledky, pauza, odveta a návrat do príbehu, bez chýb v konzole.

Neoverené:
- Skutočné FPS na notebooku so split screenom.
- Skutočné Xbox ovládače, hlavne dva naraz.
- Zásah snehovou guľou a taniermi v praxi (v teste súpera netrafili, logika zásahu nebola zachytená).
- Vyváženie rýchlostí, dobíjania a zbraní.

### Trať „Kolečko okolo dediny“ (2026-12-19)

- Okruh `circuitRoute` v `src/route.ts` (1,36 km): z domu po trase k babke cez potok (skok), na pohľade 1 doľava popri potoku, na pohľade 2 pri výrobnej hale na sever popri škôlke, na pohľade 3 na severozápad, na pohľade 4 ku kostolu a späť domov. Ulice sú tie, ktoré už boli vytrasované v `src/egg-map.ts`; úsek domov – zákruta sa ide tam aj späť a jeho cesta sa kreslí raz (`paintedLength`).
- Domy, stromy a ulice za okrajom pôvodnej mapy dopĺňa `tools/trace-circuit-map.mjs` z `pictures/okruh-2-mapa-*` do `src/circuit-map.ts`.
- Prekážky (`src/versus/obstacles.ts`, `src/versus/cow.ts`): pred križovatkou pri pohľade 3 sa na krajoch cesty pasú dve kravy a každá čaká na svojho hráča: keď sa priblíži (asi 55 m), vojde mu do pruhu a po jeho prejdení sa vráti na kraj; sused na traktore ide pomaly pravým pruhom na rovinke medzi pohľadom 1 a 2. Náraz spomalí ako výmol.
- Výmoly, stromy a krabice sú len na úsekoch, kde sa ide raz.
- Dedinské postavičky (`src/versus/obstacles.ts`, modely v `src/versus/village-folk.ts`): pes z dvora za pohľadom 3 vybehne, chvíľu beží so štekotom vedľa jazdca a vráti sa k búde (neškodí); babka na lavičke na ceste ku kostolu zakričí „Pomaly, ty šaľený!“ na každého, kto ide nad 60 km/h, a hodí po ňom papuču (zásah spomalí); husi na ceste pri škôlke pri náraze odletia, jazdec spomalí a cez jeho obrazovku preletí perie.
- Balíky slamy: pri pohľade 2 čakajú na krajoch cesty dva traktory so starostom, jeden pre každého hráča. Keď hráč prejde pohľad 1, jeho traktor vyrazí do kopca (asi 27 km/h, takže ho hráč dobehne). Kľučkuje zo strany na stranu a pri každom vybočení mu z vlečky vypadne balík, raz vľavo, raz vpravo. Balíky sa gúľajú z kopca dolu proti jazdcom a náraz spomalí. Pred kravami traktor odbočí do poľa na svojej strane.
- Rozkopaná cesta (okruh, z kopca k potoku): ľavá polovica je rozkopaná a ohradená kužeľmi, premávka ide pravou polovicou podľa semaforu a robotníka so zástavkou STOJ/CHOĎ (zelená 4,5 s, červená 3,5 s). Kto vojde na červenú, toho zastaví policajt („Stoj! Na červenú sa nejde!“). Do jamy sa nedá vojsť.
- Poštárka na bicykli (okruh, za pohľadom 3): vyrazí, keď vedúci hráč prejde kravy, a ide pomaly stredom cesty. Kto ju obíde, tomu zakýva („Dobrý deň!“); kto do nej vrazí, spomalí a cez obrazovku mu preletia listy.
- Kolízie medzi hráčmi (všetky trate): pri dotyku sa hráči odtláčajú bokom, kto narazí zozadu, spomalí na rýchlosť predného. S mega nitrom ťa nikto neodtlačí.
- Vajíčka (trate Ku babke a Od babky): vajíčko asi každých 36 m; berie ho, kto ho trafí prvý, a každé uberie sekundu z času v cieli. Poradie, výsledky aj rekord sa počítajú z času mínus vajíčka; po príchode prvého má druhý toľko času navyše, koľko vajíčok by ešte mohol dohnať.

### Rampa a minihry pri nej (2026-12-20)

- V polovici pretekov (dvoch hráčov aj proti počítaču) je pri každých pretekoch spustená rampa cez cestu (`src/versus/barrier.ts`): dve pruhované ramená s blikajúcimi svetlami a kľukou na každom stĺpiku. Miesto sa vyberá náhodne medzi 38 a 66 % trate, mimo potoka, prekážok, krabíc a nástrah. Kto k nej príde, zastaví.
- Kto príde prvý, čaká najviac 4 s („Rampa! Čakám na súpera…“). Ak súper nepríde, rampa sa zdvihne a minihra sa nehrá. Ak príde, obraz sa prepne z delenej obrazovky na jeden pohľad zboku (`src/versus/arena/arena.ts`): jazdci zosadnú a prejdú pred rampu, kamera ich sleduje a približuje sa podľa ich vzdialenosti. Čas pretekov beží obom rovnako. Kto čakal dlhšie ako 0,6 s, má v minihre malý náskok.
- Náhodne sa hrá jedna zo štyroch minihier:
  - **Súboj mečmi** (`duel.ts`): 16 životov, ← → pohyb, ↑ skok (preskočí sek), ↓ blok (zablokovaný sek útočníka omráči), E/X sek, Q/Y ultina. Ultina sa nabije tromi zásahmi, tretinou aj každým prijatým zásahom. Ultiny nikdy nie sú K.O.: Janko vzduchovka (3 × 1 život), Mato Elza (zmrazí na 2,5 s, potom 6 s hádže ľad, hrá „Let it go“), Zdenka vozík (3 s drží súpera na vidliciach, potom 2 životy), Mirka svaly (6 s, každý úder 2 životy a odhodí na okraj), Paťo kladivo (1 život, 3 s sploštený a pomalý), Luky kvet (3 s drží súpera), Janka Pikachu (2 životy, 2 s pomalší, hrá Pokémon).
  - **Guľovačka** (`snowball-fight.ts`): každý za svojím snehovým valom s kopou gúľ, E/X hodí guľu tam, kde súper práve stojí. ↓ pri vale sa skrčí (chráni) a uguľuje nové gule (najviac 3); ďalej od valu skrčenie nechráni ani nevyrába gule. Keď niekomu dôjdu gule, zobrazí sa nápoveda „došli gule! Choď ku kope gúľ pri vale a zohni sa (↓)“. Kto prvý trafí 5×, vyhráva.
  - **Kto skôr zdvihne rampu** (`crank.ts`): striedanie ← a → točí kľukou a dvíha vlastné rameno rampy; 28 otočení.
  - **Sumo na ceste** (`sumo.ts`): E/X strčí, ↓ zaprie (strčenie skoro nepohne), kto vypadne z cesty do priekopy, prehral.
- Víťazovi aj porazenému sa rampa zdvihne naraz, ale porazený odchádza 3 s spomalený („Točí sa mi hlava… 💫“). Q na klávesnici a Y na ovládači sú nové tlačidlá len pre minihry.
- Proti počítaču hrá minihry počítač (`botControls` v každej hre): v súboji sa priblíži a seká, asi polovicu sekov zablokuje, občas preskočí a ultinu použije chvíľu po nabití; v guľovačke hádže asi raz za sekundu, uhne asi polovici gúľ a pri prázdnych rukách ide k valu uguľovať; kľukou točí asi 5× za sekundu (rýchly hráč ho porazí); v sume strčí, polovicu strčení vydrží zapretý a od vlastného okraja sa odtlačí. Nápoveda o guliach sa ukazuje len hráčovi („Došli ti gule!“) a víťazný nápis je „Vyhrávaš!“.
- Počas minihry sú vozidlá skryté a scéna sedí na výške cesty v mieste súboja; nohy jazdcov sa každý snímok držia nad cestou (aj pri skrčení a zapretí).
- Ľahší počítač (2026-12-20): v pretekoch pomalší (rýchlosť 95 % namiesto 99 %, keď vedie, spomalí až na 88 %, keď zaostáva, nikdy nie je rýchlejší ako 100 %), reaguje pomalšie (0,2 s) a zbrane používa zriedkavejšie. V minihrách blokuje a zapiera sa v 35 % prípadov, seká a hádže pomalšie a kľukou točí asi 4× za sekundu.
- Pred každou minihrou pri rampe je nápoveda: cieľ (napríklad „Poraz súpera“, „Zdvihni rampu skôr ako súper“), krátky postup a pre každého hráča zvlášť ovládanie podľa jeho zariadenia (klávesnica alebo ovládač), pri súboji aj jeho ultina. Minihra sa začne, keď obaja stlačia E alebo A (počítač je pripravený hneď), najneskôr po 20 s.
