# Not Bootleg Minecraft

`Not Bootleg Minecraft` is a browser-based voxel game modeled on the look, feel, and gameplay priorities of **Minecraft 1.7-era singleplayer**. The project runs locally in the browser using **HTML, CSS, JavaScript, WebGL, Web Workers, and browser storage**, with performance and responsiveness treated as core gameplay requirements.

## Current Implementation

The repository contains a dependency-free playable browser prototype:

- MC1.7-inspired title menu, world selection, loading screen, HUD, inventory, and options UI
- WebGL terrain renderer with generated texture atlas, chunk meshes, transparency handling, and entity/item rendering
- Chunked voxel world storage using typed arrays, local saves, and retained/unload cleanup policies
- Seeded procedural terrain with biomes, caves, water, trees, vegetation, ores, and structures-in-progress
- First-person mouse/keyboard movement with collision
- Block raycasting, breaking, placement, and selection outline
- Survival inventory, hotbar, crafting, furnace UI, armor slots, hunger, health, food, tools, drops, and smelting
- Passive and hostile mobs with spawning, drops, basic AI, and MC1.7-oriented mechanics under active review
- F3 performance debug HUD with frame, chunk, storage, GPU, worker, entity, retention, and cleanup diagnostics
- Graphics presets: Low, Medium, High, Ultra, and Custom. New installs default to **Low**.

Run it locally with:

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/`.

This is a **local-first, singleplayer-only** project. It does **not** require multiplayer, authoritative servers, account systems, cloud saves, or any gameplay dependency on a backend service.

## Basic Controls

- `WASD`: move
- Mouse: look
- Left click: break/attack
- Right click: place/use
- Number keys / mouse wheel: select hotbar slot
- `E`: inventory
- `Esc`: pause/menu flow
- `F1`: toggle normal HUD
- `F3`: toggle performance debug HUD

Key bindings are configurable in the in-game options UI.

## Project Goals

- Recreate the core experience of a Minecraft 1.7-style voxel sandbox in the browser.
- Prioritize **performance and responsiveness** on desktop-class browsers.
- Keep the runtime **client-side only** for gameplay.
- Preserve the recognizable rules, interactions, and limitations of the Minecraft 1.7 era where practical.
- Build a codebase that is straightforward to profile, optimize, and maintain.

## Non-Goals

- Multiplayer networking
- Server-hosted world simulation
- Live service features
- Account/login systems
- Microtransactions
- Mandatory internet connectivity
- Full parity with every historical Minecraft subsystem on day one

## Tech Stack

Primary technologies:

- **HTML** for structure and UI mounting
- **CSS** for menus, HUD, overlays, and responsive layout
- **JavaScript** for gameplay, UI, world logic, input, and asset orchestration

Performance-oriented technologies:

- **WebGL** for chunk rendering, texture atlases, transparency handling, lighting, and draw-call reduction
- **Web Workers** for generation and meshing off the main thread
- **IndexedDB** or equivalent browser storage for local saves and settings
- **WebAssembly** remains an optional future acceleration path for hotspots if profiling proves JavaScript workers are insufficient

## Core Product Requirements

- Entire gameplay loop runs in the browser
- Singleplayer only
- No remote server dependency for simulation
- Worlds save locally on the player device
- Playable with mouse and keyboard on modern desktop browsers
- Strong emphasis on frame rate, low stutter, fast chunk updates, and controlled memory use

## Minecraft 1.7 Feature Target

The target is the **Minecraft 1.7 singleplayer experience**, not modern Minecraft. That means the project should favor:

- Finite, readable systems over feature bloat
- A classic block/item progression loop
- Biome-based overworld terrain
- Survival and creative gameplay modes
- Crafting, mining, building, exploration, and hostile/passive mobs
- Redstone-era interaction expectations at a simplified but recognizable level
- Visual and mechanical behavior that feels closer to 1.7 than to later versions

## Minecraft 1.7 Compliance Matrix

This matrix defines the intended compliance target. `Required` means part of the baseline project scope. `Optional` means desirable but not necessary for an initial playable version. `Out of Scope` means intentionally excluded.

| Area | 1.7-Like Compliance Target | Status |
| --- | --- | --- |
| Block world made of cubic voxels | Chunked block terrain with editable blocks | Required |
| First-person mining and placing | Left/right click interactions with reach limits | Required |
| Survival mode | Health, damage, death, inventory, gathering, crafting | Required |
| Creative mode | Free placement, flight if implemented, unrestricted building workflow | Required |
| Procedural terrain | Seeded world generation with biomes and caves | Required |
| Day/night cycle | Time progression affecting lighting and mob spawning | Required |
| Basic lighting model | Minecraft-style block/sky light approximation | Required |
| Inventory and hotbar | Stack limits, item selection, drag/drop or equivalent UI | Required |
| Crafting | Core recipe system for early/mid-game progression | Required |
| Smelting/furnaces | Fuel-based processing loop | Required |
| Tools and durability | Material tiers and durability depletion | Required |
| Core resource blocks | Stone, dirt, grass, wood, ores, sand, water, lava, etc. | Required |
| Trees and vegetation | Biome-appropriate foliage and ground decoration | Required |
| Fluids | Simplified 1.7-like water/lava placement and spread | Required |
| Hostile/passive mobs | Essential ambient and combat mob set | In Progress |
| Mob AI | Basic pathing, pursuit, wandering, and despawn rules | In Progress |
| Combat | Simple melee and damage logic consistent with pre-modern combat | Required |
| Hunger/food | Survival sustain loop comparable to 1.7 | Required |
| Armor | Damage reduction and equipment slots | In Progress |
| World saving/loading | Local save persistence with multiple worlds if feasible | Required |
| Pause/menu/settings | In-browser menu flow and configurable controls | Required |
| Audio | Block, ambience, UI, and mob sounds | Optional |
| Weather | Rain/storm visuals and light gameplay effects | Optional |
| Nether-style dimension | Alternate dimension with distinct generation and rules | Optional |
| Redstone-like systems | Levers, buttons, pressure plates, torches, simple power logic | Optional |
| Farming | Soil, crops, growth, and food harvesting loop | In Progress |
| Enchanting/brewing | Later-stage progression systems | Optional |
| Villages/structures | Generated structures in worldgen | Optional |
| Multiplayer | Any LAN or online play | Out of Scope |
| Dedicated server | Remote simulation or headless world authority | Out of Scope |
| Account services | Authentication, profiles, cloud identity | Out of Scope |
| Server-side anti-cheat | Any networked trust model | Out of Scope |
| Always-online requirements | Gameplay blocked without internet | Out of Scope |

## Gameplay Compliance Notes

To stay faithful to Minecraft 1.7-style behavior, the project should generally preserve these rules:

- Block interactions are grid-aligned and deterministic.
- World edits are local, immediate, and visually reflected without long stalls.
- Combat should resemble pre-cooldown Minecraft rather than modern attack timing systems.
- Terrain should emphasize classic biome silhouettes, caves, ores, and discoverability.
- Movement should feel responsive and readable: walking, sprinting, jumping, crouching, swimming if included.
- UI should preserve the familiar survival layout: crosshair, hotbar, health, hunger, inventory, crafting views.
- Mechanics should prefer recognizable 1.7 behavior over newer mechanics unless explicitly deviated from.

## Browser Performance Requirements

Performance is a primary feature, not a polish task. The implementation should be designed around the browser from the beginning.

Required optimization priorities:

- Chunk-based world storage and streaming
- Aggressive face culling for hidden block faces
- Greedy meshing or similarly efficient mesh reduction
- Frustum culling and distance-based chunk visibility management
- Separate opaque and transparent render passes
- Texture atlas usage to reduce material/state switches
- Incremental chunk rebuilds instead of full-world remeshing
- World generation and meshing off the main thread where possible
- Tight control of allocations to reduce GC spikes
- Bounded simulation radius around the player
- Local save format that minimizes blocking during autosave/load
- Retained chunk caps, GPU resource release, and budgeted cleanup under memory pressure
- Sampled debug diagnostics that avoid expensive all-world scans during normal gameplay

Current performance controls:

- **Low** is the default and prioritizes required-visible terrain, cleanup, and low visual overhead.
- **Medium** is the former balanced target, tuned for a more responsive default experience than High/Ultra.
- **High** and **Ultra** allow more background work while still respecting cleanup, storage, upload, and memory caps.
- **Custom** exposes direct tuning for render distance, simulation distance, worker count, budgets, particles, foliage, fog, weather, occlusion, and pixel ratio.

Recommended engineering practices:

- Profile before moving systems to WebAssembly
- Treat WebAssembly as a targeted optimization layer, not a blanket requirement
- Keep render, simulation, generation, and UI responsibilities clearly separated
- Design data layouts for predictable memory access
- Avoid excessive DOM work during gameplay; prefer canvas/WebGL-driven presentation
- Expose graphics and distance settings for weaker hardware

## Suggested Architecture

- `HTML`: shell document, menus, HUD mount points, settings screens
- `CSS`: UI theme, inventory layout, pause/settings menus, responsive scaling
- `JavaScript`: game loop, ECS/object model, input, inventory, crafting, saves, simulation
- `WebGL`: terrain renderer, instanced or batched draws, atlas materials, post-processing only if cheap
- `WebAssembly`: optional acceleration for chunk meshing, voxel queries, noise, or compression after profiling
- `Web Workers`: terrain generation, meshing, save serialization, heavy background tasks
- `IndexedDB`: world persistence, options, keybinds, cached assets if needed

## Saving and Offline Behavior

- Worlds should save locally in the browser
- Settings and keybinds should persist locally
- Gameplay should not depend on a remote API
- A simple static local dev server is acceptable for development and testing
- No gameplay backend should be required in production

Note: even though this project is client-only, a local static server may still be useful during development because some browsers restrict module loading, asset loading, or WebAssembly under `file://`

## Current Development Focus

Active work should prioritize:

1. Stabilizing frame rate, retained chunk cleanup, GPU resource lifetime, and save/load scheduling.
2. Keeping debug diagnostics useful without letting the HUD dominate frame time.
3. Closing MC1.7 gameplay gaps in hostile mobs, passive mobs, farming, food, drops, crafting, furnaces, and visual block/item parity.
4. Preserving correctness boundaries between hard render scope, preload, retained chunks, simulation, rendering, lighting, mesh upload, and storage.
5. Adding regression tests for mechanics and performance failures before expanding feature scope.

## Definition of Done

This project can be considered aligned with its core goal when it provides:

- A playable browser-based singleplayer voxel world
- Local world generation and persistence
- Mining, placing, crafting, and survival progression
- A clearly Minecraft 1.7-inspired ruleset and presentation
- Stable browser performance with chunked rendering and sensible scalability settings
- No dependency on multiplayer or remote simulation
- Diagnostics that can explain major performance blockers without requiring visual guesswork

## Legal and Creative Positioning

This project should be treated as an **original browser voxel game inspired by the Minecraft 1.7 era**, not an official Minecraft product. Avoid shipping copied proprietary assets, branding, or undisclosed source material. The goal is mechanical and experiential inspiration, not literal asset duplication.
