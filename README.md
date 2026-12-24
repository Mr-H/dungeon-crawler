# Sanctum of the Dice (`dungeon-crawler`)

A **Diablo III–inspired isometric real-time Action RPG** built in **TypeScript + Three.js (WebGL)**, powered by the open **D&D System Reference Document 5.2 (CC-BY-4.0)**.

## Features
- **Diablo III Isometric WebGL Renderer:** Narrow-FOV isometric perspective camera with smooth mouse-wheel & `+/-` zoom, foreground wall cutaway, high-contrast flickering torch pools, orbiting hero light orb, selective `UnrealBloomPass`, and rising embers.
- **High-Density 3D Articulated Skeletal Rigs:** Sculpted `LatheGeometry` characters with locked dominant weapon hands, live dynamic armor & weapon swapping, 360° walking gait, parabolic Jump (`F`), 360° Combat Roll (`Space`), and realistic 3D blade slash / arrow / magic VFX.
- **Real-Time SRD 5.2 Rules Engine:** Genuine `d20` attack rolls, AC, Saving Throws, Advantage/Disadvantage, Concentration checks, all 8 SRD 5.2 Weapon Masteries (`Cleave`, `Graze`, `Nick`, `Push`, `Sap`, `Slow`, `Topple`, `Vex`), 4 playable classes (*Fighter, Wizard, Rogue, Cleric*), 5 species, 3 AI hirelings, SRD Feats, and 3-slot Attunement.
- **3D Rigid-Body Physics:** Ballistic jump trajectories, mass-based character collisions & heavy recoil, enemy knockback, and interactive crate stacks in the Proving Grounds (`R` to reset).
- **Proving Grounds & Multi-Floor Crypt:** Interactive Floor 0 training courtyard with Captain Veyra, Training Dummies, and Supply Chest leading into procedural floors culminating in **Lord Malakor, Wight Sovereign**, plus **Sanctuary Camp (`T`)** shop & `localStorage` Save/Load.

## Running Locally
```bash
npm install
npm run dev
```
Open `http://localhost:5173/`.

## Controls
- **Move:** `WASD`, `Arrow Keys`, or `Left-Click`
- **Primary Attack / Signature:** `J` / `LMB` and `K` / `RMB`
- **Skills & Spells:** `1`–`4`
- **Jump / 360° Combat Roll:** `F` / `Space`
- **Switch Visible Enemy Focus:** `Tab`, `N`, or `Left-Click` enemy
- **Interact / Loot / Short Rest / Portal:** `E`
- **Healing Potion:** `Q` | **Gear (out of combat):** `I` | **Sanctuary Town:** `T` | **Toggle d20 Log:** `L` | **Zoom:** Mouse Wheel or `+`/`-`

## Open License Attribution (SRD 5.2 — CC-BY-4.0)
> This work includes material from the System Reference Document 5.2 (“SRD 5.2”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
