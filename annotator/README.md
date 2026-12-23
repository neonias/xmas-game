# Anotátor fotiek zo Street View

Pre každú fotku v `streetview-images/` sa v ortomape hernej úrovne určí, odkiaľ bola odfotená a kam smeruje pohľad.

```sh
node annotator/serve.mjs          # z koreňa projektu → http://127.0.0.1:5180/
node annotator/tools/build-maps.mjs   # znova vygeneruje maps/*.png z herných dát
node annotator/tools/build-overlays.mjs   # skopíruje Google podklady z pictures/ do overlays/
```

- **Mapy** (`maps/`) sa kreslia z `src/route.ts`, `src/egg-map.ts` a `src/circuit-map.ts`:
  `eggs` je 2. príbehový level (vajcia), `circuit` je 3. pretek (Kolečko okolo dediny).
  Mierka je 4 px na meter, sever je hore.
- **Fotky** sa berú vždy z `streetview-images/`, zoradené podľa času vytvorenia súboru (najstaršia prvá). Server pri štarte a potom každé 4 s pripraví miniatúry
  (`streetview-images/.thumbs/`) a zoznam `streetview-images/photos.js`, takže nové fotky sa v paneli objavia samé.
- **Ovládanie:** vyber fotku vľavo, klikni do mapy (miesto), pohni myšou a klikni (smer), potom **Potvrdiť** / Enter.
  Koliesko je zoom, ťahanie posúva mapu, Q/E otáča o 5°, ↑/↓ prepína fotky, 0 ukáže celú mapu.
- **Overlay** (checkbox v lište): Google satelit alebo Google mapa z `pictures/` s 50 % priehľadnosťou, zarovnaná
  cez rovnaké referenčné body, z ktorých bola obkreslená herná mapa. Pri zapnutom „Posúvať“ ťahanie ľavým tlačidlom
  posúva overlay (mapa sa posúva pravým). Posun sa pamätá pre každý overlay, Reset ho zruší. `overlays/` je v `.gitignore`.
- **Miesta** (záložka „▭ Miesta“, kláves M): ťahaním ľavým tlačidlom sa nakreslí obdĺžnik a napíše sa k nemu text
  (Enter uloží, Shift+Enter nový riadok). Klik vyberie, dvojklik upraví text, Delete zmaže. Mapa sa tu posúva pravým tlačidlom.
- Anotácie sa priebežne ukladajú v prehliadači (localStorage), zvlášť pre každú mapu.
- **Export JSON** obsahuje pre každú fotku herné súradnice `x`, `z` v metroch (x na východ, z na juh),
  `bearingDeg` (stupne v smere hodinových ručičiek od severu), `yaw` (rotation.y kamery v three.js) a pixel v mape.
- V JSON-e sú miesta v poli `areas`: `id` (M1, M2…), `label`, `bounds` (minX/minZ/maxX/maxZ v metroch), `center`, `size`
  (šírka × hĺbka v metroch) a `pixel` (ľavý horný roh a rozmery v mape).
- **Export PNG** je mapa s očíslovanými značkami a legendou. Funguje len cez server, nie zo `file://`.
- Fotky v `streetview-images/` sa necommitujú (`.gitignore`), rovnako ako `pictures/`.
