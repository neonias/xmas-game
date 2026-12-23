# Plán: Zoskok s padákom (Paťo a Mima)

Darček k poukážke do veterného tunela. Samostatný režim pre dvoch hráčov, spúšťa sa z tajného menu tlačidlom **„Zoskok s padákom“**. Neukladá postup v príbehu.

## Princíp
- Kód je v `src/skydive/`, oddelený od príbehu aj od pretekov. Z existujúceho kódu len berie stavebné bloky: postavy (`World.createDriver`), zariadenia (`versus/devices.ts`), úspechy a pomocné tvary z `art.ts`.
- Hráč 1 je **Paťo**, hráč 2 je **Mima**. Zariadenia: klávesnica + ovládač alebo dva ovládače.
- Výška je **spoločná pre oboch** a riadi ju scenár, takže skok vždy trvá zhruba 1,5–2 minúty. Hráči ovládajú pohyb do strán (otáčanie, dopredu a dozadu).
- Nikto nezomrie ani nezlyhá natvrdo. Udalosti, ktoré čakajú na hráča, majú časový limit a potom sa vyriešia samy.

## Priebeh
| Fáza | Čo sa deje | Hráči |
|---|---|---|
| Lietadlo | pohľad z kabíny, otvorené dvere, krajina pod nimi; inštruktor | obaja potvrdia (A / E), odpočet, výskok |
| Výskok | kamera vyletí z dverí, obrazovka sa plynule rozdelí na dve | – |
| Voľný pád | učia sa manévrovať, šípka k terču | otáčanie ←→, dopredu ↑, brzda ↓ |
| Husi | kŕdle v tvare V letia proti nim | uhnúť |
| Padák #1 | náhodnému hráčovi sa padák zamotá; druhý má dva padáky | doletieť k nemu a podržať A / E |
| Pod padákom | krátky pokoj, manévrovanie k terču | – |
| Babka na metle | preletí okolo oboch, ponáhľa sa na maslo | uhnúť |
| Vietor | poryv ich odfúkne | manévrovať proti vetru |
| Padák #2 | pokazí sa padák tomu druhému, chytí sa prvého | priblížiť sa k nemu |
| Príliš rýchlo | spolu padajú príliš rýchlo, výškomer sčervenie | – |
| Rozhodnutie | 10 s; kto podrží A / E, kým sa kruh nenaplní (~3 s), ten sa odreže | dohoda |
| Záchrana | babka s maslom chytí odrezaného | – |
| Kopa sena | ak sa nikto neodreže, padnú obaja do kopy sena | – |
| Pristátie | brzdenie pred zemou, výsledok podľa vzdialenosti od terča | podržať A / E tesne nad zemou |

## Hlášky
**Lietadlo**
- Inštruktor: „Výška štyritisíc metrov. Kto sa bojí, môže ešte vystúpiť… aha, vlastne nemôže.“
- Inštruktor: „Na tri skáčete. Raz… dva… *(postrčí ich)*… to už bolo tri.“

**Husi**
- Mima: „Husi! V tvare V!“ / Paťo: „V ako *vyhni sa*!“
- Pri zásahu: „Mám pierko v nose!“ / „Prepáčte, pani hus!“

**Padák #1** (podľa toho, komu sa pokazí)
- „Paťo/Mima, tvoj padák vyzerá ako rozbalený vianočný darček!“
- „Ten tvoj druhý padák… nepožičal(a) by si mi ho?“
- Pri podaní: „Ale vrátiš mi ho vyžehlený!“

**Babka na metle**
- „Uhnite, mladí! Maslo v Kauflande je v akcii len do dvanástej!“
- „Za mojich čias sa z lietadiel neskákalo, chodilo sa pešo!“
- Pri zrážke: „Ty si si to nevšimol/nevšimla?! Mám prednosť zľava!“

**Vietor**
- Paťo: „Mima, prečo letíme do Rakúska?“
- Mima: „Lebo vietor nemá navigáciu! Ťahaj doprava/doľava!“ (podľa skutočného smeru)

**Padák #2 a rozhodnutie**
- „Môj padák… robí zvuky ako starý vysávač!“ / „Chyť sa ma!“
- Výškomer: „PRÍLIŠ RÝCHLO!“
- Paťo: „Jeden z nás sa musí odpojiť…“ / Mima: „Ja mám nožík na otváranie darčekov!“

**Záchrana**
- Babka: „No čo, chlapče/dievča, aj ty si išiel/išla na maslo?“
- Babka: „Držte sa, mám plnú tašku! Tri kúsky po 1,49 €!“
- Zachránený: „Babka, vy ste anjel!“ / Babka: „Anjel nie, len dôchodkyňa s metlou.“

**Kopa sena**
- Paťo: „…žijeme?“ / Mima: „Žijeme. Ale smrdíme.“
- Babka: „Keby ste šli so mnou na maslo, nemuseli ste sa váľať v sene!“

**Pristátie**
- Presne: „Ako perie na Vianoce!“
- Stredne: „Skoro! Ešte dva skoky a si inštruktor.“
- Ďaleko: „Dobre, dopadli ste… do susedovej záhrady.“

## Úspechy (nová skupina „Zoskok“)
- Gavalier: Paťo sa obetoval.
- Hrdinka: Mima sa obetovala.
- Seno je mäkké: nikto sa neodrezal.
- Presné pristátie: pristátie do stredu terča.

## Etapy
- **A:** celý hrateľný priebeh; Mimu dočasne zastupuje existujúca postava.
- **B:** 3D model Mimy (`tools/build-mima.mjs` podľa `pictures/for-3d-generation/mima.png`), doladenie.

## Úprava: náklon podľa ovládania
Postava sa nakláňa podľa toho, kam ju hráč riadi, aby bolo vidieť, čo robí:
| Ovládanie | Náklon postavy |
|---|---|
| dopredu ↑ | trochu dole (hlavou dopredu) |
| dozadu ↓ (brzda) | dozadu |
| doľava ← | doľava |
| doprava → | doprava |

- Platí vo voľnom páde aj pod padákom. Pod padákom je náklon menší a padák sa nakloní s postavou, akoby sa hojdala.
- Kód je v `src/skydive/jumper.ts` (`update`). Náklon do strán (`bank`) tam už je, len slabý; náklon dopredu a dozadu je len vo voľnom páde a skokovo (`push * 0.15`). Treba:
  - náklon dopredu a dozadu plynulo (`damp`), ako náklon do strán, zhruba 0,3 rad vo voľnom páde a 0,2 rad pod padákom;
  - náklon do strán zväčšiť a overiť, že ide na správnu stranu z pohľadu kamery za postavou;
  - pod padákom nakloniť aj vrchlík (menej ako postavu);
  - pri pózach `ride`, `land`, `hay` a pri točení (`flail`, `dizzy`) náklon nepoužiť.
- Hotové (2026-12-22). Pôvodný náklon do strán išiel na opačnú stranu a vo voľnom páde postavu skôr otáčal, oboje je opravené.

## Úprava: kratší voľný pád, podprsenka, babka sa zastaví (2026-12-22)
- Voľný pád je kratší (husi dve vlny namiesto troch) a padák otvárajú obaja naraz. Padáky sa otvoria asi 20 s po výskoku, nie až po podaní náhradného.
- Padák sa vždy zamotá Paťovi. Mima nemá druhý padák: siahne si do šiat a podá mu nadrozmernú podprsenku (`src/skydive/bra-canopy.ts`, model z rogala). Pod padákmi je to pomalšie, aby sa dalo pri Paťovi vydržať.
- Druhá porucha: praskne ramienko podprsenky a Paťo sa chytí Mimy (hlášky ako pri rogale). Rozhodnutie a koniec ostávajú.
- Babka sa raz zastaví pred jedným z nich, otočená k nim, a kým dohovorí, visí na mieste. Keď predbieha Paťa, povie novú hlášku o tom, čo má nad hlavou.
- Hlášky o anjelovi po záchrane sú preč. Babkina hláška „Za mojich čias sa z lietadiel neskákalo, chodilo sa pešo!“ je tiež preč.

## Stav implementácie (2026-12-22)
- Hotové: celý priebeh od kabíny po oba konce (záchrana babkou, kopa sena), rozdelená obrazovka, HUD, bubliny, kruhové tlačidlo na podržanie, zvuky, úspechy, model Mimy (`tools/build-mima.mjs` → `assets/mima.glb`, `assets/mima-cartoon.glb`).
- Mima nie je medzi postavami príbehu (`DriverId`); model sa načítava len pre zoskok (`src/skydive/mima-model.ts`): `assets/other-sister-alternative.glb` (`tools/build-other-sister.mjs --mima`). Jej úspechy sa ukladajú pod kľúčom `mima`.
- Navádzanie: 3D šípka nad skokanom (vidí ju len jej hráč), šípka v HUD a pohľad zhora (Q / Y) s veľkou značkou terča.
- Na konci obrazovka s darčekom: poukážka Hurricane Duo (`assets/skydive/hurricane-duo-voucher.webp`, originál v `pictures/hurricane-duo-voucher.png`).
- Výška sa rozdeľuje podľa zostávajúcich fáz (`descent` v `src/skydive/jump.ts`), takže skok trvá vždy približne 2 minúty, aj keď hráči niečo nestihnú.
- Overené v prehliadači bez skutočného ovládača (simulovaný gamepad). Treba ešte vyskúšať so skutočným Xbox ovládačom a doladiť obtiažnosť.
