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

# Etapa C: body, nitro, udalosti, Harry a stupeň víťazov (plán 2026-12-22)

## 1. Opravy
- **Pristátie:** brzda teraz spomalí aj let, aj klesanie, takže tesne nad zemou klesá len asi 0,08 m/s a pristátie sa naťahuje. Nová oprava:
  - klesanie nikdy pod 1,2 m/s;
  - brzda len zjemní dosadnutie, nepredĺži ho;
  - pod 1,5 m nad zemou alebo za terčom hneď pristane;
  - najviac 8 s od začiatku pristávania, potom pristane sám.
- **Zvuk vetra:** celkovo o tretinu tichší. Kým hrá nahrávka (babka, Harry), stíši sa na 30 % a potom sa plynulo vráti. Platí aj pre zoskok, lebo zvuky sú spoločné.
- **Netopiere:** teraz sú malé, čierne, v tme a letia naprieč, takže nie je ich vidieť. Nové:
  - väčšie a viac ich (12–15 v kŕdli), so svietiacimi očami;
  - letia oproti hráčom do svetla čeloviek;
  - pištia a trepocú krídlami;
  - pri zrážke jeden na chvíľu visí na rogale.
- **Čelovka:** o polovicu jasnejšia.
- **Hláška o anjelovi** po záchrane babkou je preč.

## 2. Body
| Za čo | Body |
|---|---|
| Ozdoba | +3 |
| Veniec (veľký / stredný / malý) | +5 / +10 / +20 |
| Kruh na tyči v Harryho vetve (veľký / stredný / malý) | +5 / +10 / +20 |
| Darček zo sobieho záprahu | +5 |
| Chytená Ohnivá strela | +150 |
| Pristátie v terči | +10 (mimo terča 0) |
| Hrdinstvo: kto sa pri rozhodnutí pustí | +15 |
| Náraz (skala, cencúľ, stena, stalaktit, netopier, guľa, prádlo, lavína, babka) | −1 |

- **HUD:** skóre pri mene hráča a pri zisku „+3“ alebo „−1“, ktoré vyletí nahor.
- Vence visia v kaňone ako ozdoby, kruhy stoja na tyčiach. Sú vidieť z diaľky a otočené proti letu.

## 3. Nitro a rachejtle
- **Ovládanie:** RT na ovládači, medzerník alebo Shift na klávesnici (hra ich už pozná ako nitro).
- **Účinok:** 1,5 s prudký výpad dopredu, za rogalom iskrivá stopa, obraz sa na chvíľu roztiahne do šírky a ozve sa syčanie.
- **Rachejtle:** na začiatku má každý 1, najviac 3. Rachejtle visia v kaňone a v Harryho vetve ich je viac. HUD ukazuje počet.
- Bežne sa môže hráč vzdialiť od druhého najviac o 16 m dopredu alebo dozadu. V Harryho vetve sa to povolí až na 60 m, aby sa dalo dobehnúť Ohnivú strelu.

## 4. Nová trasa (predĺži sa asi o 800 m, teda asi o 40 s letu)
| Úsek (m) | Čo tam je |
|---|---|
| 0–150 | vzlet, prvé ozdoby, vence a rachejtle; nápoveda k nitru |
| 150–400 | **lanovka** cez kaňon: kabínka sa pohybuje a treba sa jej vyhnúť; v nej sedí čertík a hádže pod seba pokazené donuty (zásah −1) |
| 400–550 | **šnúra s prádlom** cez kaňon; kto do nej narazí, letí chvíľu s ponožkou alebo s babkinými pančuchami na rogale |
| 550–1150 | **rozvetvenie:** kaňon sa rozšíri a v strede vyrastie skalný hrebeň až po okraj. Vľavo je pôvodná cesta, vpravo Harryho vetva. Na konci sa hrebeň skončí a vetvy sa spoja. |
| 1150–1350 | **lavína:** hrudy snehu padajú zo steny, za nimi biely prašan, cez ktorý chvíľu nevidno |
| 1350–1750 | porucha a podprsenka (bez zmien) |
| 1750–2000 | babka na metle (bez zastavenia) |
| 2000–2100 | **sobí záprah** preletí cez kaňon a púšťa darčeky |
| 2100–… | nálet do jaskyne, jaskyňa, bočný vietor, porucha ramienka, rozhodnutie, pristátie (bez zmien) |

- **Snehuliaci s guľami:** stoja na okraji pôvodnej vetvy v úseku rozvetvenia, aby aj tam bolo čo robiť. Gule letia k hráčovi s malým predstihom, takže sa dá uhnúť.

## 5. Harry a Ohnivá strela
- **Modely:** Harry je `broom-rider.glb` (animácia „Ride“) na metle `flying-broom.glb` (má miesto na sedenie aj úchyt). Ohnivá strela je druhá kópia `flying-broom.glb` bez jazdca, so zlatou žiarou a iskrami.
- **Výber vetvy:** Harry sa vznáša pri vchode do pravej vetvy a kričí: „Hej, chytíte Ohnivú strelu skôr ako ja? #flex“. Kto je pri hrebeni vpravo, letí do jeho vetvy. Rozhoduje to každý hráč sám.
- **Pretek** začne, keď odbočí aspoň jeden:
  - Ohnivá strela letí kus pred nimi a kľučkuje do strán aj hore a dole. Je o niečo rýchlejšia, než sa dá letieť bez nitra.
  - Harry letí za ňou a dobehne ju tesne pred koncom vetvy, ak ho nikto nepredbehne.
  - Kto sa k nej priblíži na 2 m skôr ako Harry, chytí ju (+150). Bez dobrého nitra to nepôjde.
- **Kruhy na tyčiach** (ako v metlobale) sú po celej vetve. Body sú ako za vence.
- **Hlášky:**
  - Harry, keď vyhrá: „Ohnivá strela je moja! #flex #chytač“
  - Harry, keď prehrá: „Čože?! Na muklov ste celkom dobrí!“
  - Paťo alebo Mima, keď chytí strelu: „Mám ju!“
- Ak nikto neodbočí, Harry ostane pri vchode a sklamane volá „Strachopudi!“.

## 6. Koniec: stupeň víťazov
- **Prechod:** po pristátí a babkinej záchrane (alebo po kope sena) obraz zbelie a hra sa prenesie na dvor pred domom.
- **Stupeň víťazov:**
  - víťaz stojí hore a teší sa (ruky hore, poskakuje);
  - porazený stojí nižšie, pozerá na víťaza a povie, aký je úžasný („Mima, si úžasná!“ alebo „Paťo, si úžasný!“);
  - pri remíze stoja hore obaja.
- **Diváci:** pred stupňom stoja Janko, Janka, Mato a Luky a tlieskajú. Psy Raya, Ela a Penny poskakujú a vrtia chvostami (ak má model chvost ako kosť, inak len poskakujú).
- **Tabuľka bodov** je pod stupňom, dobre viditeľná: ozdoby, vence, kruhy, Ohnivá strela, darčeky, pristátie, nárazy a spolu, pre oboch hráčov.
- **Tlačidlo „Pokračovať k odmene“:** zobrazí poukážku Hurricane Duo s hláškou „Víťaz je síce len jeden, ale darček je pre vás oboch!“.
- **Potom:** „Letieť znova“ a „Koniec“.
- **Nové úspechy:**
  - Chytač: chytil(a) Ohnivú strelu pred Harrym;
  - Víťaz letu: vyhral(a) súboj o body.

## 7. Poradie práce a odhad
1. Opravy (bod 1): okolo 1 h.
2. Body, HUD, nitro, rachejtle a vence: 2 h.
3. Udalosti (lanovka, prádlo, lavína, snehuliaci, sobí záprah) a nová trasa: 2–3 h.
4. Rozvetvenie, Harry, Ohnivá strela a kruhy: 2–3 h.
5. Stupeň víťazov, diváci, tabuľka a odmena: 2 h.

Spolu asi 9–11 h. Ak by nebol čas, najprv 1, 2 a 5 (hra je potom hrateľná so súbojom o body), potom 4, nakoniec 3.

## Stav etapy C (2026-12-23)
- Hotové všetkých 5 bodov: opravy, body s HUD, nitro a rachejtle, nová trasa s lanovkou (čertík a donuty), prádlom, lavínou, snehuliakmi a sobím záprahom, rozvetvenie s Harrym a Ohnivou strelou, stupeň víťazov s divákmi, tabuľkou a odmenou.
- Nový kód: `src/hangglide/events.ts` (udalosti), `src/hangglide/harry.ts` (Harry a Ohnivá strela). Body, nitro, pretek a stupeň víťazov sú vo `flight.ts`.
- Hrebeň medzi vetvami stojí vpravo od stredu: kto neriadi, ostane na pôvodnej ceste, do Harryho vetvy sa treba zámerne stočiť doprava.
- Ohnivá strela letí najviac tak rýchlo ako rogalo, ktoré sa naplno spúšťa dole. Chytiť sa dá len rachejtľou, keď je strela blízko (asi 15 m) a v rovnakom smere.
- Úprava (2026-12-23): Ohnivá strela je zlatá loptička s trepotajúcimi rebrovanými krídlami (ako Golden Snitch), nie metla; metla ostala len Harrymu. Harry čaká priamo v ústí svojej vetvy, hneď pri špičke hrebeňa; Ohnivá strela sa vznáša pred prvou obručou.
