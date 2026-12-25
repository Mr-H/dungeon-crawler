import { TileType, worldToTile } from '../dungeon/generator';
import { IsometricRenderer } from '../render/IsometricRenderer';
import { loadChromaKeyTexturePair } from '../render/sprites';
import { FloatingTextEvent, GameEngine, SRD_FEATS, TOWN_SHOP_IDS } from '../sim/engine';
import { CLASSES, HIRELINGS, ITEMS, SKILLS, SPECIES, SRD_ATTRIBUTION } from '../srd/compendium';
import { abilityMod, formatMod, proficiencyBonus } from '../srd/dice';
import { Ability, ClassId, HirelingId, SpeciesId } from '../srd/types';

export class GameHUD {
  private hudRoot: HTMLElement;
  private modalRoot: HTMLElement;
  private floatLayer: HTMLElement;
  private showLog = false;
  private activeModal: 'none' | 'create' | 'sheet' | 'srd' | 'town' | 'feat' = 'create';

  // Creation selections
  private selClass: ClassId = 'fighter';
  private selSpecies: SpeciesId = 'human';
  private selHireling: HirelingId = 'vanguard';
  private startInTraining = true;
  private heroName = 'Alden Vance';

  public onStartGame?: (cfg: {
    heroName: string;
    classId: ClassId;
    speciesId: SpeciesId;
    hirelingId: HirelingId;
    startInTraining: boolean;
  }) => void;

  constructor(private engine: GameEngine, private renderer: IsometricRenderer) {
    this.hudRoot = document.getElementById('hud-root')!;
    this.modalRoot = document.getElementById('modal-root')!;
    this.floatLayer = document.getElementById('floating-text-layer')!;

    this.engine.onFloatingText = (ev) => this.spawnFloatingText(ev);
    this.engine.onLevelUpChoice = () => this.renderFeatModal();
    this.renderCreationModal();
  }

  public toggleTownHub(): void {
    if (this.activeModal === 'create') return;
    if (this.activeModal === 'town') {
      this.closeModal();
    } else {
      this.activeModal = 'town';
      this.engine.paused = true;
      this.renderTownModal();
    }
  }

  public isModalOpen(): boolean {
    return this.activeModal !== 'none';
  }

  public toggleCharacterSheet(): void {
    if (this.activeModal === 'create') return;
    if (this.activeModal === 'sheet') {
      this.closeModal();
    } else {
      if (this.engine.isInCombat()) {
        this.spawnFloatingText({
          id: Date.now(),
          wx: this.engine.player.wx,
          wy: 2.35,
          wz: this.engine.player.wz,
          text: 'CANNOT OPEN GEAR IN COMBAT!',
          color: '#ff5c5c',
          isSmall: true,
        });
        this.engine.log('Cannot open Inventory / Character Sheet while in combat!', 'danger');
        return;
      }
      this.activeModal = 'sheet';
      this.engine.paused = true;
      this.renderCharacterSheetModal();
    }
  }

  public toggleLog(): void {
    this.showLog = !this.showLog;
  }

  public closeModal(): void {
    this.activeModal = 'none';
    this.modalRoot.innerHTML = '';
    this.engine.paused = false;
    this.updateHud();
  }

  public spawnFloatingText(ev: FloatingTextEvent): void {
    const pos = this.renderer.worldToScreen(ev.wx, ev.wy, ev.wz);
    const el = document.createElement('div');
    el.className = `float-text${ev.isCrit ? ' crit' : ''}${ev.isSmall ? ' small' : ''}`;
    el.style.left = `${pos.x}px`;
    el.style.top = `${pos.y}px`;
    el.style.color = ev.color;
    el.textContent = ev.text;
    this.floatLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 920);
  }

  public renderCreationModal(): void {
    this.activeModal = 'create';
    this.engine.paused = true;

    const classPortraits: Record<ClassId, string> = {
      fighter: '/sprites/fighter_front.jpg',
      wizard: '/sprites/wizard_front.jpg',
      rogue: '/sprites/rogue_front.jpg',
      cleric: '/sprites/cleric_front.jpg',
    };

    const classCards = (Object.keys(CLASSES) as ClassId[])
      .map((cid) => {
        const c = CLASSES[cid];
        const sel = cid === this.selClass ? ' selected' : '';
        return `
          <div class="choice-card${sel}" data-class="${cid}">
            <div style="display:flex;gap:10px;align-items:center;margin-bottom:4px;">
              <img class="class-portrait-thumb" data-portrait-url="${classPortraits[cid]}" alt="${c.name}" />
              <div>
                <div class="choice-name">${c.name}</div>
                <div class="choice-sub">${c.subclass} • d${c.hitDie}</div>
              </div>
            </div>
            <div class="choice-desc">${c.tagline}</div>
          </div>`;
      })
      .join('');

    const speciesCards = (Object.keys(SPECIES) as SpeciesId[])
      .map((sid) => {
        const s = SPECIES[sid];
        const sel = sid === this.selSpecies ? ' selected' : '';
        return `
          <div class="choice-card${sel}" data-species="${sid}">
            <div class="choice-name">${s.name}</div>
            <div class="choice-desc">${s.tagline}</div>
          </div>`;
      })
      .join('');

    const hirelingCards = (Object.keys(HIRELINGS) as HirelingId[])
      .map((hid) => {
        const h = HIRELINGS[hid];
        const sel = hid === this.selHireling ? ' selected' : '';
        return `
          <div class="choice-card${sel}" data-hireling="${hid}">
            <div class="choice-name">${h.name}</div>
            <div class="choice-sub">${h.role}</div>
            <div class="choice-desc">${h.tagline}</div>
          </div>`;
      })
      .join('');

    this.modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel">
          <div class="modal-title">SANCTUM OF THE DICE</div>
          <div class="modal-subtitle">Diablo III–Style Isometric Real-Time Action RPG • Powered by Open D&D SRD 5.2</div>

          <div style="display:flex;align-items:center;gap:12px;margin-bottom:8px;">
            <span class="section-label" style="margin:0;">Hero Name:</span>
            <input id="hero-name-input" class="name-input" value="${this.heroName}" maxlength="26" />
          </div>

          <div class="section-label">1. Choose SRD 5.2 Class</div>
          <div class="card-grid">${classCards}</div>

          <div class="section-label">2. Choose SRD 5.2 Species</div>
          <div class="card-grid">${speciesCards}</div>

          <div class="section-label">3. Recruit Companion Hireling</div>
          <div class="card-grid">${hirelingCards}</div>

          <div style="text-align:center;margin-top:18px;">
            <div>
              <label class="training-toggle">
                <input id="training-checkbox" type="checkbox" ${this.startInTraining ? 'checked' : ''} />
                <span>Start in <strong>Proving Grounds</strong> (Interactive Training Level)</span>
              </label>
            </div>
            <div style="display:flex;justify-content:center;gap:12px;flex-wrap:wrap;">
              <button id="start-game-btn" class="gothic-btn primary">${this.startInTraining ? 'ENTER PROVING GROUNDS' : 'ENTER THE SUNKEN OSSUARY'}</button>
              ${this.engine.hasSavedGame() ? '<button id="continue-save-btn" class="gothic-btn" style="padding:10px 20px;font-size:13px;">CONTINUE SAVED HERO</button>' : ''}
            </div>
          </div>

          <div class="attribution-box">
            <strong>Controls:</strong> WASD / Arrows Move • J or Left-Click Primary Attack • K or Right-Click Signature • 1–4 Skills/Spells • Space 360° Roll • F Jump • T Town • Q Potion • E Interact/Rest • I Gear<br/><br/>
            ${SRD_ATTRIBUTION}
          </div>
        </div>
      </div>`;

    const nameInput = document.getElementById('hero-name-input') as HTMLInputElement;
    nameInput?.addEventListener('input', () => {
      this.heroName = nameInput.value;
    });

    // Replace raw magenta JPG thumbnails with crisp chroma-keyed transparent PNG data URLs
    this.modalRoot.querySelectorAll<HTMLImageElement>('[data-portrait-url]').forEach((imgEl) => {
      const url = imgEl.getAttribute('data-portrait-url')!;
      loadChromaKeyTexturePair(url).then((pair) => {
        if (!pair) return;
        const canvas = pair.right.image as HTMLCanvasElement;
        imgEl.src = canvas.toDataURL('image/png');
      });
    });

    this.modalRoot.querySelectorAll('[data-class]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selClass = el.getAttribute('data-class') as ClassId;
        this.renderCreationModal();
      });
    });
    this.modalRoot.querySelectorAll('[data-species]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selSpecies = el.getAttribute('data-species') as SpeciesId;
        this.renderCreationModal();
      });
    });
    this.modalRoot.querySelectorAll('[data-hireling]').forEach((el) => {
      el.addEventListener('click', () => {
        this.selHireling = el.getAttribute('data-hireling') as HirelingId;
        this.renderCreationModal();
      });
    });

    const trainCheck = document.getElementById('training-checkbox') as HTMLInputElement;
    trainCheck?.addEventListener('change', () => {
      this.startInTraining = trainCheck.checked;
      const btn = document.getElementById('start-game-btn');
      if (btn) btn.textContent = this.startInTraining ? 'ENTER PROVING GROUNDS' : 'ENTER THE SUNKEN OSSUARY';
    });

    document.getElementById('start-game-btn')?.addEventListener('click', () => {
      const liveInput = document.getElementById('hero-name-input') as HTMLInputElement | null;
      if (liveInput && liveInput.value.trim()) {
        this.heroName = liveInput.value.trim();
      }
      this.closeModal();
      this.onStartGame?.({
        heroName: this.heroName,
        classId: this.selClass,
        speciesId: this.selSpecies,
        hirelingId: this.selHireling,
        startInTraining: this.startInTraining,
      });
    });

    document.getElementById('continue-save-btn')?.addEventListener('click', () => {
      const liveInput = document.getElementById('hero-name-input') as HTMLInputElement | null;
      const typedName = liveInput?.value.trim() ?? '';
      this.closeModal();
      this.engine.loadSavedGame();
      // If the user explicitly typed a new name on the title screen before clicking Continue, apply it!
      if (typedName && typedName !== 'Alden Vance' && this.engine.player) {
        this.engine.player.name = typedName;
        this.heroName = typedName;
        this.engine.saveGame();
      }
      this.updateHud();
    });
  }

  public renderTownModal(msg = '', isError = false): void {
    this.activeModal = 'town';
    this.engine.paused = true;
    const p = this.engine.player;
    this.updateHud();

    const enc = this.engine.getEncumbrance();
    const shopHtml = TOWN_SHOP_IDS.map((id) => {
      const def = ITEMS[id];
      const canAfford = p.gold >= def.valueGold;
      const wt = this.engine.getItemWeight(id);
      const equipBlock = def.slot !== 'consumable' ? this.engine.canEquipItem(id) : null;
      return `
        <div class="item-row" style="${equipBlock ? 'border-color:rgba(200,65,65,0.45);background:rgba(60,16,16,0.25);' : ''}">
          <div>
            <div class="rarity-${def.rarity}" style="font-weight:700">${def.name}${def.requiresAttunement ? ' ★' : ''} <span style="font-size:11px;color:#9e9689;">(${wt} lb)</span>${equipBlock ? ` <span style="font-size:11px;color:#ff7777;font-weight:600;">⛔ ${equipBlock}</span>` : ''}</div>
            <div style="font-size:12px;color:#9e9689">${def.description}</div>
          </div>
          <button class="gothic-btn" data-buy="${id}" ${canAfford ? '' : 'style="opacity:0.45"'}>Buy (${def.valueGold}g)</button>
        </div>`;
    }).join('');

    const sellHtml =
      p.inventory.length === 0
        ? '<div style="color:#777;font-size:13px;">No spare gear in backpack to sell.</div>'
        : p.inventory
            .map((inst) => {
              const def = ITEMS[inst.defId];
              const val = Math.max(5, Math.floor((def?.valueGold ?? 10) * 0.5));
              const wt = this.engine.getItemWeight(inst.defId);
              const block = this.engine.canEquipItem(inst.defId);
              return `
                <div class="item-row">
                  <div>
                    <div class="rarity-${def.rarity}" style="font-size:13px;font-weight:700">${def.name} <span style="font-size:11px;color:#9e9689;">(${wt} lb)</span></div>
                    ${block ? `<div style="font-size:10px;color:#ff7777;">⛔ ${block}</div>` : ''}
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button class="gothic-btn" data-town-equip="${inst.uid}" ${block ? `disabled title="${block}" style="opacity:0.35;cursor:not-allowed;"` : ''}>Equip</button>
                    <button class="gothic-btn" data-sell="${inst.uid}" style="border-color:#c49b45;color:#ffd766;">Sell (+${val}g)</button>
                  </div>
                </div>`;
            })
            .join('');

    const hirelingBtns = (Object.keys(HIRELINGS) as HirelingId[])
      .map((hid) => {
        const h = HIRELINGS[hid];
        const active = (this.engine.hireling?.defId ?? 'none') === hid;
        return `<button class="gothic-btn" data-hire="${hid}" style="${active ? 'border-color:#ffd740;color:#ffd740;' : ''}">${h.name} (${h.role})</button>`;
      })
      .join('');

    this.modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <div>
              <div style="font-family:'Cinzel',serif;font-size:22px;color:#f3dfb0;">SANCTUARY CAMP — TOWN PORTAL</div>
              <div style="font-size:13px;color:#ffd766;">Gold: ${p.gold}g • Potions: ${p.potions} • HP: ${p.hp}/${p.maxHp} • Carry: ${enc.weight}/${enc.normalCap} lb${enc.status !== 'light' ? ` (${enc.status.toUpperCase()})` : ''}</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button id="town-rest-btn" class="gothic-btn" style="border-color:#58e68d;color:#6ee79a;">Long Rest (Free)</button>
              <button id="close-town-btn" class="gothic-btn">Return to Dungeon (T / Esc)</button>
            </div>
          </div>

          ${msg ? `<div style="color:${isError ? '#ff7766' : '#6ee79a'};background:${isError ? 'rgba(90,20,20,0.45)' : 'rgba(20,70,40,0.45)'};border:1px solid ${isError ? '#b83227' : '#3d995c'};border-radius:4px;padding:6px 10px;margin-bottom:10px;font-size:13px;font-weight:700;">${msg}</div>` : ''}

          <div class="section-label">Companion Quartermaster</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">${hirelingBtns}</div>

          <div class="sheet-grid">
            <div>
              <div class="section-label" style="margin-top:0;">Your Backpack (${p.inventory.length} items • ${p.potions} Potions)</div>
              <div style="max-height:330px;overflow-y:auto;">${sellHtml}</div>
            </div>
            <div>
              <div class="section-label" style="margin-top:0;">Blacksmith & Alchemist Wares</div>
              <div style="max-height:330px;overflow-y:auto;">${shopHtml}</div>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('close-town-btn')?.addEventListener('click', () => this.closeModal());
    document.getElementById('town-rest-btn')?.addEventListener('click', () => {
      this.engine.sanctuaryLongRest();
      this.renderTownModal('✓ Full Long Rest completed! HP and all Spell Slots restored.');
    });
    this.modalRoot.querySelectorAll('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-buy')!;
        const def = ITEMS[id];
        const err = this.engine.buyShopItem(id);
        if (err) {
          this.renderTownModal(`⛔ ${err}`, true);
        } else {
          this.renderTownModal(
            def?.slot === 'consumable'
              ? `✓ Bought ${def.name} for ${def.valueGold}g! (Potions: ${this.engine.player.potions} • Gold: ${this.engine.player.gold}g)`
              : `✓ Bought ${def?.name ?? 'item'} for ${def?.valueGold ?? 0}g — added to Your Backpack! (Gold: ${this.engine.player.gold}g)`
          );
        }
      });
    });
    this.modalRoot.querySelectorAll('[data-sell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.engine.sellInventoryItem(btn.getAttribute('data-sell')!);
        if (res) {
          this.renderTownModal(`✓ Sold ${res.name} for +${res.refund}g! (Gold: ${this.engine.player.gold}g)`);
        } else {
          this.renderTownModal();
        }
      });
    });
    this.modalRoot.querySelectorAll('[data-town-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const err = this.engine.equipItem(btn.getAttribute('data-town-equip')!);
        this.renderTownModal(err ? `⛔ ${err}` : '✓ Equipped item!', Boolean(err));
      });
    });
    this.modalRoot.querySelectorAll('[data-hire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.engine.swapHireling(btn.getAttribute('data-hire') as HirelingId);
        this.renderTownModal();
      });
    });
  }

  public renderFeatModal(): void {
    this.activeModal = 'feat';
    this.engine.paused = true;
    const p = this.engine.player;
    const cards = SRD_FEATS.map((f) => {
      const owned = p.feats.includes(f.id) && f.id !== 'asi_primary';
      return `
        <div class="choice-card" data-feat="${f.id}" style="${owned ? 'opacity:0.45;pointer-events:none;' : ''}">
          <div class="choice-name">${f.name}${owned ? ' (Owned)' : ''}</div>
          <div class="choice-desc">${f.description}</div>
        </div>`;
    }).join('');

    this.modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:680px;">
          <div class="modal-title" style="font-size:24px;">LEVEL ${p.level} — CHOOSE AN SRD 5.2 FEAT</div>
          <div class="modal-subtitle">Select a permanent build upgrade (${p.pendingFeatChoices} remaining)</div>
          <div class="card-grid">${cards}</div>
        </div>
      </div>`;

    this.modalRoot.querySelectorAll('[data-feat]').forEach((el) => {
      el.addEventListener('click', () => {
        this.engine.applyFeat(el.getAttribute('data-feat')!);
        if (this.engine.player.pendingFeatChoices > 0) {
          this.renderFeatModal();
        } else {
          this.closeModal();
          this.updateHud();
        }
      });
    });
  }

  public renderCharacterSheetModal(): void {
    const p = this.engine.player;
    const stats = this.engine.getEffectiveStats();
    const cls = CLASSES[p.classId];
    const sp = SPECIES[p.speciesId];
    const weapon = ITEMS[p.equipment.weapon.defId];
    const armor = ITEMS[p.equipment.armor.defId];
    const offhand = p.equipment.offhand ? ITEMS[p.equipment.offhand.defId] : null;
    const attunedCount = this.engine.getAttunedCount();
    const enc = this.engine.getEncumbrance();
    const encColor = enc.status === 'heavy' ? '#ff5555' : enc.status === 'encumbered' ? '#ffb84d' : '#6ee79a';
    const encLabel =
      enc.status === 'heavy'
        ? 'HEAVILY ENCUMBERED (-50% Speed, -65% Attack Speed, No Roll)'
        : enc.status === 'encumbered'
          ? 'ENCUMBERED (-25% Speed, -30% Attack Speed)'
          : 'Light Load';
    const encPct = Math.min(100, (enc.weight / Math.max(1, enc.maxCap)) * 100);

    const abHtml = (['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as Ability[])
      .map((ab) => {
        const val = stats[ab];
        return `<div class="ability-box"><div class="ab-key">${ab}</div><div class="ab-val">${val}</div><div class="ab-mod">${formatMod(abilityMod(val))}</div></div>`;
      })
      .join('');

    const trinketHtml = p.equipment.trinkets
      .map((t, idx) => {
        if (!t) return `<div class="item-row"><span style="color:#666">Trinket Slot ${idx + 1} (Empty)</span></div>`;
        const def = ITEMS[t.defId];
        const wt = this.engine.getItemWeight(t.defId);
        return `
          <div class="item-row">
            <div>
              <div class="rarity-${def.rarity}" style="font-weight:700">${def.name}${def.requiresAttunement ? ' ★' : ''} <span style="font-size:11px;color:#9e9689;">(${wt} lb)</span></div>
              <div style="font-size:12px;color:#9e9689">${def.description}</div>
            </div>
            <button class="gothic-btn" data-unequip-trinket="${idx}">Unequip</button>
          </div>`;
      })
      .join('');

    const invHtml =
      p.inventory.length === 0
        ? '<div style="color:#777;font-size:13px;">Backpack is empty. Slay monsters and open chests for SRD 5.2 magic items!</div>'
        : p.inventory
            .map((inst) => {
              const def = ITEMS[inst.defId];
              const wt = this.engine.getItemWeight(inst.defId);
              const blockReason = this.engine.canEquipItem(inst.defId);
              const badges: string[] = [`${wt} lb`];
              if (def.carryCapacityBonus) badges.push(`+${def.carryCapacityBonus} lb Cap`);
              if (def.attackBonus) badges.push(`+${def.attackBonus} Atk`);
              if (def.damageDice) badges.push(`${def.damageDice[0]}d${def.damageDice[1]}`);
              if (def.mastery) badges.push(def.mastery);
              if (def.baseAC) badges.push(`AC ${def.baseAC}`);
              if (def.acBonus) badges.push(`+${def.acBonus} AC`);
              return `
                <div class="item-row" style="${blockReason ? 'border-color:rgba(200,65,65,0.5);background:rgba(65,16,16,0.3);' : ''}">
                  <div>
                    <div class="rarity-${def.rarity}" style="font-weight:700">${def.name} ${def.requiresAttunement ? '★' : ''} <span style="font-size:11px;color:#8cc8ff;">${badges.join(' • ')}</span></div>
                    ${blockReason ? `<div style="font-size:11px;color:#ff7777;font-weight:700;margin:2px 0;">⛔ Cannot Equip: ${blockReason}</div>` : ''}
                    <div style="font-size:12px;color:#9e9689">${def.description}</div>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <button class="gothic-btn" data-equip="${inst.uid}" ${blockReason ? `disabled title="${blockReason}" style="opacity:0.38;cursor:not-allowed;border-color:#6e3535;color:#cc8888;"` : ''}>${blockReason ? 'Locked' : 'Equip'}</button>
                    <button class="gothic-btn" data-drop="${inst.uid}" style="border-color:#7a3838;color:#e08a8a;">Drop</button>
                  </div>
                </div>`;
            })
            .join('');

    this.modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <input id="sheet-rename-input" class="name-input" style="max-width:220px;padding:4px 8px;font-size:17px;" value="${p.name}" maxlength="26" />
                <span style="font-family:'Cinzel',serif;font-size:18px;color:#f3dfb0;">— Level ${p.level} ${sp.name} ${cls.name}</span>
              </div>
              <div style="font-size:13px;color:#9e9689;margin-top:4px;">${cls.subclass} • Proficiency Bonus +${proficiencyBonus(p.level)} • Spell Save DC ${this.engine.getSpellSaveDC()} • Attunement ${attunedCount}/3 ★</div>
            </div>
            <button id="close-sheet-btn" class="gothic-btn">Close (I / Esc)</button>
          </div>

          <div class="sheet-grid">
            <div>
              <div class="section-label" style="margin-top:0;">Ability Scores</div>
              <div class="ability-grid">${abHtml}</div>
              <div class="stat-pills" style="flex-wrap:wrap;margin-bottom:10px;">
                <span class="stat-pill">AC ${this.engine.getPlayerAC()}</span>
                <span class="stat-pill">HP ${p.hp}/${p.maxHp}</span>
                <span class="stat-pill">Gold ${p.gold}g</span>
                <span class="stat-pill">Kills ${p.kills}</span>
              </div>
              <div style="background:rgba(15,18,26,0.75);border:1px solid rgba(180,150,95,0.28);border-radius:6px;padding:8px 10px;margin-bottom:12px;">
                <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
                  <span style="color:${encColor};font-weight:700;">⚖ ${enc.weight} / ${enc.normalCap} lb${enc.packBonus > 0 ? ` (+${enc.packBonus} Pack)` : ''}</span>
                  <span style="color:${encColor};font-size:11px;">${encLabel}</span>
                </div>
                <div style="height:6px;background:rgba(255,255,255,0.08);border-radius:3px;overflow:hidden;">
                  <div style="height:100%;width:${encPct}%;background:${encColor};transition:width 0.2s;"></div>
                </div>
                <div style="font-size:10px;color:#8a8478;margin-top:4px;">Encumbered &gt; ${enc.normalCap} lb • Heavy &gt; ${enc.heavyCap} lb • Max ${enc.maxCap} lb (Buy Packs in Town [T])</div>
              </div>

              <div class="section-label">Equipped Gear</div>
              <div class="item-row">
                <div>
                  <div class="rarity-${weapon.rarity}" style="font-weight:700">Weapon: ${weapon.name} <span style="font-size:11px;color:#9e9689;">(${this.engine.getItemWeight(weapon.id)} lb)</span></div>
                  <div style="font-size:12px;color:#9e9689">Mastery: ${weapon.mastery ?? 'None'} • ${weapon.description}</div>
                </div>
              </div>
              <div class="item-row">
                <div>
                  <div class="rarity-${armor.rarity}" style="font-weight:700">Armor: ${armor.name} <span style="font-size:11px;color:#9e9689;">(${this.engine.getItemWeight(armor.id)} lb)</span></div>
                  <div style="font-size:12px;color:#9e9689">${armor.description}</div>
                </div>
              </div>
              ${
                offhand
                  ? `<div class="item-row"><div><div class="rarity-${offhand.rarity}" style="font-weight:700">Offhand: ${offhand.name} <span style="font-size:11px;color:#9e9689;">(${this.engine.getItemWeight(offhand.id)} lb)</span></div><div style="font-size:12px;color:#9e9689">${offhand.description}</div></div></div>`
                  : ''
              }
              ${trinketHtml}
            </div>

            <div>
              <div class="section-label" style="margin-top:0;">Backpack (${p.inventory.length} items)</div>
              <div style="max-height:420px;overflow-y:auto;">${invHtml}</div>
            </div>
          </div>
        </div>
      </div>`;

    const renameInput = document.getElementById('sheet-rename-input') as HTMLInputElement | null;
    renameInput?.addEventListener('input', () => {
      const val = renameInput.value.trim();
      if (val) {
        this.engine.player.name = val;
        this.heroName = val;
        this.engine.saveGame();
      }
    });
    document.getElementById('close-sheet-btn')?.addEventListener('click', () => {
      this.closeModal();
      this.updateHud();
    });
    this.modalRoot.querySelectorAll('[data-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-equip')!;
        this.engine.equipItem(uid);
        this.renderCharacterSheetModal();
      });
    });
    this.modalRoot.querySelectorAll('[data-drop]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.getAttribute('data-drop')!;
        this.engine.dropInventoryItem(uid);
        this.renderCharacterSheetModal();
      });
    });
    this.modalRoot.querySelectorAll('[data-unequip-trinket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-unequip-trinket'));
        this.engine.unequipTrinket(idx);
        this.renderCharacterSheetModal();
      });
    });
  }

  public renderSrdModal(): void {
    this.activeModal = 'srd';
    this.engine.paused = true;
    this.modalRoot.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:620px;">
          <div class="modal-title" style="font-size:20px;">SRD 5.2 Open License Attribution</div>
          <p style="margin:16px 0;line-height:1.6;color:#d8cfc0;">${SRD_ATTRIBUTION}</p>
          <div style="text-align:center;">
            <button id="close-srd-btn" class="gothic-btn">Close</button>
          </div>
        </div>
      </div>`;
    document.getElementById('close-srd-btn')?.addEventListener('click', () => this.closeModal());
  }

  public updateHud(): void {
    if (!this.engine.player) return;
    const p = this.engine.player;
    const cls = CLASSES[p.classId];
    const sp = SPECIES[p.speciesId];
    const weapon = ITEMS[p.equipment.weapon.defId];

    // Check death / victory overlays
    if (p.dead && this.activeModal === 'none') {
      this.modalRoot.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel" style="max-width:460px;text-align:center;">
            <div class="modal-title" style="color:#e63946;">YOU HAVE FALLEN</div>
            <div class="modal-subtitle">Level ${p.level} ${sp.name} ${cls.name} • ${p.kills} Slain • Floor ${this.engine.floor.floorNumber}</div>
            <button id="respawn-btn" class="gothic-btn primary">RISE AT SANCTUARY</button>
          </div>
        </div>`;
      document.getElementById('respawn-btn')?.addEventListener('click', () => {
        this.modalRoot.innerHTML = '';
        p.dead = false;
        p.hp = p.maxHp;
        p.spellSlots = [...p.maxSpellSlots] as [number, number, number];
        p.wx = this.engine.floor.startWorld.x;
        p.wz = this.engine.floor.startWorld.z;
      });
      return;
    }

    const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    const totalMaxSlots = p.maxSpellSlots[0] + p.maxSpellSlots[1] + p.maxSpellSlots[2];
    const totalCurSlots = p.spellSlots[0] + p.spellSlots[1] + p.spellSlots[2];
    const manaPct = totalMaxSlots > 0 ? (totalCurSlots / totalMaxSlots) * 100 : p.dashCooldown > 0 ? 35 : 100;
    const xpPct = Math.min(100, (p.xp / p.nextXp) * 100);

    const keyLabels = ['J/LMB', 'K/RMB', '1', '2', '3', '4'];
    const skillSlotsHtml = p.skillBar
      .map((sid, idx) => {
        const sk = SKILLS[sid];
        if (!sk) return '';
        const cd = p.cooldowns[sid] ?? 0;
        const charges = sk.shortRestCharges !== undefined ? p.shortRestCharges[sid] ?? 0 : null;
        const badge =
          sk.slotLevel > 0
            ? `L${sk.slotLevel}`
            : charges !== null
              ? `${charges}x`
              : '';
        return `
          <div class="skill-slot hud-interactive" title="${sk.name}: ${sk.description}" data-slot="${idx}">
            <span class="skill-key">${keyLabels[idx]}</span>
            <span>${sk.icon}</span>
            ${badge ? `<span class="skill-badge">${badge}</span>` : ''}
            ${cd > 0.05 ? `<div class="skill-cd-overlay">${cd.toFixed(1)}</div>` : ''}
          </div>`;
      })
      .join('');

    // Nearby interact hint
    let interactHint = '';
    if (
      this.engine.hireling &&
      this.engine.hireling.downedTimer > 0 &&
      Math.hypot(this.engine.hireling.wx - p.wx, this.engine.hireling.wz - p.wz) <= 3.6
    ) {
      interactHint = `Press [E] to Revive ${this.engine.hireling.name}!`;
    }
    if (!interactHint) {
      for (const d of this.engine.lootDrops) {
        if (d.kind === 'item' && Math.hypot(d.wx - p.wx, d.wz - p.wz) <= 2.8) {
          interactHint = `Press [E] to Loot: ${d.label}`;
          break;
        }
      }
    }
    if (!interactHint) {
      for (const prop of this.engine.floor.props) {
        if (Math.hypot(prop.wx - p.wx, prop.wz - p.wz) <= 3.8) {
          if (prop.kind === 'brazier' && !prop.used) interactHint = 'Press [E] for Short Rest (Restore HP & Features)';
          else if (prop.kind === 'chest')
            interactHint = prop.opened
              ? 'Press [E] to Close Chest'
              : prop.looted
                ? 'Press [E] to Open Chest (Empty)'
                : 'Press [E] to Open Treasure Chest';
          else if (prop.kind === 'stairs')
            interactHint = this.engine.portalUnlocked
              ? 'Step Into Portal or Press [E] to Descend to Next Floor'
              : this.engine.floor.floorNumber === 0
                ? 'Portal Sealed — Defeat the 2 Gate Skeletons First'
                : 'Portal Sealed — Slay Floor Guardian First';
          break;
        }
      }
    }

    if (!interactHint && this.engine.floor.floorNumber === 0) {
      const ix = this.engine.floor.startWorld.x + 2.8;
      const iz = this.engine.floor.startWorld.z - 2.2;
      if (Math.hypot(p.wx - ix, p.wz - iz) <= 4.2) {
        interactHint =
          this.engine.instructorCalloutTimer > 0
            ? 'Press [E] to Dismiss Captain Veyra'
            : 'Press [E] to Speak with Captain Veyra';
      }
    }

    const logHtml = this.showLog
      ? `<div class="combat-log hud-interactive">${this.engine.combatLog
          .slice(-14)
          .map((e) => `<div class="log-entry log-${e.category}">[${e.timestamp}] ${e.text}</div>`)
          .join('')}</div>`
      : '';

    const hirelingHtml = this.engine.hireling
      ? `<div class="hireling-plate" style="${this.engine.hireling.downedTimer > 0 ? 'border-color:#ff5555;' : ''}">
          <div style="display:flex;justify-content:space-between;color:${this.engine.hireling.downedTimer > 0 ? '#ff7766' : '#a9d4f5'};">
            <strong>${this.engine.hireling.name}</strong>
            <span>${this.engine.hireling.downedTimer > 0 ? 'DOWNED — [E] Revive' : `${this.engine.hireling.hp}/${this.engine.hireling.maxHp}`}</span>
          </div>
          <div class="mini-hp-bar"><div class="mini-hp-fill" style="width:${(this.engine.hireling.hp / this.engine.hireling.maxHp) * 100}%"></div></div>
        </div>`
      : '';

    const activeBoss = this.engine.getActiveBossOrElite();
    const bossHtml = activeBoss
      ? `<div class="boss-hud">
          <div class="boss-name">${activeBoss.name}</div>
          <div class="boss-sub">CR ${activeBoss.def.cr} • AC ${activeBoss.ac}${activeBoss.eliteAffix ? ` • ${activeBoss.eliteAffix}` : ''} • ${activeBoss.hp}/${activeBoss.maxHp} HP</div>
          <div class="boss-bar-bg"><div class="boss-bar-fill${activeBoss.def.isBoss ? ' sovereign' : ''}" style="width:${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%"></div></div>
        </div>`
      : '';

    // Proving Grounds Instructor Veyra contextual callout (auto-hides after 10s; press E to reopen)
    let instructorHtml = '';
    if (this.engine.floor.floorNumber === 0 && this.engine.instructorCalloutTimer > 0) {
      const ix = this.engine.floor.startWorld.x + 2.8;
      const iz = this.engine.floor.startWorld.z - 2.2;
      if (Math.hypot(p.wx - ix, p.wz - iz) < 5.5) {
        const tr = this.engine.training;
        const line = !tr.openedChest
          ? 'Captain Veyra: "Head north into the yard, then loot the West Armory chest (E) and press I to equip your weapon!"'
          : !tr.hitDummy
            ? 'Captain Veyra: "Test your Weapon Mastery on the Training Dummies in the center—try Left-Click, Right-Click, F to Jump, and Space to Roll!"'
            : 'Captain Veyra: "Well fought! Rest at the East Brazier (E) or clear the North Gate skeletons to enter The Sunken Ossuary!"';
        instructorHtml = `<div class="instructor-callout">${line}</div>`;
      }
    }

    const downedBannerHtml = p.downed && this.engine.hireling
      ? `<div class="instructor-callout" style="border-color:#ff8844;color:#ffd2a6;">
          <strong>YOU ARE DOWNED!</strong> ${this.engine.hireling.name} is rushing to revive you${
            p.reviveProgress > 0 ? ` — Reviving ${Math.min(100, Math.round((p.reviveProgress / 2.2) * 100))}%` : '...'
          }
        </div>`
      : '';

    const bannerHtml =
      this.engine.floorBannerTimer > 0 && !activeBoss
        ? `<div class="floor-banner">${this.engine.floorBannerText}</div>`
        : '';

    const t = this.engine.training;
    const trainingHtml = t.active
      ? t.completed
        ? `
            <div class="training-tracker hud-interactive" style="border-color:#ffd740;box-shadow:0 0 18px rgba(255,215,64,0.28);">
              <div class="training-header" style="border-bottom:none;margin-bottom:4px;padding-bottom:0;">
                <span style="color:#ffd740;">✦ LEVEL COMPLETE!</span>
                <button id="btn-skip-training" class="gothic-btn" style="padding:3px 8px;font-size:10px;border-color:#ffd740;color:#ffd740;">Floor 1 →</button>
              </div>
              <div style="font-size:12.5px;color:#d6cbb8;">All Proving Grounds missions mastered. Step into the North Portal to descend!</div>
            </div>`
        : (() => {
            const steps = [
              { done: t.moved, label: 'Move & Explore (WASD / Left-Click)' },
              { done: t.dashed, label: 'Tactical Dash (Space)' },
              { done: t.openedChest, label: 'Open West Armory Chest (E)' },
              { done: t.equippedItem, label: 'Equip Gear in Sheet (I)' },
              { done: t.hitDummy, label: 'Strike a Training Dummy (LMB)' },
              { done: t.usedSkill, label: 'Cast Skill or Spell (RMB / 1–4)' },
              { done: t.rested, label: 'Short Rest at East Brazier (E)' },
              { done: t.clearedGate, label: 'Slay North Skeletons & Enter Portal (E)' },
            ];
            const doneCount = steps.filter((s) => s.done).length;
            return `
              <div class="training-tracker hud-interactive">
                <div class="training-header">
                  <span>PROVING GROUNDS (${doneCount}/${steps.length})</span>
                  <button id="btn-skip-training" class="gothic-btn" style="padding:2px 6px;font-size:10px;">Skip → F1</button>
                </div>
                ${steps
                  .map(
                    (s) =>
                      `<div class="training-step${s.done ? ' done' : ''}"><span class="step-mark">${s.done ? '✓' : '◆'}</span><span>${s.label}</span></div>`
                  )
                  .join('')}
              </div>`;
          })()
      : '';

    const enc = this.engine.getEncumbrance();
    const encPillStyle =
      enc.status === 'heavy'
        ? 'color:#ff5555;border-color:#b81d24;'
        : enc.status === 'encumbered'
          ? 'color:#ffb84d;border-color:#b87a1d;'
          : '';
    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="hero-plate">
          <div class="hero-title">
            <span>${p.name}</span>
            <span style="color:#ffd740">Lv ${p.level}</span>
          </div>
          <div class="hero-sub">${sp.name} ${cls.name} (${cls.subclass}) • ${weapon.name} [${weapon.mastery ?? 'Basic'}]</div>
          <div class="stat-pills">
            <span class="stat-pill">AC ${this.engine.getPlayerAC()}</span>
            <span class="stat-pill">DC ${this.engine.getSpellSaveDC()}</span>
            <span class="stat-pill" style="color:#ffd766">${p.gold}g</span>
            <span class="stat-pill" style="${encPillStyle}" title="Carry Weight (${enc.weight} / ${enc.normalCap} lb)">⚖ ${enc.weight}/${enc.normalCap} lb</span>
            <span class="stat-pill">Kills ${p.kills}</span>
            ${enc.status !== 'light' ? `<span class="stat-pill" style="${encPillStyle}">${enc.status === 'heavy' ? 'HEAVY!' : 'ENCUMBERED'}</span>` : ''}
            ${this.engine.isInCombat() ? '<span class="stat-pill" style="color:#ff6b6b;border-color:#b81d24;">⚔ COMBAT</span>' : ''}
          </div>
          ${p.concentration ? `<div style="margin-top:5px;font-size:11px;color:#ffe07d;">✦ Concentrating: ${SKILLS[p.concentration.skillId]?.name} (${p.concentration.remaining.toFixed(1)}s)</div>` : ''}
        </div>
        ${hirelingHtml}
        ${trainingHtml}
      </div>

      ${bossHtml}
      ${bannerHtml}
      ${downedBannerHtml}
      ${instructorHtml}
      ${interactHint ? `<div class="interact-prompt">${interactHint}</div>` : ''}

      <div class="hud-top-right">
        <div class="minimap-frame">
          <div class="minimap-header">${this.engine.floor.floorNumber === 0 ? 'PROVING GROUNDS • TRAINING' : `FLOOR ${this.engine.floor.floorNumber} • ${this.engine.portalUnlocked ? 'PORTAL OPEN' : 'GUARDIAN ACTIVE'}`}</div>
          <canvas id="minimap-canvas" width="156" height="156"></canvas>
        </div>
        <div class="hud-quick-btns hud-interactive">
          <button id="btn-town" class="gothic-btn" style="border-color:#6bc5ff;">Town (T)</button>
          <button id="btn-sheet" class="gothic-btn" ${this.engine.isInCombat() ? 'style="opacity:0.45;" title="Locked during combat"' : ''}>Gear (I)</button>
          <button id="btn-log" class="gothic-btn">Log (L)</button>
          <button id="btn-srd" class="gothic-btn">SRD 5.2</button>
          <button id="btn-new" class="gothic-btn">New</button>
        </div>
        ${p.pendingFeatChoices > 0 ? `<button id="btn-feat" class="gothic-btn hud-interactive" style="border-color:#ffd740;color:#ffd740;">★ Choose Level-Up Feat!</button>` : ''}
      </div>

      ${logHtml}

      <div class="action-dock">
        <div class="orb-wrap orb-hp">
          <div class="orb-fill" style="height:${hpPct}%"></div>
          <div class="orb-label">
            <span>${p.hp} / ${p.maxHp}</span>
            <span class="orb-sub">HIT POINTS</span>
          </div>
        </div>

        <div class="skill-bar-frame">
          <div class="skill-slots-row">
            <div class="skill-slot hud-interactive" id="btn-potion" title="Potion of Healing (Q): 2d4+2 HP">
              <span class="skill-key">Q</span>
              <span>🧪</span>
              <span class="skill-badge">${p.potions}</span>
            </div>
            ${skillSlotsHtml}
            <div class="skill-slot hud-interactive" id="btn-jump" title="Jump (F)">
              <span class="skill-key">F</span>
              <span>⬆️</span>
            </div>
            <div class="skill-slot hud-interactive" title="360° Combat Roll / Dodge (Space)">
              <span class="skill-key">SPC</span>
              <span>🤸</span>
              ${p.dashCooldown > 0.05 ? `<div class="skill-cd-overlay">${p.dashCooldown.toFixed(1)}</div>` : ''}
            </div>
          </div>
          <div class="xp-bar"><div class="xp-fill" style="width:${xpPct}%"></div></div>
        </div>

        <div class="orb-wrap orb-mana">
          <div class="orb-fill" style="height:${manaPct}%"></div>
          <div class="orb-label">
            <span>${totalMaxSlots > 0 ? `${p.spellSlots[0]}/${p.spellSlots[1]}/${p.spellSlots[2]}` : cls.name.toUpperCase()}</span>
            <span class="orb-sub">${totalMaxSlots > 0 ? 'SLOTS L1/2/3' : 'MARTIAL'}</span>
          </div>
        </div>
      </div>
    `;

    // Wire quick buttons
    document.getElementById('btn-town')?.addEventListener('click', () => this.toggleTownHub());
    document.getElementById('btn-feat')?.addEventListener('click', () => this.renderFeatModal());
    document.getElementById('btn-sheet')?.addEventListener('click', () => this.toggleCharacterSheet());
    document.getElementById('btn-skip-training')?.addEventListener('click', () => this.engine.skipTraining());
    document.getElementById('btn-log')?.addEventListener('click', () => {
      this.toggleLog();
      this.updateHud();
    });
    document.getElementById('btn-srd')?.addEventListener('click', () => this.renderSrdModal());
    document.getElementById('btn-new')?.addEventListener('click', () => this.renderCreationModal());
    document.getElementById('btn-potion')?.addEventListener('click', () => this.engine.drinkPotion());
    document.getElementById('btn-jump')?.addEventListener('click', () => this.engine.triggerJump());

    this.drawMinimap();
  }

  private drawMinimap(): void {
    const canvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const floor = this.engine.floor;
    ctx.fillStyle = '#07080d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const scale = canvas.width / floor.width;

    for (let y = 0; y < floor.height; y++) {
      for (let x = 0; x < floor.width; x++) {
        if (!floor.explored[y * floor.width + x]) continue;
        const t = floor.tiles[y * floor.width + x] as TileType;
        if (t === TileType.Floor) {
          ctx.fillStyle = '#2c3347';
          ctx.fillRect(x * scale, y * scale, scale + 0.5, scale + 0.5);
        } else if (t === TileType.Wall || t === TileType.Pillar) {
          ctx.fillStyle = '#5c6680';
          ctx.fillRect(x * scale, y * scale, scale + 0.5, scale + 0.5);
        }
      }
    }

    // Draw portal
    const st = worldToTile(floor.stairsWorld.x, floor.stairsWorld.z);
    if (floor.explored[st.ty * floor.width + st.tx]) {
      ctx.fillStyle = this.engine.portalUnlocked ? '#00ffd5' : '#9b59b6';
      ctx.fillRect(st.tx * scale - 2, st.ty * scale - 2, 5, 5);
    }

    // Draw chests & braziers on minimap
    for (const prop of floor.props) {
      if (prop.kind !== 'chest' && prop.kind !== 'brazier') continue;
      const ptProp = worldToTile(prop.wx, prop.wz);
      if (!floor.explored[ptProp.ty * floor.width + ptProp.tx]) continue;
      if (prop.kind === 'chest' && !prop.looted) {
        ctx.fillStyle = '#ffd740';
        ctx.fillRect(ptProp.tx * scale - 2, ptProp.ty * scale - 2, 4, 4);
      } else if (prop.kind === 'brazier' && !prop.used) {
        ctx.fillStyle = '#ff8833';
        ctx.fillRect(ptProp.tx * scale - 2, ptProp.ty * scale - 2, 4, 4);
      }
    }

    // Draw living explored enemies
    for (const e of this.engine.enemies) {
      if (e.dead) continue;
      const et = worldToTile(e.wx, e.wz);
      if (!floor.explored[et.ty * floor.width + et.tx]) continue;
      ctx.fillStyle = e.def.isStationary ? '#c4a46c' : e.def.isBoss ? '#00ffd5' : e.isElite ? '#ffaa22' : '#e03e3e';
      const sz = e.def.isBoss ? 5 : e.isElite ? 4 : 2.5;
      ctx.fillRect(et.tx * scale - sz / 2, et.ty * scale - sz / 2, sz, sz);
    }

    // Draw Hero dot
    const pt = worldToTile(this.engine.player.wx, this.engine.player.wz);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(pt.tx * scale, pt.ty * scale, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
