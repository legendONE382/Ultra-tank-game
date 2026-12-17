# IRONFRONT: Armored Warfare

A complete single-player tank campaign for desktop and mobile, built with React, TypeScript, Vite, Tailwind CSS, and Three.js. The game, artwork, fonts, and procedural audio run locally. There is no backend.

**Deploy:** follow [DEPLOY.md](DEPLOY.md) to import the source into GitHub and deploy it with Vercel. A downloadable source ZIP is included in every production build.

## Quick start

Use Node.js 22, then run `npm ci` and `npm run dev`. For a production-equivalent installation, run `npm run build` followed by `npm run preview`. Offline support is intentionally enabled only in the production build on HTTPS or localhost.

## Field edition

The first deployment starts an optional, protected five-step training session. Actually drive, aim, fire, deploy smoke, and open the optics to complete it. Skip at any time. Once training ends the selected operation starts with fresh supplies. Training never changes campaign rewards. Replay it from the campaign screen or Field Guide.

The six theaters feature an open-arched canyon viaduct, a working hillside wind farm, elevated city transit, a moving industrial loading crane, mountain cable cars, and refinery pumping machinery. Static details are batched; ambient animation is suspended when paused or hidden.

A marked field supply bay in each operation gives the scenery a gameplay purpose. Find the green cross on the minimap and stop inside the marked bay for 2.5 seconds to recover up to 20% hull and receive 8 AP and 4 HE rounds. Each bay can be used once per operation.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Drive and steer | WASD or arrows | Left analog stick |
| Aim | Mouse; Q/E to pan | Drag the open battlefield |
| Fire | Left click | Fire button |
| Timed reload | X or left click during reload | Fire button during reload |
| Optics | V / right click, scroll to zoom | Optic button |
| Smoke | G | Smoke button |
| Artillery barrage | B | Arty button |
| Secondary weapon | Hold Space | Systems > hold MG |
| Ammo, surge, repair, thermal | 1/2, C, R, T | Systems menu |
| Pause | P or Escape | Pause button |

Mobile missions request native landscape and fullscreen. Unsupported orientation locks fall back to a rotated play surface, including correctly rotated joystick and look inputs. The player's own hull is hidden in gunner view and when the chase camera is pushed inside it. Physical world cover still blocks shots.

## Campaign

Six operations, three challenge tiers, optional mission contracts, 16 medals, six three-tier upgrade paths, cosmetic liveries and ten commander ranks. Scout clearing, supply escort, base demolition, signal holds, bridge defense, hunter-killer ambushes and defense lines are distinct mission goals. Each phase shows its own instruction, active contacts and incoming reinforcements; quieter regroup breaks let you repair or continue immediately. Up to two hostiles can telegraph and commit at once, and boss stages raise the pressure to three. Survive phases ignore kills and reward staying inside the ring, while timed assault windows fail the phase if you are too slow. Off-map artillery is available from the [B] button, and hostile barrages mark their impact zones before the shells land. The smaller ground contacts are fictional unmanned sentries and scout rovers.

After all six story missions are complete, **Field Ops** unlocks an offline procedural director. Pick one of three local dispatches or request a different board. It varies objective sequences, surroundings, routes and contact groups, combining selected story environments with the new Salt Basin and Breakwater Yard layouts. Recent results change the tempo and add reinforcement waves, timed phases and survival holds. Bridge runs fail if a runner crosses; a convoy waits for the path to clear and moves only when the player stays nearby. Story progress and field records are saved separately on the current device.

## Soundtrack

**Iron Assault** drives the command screen and **Overwatch** fades in during battle, dropping in volume during regroup, training, and pause. Browsers that block autoplay start music at the first interaction. Music can be turned off or adjusted independently of combat sounds in Settings. Both original MP3 loops work offline. `scripts/compose-score.py` is an optional reproducible renderer (NumPy and lameenc); no extra audio tools are needed to build or play.

## Install and play offline

An in-page installation notice appears on entry. Choose **Install game** for the native installation prompt where supported, or platform-specific instructions. After **Offline campaign ready** confirms all release files are cached, the game can be reopened offline, including missions never previously played. The initial download still needs a connection. No push permissions are requested.

## Checks and packaging

```sh
npx tsc --noEmit
npm test
npm run build
npm run package
```

`tests/collisions.mjs`, `tests/progression.mjs`, `tests/field.mjs` and `tests/operations.mjs` cover geometry, campaign progress, onboarding, director generation, phase rules and offline audio. `scripts/precache.mjs` generates a content-versioned service worker after each build. `release/ironfront-vercel.zip` is a source-only kit with the assets, lockfile, deployment configuration, and GitHub Actions checks.