# Sanctum of the Dice (`dungeon-crawler`)

A **Diablo III–inspired isometric real-time Action RPG** built in **TypeScript + Three.js (WebGL)**, powered underneath by the open **D&D System Reference Document 5.2 (CC-BY-4.0)**.

For full game design, rendering architecture, rigging gotchas, and the implementation roadmap, see **[DESIGN.md](./DESIGN.md)**.

---

## Quick Start

### Prerequisites
- **Node.js** 18+ (20+ recommended) and **npm**
- A modern browser with WebGL2 support

### Install & Run Locally
```bash
git clone https://github.com/Mr-H/dungeon-crawler.git
cd dungeon-crawler
npm install
npm run dev
```
Open **`http://localhost:5173/`**.

### Scripts
| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite dev server on `http://localhost:5173/` with HMR |
| `npm run build` | Type-check (`tsc --noEmit`) and build production bundle to `dist/` |
| `npm run preview` | Serve the production `dist/` build locally |

> **Verification gate:** Always run `npm run build` before committing. TypeScript is configured with `strict: true` and `noFallthroughCasesInSwitch: true`.

---

## What's Implemented Today

- **Diablo III Isometric WebGL Renderer:** Narrow-FOV perspective isometric camera (`+`/`-` or Mouse Wheel zoom), foreground wall cutaway, high-contrast flickering torch pools, orbiting Hero Light Orb, Gothic Cathedral PMREM reflections, selective `UnrealBloomPass`, and rising embers.
- **Realistic Mixamo 3D Characters & Enemies:** Both heroes/companions/NPCs and humanoid undead enemies use realistic adult-proportion Mixamo `Soldier.glb` rigs with procedural dark-fantasy/undead dressing, bone-socketed weapons/gear, and a dedicated clean-axis `swingPivot` for full-body 2-step melee combos (Forehand/Backhand Slash, Piercing Thrust, Overhead Slam) plus ranged/spell VFX.
- **Full Keyboard & Mouse Controls:** 360° movement, 4-way directional Combat Roll (`Space`, hold to chain), parabolic Directional Jump (`F`, hold to chain), visible-light enemy auto-targeting & focus cycling (`Tab`/`N`), and no mouse required.
- **Real-Time SRD 5.2 Rules Engine:** Genuine `d20` attack rolls, AC, Saving Throws, Advantage/Disadvantage, Concentration checks, all 8 SRD 5.2 Weapon Masteries (`Cleave`, `Graze`, `Nick`, `Push`, `Sap`, `Slow`, `Topple`, `Vex`), 4 playable classes (*Fighter, Wizard, Rogue, Cleric*), 5 species (*Human, Dwarf, Elf, Dragonborn, Orc*), 3 AI companions (*Vanguard Squire, Arcane Scholar, Lantern Acolyte* — or play solo), SRD Feats, and 3-slot Attunement.
- **Carrying Capacity & Encumbrance:** SRD 5.2 weight limits (`STR × 5 / 10 / 15 lb`), expandable via special packs (*Explorer's Satchel, Handy Haversack, Bag of Holding*). Encumbered heroes move and attack slower and can drop items from their backpack.
- **Companion Mutual Revive:** If you drop to 0 HP, your living companion sprints over and channels a revive. Enemies can also down your companion, whom you can revive with `E`. If both go down, it is Game Over.
- **3D Rigid-Body Physics:** Ballistic jump arcs, mass-based character/companion/prop collisions, heavy recoil, nudgable 3D hollow hinged gothic chests, and stackable training crates (`R` to reset).
- **Proving Grounds, Multi-Floor Crypt & Sanctuary Town:** Handcrafted Floor 0 training courtyard (Captain Veyra, Training Dummies, Supply Chest, Crate Stack, Portal) leading into procedural Floors 1–3+ culminating in **Lord Malakor, Wight Sovereign**. HP, Spell Slots, and Short Rest charges persist across floor portals (replenished via level-up, potions, Short Rest braziers, or **Sanctuary Town `T`**). CR-scaled gold drops, buy/sell/equip Town Shop, and `localStorage` Save/Load.

---

## Controls

| Input | Action |
| :--- | :--- |
| `WASD` / `Arrow Keys` / `Left-Click` | Move |
| `J` / `Z` / `Left-Click` (on enemy) | Primary Attack (2-step combo / cantrip) |
| `K` / `X` / `Right-Click` | Signature Ability / Spender |
| `1` – `4` | Active Class Skills & Spells |
| `Space` *(hold + direction to chain)* | 4-Way Directional Combat Roll (`forward`, `back`, `left`, `right`) |
| `F` *(hold + direction to chain)* | Directional Parabolic Jump |
| `Tab` / `N` / `Left-Click` enemy | Cycle / Select Visible Enemy Focus |
| `E` | Interact / Open-Close Chest / Loot / Short Rest / Portal / Revive Buddy / Toggle Veyra Callout |
| `Q` | Drink Healing Potion |
| `I` | Character Sheet & Inventory *(blocked during active combat)* |
| `T` | Travel to Sanctuary Town *(Shop, Rest, Companion)* |
| `L` | Toggle d20 Combat Log *(hidden by default)* |
| `R` | Reset Training Physics Blocks (Floor 0) |
| Mouse Wheel / `+` / `-` | Zoom Camera |

---

## Codebase Map

Zero frontend framework dependencies — the app is pure **TypeScript + Three.js + DOM/CSS**.

```text
sanctum-of-the-dice/
├── index.html                   # App shell & HUD mount points
├── public/
│   ├── models/Soldier.glb       # Shared realistic Mixamo rigged mesh (heroes, NPCs, undead)
│   └── sprites/                 # Legacy portrait/sprite reference assets
└── src/
    ├── main.ts                  # Entry point, input bindings, hold-to-chain polling, 60Hz loop
    ├── styles.css               # Diablo-style gothic HUD, orbs, modals, and tooltips
    ├── srd/                     # Headless D&D SRD 5.2 rules & data (no Three.js imports)
    │   ├── types.ts             # Core types: Hero, Enemy, Item, Spell, Mastery, Conditions
    │   ├── dice.ts              # Deterministic/PRNG dice roller (d20, adv/disadv, crits)
    │   ├── compendium.ts        # Classes, species, weapons, armor, packs, spells, monsters, feats
    │   └── combatResolver.ts    # Attack rolls, saves, Concentration, Weapon Masteries
    ├── dungeon/
    │   └── generator.ts         # Floor 0 Proving Grounds + procedural Floors 1–3+ rooms/props
    ├── sim/                     # Real-time 60Hz game simulation & audio
    │   ├── engine.ts            # Main GameEngine: state, AI, combat, loot, encumbrance, revive, save/load
    │   ├── physics.ts           # 3D ballistic jumps, mass-based collisions, crate/chest physics
    │   └── audio.ts             # Procedural WebAudio SFX (hits, spells, footsteps, loot chimes)
    ├── render/                  # Three.js WebGL presentation layer
    │   ├── IsometricRenderer.ts # Scene, camera, torches, wall cutaway, bloom, chests, entity sync
    │   ├── gltfCharacter.ts     # Soldier.glb loader, dark-fantasy/undead dressing, bone sockets & swingPivot
    │   ├── combatVfx.ts         # Weapon arcs, thrusts, slams, arrows, spell projectiles & AoE decals
    │   ├── particles.ts         # Rising embers, hit sparks, loot beams, level-up bursts
    │   ├── textures.ts          # Procedural PBR canvas textures (stone, wood, metal, armor)
    │   ├── riggedMesh.ts        # Procedural rigged mesh & weapon/shield geometry builders
    │   ├── meshes.ts            # Dungeon props, pillars, braziers, urns, portals
    │   └── sprites.ts           # Fallback/legacy billboard sprite helpers
    └── ui/
        └── hud.ts               # Diablo HP/mana orbs, skill bar, Character Sheet (I), Town Shop (T), d20 Log (L)
```

---

## Key Engineering Notes for New Contributors

1. **Keep Simulation & Rendering Separated:** `src/srd/` and `src/sim/` must stay free of Three.js scene dependencies. `IsometricRenderer.ts` reads state snapshots from `GameEngine` each frame and applies visual smoothing/VFX.
2. **Mixamo `Soldier.glb` Rig Conventions (`src/render/gltfCharacter.ts`):**
   - Root scale is centimeters (`0.01`) and faces `-Z`, so cloned rigs are rotated `Math.PI` around Y to face `+Z`.
   - Always set `frustumCulled = false` on cloned `SkinnedMesh` children to prevent disappearing limbs during animations.
   - Because `Soldier.glb`'s baked rifle-hold animation twists `mixamorigRightHand`, melee/spin strikes (`attackProgress > 0`) hide `rightWeaponMount` and swap in `swingPivot` (mounted on `rollPivot` in clean `+Z` character space) so the actual 3D weapon visibly slashes, thrusts, or slams cleanly.
3. **Current Project Guardrails:**
   - **Realistic proportions only:** Do not introduce cartoon/chibi `.glb` models.
   - **Do not expand beyond the 4 core classes** (*Fighter, Wizard, Rogue, Cleric*) until character and combat polish is signed off.
   - **SRD 5.2 IP Compliance:** Only use open SRD 5.2 mechanics/monsters/spells. No proprietary D&D settings or closed Product Identity monsters (*Beholder, Mind Flayer, Displacer Beast*, etc.).

---

## Open License Attribution (SRD 5.2 — CC-BY-4.0)
> This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
