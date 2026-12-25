# Design & Architecture Document: *Sanctum of the Dice* (`dungeon-crawler`)

> **Vision:** A fast, visceral, **Diablo III–inspired isometric Action RPG** running in the browser (**TypeScript + Three.js WebGL**), powered underneath by the open **D&D System Reference Document 5.2 (CC-BY-4.0)**—combining dark-fantasy lighting, crunchy real-time combat, 3D rigid-body physics, and glowing loot drops with authentic 5e classes, Weapon Masteries, spellcasting, encumbrance, d20 rolls, and build depth.

> **Status:** Active Prototype / Playable Multi-Floor Vertical Slice (`main` branch). This document is the living design and technical reference for developers joining the project.

---

## 1. Core Design Pillars & Non-Negotiable Constraints

1. **Diablo III Isometric Feel & Visual Readability**
   - Narrow-FOV perspective isometric camera with smooth zoom, foreground wall cutaway, cool gothic ambient lighting contrasted against warm flickering torch pools and the hero's orbiting light orb, selective `UnrealBloomPass`, and crisp ground telegraphs.
2. **Real-Time Combat, Real SRD 5.2 Math**
   - Zero turn pauses—every swing, arrow, and spell executes in real time while resolving genuine SRD 5.2 `d20` attack rolls, AC, Saving Throws, Advantage/Disadvantage, Damage Types, Conditions, Concentration, Encumbrance, and all 8 Weapon Masteries under the hood.
3. **Realistic Adult Proportions (No Cartoon / Chibi Assets)**
   - Heroes, companions, NPCs, and humanoid undead enemies use realistic adult-proportion Mixamo rigged meshes (`public/models/Soldier.glb`) dressed with procedural dark-fantasy armor, cloaks, and bone-socketed 3D weapons. Cartoon/chibi `.glb` assets were explicitly rejected and removed.
4. **Full Keyboard-Only Playability**
   - Every movement, directional roll/jump, attack, skill, target cycle, loot, rest, and shop action is fully playable on keyboard alone (`WASD`/Arrows + `J`/`K` + `1–4` + `Space`/`F` + `Tab`/`N` + `E`/`Q`/`I`/`T`/`L`) as well as mouse+keyboard.
5. **Current Scope Gate**
   - **Do not expand playable classes** beyond the 4 core classes (*Fighter, Wizard, Rogue, Cleric*) until character animations, weapon feel, and combat polish are fully signed off.

---

## 2. Open License & IP Compliance (SRD 5.2)

This project uses **System Reference Document 5.2 (SRD 5.2)** under **CC-BY-4.0**.

### Required Attribution (Preserved in `LICENSE`, `README.md`, and In-Game UI)
> This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

### Content Guardrails
- **Allowed (Open SRD 5.2):** Core d20 rules, SRD classes/subclasses, SRD 5.2 Species, all 8 Weapon Masteries, SRD spells, magic items, carrying capacity/encumbrance, conditions, and SRD monsters (*Skeleton, Zombie, Ghoul, Wight, Shadow, Gargoyle, Mimic, Owlbear, Gelatinous Cube, Lich, Dragon*, etc.).
- **Excluded (Non-SRD / Product Identity):** Proprietary D&D settings (*Forgotten Realms, Ravenloft*), branded spell names (*Melf's, Bigby's, Mordenkainen's* — use SRD generic equivalents), and closed monsters (*Beholder, Mind Flayer, Displacer Beast, Carrion Crawler*). All world lore, NPCs (e.g., *Captain Veyra*), and bosses (*Lord Malakor*) are original dark-fantasy IP.

---

## 3. Gameplay Systems (Current Implementation)

### 3.1 Real-Time d20 Combat & Weapon Masteries
- **Real-Time Cadence + 2-Step Weapon Combos:** Primary attacks (`J` / `Z` / `LMB`) execute in real time with weapon-appropriate animations: Forehand/Backhand Slash (swords/axes), Piercing Thrust (daggers/rapiers/spears), Overhead Slam (maces/hammers/staves), and Ranged/Spell casts.
- **Line-of-Sight / Light-Gated Targeting:** Auto-targeting and focus cycling (`Tab` / `N`) only target enemies illuminated by light (torches or the hero's light orb). Melee targeting runs up to the enemy rather than teleporting.
- **All 8 SRD 5.2 Weapon Masteries:** `Cleave`, `Graze`, `Nick`, `Push`, `Sap`, `Slow`, `Topple`, and `Vex` are implemented in `src/srd/combatResolver.ts` and `src/sim/engine.ts`.
- **Transparent d20 Log (`L`):** Hidden by default to keep the screen clean; press `L` to inspect exact rolls (`d20 + mod vs AC`, saves, Concentration checks, mastery procs).

### 3.2 Movement, 4-Way Rolls, Jumps & 3D Rigid-Body Physics
- **4-Way Directional Combat Roll (`Space`):** Rolls in the active directional input (`forward`, `back`, `left`, `right`) with brief i-frames. Holding `Space` + a direction key continuously chains rolls.
- **Directional Parabolic Jump (`F`):** Ballistic 3D jump along the true movement vector (no midair turning). Holding `F` + a direction key continuously chains jumps.
- **Mass-Based Collisions (`src/sim/physics.ts`):** Both the **hero** and the **companion** participate in rigid-body collisions against enemies, stackable training crates (`stepPhysicsBlocks`), nudgable chests, braziers, urns, and Captain Veyra. Light props knock away; heavy/immovable obstacles block or trigger recoil; melee strikes also impart physical impulse to crates.

### 3.3 Playable Classes, Species & AI Companion (Mutual Revive)
- **4 Playable Classes:** *Fighter (Champion)*, *Wizard (Evoker)*, *Rogue (Thief)*, *Cleric (Life Domain)*.
- **5 Playable Species:** *Human, Dwarf, Elf, Dragonborn, Orc*.
- **Equipment Eligibility:** `canEquipItem()` enforces class/proficiency/requirement checks consistently across the Character Sheet (`I`) and Town Shop (`T`), marking unusable items with `⛔ <reason>` and `Locked` buttons.
- **Solo or Companion:** Players choose **No Companion (Play Solo)** or recruit 1 of 3 AI hirelings (*Vanguard Squire*, *Arcane Scholar*, *Lantern Acolyte*).
- **Downed State & Mutual Revive:**
  - If the **player drops to 0 HP** while a companion is alive, the companion sprints to the player and channels a `2.2s` revive.
  - Enemies can engage and down the **companion**, who stays prone until the player revives them with `E`.
  - If **both** hero and companion are downed simultaneously (or the hero dies solo), the run ends in Game Over.

### 3.4 Progression, Resources, Encumbrance & Economy
- **Persistent Vitals Across Floors:** Descending through floor portals preserves current HP, Spell Slots (Mana), Short Rest charges, and companion HP. Resources are restored via **Level-Up**, **Potions (`Q`)**, **Short Rest Braziers (`E`)**, or **Sanctuary Town (`T`)** treatments.
- **CR-Scaled Gold Drops:** Enemies drop gold scaled by SRD 5.2 `cr`, `xp`, Elite/Boss tier, and floor depth (bosses trigger a 4-pile gold shower; training dummies drop no gold).
- **SRD 5.2 Carrying Capacity & Encumbrance:**
  - Base thresholds: `STR × 5 lb` (Encumbered), `STR × 10 lb` (Heavily Encumbered), `STR × 15 lb` (Max Capacity).
  - Expandable via 3 Special Packs: *Explorer's Satchel* (`+35 lb`), *Handy Haversack* (`+70 lb`), *Bag of Holding* (`+160 lb`).
  - Encumbered players move slower and swing/attack slower; unwanted items can be dropped from the backpack (`I`) or sold in Sanctuary Town (`T`).
- **Combat Inventory Lock:** Opening the Character Sheet/Inventory (`I`) is blocked while actively in combat.
- **Sanctuary Town (`T`):** Buy, sell, and directly equip items with immediate HUD/backpack refresh and confirmation banners, plus Long Rest healing and companion management.
- **Persistence:** `localStorage` Save/Load with collision-free item UIDs (`item_${Date.now()}_${itemUid++}`).

### 3.5 Dungeon Flow (Floor 0 → Procedural Floors 1–3+)
- **Floor 0 — The Proving Grounds:** Handcrafted courtyard featuring Captain Veyra (overhead quest marker clears after speaking; 10-second auto-hide / `E`-toggleable callout), Training Dummies, a 3D hollow hinged Supply Chest (toggleable open/closed via `E` with separate `opened`/`looted` flags), a stack of physics crates (`R` to reset), and the Descent Portal. Completing all training objectives closes the checklist and displays a Level Complete banner.
- **Floors 1–3+ — The Sunken Ossuary:** Procedural gothic rooms and corridors populated with SRD 5.2 undead (*Skeleton, Skeleton Archer, Crypt Zombie, Ghoul, Crypt Wight*, Elite packs) culminating in **Lord Malakor, Wight Sovereign**.

---

## 4. Technical Architecture

The codebase is pure **TypeScript + Three.js + DOM/CSS** (no React/Vue), organized into four decoupled layers:

```mermaid
flowchart TD
    UI["src/ui/hud.ts & src/styles.css (Diablo Orbs, Action Bar, Sheet I, Town T, d20 Log L)"]
    Main["src/main.ts (Input Handling, Hold-to-Chain Polling, 60Hz Fixed-Timestep Loop)"]
    Renderer["src/render/ (IsometricRenderer, gltfCharacter, combatVfx, particles, textures)"]
    Audio["src/sim/audio.ts (Procedural WebAudio SFX)"]
    Engine["src/sim/engine.ts & src/sim/physics.ts (Headless Simulation, AI, Physics, Loot, Save/Load)"]
    Dungeon["src/dungeon/generator.ts (Floor 0 Proving Grounds + Procedural Crypt Generator)"]
    SRD["src/srd/ (types, dice, compendium, combatResolver)"]

    SRD --> Engine
    Dungeon --> Engine
    Main --> Engine
    Main --> Renderer
    Main --> UI
    Engine --> Renderer
    Engine --> UI
    Engine --> Audio
    UI --> Engine
```

### Module Inventory

| Path | Lines | Responsibility |
| :--- | :---: | :--- |
| `src/srd/types.ts` | ~239 | Core interfaces for Hero, Companion, Enemy, Item, Spell, Mastery, Conditions, Floor state |
| `src/srd/dice.ts` | ~89 | Dice expression roller (`1d20`, Advantage/Disadvantage, crits) |
| `src/srd/compendium.ts` | ~1343 | SRD 5.2 classes, species, weapons, armor, special packs, spells, monsters, feats, hirelings |
| `src/srd/combatResolver.ts` | ~208 | Attack roll resolution, AC, saving throws, Concentration, Weapon Masteries |
| `src/dungeon/generator.ts` | ~585 | Handcrafted Floor 0 Proving Grounds + procedural multi-room Floors 1–3+ |
| `src/sim/physics.ts` | ~579 | 3D ballistic jump physics, mass-based circle/box collisions, stackable crate physics |
| `src/sim/engine.ts` | ~3617 | Core `GameEngine`: movement, combat, AI, encumbrance, loot, mutual revive, town shop, save/load |
| `src/sim/audio.ts` | ~152 | WebAudio synthesized SFX (`playFootstep`, hits, crits, spells, loot, UI) |
| `src/render/IsometricRenderer.ts` | ~1287 | Three.js scene, narrow-FOV camera, torch lighting, wall cutaway, bloom, hollow chests, entity sync |
| `src/render/gltfCharacter.ts` | ~715 | `Soldier.glb` loader/cloner, dark-fantasy & undead dressing, bone sockets, `swingPivot` melee weapon anim |
| `src/render/combatVfx.ts` | ~507 | 3D slash arcs, thrusts, slams, arrows, magic bolts, AoE ground telegraphs |
| `src/render/riggedMesh.ts` | ~1148 | Procedural 3D weapon, shield, armor, and fallback mesh builders |
| `src/render/meshes.ts` | ~365 | Dungeon architecture, pillars, braziers, urns, portals, training dummies |
| `src/render/textures.ts` | ~297 | Procedural PBR canvas maps (flagstones, gothic stone, iron, wood, armor) |
| `src/render/particles.ts` | ~118 | Ambient embers, hit sparks, loot beams, healing/level-up bursts |
| `src/render/sprites.ts` | ~333 | Legacy/fallback billboard sprite utilities |
| `src/ui/hud.ts` | ~995 | HUD orbs, skill bar, Hero Creation, Character Sheet (`I`), Town Shop (`T`), Feat modal, d20 Log (`L`) |
| `src/main.ts` | ~265 | Bootstrap, keyboard/mouse listeners, hold-to-chain `Space`/`F` polling, `requestAnimationFrame` loop |

---

## 5. Critical Implementation Details & Gotchas

New developers working in the renderer or simulation should be aware of these hard-won architectural invariants:

1. **Mixamo `Soldier.glb` Coordinate & Bone Quirks (`src/render/gltfCharacter.ts`):**
   - `Soldier.glb` is authored in centimeters (`0.01` root scale) and faces `-Z`. Cloned rigs are rotated `cloned.rotation.y = Math.PI` to face `+Z` in world space.
   - Always set `child.frustumCulled = false` on all `SkinnedMesh` children after cloning; Three.js bounding-sphere culling otherwise hides animated meshes at isometric camera angles.
   - Bone-socketed right-hand weapons use `boneAttachScale: 112`. Because `Soldier.glb`'s baked `Idle`/`Run` rifle-hold animation twists `mixamorigRightHand` unpredictably, melee and spin strikes (`attackProgress > 0`) temporarily hide `rightWeaponMount` and display a matching 3D weapon on **`swingPivot`** (parented to `rollPivot` in clean `+Z` forward space) so slashes (`~160°`), thrusts, and overhead slams read clearly every frame.
2. **Smooth Enemy Motion (`src/sim/engine.ts` + `src/render/IsometricRenderer.ts`):**
   - Never apply knockback braking to normal chasing velocity in `updateEnemies`; only apply knockback damping when an enemy actually has knockback impulse.
   - `syncEnemies` applies exponential visual position damping so network/grid/collision micro-steps never look jittery.
3. **3D Hollow Hinged Chest (`src/render/IsometricRenderer.ts`):**
   - Built from 7 curved wooden stave boards + 2 semicircular end-cheeks + exterior-only brass straps (`THREE.FrontSide`) + a true 5-piece hollow wooden base (`baseGroup`) so opening the lid reveals an actual interior cavity with no see-through artifacts or brass bands protruding inside.
   - Chests are solid physics bodies that can be nudged (`stepPhysicsBody` with `{ desiredVx: 0, desiredVz: 0, groundFriction: 14 }`) and toggled open/closed with `E` via separate `opened` and `looted` flags.
4. **Town Shop & Item UIDs (`src/sim/engine.ts` + `src/ui/hud.ts`):**
   - Always call `this.updateHud()` inside `renderTownModal()` and `closeModal()` so gold and inventory changes reflect immediately.
   - Always generate item UIDs with `item_${Date.now()}_${this.itemUid++}` to prevent collisions across saved/reloaded sessions.
5. **Audio Method Names (`src/sim/audio.ts`):**
   - Footstep audio is `soundFX.playFootstep()` (not `playStep`).

---

## 6. Roadmap

### Completed (Playable on `main`)
- [x] Vite + TypeScript + Three.js workspace (`tsc --noEmit && vite build` clean).
- [x] Headless SRD 5.2 Rules Engine (d20 rolls, AC, Saves, Conditions, Concentration, all 8 Weapon Masteries, Feats, 3-slot Attunement, Carrying Capacity & Encumbrance).
- [x] Diablo III Isometric WebGL Renderer (narrow-FOV camera + zoom, PMREM reflections, wall cutaway, dynamic torches + Hero Light Orb, `UnrealBloomPass`, 3D hollow chests).
- [x] Realistic Mixamo `Soldier.glb` rigs for heroes, companions, NPCs, and humanoid undead enemies + visible 3D weapon swings (`swingPivot`) + 4-way rolls & parabolic jumps (hold-to-chain).
- [x] 4 Playable Classes, 5 Species, 3 AI Companions with full physics & mutual revive.
- [x] Floor 0 Proving Grounds + Procedural Floors 1–3+ + Lord Malakor Boss + CR-scaled gold drops + Sanctuary Town (`T`) Shop & `localStorage` Save/Load.

### Next Priorities (Polish & Content)
- [ ] **Combat & Animation Polish:** Refine 3D weapon grip/swing feel, enemy attack telegraphs & wind-up animations, and ranged/caster pose readability.
- [ ] **Dungeon Variety & Boss Depth:** Expand procedural room templates, environmental hazards (spike grates, breakable urn chains), and multi-phase boss mechanics on Floors 1–3+.
- [ ] **Automated Rules Tests:** Add unit tests (e.g., Vitest) for `src/srd/combatResolver.ts`, `src/srd/dice.ts`, encumbrance math, and `canEquipItem()` eligibility rules.
- [ ] **Engine Refactoring:** Split `src/sim/engine.ts` (~3.6k lines) into focused modules (e.g., `combat.ts`, `companion.ts`, `town.ts`, `persistence.ts`) as new features grow.
- [ ] **Post-Signoff Expansion:** Additional SRD 5.2 classes (*Barbarian, Paladin, Ranger, Warlock, Monk, Druid, Sorcerer, Bard*), new biomes, and Gamepad twin-stick support *(gated on character/combat polish signoff)*.
