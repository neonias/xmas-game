# Xmas Scooter Game implementation plan

## Resume here

The complete game is implemented and verified locally. Read the **Handoff log** for the latest verification and open follow-ups. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Use the URL printed by Vite. To rebuild the distribution, run `npm run build`. You can then open the repository-root `index.html` directly in your browser or serve the release over HTTP with `npm run preview`. Keep `game-assets/` next to `index.html` in both cases. The release bundle embeds the scooter, driver, and audio so they load from disk and over HTTP.

On GitHub select **Settings → Pages → Deploy from a branch → main → /(root)**. The Pages build uses [_config.yml](_config.yml) to exclude the reference photos, source files, and standalone model previews from the published site. [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

- [x] **M0 · Scooter asset.** The user approved the stylized Yamaha XMAX preview. The GLB and the offline browser preview are ready.
- [x] **M1 · Playable scooter prototype.** Set up the game and build a short test road with riding, jumping, obstacles, and coins.
- [x] **M2 · Level 1.** Build the pizza mission and saved reward choice. Create and integrate the driver, daughter, dog, upgrades, home, and Pub Hubert.
- [x] **M3 · Level 2.** Build the photo-guided route, create and integrate grandmother and her house, and complete the round-trip egg delivery.
- [x] **M4 · Local release build.** Review the assets in-game, tune both rides, test progress recovery, and produce the browser build.
- [x] **M5 · Level 3.** Add the neighbor’s house, on-foot crossing, speaker, bábovka shuffle, and final exhaust voucher reveal.

After each work session, update the milestone and asset checkboxes and the **Handoff log** at the bottom of this file. Record the last working build, commands and checks run, files in progress, decisions or blockers, and the next concrete action. Keep failed or incomplete checks visible until they are resolved.

## Existing files

| File | How to use it |
| --- | --- |
| [assets/yamaha-xmax.glb](assets/yamaha-xmax.glb) | Approved scooter. Import it with `GLTFLoader`. Use the separate wheel and steering nodes for motion. |
| [scooter-preview.html](scooter-preview.html) | Open directly in a browser to inspect the approved asset offline. The preview was checked in Chromium at desktop and mobile viewport sizes. |
| [assets/driver.glb](assets/driver.glb) and [driver-preview.html](driver-preview.html) | The driver’s standalone riding model, with a named head node for the helmet and an offline portrait preview. Rebuild both with `node tools/build-driver.mjs`. |
| [assets/driver-2.glb](assets/driver-2.glb) and [src/driver.ts](src/driver.ts) | The in-game driver. The supplied model has Idle, Walk, and Ride clips. The game positions the helmet, rucksack, and held props and poses the arms for steering, repairs, and the cake reaction. |
| [assets/sister.glb](assets/sister.glb) and [src/sister.ts](src/sister.ts) | Janka in the home scenes. The game uses her idle and walk clips and animates the basket pickup, eating, and outfit shape change during the egg handoff. |
| [tools/build-scooter.mjs](tools/build-scooter.mjs) | Rebuilds the GLB and standalone preview with `node tools/build-scooter.mjs`. Its HTML source is [tools/scooter-preview.html](tools/scooter-preview.html). |
| [src/art.ts](src/art.ts) and [src/world.ts](src/world.ts) | Character, building, upgrade, and prop models generated at runtime. The scooter is the only separate GLB. |
| [src/route.ts](src/route.ts) and [src/ride.ts](src/ride.ts) | Route and landmark positions, obstacles, driving simulation, checkpoint storage, and the pizza timer. |
| [src/main.ts](src/main.ts) and [src/style.css](src/style.css) | Mission and reward screens, keyboard and touch controls, and game HUD. |
| [pictures/](pictures/) | Visual references for the people, dog, helmet, buildings, and road. |

The GLB uses Y-up coordinates and faces +Z. On load, inspect the named nodes `Steering`, `Handlebar`, `Front wheel`, and `Rear wheel`, then use `Rider seat anchor`, `Sidecar front mount`, and `Sidecar rear mount` for alignment. The front wheel is a child of the steering assembly. Spin each wheel on its local axle and test the steering pivot before tuning the follow camera.

## M1 · Playable scooter prototype

1. Scaffold a small Vite, TypeScript, and Three.js app at the repository root. Add development and production build scripts. Keep the existing standalone scooter preview available on its own.
2. Load the scooter into a simple test scene with a follow camera. Use arcade handling with acceleration, braking, steering, lean, and a recoverable collision response. Start with arrow keys and WASD, and make the controls visible in the game. Keep input separate from the simulation so touch controls can be added later if needed.
3. Build the route from data that describes its centerline, road width, and placements by distance and lateral offset. Use the same route data for the road mesh, collisions, and triggers. Model the ramp and moat so the scooter goes airborne from the ramp and can land on the far bank through normal driving.
4. Implement potholes, a tree that visibly starts falling before it blocks the road, and coins. Give each collectible a stable ID and award it once per run. Keep simulation time independent of render frame rate and pause it when the tab is hidden.
5. Add a minimal HUD and retry flow. Put placeholders at the start and end to verify the route, camera, and collision behavior before doing the location art.

**Done when** the scooter loads with the correct forward direction, steers and leans, crosses a moat through a ramp jump, collects coins once, and can recover or retry after a mistake. Check the production build as well as the development server.

## M2 · Pizza from Pub Hubert

1. Start at home with the daughter asking for pizza. Place a white Slovak-style end-of-village sign at the village exit with **Dolné Otrokovce** and a red diagonal strike-through. Continue toward Horné Otrokovce and Pub Hubert.
2. Lay out potholes, falling trees, ramps, and coins so the player can collect **10 coins on the outbound leg** using ordinary steering and jumping. Require 10 coins at Hubert to pay the man waiting outside with the pizza. Provide a clear retry from home if the player reaches Hubert short of 10.
3. Start the delivery countdown when the pizza is handed over. Turn the scooter toward home and adjust obstacle approaches for the return direction, especially ramp placement. Show the remaining time. Deliver to the daughter in front of the house before time runs out. As a starting checkpoint design, let a failed delivery retry from Hubert with a hot pizza and a fresh countdown.
4. Show the daughter’s speech bubble at home after successful delivery, then offer **Helmet** and **Sidecar** in a large, centered dialog. Save the choice when it is confirmed. Equip the helmet on the driver, or attach the sidecar to the scooter and reveal the dog sitting inside. Carry the chosen configuration into Level 2.

**Done when** underpayment, successful pickup, delivery timeout, successful handoff, and both reward paths all behave as intended, with the [Level 1 assets](#level-1-assets) in place. Tune the countdown after a playthrough of the completed return route.

## M3 · Eggs from grandmother

1. Review `pictures/home-to-grandmother-1.png` through `pictures/home-to-grandmother-10.png` in numeric order. Identify visible bends, junctions, changes in road width, and distinctive buildings or scenery. Recreate those landmarks in order at a length that plays well. Use `pictures/grandmothers-house.png` for the destination.
2. Start at the same home with the chosen scooter upgrade equipped. Each direction has a 45-second countdown. With the sidecar equipped, the dog barks after a tree starts falling and reacts to a collision. A timed-out ride restarts at the beginning of that leg with the same upgrade.
3. At Stará mama’s house, show her quote above her head and offer to take the egg basket home. Attach the basket behind the driver for the return. After delivery at home, show the daughter’s speech bubble and the wrapped gift. Clicking it plays a reward chime and reveals the **Exhaust** voucher with a spinning 3D model in a centered overlay. Keep the pickup checkpoint and revealed reward available after reloading.

**Done when** either upgraded scooter can reach Stará mama, pick up the eggs, deliver them home, and reveal the Exhaust. Reload at the egg pickup and before and after the reveal to check the saved state.

## Asset checklist

Use the approved scooter’s stylized 3D treatment as the reference for the overall level of detail. Check off each asset once it is modeled, integrated, and reviewed from the camera angle where the player meets it. Record the source and export paths in the handoff log as assets are completed.

### Level 1 assets

- [x] **Driver model.** Sculpt the seated driver from the two locally stored references. Export a standalone GLB with a separate head node for the helmet.
- [x] **Daughter model.** Use `sister-1.png` for the likeness. Place her in front of home for the pizza request and delivery handoff.
- [x] **Home model.** Use `home-1.png` to recreate the facade, entrance, and approach. Reuse it as the Level 2 starting point.
- [x] **Pub Hubert model.** Use `hubert-road-to-hubert.png` and `hubert-side-view.png` to recreate the facade, entrance, and roadside approach.
- [x] **Pizza seller and pizza box.** Model the man holding the box and place him outside Hubert at the pickup point.
- [x] **Helmet model.** Use `helmet.png` for the shape and appearance. Check the fit on the driver in the riding pose.
- [x] **Sidecar model.** Model the body, attachment bars, and wheel. Use the scooter’s attachment points and verify ride height and clearance during turns and jumps.
- [x] **Dog model.** Use `dog-1.png` through `dog-3.png` for the markings and silhouette. Pose the dog sitting in the sidecar and check it stays visible during the reward reveal and the next ride.

### Level 2 assets

- [x] **Grandmother model.** Use `grandmother.png` for the likeness and place her at the egg handoff.
- [x] **Grandmother’s house model.** Use `grandmothers-house.png` to recreate the house from the arrival direction. Make the egg pickup easy to find.
- [x] **Eggs and exhaust reward.** Create the egg pickup prop and the exhaust visual shown when the player opens the final reward.

## M4 · Local release build

### Progress storage

Use a versioned `localStorage` save for progress on the same browser and site. Save at mission transitions, reward selection, and the final reveal. Resume points include home, Hubert, the Level 1 reward screen, Stará mama’s egg pickup, the start of Level 3, the neighbor’s gate, and the final reward screen. An interrupted timed ride restarts the countdown at its checkpoint. The in-game pause freezes the countdown and keeps the current ride. The pizza record covers the return from Hubert. The egg record combines the outward and return legs, and the original outward-only record remains archived. Replaying the story preserves the records.

### Release checks

- Complete both levels in the production build using ordinary controls, once with each reward. Check potholes, falling trees, ramp jumps, coin counting, underpayment, timeout, and retry behavior.
- Reload at each checkpoint. Confirm the upgrade is restored, the 10-coin payment is applied only once, and the final reward stays in its saved hidden or revealed state.
- Compare home, Hubert, grandmother’s house, and the grandmother route against the photos. Check that landmarks are recognizable from the follow camera and review the character likenesses in their mission scenes.
- Test keyboard controls, readable HUD and reward screens at common viewport sizes, and acceptable frame rate on a typical laptop. Verify touch driving and performance on a physical device before sharing widely.
- Build for static hosting and verify loading and progress on the production URL when a host is available. Keep the references in the repository and include only game assets in the production build.

## Handoff log

- **Current state.** All three levels, both Level 1 upgrades, and the clickable exhaust gift reveal are implemented. The driver, family, dog, and buildings are stylized 3D models built from the references. The recreation of the route uses the photos’ landmark sequence and compresses the travel distances for gameplay. The game uses `assets/yamaha-xmax.glb`, `assets/driver-2.glb`, `assets/neighbor.glb`, and `assets/sister.glb`. The standalone driver preview uses the original riding model. Reference photos stay local. The driver, neighbor, and sister assets contain photo-derived face textures.
- **Gameplay decisions.** Pizza costs 10 coins, with spare coins on the route. The return timer lasts 40 seconds and starts when the player leaves Hubert with the pizza. Reloading resumes at the most recent checkpoint. Coins play a two-note pickup chime. Picking an upgrade and opening the final gift play a separate four-note reward cue. Retries and reloads at Hubert or at Stará mama restart the relevant return countdown. Level 2 is complete when the eggs reach home. The game announces the real-world exhaust voucher, which the gift giver can provide separately.
- **Verification completed.** `npm run build` passed. A production Chromium playthrough completed the game with each upgrade and exercised underpayment, pizza timeout and retry, pause and resume, and reloading the saved mission and reward stages. Simulation checks covered collisions, moat jumps, and recovery after missing a ramp. Chromium also verified the mobile layout, touch acceleration, and real-time keyboard input on the local preview. The final screenshots were reviewed against the key building and character references.
- **Slovak release.** The game UI and road signage are in Slovak. Space and the touch Nitro control provide a rechargeable boost with an exhaust flare. Taking the pizza from the seller straps the box to the passenger seat for the return. The final road climbs roughly 10 metres in the game and approaches grandmother’s house on the left. Her updated model uses the reference’s side-swept hair, facial features, and star-patterned sweater.
- **Engine audio.** The scooter uses a synthesized waveform based on harmonics from Kang_Alpin’s CC0 automatic-scooter recording. Its pitch follows the scooter’s speed and holds steady at cruise. Stará mama’s cruiser has a separate synthesized V-twin engine that fades with distance and revs during nitro bursts. [Automatic Scooter Engine](https://freesound.org/people/Kang_Alpin/sounds/676835/)
- **Camera controls.** Hold A or D to orbit the scooter and release the key to return to the chase camera. Arrow keys steer.
- **Walking.** Stop and press E or tap “Zosadnúť” to park the scooter. Use the same directional controls to walk, then return to within 1.55 m of the scooter and use E or “Nasadnúť.” Cargo and the sidecar stay with the scooter. Mission timers keep running on foot, and saving uses the existing mission checkpoints. Hold controls accept simultaneous touches and release on cancellation.
- **Fuel stop.** On the untimed ride to Hubert, the scooter runs low before the turnout to the filling station. Press E or tap the contextual action to dismount, take the fuel can at the pump, refill the scooter, and mount again. The pump is reachable on foot if the scooter runs out on the road. Retrying from home restarts the fuel stop with the rest of the outbound leg.
- **Roadside repairs.** A pothole damages the front wheel and a tree cracks the windscreen. Press E or tap the contextual action to dismount, open the circular rucksack by the scooter, and use the selected tool. Using the wrong tool reopens the picker with an explanation. The wrench restores the wheel, and the tape leaves a visible patch. The tool selection clears when the repair finishes. The mission clock pauses during the animation and runs while the player walks or chooses tools. Damage and repairs belong to the current ride, and collisions still count against a clean run.
- **Moat encounter.** A splash brings the crocodile out from under the bridge. The sidecar dog jumps out, barks, chases it back into the water, and returns to the scooter. Without the dog, the fight moves to the road before the ramp. Left and Right move Janko, Up jumps, and E swings. Each attack has a dodge cue and a recovery window for counters. The ride timer and race pause during the encounter. Retrying the fight after a loss keeps the current ride progress.
- **Egg delivery.** The homeward trip starts with five eggs. Each tree or pothole hit knocks one egg out of the basket. Bring home at least three. A short delivery can be retried from Stará mama with a fresh basket. A successful delivery plays the handoff in front of the fence and unlocks Level 3.
- **Optional egg race.** Answer “Áno” at the pickup to race Stará mama on her flame-painted cruiser or “Nie” for the regular return ride. The race uses the existing return route, time limit, and egg requirement. An accepted race can be resumed from the pickup checkpoint. Stará mama races independently while the player repairs the scooter and laughs during the handoff if she wins.
- **Neighbor quest.** Walk across the street using the arrows or touch controls. The house model follows `pictures/neighbors-house.png`. The top-down shuffle uses renders of modeled bábovky with fluted sides and a center hole. The driver rubs his belly and says “Mňam.” for a shop cake or covers his mouth and bends forward for the green cake. The neighbor’s speaker loops `assets/audio/neighbor-music.mp3` at a reduced volume while powered. The music follows the game’s mute and pause controls. When the neighbor walks over and presses the switch, the music, waves, and power light stop. The driver then walks back to Janke for the gift. Reloading mid-challenge resumes at the gate. Reloading after the switch resumes before the walk home. Old unopened gifts resume at the start of Level 3 for version 1 saves or at the walk back for version 2 saves. Already revealed vouchers remain available.
- **Level replay and neighbor model.** After all three levels are complete, the lower-right icons start Pizza, Vajcia, or Sused independently. Replays update timed records in the usual way and use the original upgrade where applicable. Pausing a replay can return to the reward, and reloading resumes the completed story. The neighbor uses the supplied `assets/neighbor.glb`, including its face texture and Idle and Walk clips. The game positions his arm over the speaker switch during the cutscene. The GLB is embedded for offline play and the reference photos stay in the ignored `pictures/` folder.
- **Timed missions and records.** The 40-second pizza return and both 45-second egg legs share a large stopwatch with a low-time colour change. The finish screen shows the last and best times, plus the time left on the pizza run or whether the egg run was collision-free.
- **Sidecar warning.** The dog barks once after each tree starts falling and barks again if the scooter hits a tree or a pothole. The on-screen crash line is “Hav! Janko, ty si pil?” The bark comes from a CC0 recording by kwahmah_02. [Single Dog Bark](https://freesound.org/people/kwahmah_02/sounds/277058/)
- **Release verification.** The repository-root distribution was tested under a project-style `/xmas-game/` subpath in Chromium. Checks included audio decoding and mute, keyboard and touch nitro, both missions, and checkpoint reloads. Opening the root page directly from disk was also verified with Chromium’s normal file-origin security, including 3D rendering, sound, and controls.
- **Christmas night theme.** Press `` ` `` and choose **Zmeniť prostredie** to switch between the original **Dolné Otrokovce** and **Vianočná noc** at any time, including mid-ride. The ride, driver, reward, timers and position are kept; only the environment changes. The winter scenery is built on first use from the same routes and random streams, so every tree, house and pole keeps its place. Winter-only extras (snowmen, ice) use their own random streams. The night has a moonlit sky with stars, falling snow, a scooter headlight, snow on roofs and trees, lit windows, Christmas lights on eaves, some trees and the mayor's billboard, and lanterns on the utility poles. The moats stay unfrozen. The crocodile wears a Santa hat. The neighbour's cake shuffle becomes hot chocolate, with his own mouldy cup as the bad one. `assets/audio/xmas-song.mp3` plays in the background in winter. It pauses for the neighbour's speaker and the crocodile fight. Ice patches in `src/route.ts` reduce grip and push the scooter sideways. Steering on ice builds sideways momentum. The patches avoid hazards, ramps and the coin line, except one coin placed on ice on purpose. Records are shared between themes. The theme choice is saved in `xmas-scooter.theme`. Checked with `npm run build` and headless Chromium screenshots: both routes in winter, switching themes mid-ride and back with the ride state unchanged, the moat fight, the hot chocolate shuffle, ice drift, and the production page opened from disk.
- **Real egg route.** Level 2 and the neighbour scene follow the real road from Dolné Otrokovce 130 to grandmother's gate at 1:1 scale (700 m on Google Maps, finish at 719 m in the game). `tools/trace-egg-map.html` measures the local map and satellite views in `pictures/`: building footprints from the map colours, roof colours and tree canopy from the satellite, plus the hand-traced route and side streets. `node tools/trace-egg-map.mjs traced.json` turns its output into `src/egg-map.ts`. `src/village.ts` builds the roughly 150 houses as merged meshes. Houses near the road get windows, a door and, in winter, eave lights. Elevation follows the annotated map: the road drops from the bend at the bus stop to the stream and climbs from the western side road to grandmother's. The stream crosses the road once, at the bridge with blue railings by the 1325 junction, where the moat and ramps now are. The 1325 then runs alongside the stream without crossing it. The landmarks are placed from the street-view photos: the fire station with its tower, the church up the side street (`church-front-view.png`), the bus shelter and notice board at the bend, the pavilion shop, the tall pines, the concrete fence, the fork with striped posts, the notice board, the willow and the hedge before grandmother's. Hazards and ice were moved clear of the new bends and the single moat. Larger batching cells keep the egg route at about 535 draw calls in the heaviest view, against 723 before. Checked with headless Chromium screenshots along the whole route in both themes, the home, grandmother, race and neighbour scenes, and the moat.
- **Gabina the hippo.** With the sidecar, a hippo grazes on the grassy slope after the stream (`hippoSpot` in `src/route.ts`, model in `src/hippo.ts`). She is shown only on the level 2 legs. When the scooter passes, once per leg, the driver says „Ahoj, Gabina!“ and the dog barks and answers „To je hroch, [driver].“ She lifts her head as the scooter passes and wears a Santa hat in the Christmas theme. With the helmet she does not appear.
- **Open follow-ups.** Publish from GitHub’s `main` branch root when ready and verify the actual Pages URL. Mobile controls were exercised in Chromium emulation. Physical-device testing remains open.
