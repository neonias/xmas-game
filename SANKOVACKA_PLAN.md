# Plán: Sánkovačka z kopca

Nový pretekársky režim pre 1–2 hráčov (plus roboti do počtu štyroch). Zjazd na saniach od babkinho domu dolu kopcom k potoku. Pod kopcom pribehnú psy, každé saně dostanú štvorzáprah a preteky pokračujú okolo dediny ako psie záprahy až k nášmu domu.

## Princíp
- Kód je v `src/sledding/`. Z existujúcich pretekov (`src/versus/`) berie výber zariadení, rozdelenú obrazovku, robotov, HUD, prekážky a bubliny. Nové sú len jazda na saniach, psí záprah a prekážky z tohto plánu.
- Trať je skutočná: trasa za vajíčkami od babky k mostu, potom okruh „Kolečko okolo dediny“ od potoka cez Pohľady 2–4 a kostol až domov. Dedina je tá z príbehu, s domami podľa fotiek.
- Vždy je zima a sneh. Cesty sú zasnežené, ploty a stromy pod snehom, v oknách svetlá.
- Kopec je v skutočnosti mierny (12 m na ~130 m). V sánkovačke je kopec k babke **2,5× strmší** (30 m), sever dediny ostáva skutočný (`sledTerrain` v `src/sledding/sled-course.ts`). Počas celej sánkovačky hrá vianočná pesnička zo zimnej témy.
- Nikto nevypadne natvrdo. Kto sa prevráti, za 2 s ho postavia na nohy (vtipná animácia, stratí čas).

## Trať (≈ 1 400 m, asi 3 minúty)

| Úsek | Kde | Dĺžka | Čo sa deje |
|---|---|---|---|
| 1. Štart | babkin dom (vajíčková trasa s≈719) | – | babka drží saniam štartovaciu šnúru, odpočet, odrazenie nohami |
| 2. Zjazd | od babky cez rázcestie, okolo Mičianov a Kasanovcov dolu k mostu (s 719 → 362) | ~360 m | gravitácia, zákruty, skoky, prekážky |
| 3. Skok cez potok | most / rampa pri potoku | – | veľký skok, spomalené zábery, pristátie v snehu |
| 4. Prepriahanie | lúka za potokom (okruh s≈382) | – | pribehnú psy, zapriahnutie (minihra) |
| 5. Psie záprahy | Pohľad 1 → Pohľad 2 (lakovňa, škôlka) → Pohľad 3 (družstvo) → Pohľad 4 → kostol → zastávka | ~800 m | psi ťahajú, „Hija!“, klobásky, prekážky |
| 6. Cieľ | náš dom č. 130 | – | sestra s vianočnou hviezdou, výsledky |

## Saně
Každé saně majú vlastný model (`src/sledding/sleds/*.ts`), vlastnosti 1–5 a vlastný trik na tlačidle B (raz za úsek alebo po nabití).

| Saně | Rýchlosť | Zrýchlenie | Zatáčanie | Váha | Trik (B) |
|---|---|---|---|---|---|
| **Sánkostroj 3000**: dedova klasika, „vylepšená“ v garáži: spojler zo žehliacej dosky, raketa z hasiaceho prístroja, zvonček z bicykla | 5 | 3 | 2 | 3 | **Raketový pohon**: 2 s obrovskej rýchlosti, môže sa prehriať a začadiť |
| **Lopár Blesk**: červený plastový lopár, aký mal každý; volant, nálepky s bleskom, kývajúci sa sobík | 4 | 5 | 5 | 1 | **Piruetka**: otočí sa o 360°, vyhne sa všetkému a obsype ostatných snehom |
| **Turbo Vaňa**: babkina liatinová vaňa na lyžiach, kohútiky ako riadidlá, sprcha vzadu ako tryska | 4 | 3 | 2 | 5 | **Bublinkový kúpeľ**: kto ide tesne za ňou, 3 s nevidí cez bubliny, a za vaňou ostane na chvíľu mydlové klzisko |
| **Kravský Expres**: koryto z JRD so škvrnami, kravské rohy ako riadidlá, zvonec | 4 | 4 | 3 | 4 | **Múúúúú!**: pricvála krava a 3 s tlačí sane hlavou (aj za psami), kto je vedľa, toho odhodí nabok |
| **Nákupný vozík z Kauflandu**: drôtený vozík na detských lyžiach, plný masla v akcii | 4 | 5 | 4 | 2 | **Babka na metle**: priletí dôchodkyňa, zosadne, šprintuje popri súperovi pred tebou a hádže po ňom papuče |

- **Váha** rozhoduje pri náraze. Ťažké sane (váha 4 a viac: Vaňa, Kravský Expres) prerazia snehuliaka aj balík sena, lopár odletí ako pingpongová loptička.
- Na zjazde rozhoduje rýchlosť a zatáčanie. So psami sa ťahá rovnako a váha znamená, že psi viac makajú (zrýchlenie).

## Psy
- Pod kopcom pribehnú tri záprahy po štyroch psoch. Na čele je vždy jeden z rodinných psov (**Raya, Ela, Penny**, majú modely) a za ním traja dedinskí psi.
  - *Raya + tri haviare* sú najrýchlejší, ale rozptýli ich každá mačka.
  - *Ela + traja dôchodcovia* sú pomalší a vytrvalí, nikdy sa nevyčerpajú.
  - *Penny + trojčatá* sú divoké: sem-tam vybočia za vlastným nosom.
- **Prepriahanie (minihra):** psi pobehujú okolo saní a hráč ich „chytá“ striedavým stláčaním ← → (alebo podržaním A pri každom psovi). Kto zapriahne rýchlejšie, vyrazí prvý. Po 8 s sa zapriahnu sami.
- **Hija!**: tlačidlo A do rytmu zvyšuje rýchlosť, ale míňa **výdrž** psov (ukazovateľ s kosťou). Bez výdrže idú psi krokom a vyplazia jazyky.
- **Klobásky** na trati: zjedia ich psi a doplnia im výdrž. Kto ich zje viac, psi mu chvíľu bežia ako šialení.
- **Zatáčanie** psov je pomalšie a „gumové“: záprah sa vytočí za vodiacim psom.

## Prekážky a twisty

### Zjazd z kopca
- **Babkin štart:** babka podrží šnúru a pustí ju na „Teraz!“. Kto vyštartuje skôr, toho stiahne späť: „Kto skôr vyštartuje, nedostane koláč!“
- **Živý plot pred babkinou bránou** zúži trať. Skratka cez dieru v plote je rýchlejšia, ale dá sa v nej zaseknúť.
- **Rázcestie** (s≈577): ľavá cesta je kratšia a hrboľatá so skokmi, pravá dlhšia a hladká.
- **Snehuliaci od detí od Mičianov:** prerazíš ich (ťažké sane) alebo ťa zastavia (lopár). Deti potom hádžu gule.
- **Ľadové šmyky** pri Kasanovcoch (z existujúcich ľadových plôch). Saně sa točia.
- **Kasanovie sused odhŕňa sneh** a fŕka ho cez cestu. Kto prejde, má zasnežený výhľad.
- **Hrboľ pod Brestovskými** vyhodí saně do vzduchu. Vo vzduchu sa dá urobiť saltíčko za bonus.
- **Gabina hroch** sa šmýka po bruchu za saňami a niekedy niekoho predbehne.
- **Skok cez potok:** rampa pri moste a spomalený záber. Kto netrafí rampu, zľahka žblnkne do potoka, vyhrabe sa a pokračuje mokrý (spomalený).

### Psie záprahy okolo dediny
- **Mačka na plote** (Pohľad 1): vodiaci pes chce za ňou. Rýchlym striedaním ← → ho treba udržať na trati, inak záprah zabočí do dvora a vráti sa.
- **Starostov traktor so senom** (do kopca k Pohľadu 3): z vozíka padajú balíky. Prekážka je už v pretekoch, len upravená pre psov.
- **Husi pri škôlke:** psi ich naháňajú a záprah hádže zo strany na stranu.
- **Dve kravy pri družstve** sa postavia do cesty. Psi ich obídu sami, ale stratíš čas, ak nezatočíš skôr.
- **Pošťáčka na bicykli** z kopca k Pohľadu 4. Psi ju milujú a chcú ju olizovať.
- **Kostolné zvony** (pri kostole): psi sa zľaknú a 3 s bežia dvojnásobnou rýchlosťou, ale zle sa zatáča.
- **Klobásový vozík pri Hostinci Šulík:** všetky záprahy zabočia k nemu. Kto udrží smer, získa náskok.
- **Harry na stole s fľašou** (pri dome č. 185): fandí, hádže konfety a na pár sekúnd zdvojnásobí „Hija!“.
- **Kaluž pri družstve** (za Pohľadom 3): zamrznutá kaluž. Okraj ľadu drží, stred praská pod psami a pod saňami sa prelomí: žbluňk, „Brrr!“, psi sa zastavia a otrasú. Kto prejde po krajíčku, dostane štýlové body.
- **Susedova sliepka** (za Pohľadom 3, dvor vpravo): sliepka vybehne cez cestu a vodiaci pes chce za ňou. Kto stlačí ↓ („Stoj!“), kým svieti výzva, udrží smer a dostane bonus. Inak záprah skončí v záhone v oblaku peria a suseda kričí.
- **Šnúra s bielizňou** (za Pohľadom 4): plachty, košeľa, sveter, ponožky a dedove trenky cez celú ulicu. ↓ pri výzve a psi sklonia hlavy. Inak má vodiaci pes kus bielizne na hlave a 3 s beží naslepo.
- **Úzka ulička so skratkou** (zákruta pri zastávke): oplotená ulička po vnútornej strane zákruty, široká pre jedny saně a rýchlejšia ako cesta. Kto do nej vbehne tesne za súperom, zasekne sa.
- **Sneh z odhŕňača** (posledná rovinka domov): oproti ide traktor s pluhom po ľavej polovici cesty a hádže vlnu snehu na kraj. Treba sa pretlačiť vpravo. Vlna znamená sneh v tvári, radlica záprah odhrnie nabok.
- **Cieľ pred naším domom:** sestra s vianočnou hviezdou, psi sa pri cieli zvalia do snehu.

### Twisty (náhodné, jeden alebo dva za preteky)
- **Snehová víchrica** na 10 s: biela tma a vidno len svetielka na saniach.
- **Mopslík:** jednému záprahu na chvíľu zamenia psa za mopsa, ktorý nestíha.
- **Ukradnutá klobása:** pes súpera ti ju zhltne v predbiehaní.
- **Výmena psov:** pri náraze sa záprahy zamotajú do seba a niekoľko sekúnd ťahajú spolu („psie klbko“).

## Ovládanie
| Akcia | Klávesnica | Ovládač |
|---|---|---|
| Zatáčanie | ← → | ľavá páčka |
| Odraz na štarte / Hija! | ↑ / medzerník | A |
| Brzda (päty do snehu) | ↓ | B dole / LT |
| Trik saní | Shift | B |
| Saltíčko vo vzduchu | ↑ ↓ vo vzduchu | páčka hore/dole |

## Hlášky (príklady)
- **Babka na štarte:** „Dávajte pozor na hlavu! A na sane! Hlavne na sane, tie sú po dedovi.“
- **Raketa sa prehreje:** „To nebol dym. To bola… tradícia.“
- **Lopár odletí od vane:** „Prečo mám pocit, že som pingpongová loptička?“
- **Dedkov rev:** „UHNITEEE!“ / husi: „Ga-ga-gáá!“
- **Psy pri klobáskach:** Raya: „Haf?“ · hráč: „Nie! Hija! HIJA!“
- **Kostolné zvony:** „Bim-bam, a psi sú preč.“
- **V cieli:** sestra: „Kto vyhral?“ · Penny si ľahne na cieľovú čiaru.

## Technický postup a odhad
1. **Saně (modely)**: tri modely s náhľadmi. *Robia sa teraz.*
2. **Jazda na saniach** (`src/sledding/sled-physics.ts`): rýchlosť z dĺžky svahu (gravitácia − trenie − brzda), zatáčanie podľa vlastností, skoky z hrbolov, náraz podľa váhy. Postava sedí na saniach (sedadlo a úchyty sú v modeloch). *~3–4 h*
3. **Trať a scéna**: zimná dedina, strmší terén, úsek kopca + okruh, kamera za saňami, rozdelená obrazovka a roboti z pretekov. *~3 h*
4. **Psí záprah** (`dog-team.ts`): 4 psy na postroji (vodiaci model + 3 jednoduchšie), ťažné lano, „Hija!“, výdrž, klobásky, prepriahanie. *~4 h*
5. **Prekážky a twisty** z tohto plánu, hlášky, zvuky. *~4–5 h*
6. **Menu a výsledky**: výber saní (karty s vlastnosťami a heslom), tlačidlo v menu pretekov, výsledky, úspechy. *~2 h*

Spolu je to zhruba 1,5–2 dni práce. Na Štedrý deň stihnem najviac zjazd z kopca so saňami (body 1–3) bez psov. Psov odporúčam po Vianociach.

## Rozhodnutia (2026-12-23)
1. **Samostatné tlačidlo** v tajnom menu, pretože výber vozidla sa mení na výber saní. Vo vnútri sa volí 1 na 1 alebo hráč proti počítaču.
2. **Hráči:** dvaja ľudia proti sebe (rozdelená obrazovka), alebo jeden človek proti počítaču.
3. **Jazdci** sú postavy z pretekov. Je to variant pretekov.
4. **Kopec** je zatiaľ skutočný, mierny. Strmosť doladíme podľa toho, ako sa to jazdí.

## Postup
- **Krok 1 (beží):** jadro: tlačidlo, výber saní, fyzika saní, jazdci na saniach, triky, robot, zjazd od babky cez skok pri potoku do cieľa na lúke.
- **Krok 2 (potom paralelne):** prekážky a twisty na kopci, psí záprah a okruh okolo dediny.
