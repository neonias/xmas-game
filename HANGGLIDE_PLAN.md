# Plán: Let na rogale (Paťo a Mima)

Alternatíva k zoskoku s padákom, aby sa dali porovnať. Samostatný režim pre dvoch hráčov, spúšťa sa z tajného menu vlastným tlačidlom **„Let na rogale“**. Neukladá postup v príbehu. Na konci je tá istá poukážka Hurricane Duo ako pri zoskoku.

## Princíp
- Kód je v `src/hangglide/`. Zo `src/skydive/` berie, čo sa dá: babku na metle, kruh na podržanie, rozhodnutie, kopu sena, rozdelenú obrazovku, HUD, bubliny, zvuky, model Mimy a obrazovku s poukážkou.
- Hráč 1 je **Paťo**, hráč 2 je **Mima**. Zariadenia: klávesnica + ovládač alebo dva ovládače.
- Letia z kopca kaňonom do **Dolných Otrokoviec**. Cieľom je **náš dom** (model z `src/home.ts`).
- **Ako ďaleko sú, riadi scenár** (ako výšku pri zoskoku), takže let trvá vždy asi 2 minúty. Hráči ovládajú smer doľava a doprava (←→) a výšku v kaňone (↑ nos dole a rýchlejšie, ↓ nos hore a pomalšie).
- Kaňon aj jaskyňa sú postavené okolo jednej krivky, ktorá má v každom bode šírku a výšku. Poloha je „vzdialenosť po krivke + posun do strany + výška“ a narážanie do stien je obmedzenie posunu.
- Za každým rogalom sú vlajúce pásiky vetra a trepotajúca sa zadná hrana plachty. Čím rýchlejšie letia, tým sú výraznejšie.
- Postava visiaca pod rogalom sa nakláňa podľa ovládania rovnako ako pri zoskoku (pozri „Náklon podľa ovládania“ v `SKYDIVE_PLAN.md`): dopredu ↑, dozadu ↓, do strán ←→. Rogalo sa nakloní s ňou.
- Nikto nezomrie. Náraz do skaly alebo prekážky ich odrazí, roztrasie obraz a rogalo chvíľu letí neisto. Udalosti, ktoré čakajú na hráča, majú časový limit a potom sa vyriešia samy.

## Priebeh
| # | Fáza | Čo sa deje | Hráči |
|---|---|---|---|
| 1 | Kopec | Stoja na zasneženom vrchole s rogalami nad hlavou, pod nimi kaňon. | Obaja podržia A / E a rozbehnú sa. |
| 2 | Vzlet | Zbehnú dole svahom a vznesú sa. Obrazovka sa rozdelí na dve. | – |
| 3 | Rozcvička | Široký kaňon. Vianočné gule na lanách medzi stenami ako ľahké ciele. | ←→ ↑↓ |
| 4 | Prekážky | Skalné výbežky, smreky na stenách, cencúle. | uhýbať |
| 5 | Porucha | **Vždy Paťovi** sa roztrhne plachta. Mima má nápad. | Mima doletí k Paťovi a podrží A / E. |
| 6 | Podprsenka | Mima siahne do šiat a podá mu svoju podprsenku veľkú ako rogalo. Paťo ďalej plachtí na nej. | – |
| 7 | Babka na metle | Predbehne ich zozadu a prekľučkuje pomedzi nich. Vír za ňou nimi zatrasie. | uhnúť |
| 8 | Pred jaskyňou | Kaňon sa zúži, kamera sa spojí do jedného obrazu a hráči stratia ovládanie. Vletia v poradí Paťo, potom Mima. | – |
| 9 | Jaskyňa | Tmavá jaskyňa so svetlom na konci. Obraz sa opäť rozdelí a hráči znova riadia. | Uhýbať stalaktitom, stalagmitom, stalagnátom a netopierom. |
| 10 | Bočný vietor | Za jaskyňou ich poryv tlačí k stene. | riadiť proti vetru |
| 11 | Porucha #2 | Podprsenke praskne ramienko. Paťo sa chytí hrazdy Mimy. | Mima sa priblíži k Paťovi. |
| 12 | Príliš nízko | Dvaja na jednom rogale padajú. Kaňon sa otvára nad Dolné Otrokovce a výškomer sčervenie. | – |
| 13 | Rozhodnutie | 10 s. Kto podrží A / E, kým sa kruh nenaplní, ten pustí. | dohoda |
| 14 | Záchrana | Babka s maslom chytí toho, kto pustil. | – |
| 15 | Kopa sena | Ak nepustí nikto, padnú obaja do kopy sena pri dome. | – |
| 16 | Pristátie | Pristátie pred naším domom. Výsledok podľa vzdialenosti od terča na dvore. Potom poukážka. | brzdenie pred zemou |

## Hlášky
**Kopec**
- Paťo: „Mima, kde sú brzdy?“
- Mima: „Na bicykli. Tu sa môžeš tak akurát modliť.“

**Prekážky**
- Pri náraze: „To bola skala alebo moja hlava?“ / „Smrek ma pozdravuje!“

**Porucha a podprsenka**
- Paťo: „Mima! Moje rogalo robí *klap-klap*… a teraz už iba *klap*!“
- Mima: „To je zlé… ale mám nápad! Leť ku mne!“
- Mima pri podaní: „Drž! A nepozeraj!“
- Paťo: „Mima… to je… podprsenka?!“ / Mima: „Nadrozmerná. Daj pozor, je to môj darček od Ježiška!“
- Paťo pri lete: „Letí to lepšie ako rogalo!“

**Babka na metle**
- Jej nahrávky zo zoskoku (maslo v Kauflande, prednosť zľava, „za mojich čias…“).
- Navyše nová nahrávka `assets/audio/parachute-game/grann-whats-above-your-head.mp3`, keď babka predbehne Paťa na podprsenke (bublina: „Chlapče, čo to máš nad hlavou? Za mojich čias sme také sušili na šnúre!“; text upraviť podľa nahrávky).

**Pred jaskyňou**
- Paťo: „Dámy majú prednosť.“
- Mima: „Tak leť, ty dáma!“

**Jaskyňa**
- Ozvena pri náraze: „Au… au… au…“
- Pri netopieroch: „Netopiere! Mima, maj sa na pozore, ten najväčší má tvoju farbu očí!“ / „Ešte že nie som upír, toto by som nepredýchala.“
- Pri svetle na konci: „Svetlo! Buď je to východ, alebo sme už v nebi.“

**Bočný vietor**
- Paťo: „Mima, prečo letíme do Rakúska?“
- Mima: „Lebo vietor nemá navigáciu! Ťahaj doprava/doľava!“ (podľa skutočného smeru)

**Porucha #2 a rozhodnutie**
- Paťo: „Opäť porucha. Táto podprsenka už asi má niečo za sebou, že?“
- Paťo: „Ramienko prasklo! Mima, chytám sa ťa!“
- Mima: „Takto nás dvoch neudrží!“
- Výškomer: „PRÍLIŠ NÍZKO!“
- Paťo: „Jeden z nás musí pustiť…“ / Mima: „Ja mám nožík na otváranie darčekov!“

**Záchrana, seno, pristátie**
- Rovnaké ako pri zoskoku (babka a maslo, „…žijeme?“ / „Žijeme. Ale smrdíme.“).
- Pristátie pred domom: „Ako perie na Vianoce!“ / „Skoro! Ešte kúsok a si v obývačke.“ / „Dobre, dopadli ste… do susedovej záhrady.“

## Úspechy (skupina „Rogalo“)
- Gavalier: Paťo pustil.
- Hrdinka: Mima pustila.
- Seno je mäkké: nikto nepustil.
- Pristátie pred domom: pristátie do stredu terča.
- Speleológ: preleteli jaskyňou bez nárazu.

## Etapy
- **A:** celý hrateľný priebeh: kopec, kaňon, porucha a podprsenka, babka, prelet do jaskyne s jedným obrazom, jaskyňa so stalaktitmi, stalagmitmi, stalagnátmi a netopiermi, porucha #2, rozhodnutie, koniec pri dome a poukážka.
- **B:** bočný vietor, viac prekážok v kaňone, ozvena, vlajúce efekty naplno, doladenie obtiažnosti.

## Stav implementácie (2026-12-22)
- Hotová etapa A aj väčšina B: celý priebeh od kopca po poukážku vrátane bočného vetra, ozveny v jaskyni a vlajúcich stúh za rogalom. Tlačidlo **„Let na rogale“** v tajnom menu.
- Kód: `src/hangglide/` (`course.ts` trasa, `canyon.ts` scenéria a prekážky, `glider.ts` rogalo a podprsenka, `flight.ts` priebeh, `lines.ts` hlášky, `glide.ts` napojenie). Režim, výber zariadení, HUD, babka, zvuky a model Mimy sú spoločné so zoskokom (`src/skydive/`).
- Fázy sa spúšťajú podľa toho, kde na trase sú (nie podľa času), takže jaskyňa a dom sú vždy na svojom mieste.
- Pri poruche Paťo letí k Mime a Mima podrží A / E, keď je pri nej. Po chvíli sa k sebe priblížia aj sami.
- Overené v prehliadači bez skutočného ovládača (simulovaný gamepad a klávesnica) od kopca po výsledky. Treba vyskúšať so skutočným Xbox ovládačom a doladiť obtiažnosť (prekážky, rýchlosť, pristátie).
