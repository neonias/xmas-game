# Xmas Scooter Game implementation plan

## Resume here

The complete game is implemented and verified locally. Read the **Handoff log** for the latest verification and open follow-ups. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Use the URL printed by Vite. To rebuild the distribution, run `npm run build`. You can then open the repository-root `index.html` directly in your browser or serve the release over HTTP with `npm run preview`. Keep `game-assets/` next to `index.html` in both cases. The release bundle embeds the scooter and engine audio so they load from disk and over HTTP.

On GitHub select **Settings → Pages → Deploy from a branch → main → /(root)**. The Pages build uses [_config.yml](_config.yml) to exclude the reference photos, source files, and standalone scooter preview from the published site. [GitHub Pages publishing guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

- [x] **M0 · Scooter asset.** The user approved the stylized Yamaha XMAX preview. The GLB and the offline browser preview are ready.
- [x] **M1 · Playable scooter prototype.** Set up the game and build a short test road with riding, jumping, obstacles, and coins.
- [x] **M2 · Level 1.** Build the pizza mission and saved reward choice. Create and integrate the driver, daughter, dog, upgrades, home, and Pub Hubert.
- [x] **M3 · Level 2.** Build the photo-guided route, create and integrate grandmother and her house, and finish the egg pickup and exhaust voucher reveal.
- [x] **M4 · Local release build.** Review the assets in-game, tune both rides, test progress recovery, and produce the browser build.

After each work session, update the milestone and asset checkboxes and the **Handoff log** at the bottom of this file. Record the last working build, commands and checks run, files in progress, decisions or blockers, and the next concrete action. Keep failed or incomplete checks visible until they are resolved.

## Existing files

| File | How to use it |
| --- | --- |
| [assets/yamaha-xmax.glb](assets/yamaha-xmax.glb) | Approved scooter. Import it with `GLTFLoader`. Use the separate wheel and steering nodes for motion. |
| [scooter-preview.html](scooter-preview.html) | Open directly in a browser to inspect the approved asset offline. The preview was checked in Chromium at desktop and mobile viewport sizes. |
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
4. Show the reward screen only after successful delivery. Offer **Helmet** and **Sidecar**. Save the choice when it is confirmed. Equip the helmet on the driver, or attach the sidecar to the scooter and reveal the dog sitting inside. Carry the chosen configuration into Level 2.

**Done when** underpayment, successful pickup, delivery timeout, successful handoff, and both reward paths all behave as intended, with the [Level 1 assets](#level-1-assets) in place. Tune the countdown after a playthrough of the completed return route.

## M3 · Eggs from grandmother

1. Review `pictures/home-to-grandmother-1.png` through `pictures/home-to-grandmother-10.png` in numeric order. Identify visible bends, junctions, changes in road width, and distinctive buildings or scenery. Recreate those landmarks in order at a length that plays well. Use `pictures/grandmothers-house.png` for the destination.
2. Start at the same home with the chosen scooter upgrade equipped. The countdown gives the player 45 seconds. With the sidecar equipped, the dog barks ahead of a falling tree. An expired run can be retried from home with the same upgrade.
3. End the mission at grandmother’s house with the egg pickup. Show a completion screen with one hidden reward. Clicking it reveals the **Exhaust** as the real-world voucher gift. Keep the revealed reward available after reloading the game. The initial plan ends the mission at the egg pickup and uses a digital reveal with no voucher code or monetary amount supplied.

**Done when** either upgraded scooter can reach grandmother from home, complete the egg pickup, and reveal the Exhaust by clicking the reward, with the [Level 2 assets](#level-2-assets) in place. Reload both before and after the reveal to check the saved state.

## Asset checklist

Use the approved scooter’s stylized 3D treatment as the reference for the overall level of detail. Check off each asset once it is modeled, integrated, and reviewed from the camera angle where the player meets it. Record the source and export paths in the handoff log as assets are completed.

### Level 1 assets

- [x] **Driver model.** Use `driver-1.png` and `driver-2.png` for the likeness. Pose him on the scooter and align his hands with the grips.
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

Use a versioned `localStorage` save for progress on the same browser and site. Save at mission transitions, reward selection, and the final reveal. Resume points are home at the start of Level 1, Hubert after pizza pickup, the Level 1 reward screen, home at the start of Level 2, and the final reward screen. An interrupted timed ride restarts the countdown at its checkpoint. The in-game pause freezes the countdown and keeps the current ride. Each successfully completed timed ride updates its own personal best, which is stored separately so replaying the story preserves the records.

### Release checks

- Complete both levels in the production build using ordinary controls, once with each reward. Check potholes, falling trees, ramp jumps, coin counting, underpayment, timeout, and retry behavior.
- Reload at each checkpoint. Confirm the upgrade is restored, the 10-coin payment is applied only once, and the final reward stays in its saved hidden or revealed state.
- Compare home, Hubert, grandmother’s house, and the grandmother route against the photos. Check that landmarks are recognizable from the follow camera and review the character likenesses in their mission scenes.
- Test keyboard controls, readable HUD and reward screens at common viewport sizes, and acceptable frame rate on a typical laptop. Verify touch driving and performance on a physical device before sharing widely.
- Build for static hosting and verify loading and progress on the production URL when a host is available. Keep the references in the repository and include only game assets in the production build.

## Handoff log

- **Current state.** Both missions, all assets listed above, both Level 1 upgrades, and the clickable exhaust gift reveal are implemented. The driver, family, dog, and buildings are stylized 3D models built from the references. The recreation of the route uses the photos’ landmark sequence and compresses the travel distances for gameplay. All new art lives in `src/art.ts` and `src/world.ts`. The app imports the approved `assets/yamaha-xmax.glb` directly.
- **Gameplay decisions.** Pizza costs 10 coins, with spare coins on the route. The return timer lasts 40 seconds and starts when the player leaves Hubert with the pizza. Reloading resumes at the most recent checkpoint. A retry or reload at Hubert starts a fresh countdown. Level 2 is complete at the egg pickup. The game announces the real-world exhaust voucher, which the gift giver can provide separately.
- **Verification completed.** `npm run build` passed. A production Chromium playthrough completed the game with each upgrade and exercised underpayment, pizza timeout and retry, pause and resume, and reloading the saved mission and reward stages. Simulation checks covered collisions, moat jumps, and recovery after missing a ramp. Chromium also verified the mobile layout, touch acceleration, and real-time keyboard input on the local preview. The final screenshots were reviewed against the key building and character references.
- **Slovak release.** The game UI and road signage are in Slovak. Space and the touch Nitro control provide a rechargeable boost with an exhaust flare. Taking the pizza from the seller straps the box to the passenger seat for the return. The final road climbs roughly 10 metres in the game and approaches grandmother’s house on the left. Her updated model uses the reference’s side-swept hair, facial features, and star-patterned sweater.
- **Engine audio.** The two engine loops use steady idle and loaded excerpts from Kang_Alpin’s CC0 automatic-scooter recording. The game varies playback pitch as the scooter changes speed and holds it steady at cruising speed. [Automatic Scooter Engine](https://freesound.org/people/Kang_Alpin/sounds/676835/)
- **Camera controls.** Hold A or D to orbit the scooter and release the key to return to the chase camera. Arrow keys steer.
- **Timed missions and records.** The 40-second pizza return and the 45-second ride to grandmother share a large stopwatch with a low-time colour change. The finish screen shows the last and best times, plus the time left on the pizza run or whether the egg run was collision-free.
- **Sidecar warning.** The dog barks once before each tree starts falling, with an on-screen caption. The bark comes from a CC0 recording by kwahmah_02. [Single Dog Bark](https://freesound.org/people/kwahmah_02/sounds/277058/)
- **Release verification.** The repository-root distribution was tested under a project-style `/xmas-game/` subpath in Chromium. Checks included audio decoding and mute, keyboard and touch nitro, both missions, and checkpoint reloads. Opening the root page directly from disk was also verified with Chromium’s normal file-origin security, including 3D rendering, sound, and controls.
- **Open follow-ups.** Publish from GitHub’s `main` branch root when ready and verify the actual Pages URL. Mobile controls were exercised in Chromium emulation. Physical-device testing remains open.
