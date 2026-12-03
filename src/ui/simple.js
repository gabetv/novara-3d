// NOVARA 3D — simple mode (default on): one-tap play for new players.
// - Touching a planet opens an action sheet with big buttons (own planet: economy / defence / ship;
//   other planet: "attack with the whole fleet" + a plain-language chance estimate). No fleet selection needed.
// - An always-visible "next action" advisor proposes the best move; one tap does it.
// - Less on screen: no fleet bar, no planet list, no speed ×4; command powers unlock after the first capture.
// The full planet panel stays one tap away ("Details"); the complete HUD returns when simple mode is off (menu).
import { t, addStrings } from '../core/i18n.js';
import { bus } from '../core/util.js';
import { orderBuild, orderShip, slotActions, availableShips, shipyardLevel, canAfford } from '../sim/economy.js';
import { ECON } from '../config.js';
import { TECH_IDS, TECH_MAX, techCost, orderResearch } from '../sim/tech.js';
import { issueOrder } from '../sim/units.js';
import { BUILDINGS, SHIPS } from '../data.js';
import { fogOn, chartedAt } from '../sim/fog.js';
import { poiOn, poiName, canReach } from '../sim/expeditions.js';
import { TRAITS, traitName, traitDesc } from '../sim/traits.js';
import { rightHeld, keepRightScroll } from './hud.js';

const KEY = 'novara.simple';
const AUTO_KEY = 'novara.auto';
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch (_) { return true; } };
const writeAuto = (on) => { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch (_) { /* ignore */ } };
const CFG_KEY = 'novara.autoCfg';
const CFG_DEF = { eco: true, def: true, ships: true, research: true, type: 'auto', fleet: false };
const readCfg = () => { try { return { ...CFG_DEF, ...(JSON.parse(localStorage.getItem(CFG_KEY) || '{}') || {}) }; } catch (_) { return { ...CFG_DEF }; } };
const writeCfg = (c) => { try { localStorage.setItem(CFG_KEY, JSON.stringify(c)); } catch (_) { /* ignore */ } };
export const readSimple = () => { try { return localStorage.getItem(KEY) !== '0'; } catch (_) { return true; } };
export const writeSimple = (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (_) { /* ignore */ } };

addStrings({
  fr: {
    'simple.menu': 'Mode simple (recommandé)',
    'simple.eco': 'Économie',
    'simple.def': 'Défense',
    'simple.ship': 'Flotte',
    'simple.build': 'Construire',
    'simple.upgrade': 'Améliorer',
    'simple.produce': 'Produire',
    'simple.x5': '×5',
    'simple.maxed': 'Tout est au maximum ici',
    'simple.noRes': 'Pas assez de ressources',
    'simple.queueFull': 'File pleine, patientez',
    'simple.needYard': 'Il faut un chantier orbital',
    'simple.details': 'Détails',
    'simple.inProgress': 'En cours',
    'simple.idle': 'Rien en cours',
    'simple.attack': 'Attaquer avec toute la flotte ({n})',
    'simple.noFleet': 'Vous n’avez pas de vaisseaux : produisez-en sur votre planète.',
    'simple.yourFleet': 'Votre flotte : {n} vaisseaux',
    'simple.defense': 'Défenses : {d}',
    'simple.defNone': 'aucune',
    'simple.chance': 'Chances : {c}',
    'simple.ch.good': 'bonnes',
    'simple.ch.even': 'serrées',
    'simple.ch.low': 'faibles — produisez plus de vaisseaux',
    'simple.underway': 'Votre flotte est en route.',
    'simple.sent': 'Flotte en route vers {name}',
    'simple.defending': 'Flotte en route pour défendre {name}',
    'simple.adv': 'Prochaine action',
    'simple.adv.threat': '{name} est attaquée !',
    'simple.adv.defend': 'Défendre',
    'simple.adv.turret': 'Tourelle',
    'simple.adv.attack': 'Votre flotte peut prendre {name} (chances {c})',
    'simple.adv.attackBtn': 'Attaquer',
    'simple.adv.going': 'Votre flotte attaque {name}…',
    'simple.adv.see': 'Voir',
    'simple.adv.eco': 'Développez l’économie : {b} sur {name}',
    'simple.adv.ship': 'Renforcez la flotte : {s} sur {name}',
    'simple.adv.yard': 'Construisez un chantier orbital sur {name}',
    'simple.adv.wait': 'Les ressources arrivent… touchez une planète pour agir',
    'simple.adv.go': 'Faire',
    'simple.unlock': 'Nouveau : pouvoirs de commandement (en bas)',
    'simple.gives': '+{v} {r}/s',
    'simple.r.metal': 'métal', 'simple.r.crystal': 'cristal', 'simple.r.deut': 'deutérium',
    'simple.auto': 'Auto',
    'simple.autoTitle': 'Gestion automatique : vos planètes construisent et produisent seules',
    'simple.autoOn': 'Gestion automatique activée : vos planètes construisent et produisent seules',
    'simple.autoOff': 'Gestion automatique coupée : à vous de construire',
    'simple.adv.prep': 'Flotte en préparation ({n}). Cible : {name}, chances {c}',
    'simple.chs.good': 'bonnes', 'simple.chs.even': 'serrées', 'simple.chs.low': 'faibles',
    'simple.adv.target': 'Voir',
    'simple.adv.explore': 'Exploration : {what} repérée près de {name}',
    'simple.adv.scout': 'Envoyer',
    'simple.adv.scouting': 'Un éclaireur part chercher : {what}',
    'simple.adv.nest': 'Le nid de la Nuée fabrique des machines : détruisez-le avec la flotte ({n} vaisseaux)', 'simple.adv.nestBtn': 'Attaquer le nid', 'auto.fleetNest': 'Flotte automatique : assaut sur le nid de la Nuée',
    'simple.adv.site': '{what} sur {name} : une expédition au sol peut rapporter gros', 'simple.adv.siteBtn': 'Descendre',
    'simple.adv.fog': 'Un signal inconnu près de {name} : explore-le, la carte s’agrandira', 'simple.adv.fogBtn': 'Explorer', 'auto.scout': 'Éclaireur automatique vers un signal inconnu',
    'simple.relic.cache': 'une cache de ressources', 'simple.relic.derelict': 'une épave à réparer', 'simple.relic.beacon': 'une balise de commandement',
    'auto.title': 'Gestion automatique',
    'auto.master': 'Activée',
    'auto.eco': 'Économie',
    'auto.ecoD': 'mines de la ressource qui manque le plus',
    'auto.def': 'Défense',
    'auto.defD': 'tourelles et dôme, en priorité sur les planètes attaquées',
    'auto.ships': 'Production de vaisseaux',
    'auto.shipsD': 'chantiers toujours occupés, chantier amélioré avec le temps',
    'auto.type': 'Vaisseaux à produire',
    'auto.type.auto': 'Le meilleur',
    'auto.research': 'Recherche',
    'auto.researchD': 'lance les technologies quand les ressources le permettent',
    'auto.fleet': 'Flotte automatique',
    'auto.fleetD': 'attaque seule quand les chances sont bonnes, défend vos planètes',
    'auto.close': 'Fermer',
    'auto.fleetGo': 'Flotte automatique : attaque de {name}',
    'auto.fleetDef': 'Flotte automatique : défense de {name}',
  },
  en: {
    'simple.menu': 'Simple mode (recommended)',
    'simple.eco': 'Economy',
    'simple.def': 'Defence',
    'simple.ship': 'Fleet',
    'simple.build': 'Build',
    'simple.upgrade': 'Upgrade',
    'simple.produce': 'Produce',
    'simple.x5': '×5',
    'simple.maxed': 'Everything is maxed here',
    'simple.noRes': 'Not enough resources',
    'simple.queueFull': 'Queue full, wait a bit',
    'simple.needYard': 'Needs an orbital shipyard',
    'simple.details': 'Details',
    'simple.inProgress': 'In progress',
    'simple.idle': 'Nothing in progress',
    'simple.attack': 'Attack with the whole fleet ({n})',
    'simple.noFleet': 'You have no ships: produce some on your planet.',
    'simple.yourFleet': 'Your fleet: {n} ships',
    'simple.defense': 'Defences: {d}',
    'simple.defNone': 'none',
    'simple.chance': 'Chances: {c}',
    'simple.ch.good': 'good',
    'simple.ch.even': 'close',
    'simple.ch.low': 'low — produce more ships',
    'simple.underway': 'Your fleet is on its way.',
    'simple.sent': 'Fleet heading for {name}',
    'simple.defending': 'Fleet heading out to defend {name}',
    'simple.adv': 'Next move',
    'simple.adv.threat': '{name} is under attack!',
    'simple.adv.defend': 'Defend',
    'simple.adv.turret': 'Turret',
    'simple.adv.attack': 'Your fleet can take {name} (chances {c})',
    'simple.adv.attackBtn': 'Attack',
    'simple.adv.going': 'Your fleet is attacking {name}…',
    'simple.adv.see': 'Show',
    'simple.adv.eco': 'Grow the economy: {b} on {name}',
    'simple.adv.ship': 'Strengthen the fleet: {s} on {name}',
    'simple.adv.yard': 'Build an orbital shipyard on {name}',
    'simple.adv.wait': 'Resources are coming… tap a planet to act',
    'simple.adv.go': 'Do it',
    'simple.unlock': 'New: command powers (bottom)',
    'simple.gives': '+{v} {r}/s',
    'simple.r.metal': 'metal', 'simple.r.crystal': 'crystal', 'simple.r.deut': 'deuterium',
    'simple.auto': 'Auto',
    'simple.autoTitle': 'Automatic management: your planets build and produce by themselves',
    'simple.autoOn': 'Automatic management on: your planets build and produce by themselves',
    'simple.autoOff': 'Automatic management off: building is up to you',
    'simple.adv.prep': 'Fleet getting ready ({n}). Target: {name}, chances {c}',
    'simple.chs.good': 'good', 'simple.chs.even': 'close', 'simple.chs.low': 'low',
    'simple.adv.target': 'Show',
    'simple.adv.explore': 'Exploration: {what} spotted near {name}',
    'simple.adv.scout': 'Send',
    'simple.adv.scouting': 'A scout heads out for {what}',
    'simple.adv.nest': 'The Swarm nest is building machines: destroy it with the fleet ({n} ships)', 'simple.adv.nestBtn': 'Attack the nest', 'auto.fleetNest': 'Automatic fleet: assault on the Swarm nest',
    'simple.adv.site': '{what} on {name}: an expedition on the ground can pay off', 'simple.adv.siteBtn': 'Go down',
    'simple.adv.fog': 'An unknown signal near {name}: explore it, the map will grow', 'simple.adv.fogBtn': 'Explore', 'auto.scout': 'Automatic scout sent to an unknown signal',
    'simple.relic.cache': 'a resource cache', 'simple.relic.derelict': 'a derelict to repair', 'simple.relic.beacon': 'a command beacon',
    'auto.title': 'Automatic management',
    'auto.master': 'On',
    'auto.eco': 'Economy',
    'auto.ecoD': 'mines for the scarcest resource',
    'auto.def': 'Defence',
    'auto.defD': 'turrets and dome, attacked planets first',
    'auto.ships': 'Ship production',
    'auto.shipsD': 'shipyards kept busy, shipyard upgraded over time',
    'auto.type': 'Ships to build',
    'auto.type.auto': 'The best',
    'auto.research': 'Research',
    'auto.researchD': 'starts technologies when resources allow',
    'auto.fleet': 'Automatic fleet',
    'auto.fleetD': 'attacks on its own when the odds are good, defends your planets',
    'auto.close': 'Close',
    'auto.fleetGo': 'Automatic fleet: attacking {name}',
    'auto.fleetDef': 'Automatic fleet: defending {name}',
  },
});

export function createSimple(hud, H) {
  const { icon, esc, costHtml, fmt, ownerName } = H;
  const S = { on: readSimple(), auto: readAuto(), cfg: readCfg(), advT: 0, autoT: 0, fleetT: 0, adv: null, advSig: '', unlocked: false, holdT: 0 };
  document.body.classList.toggle('simple', S.on);

  /* ---------- the Auto sub-menu (top bar "Auto" opens it) ---------- */
  const menu = document.createElement('div');
  menu.className = 'auto-menu hud-panel hud-game';
  menu.hidden = true;
  hud.root.appendChild(menu);
  const sw = (key, title, desc) => `<button class="am-row" data-sact="cfg" data-arg="${key}" role="switch">
      <span class="am-txt"><b>${esc(title)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}</span><i class="am-sw"></i></button>`;
  function paintMenu() {
    const c = S.cfg;
    const types = ['auto', ...Object.keys(SHIPS)];
    menu.innerHTML = `<header class="ph-head"><span>${esc(t('auto.title'))}</span><button class="x" data-sact="auto-close" title="${esc(t('auto.close'))}">${icon('close')}</button></header>
      <div class="am-body">
        ${sw('master', t('auto.master'), '')}
        <div class="am-group${S.auto ? '' : ' off'}">
          ${sw('eco', t('auto.eco'), t('auto.ecoD'))}
          ${sw('def', t('auto.def'), t('auto.defD'))}
          ${sw('ships', t('auto.ships'), t('auto.shipsD'))}
          <div class="am-sub${c.ships ? '' : ' off'}"><span class="am-lbl">${esc(t('auto.type'))}</span>
            <div class="am-seg">${types.map((id) => `<button data-sact="cfg-type" data-arg="${id}" class="${c.type === id ? 'on' : ''}">${esc(id === 'auto' ? t('auto.type.auto') : SHIPS[id].name)}</button>`).join('')}</div>
          </div>
          ${sw('research', t('auto.research'), t('auto.researchD'))}
          ${sw('fleet', t('auto.fleet'), t('auto.fleetD'))}
        </div>
      </div>`;
    const on = { master: S.auto, eco: c.eco, def: c.def, ships: c.ships, research: c.research, fleet: c.fleet };
    for (const r of menu.querySelectorAll('.am-row')) {
      const v = !!on[r.dataset.arg];
      r.classList.toggle('on', v);
      r.setAttribute('aria-checked', v ? 'true' : 'false');
    }
  }
  function openMenu(open) {
    menu.hidden = !open;
    if (open) paintMenu();
  }
  document.addEventListener('pointerdown', (e) => {
    if (menu.hidden) return;
    const tg = e.target;
    if (tg instanceof Element && (menu.contains(tg) || tg.closest('[data-sact="auto"]'))) return;
    openMenu(false);
  });
  const paintAuto = () => {
    for (const b of hud.root.querySelectorAll('[data-sact="auto"]')) { b.classList.toggle('on', S.auto); b.setAttribute('aria-pressed', S.auto ? 'true' : 'false'); }
  };

  // management pass: floating labels over the buildings of the selected own planet
  const lblBox = document.createElement('div');
  lblBox.className = 'bld-labels hud-game';
  hud.root.appendChild(lblBox);
  const lblPool = [];
  const _v3 = { x: 0, y: 0, z: 0 };
  function updateLabels() {
    const p = hud.selPlanet();
    const views = window.NV3 && window.NV3.views;
    const cam = window.NV3 && window.NV3.ctx && window.NV3.ctx.camera;
    let n = 0;
    if (S.on && p && p.owner === 0 && views && views.planets && views.planets.buildingAnchors && cam && !(hud.tuto && hud.tuto.active)) {
      const st = hud.camState();
      if (!st || st.dist < p.radius * 9) {
        const W2 = window.innerWidth, H2 = window.innerHeight;
        const rr = hud.k.right && hud.k.right.firstElementChild ? hud.k.right.firstElementChild.getBoundingClientRect() : null;
        for (const a of views.planets.buildingAnchors(p.id)) {
          const tc = { x: cam.position.x - a.pos.x, y: cam.position.y - a.pos.y, z: cam.position.z - a.pos.z };
          if (tc.x * a.n.x + tc.y * a.n.y + tc.z * a.n.z <= 0) continue;   // far side of the planet
          const v = a.pos.clone().project(cam);
          if (v.z > 1) continue;
          const lx = (v.x * 0.5 + 0.5) * W2, ly = (-v.y * 0.5 + 0.5) * H2;
          if (ly < 56 || ly > H2 - 20 || (rr && lx > rr.left - 10 && ly > rr.top && ly < rr.bottom)) continue;   // never under the top bar or the sheet
          let el = lblPool[n];
          if (!el) { el = document.createElement('div'); el.className = 'bld-lbl'; lblBox.appendChild(el); lblPool.push(el); }
          const B = BUILDINGS[a.b] || {};
          const html = icon(B.icon === 'defense' ? 'turret' : B.icon === 'ship' ? 'ship' : B.icon || 'metal') + '<b>' + a.lvl + '</b>';
          if (el.__h !== html) { el.innerHTML = html; el.__h = html; el.title = B.name || a.b; }
          el.style.transform = 'translate(' + ((v.x * 0.5 + 0.5) * W2).toFixed(0) + 'px,' + ((-v.y * 0.5 + 0.5) * H2).toFixed(0) + 'px)';
          el.hidden = false;
          n++;
        }
      }
    }
    for (let i = n; i < lblPool.length; i++) lblPool[i].hidden = true;
    void _v3;
  }

  const adv = document.createElement('div');
  adv.className = 'advisor hud-game';
  adv.hidden = true;
  adv.innerHTML = `<div class="adv-card hud-panel"><span class="adv-lbl"></span><span class="adv-txt"></span><button class="btn-primary adv-go" data-sact="adv"></button></div>`;
  hud.root.appendChild(adv);
  const $lbl = adv.querySelector('.adv-lbl'), $txt = adv.querySelector('.adv-txt'), $go = adv.querySelector('.adv-go');

  const W = () => hud.world;
  const myShips = () => W().ships.filter((s) => s.owner === 0 && !s.dead);
  const owned = () => W().planets.filter((p) => p.owner === 0);
  const res = () => W().factions[0].res;

  /* ---------- choices (what the big buttons do) ---------- */
  function freeSlot(p) {
    for (let i = 0; i < p.slots.length; i++) if (slotActions(W(), p, i).length > 1) return i;
    return -1;
  }
  function lvlOf(p, b) { let n = 0; for (const s of p.slots) if (s.b === b) n += s.lvl || 1; return n; }
  /** cheapest upgrade among slots holding one of `kinds` */
  function bestUpgrade(p, kinds) {
    let best = null;
    p.slots.forEach((s, i) => {
      if (!s.b || !kinds.includes(s.b)) return;
      const a = slotActions(W(), p, i)[0];
      if (!a || !a.cost) return;
      const sum = a.cost.metal + a.cost.crystal + a.cost.deut;
      if (!best || sum < best.sum) best = { slot: i, b: s.b, lvl: a.lvl, cost: a.cost, ok: a.ok, reason: a.reason, sum };
    });
    return best;
  }
  function buildIn(p, slot, b) {
    const a = slotActions(W(), p, slot).find((x) => x.b === b);
    return a ? { slot, b, lvl: a.lvl, cost: a.cost, ok: a.ok, reason: a.reason } : null;
  }
  function ecoChoice(p) {
    const fs = freeSlot(p);
    // the empire's scarcest resource (target income ratio metal 5 : crystal 2 : deuterium 1; deuterium gates
    // cruisers and destroyers), with stock taken into account
    const inc = W().factions[0].income || {}, R = res();
    const score = (r, wgt) => ((inc[r] || 0) + (R[r] || 0) / 300) / wgt;
    const sm = score('metal', 5), sc = score('crystal', 2), sd = score('deut', 1);
    const want = sd < sm && sd < sc ? 'deutRig' : sc < sm ? 'crystalMine' : 'metalMine';
    if (fs >= 0) return buildIn(p, fs, want);
    return bestUpgrade(p, [want]) || bestUpgrade(p, ['metalMine', 'crystalMine', 'deutRig']);
  }
  function defChoice(p) {
    const fs = freeSlot(p);
    if (fs >= 0) return buildIn(p, fs, 'turret');
    return bestUpgrade(p, ['turret', 'shieldDome']);
  }
  function yardChoice(p) {
    if (shipyardLevel(p) > 0) return null;
    const fs = freeSlot(p);
    return fs >= 0 ? buildIn(p, fs, 'shipyard') : null;
  }
  function shipChoice(p) {
    if (shipyardLevel(p) <= 0) return null;
    const av = availableShips(p) || [];
    if (!av.length) return null;
    const f = W().factions[0];
    const full = p.queue.length >= ECON.maxQueue;
    let pick = null;
    const pref = S.cfg.type && S.cfg.type !== 'auto' ? S.cfg.type : null;
    if (pref && av.includes(pref)) { if (canAfford(f, SHIPS[pref].cost)) pick = pref; }
    else {
      // "the best": a balanced fleet — a support frigate per ~7 ships, a bomber per ~5, else the strongest warship
      const own = myShips(), n = own.length;
      const cnt = (ty) => own.filter((x) => x.type === ty).length;
      const ok = (ty) => av.includes(ty) && canAfford(f, SHIPS[ty].cost);
      if (ok('frigate') && cnt('frigate') * 7 < n) pick = 'frigate';
      else if (ok('bomber') && cnt('bomber') * 5 < n) pick = 'bomber';
      else for (const id of av) if (id !== 'frigate' && id !== 'bomber' && canAfford(f, SHIPS[id].cost)) pick = id;
    }
    const id = pick || (pref && av.includes(pref) ? pref : av[0]);
    return { ship: id, cost: { metal: 0, crystal: 0, deut: 0, ...SHIPS[id].cost }, ok: !!pick && !full, reason: full ? t('simple.queueFull') : pick ? null : t('simple.noRes') };
  }

  /* ---------- battle estimate (plain words for the player) ---------- */
  function chance(p, list) {
    const ships = list || myShips();
    if (!ships.length) return null;
    let fHP = 0, fDPS = 0;
    for (const s of ships) {
      const d = SHIPS[s.type];
      fHP += Math.max(0, s.hull) + Math.max(0, s.shield);
      fDPS += (d.weapon.damage / d.weapon.cooldown) * ((d.vs && d.vs.planet) || 1);
    }
    const D = p.defense || {};
    let pHP = (D.turretHp || 0) + (D.dome || 0), pDPS = D.dps || 0;
    const R2 = 200 * 200;
    for (const s of W().ships) {
      if (s.dead || s.owner === 0 || s.owner < 0) continue;
      if ((s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2 > R2) continue;
      const d = SHIPS[s.type];
      pHP += s.hull + s.shield;
      pDPS += d.weapon.damage / d.weapon.cooldown;
    }
    if (pHP <= 0) return 'good';
    const tKill = pHP / Math.max(1e-3, fDPS), tDie = fHP / Math.max(1e-3, pDPS);
    const r = tDie / tKill;
    return r > 1.6 ? 'good' : r > 0.9 ? 'even' : 'low';
  }
  const chanceTxt = (c) => t(`simple.ch.${c}`);

  /* ---------- actions ---------- */
  function doBuild(p, c) {
    if (!c) return false;
    const r = orderBuild(W(), p.id, c.slot, c.b);
    if (r && r.ok) { hud.toast(t('hud.toast.build', { name: BUILDINGS[c.b].name }), 'good'); hud.sig.right = null; return true; }
    hud.toast((r && r.error) || t('hud.err.build'), 'bad');
    return false;
  }
  function doShip(p, c, n = 1) {
    if (!c) return false;
    const r = orderShip(W(), p.id, c.ship, n);
    if (r && r.ok) { hud.sig.right = null; return true; }
    hud.toast((r && r.error) || t('hud.err.prod'), 'bad');
    return false;
  }
  function doAttack(p) {
    const ids = myShips().map((s) => s.id);
    if (!ids.length) return false;
    issueOrder(W(), ids, { type: 'attackPlanet', planetId: p.id });
    hud.toast(t('simple.sent', { name: p.name }), 'good');
    watchFleet(p);
    if (navigator.vibrate) { try { navigator.vibrate(15); } catch (_) { /* ignore */ } }
    return true;
  }
  /** exploration: the fastest idle ship (fighters first) flies to the relic; the camera follows it */
  function sendScout(rel, what) {
    const idle = myShips().filter((s2) => !s2.order || s2.order.type === 'idle' || s2.order.type === 'defend');
    const pool = idle.length ? idle : myShips();
    pool.sort((a, b) => (SHIPS[b.type].speed || 0) - (SHIPS[a.type].speed || 0));
    const sc = pool[0];
    if (!sc) return;
    issueOrder(W(), [sc.id], { type: 'move', point: { x: rel.pos.x, y: 0, z: rel.pos.z } });
    hud.toast(t('simple.adv.scouting', { what }), 'good');
    if (hud.controls && hud.controls.followShip) hud.controls.followShip(sc.id, 110, Math.atan2(sc.pos.z, sc.pos.x) + Math.PI - 1.1);
  }

  /** action cam: ride along with the lead ship of the attack, low and close */
  function watchFleet(p) {
    const c = hud.controls;
    if (!c || !c.followShip) { focus(p); return; }
    let lead = null, bd = Infinity;
    for (const s of myShips()) {
      const d = (s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2;
      if (d < bd) { bd = d; lead = s; }
    }
    if (lead) c.followShip(lead.id, 120, sunSide(p)); else focus(p);
  }
  const powOf = (s) => { const d = SHIPS[s.type]; return d ? (Math.max(0, s.hull) + Math.max(0, s.shield)) * (d.weapon.damage / d.weapon.cooldown) / 1000 : 0; };
  /** auto-fleet pass: the ships a threatened planet needs (closest first, until 1.6x the enemy power nearby, min 2) */
  function defenders(p, exclude) {
    const w = W(), R2 = (p.radius + 170) ** 2;
    let ePow = 0;
    for (const s of w.ships) if (!s.dead && (s.owner > 0 || s.owner === -2) && (s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2 < R2) ePow += powOf(s);
    if (ePow <= 0) return [];
    const mine = myShips().filter((s) => !(exclude && exclude.has(s.id)))
      .sort((a, b) => ((a.pos.x - p.pos.x) ** 2 + (a.pos.z - p.pos.z) ** 2) - ((b.pos.x - p.pos.x) ** 2 + (b.pos.z - p.pos.z) ** 2));
    const out = [];
    let pw = 0;
    for (const s of mine) { if (pw >= ePow * 1.6 && out.length >= 2) break; out.push(s.id); pw += powOf(s); }
    return out;
  }
  function doDefend(p) {
    let ids = defenders(p);
    if (!ids.length) ids = myShips().map((s) => s.id);
    if (!ids.length) return false;
    issueOrder(W(), ids, { type: 'defend', planetId: p.id });
    hud.toast(t('simple.defending', { name: p.name }), 'good');
    return true;
  }
  /** camera yaw that puts the sun behind the camera, a little off-axis (lit 3/4 view, never into the glare) */
  const sunSide = (p) => Math.atan2(p.pos.z, p.pos.x) + Math.PI - 1.1;   // ~65° off the sun: a lit side and a real terminator
  function focus(p, k = 5.5) { if (hud.controls && p) hud.controls.focus({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, p.radius * k, false, sunSide(p)); }
  function closeSheet() { const w = W(); w.selection.planetId = null; bus.emit('selection', w.selection); }

  /** phase 3: unexplored sites on a world (shown once the world is known) */
  function sitesHtml(w, p) {
    if (fogOn(w) && !p.known) return '';
    const n = poiOn(w, p.id).filter((q) => q.state === 'open').length;
    return n ? `<div class="ss-sites">${icon('warn')} ${esc(t('ex.sites', { n }))}</div>` : '';
  }

  /* ---------- the planet sheet ---------- */
  function bigBtn(act, arg, ico, title, sub, c, extra = '') {
    const ok = c && c.ok;
    const why = !c ? '' : c.ok ? '' : `<span class="sb-why">${esc(c.reason || '')}</span>`;
    return `<div class="sb-row"><button class="sbig${ok ? '' : ' off'}" data-sact="${act}" data-arg="${arg}"${ok ? '' : ' disabled'}>
      <span class="sb-ico">${icon(ico)}</span>
      <span class="sb-main"><b>${esc(title)}</b><small>${sub}</small>${why}</span>
    </button>${extra}</div>`;
  }
  function incomeOf(b, lvl) {
    const inc = BUILDINGS[b] && BUILDINGS[b].income;
    if (!inc) return '';
    const r = Object.keys(inc)[0];
    return t('simple.gives', { v: (inc[r] * (lvl || 1)).toFixed(1).replace('.0', ''), r: t(`simple.r.${r}`) });
  }
  function sheetHtml(p) {
    const w = W(), own = p.owner === 0;
    const oName = ownerName(w, p.owner);
    const col = p.owner >= 0 ? w.factions[p.owner].color : '#8a94a8';
    const head = `<header class="ph-head ss-head"><span class="ss-name">${esc(p.name)}</span><button class="x" data-act="close-planet" title="${esc(t('hud.close'))}">${icon('close')}</button></header>
      <div class="ss-owner"><i class="dot" style="background:${col}"></i>${esc(oName)}</div>${sitesHtml(w, p)}${p.trait && TRAITS[p.trait] ? `<div class="pp-trait" style="--tc:${TRAITS[p.trait].color}"><b>★ ${esc(traitName(p.trait))}</b><small>${esc(traitDesc(p.trait))}</small></div>` : ''}`;
    let body = '';
    if (own) {
      const eco = ecoChoice(p), def = defChoice(p), yard = yardChoice(p), sh = shipChoice(p);
      const R = res();
      const ecoT = eco ? `${t(eco.lvl > 1 ? 'simple.upgrade' : 'simple.build')} : ${BUILDINGS[eco.b].name}${eco.lvl > 1 ? ` ${eco.lvl}` : ''}` : t('simple.maxed');
      body += bigBtn('eco', '', 'metal', t('simple.eco'), `${esc(ecoT)}${eco ? ` · ${esc(incomeOf(eco.b, 1))}<br>${costHtml(eco.cost, R)}` : ''}`, eco);
      if (yard) body += bigBtn('yard', '', 'ship', t('simple.ship'), `${esc(t('simple.build'))} : ${esc(BUILDINGS.shipyard.name)}<br>${costHtml(yard.cost, R)}`, yard);
      else if (sh) body += bigBtn('ship', '1', 'ship', t('simple.ship'), `${esc(t('simple.produce'))} : ${esc(SHIPS[sh.ship].name)}<br>${costHtml(sh.cost, R)}`, sh,
        `<button class="sb-x5" data-sact="ship" data-arg="5"${sh.ok ? '' : ' disabled'}>${esc(t('simple.x5'))}</button>`);
      const defT = def ? `${t(def.lvl > 1 ? 'simple.upgrade' : 'simple.build')} : ${BUILDINGS[def.b].name}${def.lvl > 1 ? ` ${def.lvl}` : ''}` : t('simple.maxed');
      body += bigBtn('def', '', 'turret', t('simple.def'), `${esc(defT)}${def ? `<br>${costHtml(def.cost, R)}` : ''}`, def);
      const q = p.queue[0];
      const qName = q ? (q.kind === 'build' ? `${(BUILDINGS[q.b] || {}).name} ${q.toLvl}` : (SHIPS[q.ship] || {}).name) : '';
      body += `<div class="ss-q">${q ? `${esc(t('simple.inProgress'))} : <b>${esc(qName)}</b> · ${fmt.time(Math.max(0, q.t))}${p.queue.length > 1 ? ` (+${p.queue.length - 1})` : ''}` : esc(t('simple.idle'))}</div>`;
    } else {
      const n = myShips().length;
      const D = p.defense || {};
      const parts = [];
      if (D.turretHp > 0) parts.push(`${icon('turret')} ${Math.round(D.turretHp)}`);
      if (D.dome > 0) parts.push(`${icon('dome')} ${Math.round(D.dome)}`);
      const c = chance(p);
      const going = n && myShips().filter((s) => s.order && s.order.type === 'attackPlanet' && s.order.planetId === p.id).length >= Math.ceil(n / 2);
      body += `<div class="ss-info">${t('simple.defense', { d: parts.length ? parts.join(' &nbsp; ') : esc(t('simple.defNone')) })}<br>${esc(t('simple.yourFleet', { n }))}${c ? ` · <b class="ch-${c}">${esc(t('simple.chance', { c: chanceTxt(c) }))}</b>` : ''}</div>`;
      if (!n) body += `<div class="ss-info warn">${esc(t('simple.noFleet'))}</div>`;
      else if (going) body += `<div class="ss-info good">${esc(t('simple.underway'))}</div>`;
      else body += `<div class="sb-row"><button class="sbig attack ch-${c}" data-sact="attack">${icon('ship')}<b>${esc(t('simple.attack', { n }))}</b></button></div>`;
      body += `<button class="ss-det" data-act="surface">${esc(t('hud.visit'))}</button>`;   // phase 2: visit any discovered world
    }
    const det = own ? `<div class="ss-foot"><button class="ss-det" data-act="surface">${esc(t('hud.surf'))}</button>${shipyardLevel(p) > 0 ? `<button class="ss-det" data-act="dock">${esc(t('dk.btn'))}</button>` : ''}<button class="ss-det" data-sact="details">${esc(t('simple.details'))}</button></div>` : '';
    return `<section class="hud-panel simple-sheet">${head}<div class="ss-body">${body}</div>${det}</section>`;
  }

  function renderSheet(p) {
    const w = W(), R = res();
    const sig = `s|${p.id}|${p.owner}|${p.queue.length}|${p.queue[0] ? Math.ceil(p.queue[0].t) : ''}|${Math.floor(R.metal / 10)}|${Math.floor(R.crystal / 10)}|${Math.floor(R.deut / 10)}|${myShips().length}|${p.slots.map((s) => s.b + s.lvl).join()}|${Math.round((p.defense || {}).turretHp || 0)}|${document.documentElement.lang}`;
    if (hud.sig.right === sig) return;
    if (rightHeld() && hud._rightPid === p.id && S.lastSheet === p.id) return;   // the finger is on the sheet: rebuild once it lets go
    hud.sig.right = sig;
    hud.closePop();
    hud.planetRefs = null;
    keepRightScroll(hud, p.id, () => { hud.k.right.innerHTML = sheetHtml(p); });
    if (S.lastSheet !== p.id) {
      S.lastSheet = p.id;
      if (p.owner === 0 && hud.controls && !(hud.tuto && hud.tuto.active)) {
        const st = hud.camState();
        const mob = document.body.classList.contains('mobile');   // phones: the sheet covers the right half, keep the planet clear of it
        if (!st || st.followShip == null) hud.controls.focus(p.pos, p.radius * (mob ? 4.8 : 3.8), false, Math.atan2(p.pos.z, p.pos.x) + Math.PI - 1.1);
      }
    }
    void w;
  }

  /* ---------- automatic management (pace pass): planets build and the shipyards produce by themselves ---------- */
  function autoTick() {
    const w = W();
    // research first (as soon as the cheapest next level is affordable): the AIs research too
    const f = w.factions[0];
    if (S.cfg.research && !f.research && w.t > 90) {
      let best = null, bc = Infinity;
      for (const id of TECH_IDS) {
        const L = (f.tech && f.tech[id]) || 0;
        if (L >= TECH_MAX) continue;
        const c = techCost(id, L + 1), sum = c.metal + c.crystal + c.deut;
        if (sum < bc) { bc = sum; best = { id, c }; }
      }
      if (best && f.res.metal >= best.c.metal && f.res.crystal >= best.c.crystal && f.res.deut >= best.c.deut) orderResearch(w, 0, best.id);
    }
    for (const p of owned()) {
      // one building job at a time per planet: economy first, defence when threatened or far behind
      if (!p.queue.some((q) => q.kind === 'build') && p.queue.length < ECON.maxQueue) {
        const eco = lvlOf(p, 'metalMine') + lvlOf(p, 'crystalMine') + lvlOf(p, 'deutRig');
        const def = lvlOf(p, 'turret') + lvlOf(p, 'shieldDome');
        const C = S.cfg;
        const wantDef = C.def && ((hud.threat && hud.threat.has(p.id)) || def * 2 < eco - 3 || !C.eco);
        const ecoC = C.eco ? ecoChoice(p) : null, defC = C.def ? defChoice(p) : null;
        const a = wantDef ? defC : ecoC;
        const b = wantDef ? ecoC : defC;
        const rich = res().metal > 700 && res().crystal > 350;
        const y = C.ships && (p.home || rich) ? yardChoice(p) : null;   // when rich, captured worlds get their own shipyard
        // grow the shipyard with time so the fleet gets interceptors, cruisers, destroyers (not fighters forever)
        const wantYard = w.t < 150 ? 1 : w.t < 360 ? 2 : w.t < 660 ? 3 : w.t < 900 ? 4 : 5;
        const yu = C.ships && shipyardLevel(p) > 0 && shipyardLevel(p) < wantYard ? bestUpgrade(p, ['shipyard']) : null;
        const c = [y, yu, a, b].find((x) => x && x.ok);
        if (c) orderBuild(w, p.id, c.slot, c.b);
        // save up for the shipyard upgrade only when it is within reach (half funded) and never for long: saving
        // forever froze ship production at ~9 ships on some maps (eco builds kept the stock below the price)
        const R0 = res(), half = yu && yu.cost && R0.metal >= yu.cost.metal * 0.5 && R0.crystal >= yu.cost.crystal * 0.5 && R0.deut >= yu.cost.deut * 0.5;
        const want = !!(yu && !yu.ok && half && myShips().length >= 12);
        if (want && !p._saveSince) p._saveSince = w.t;
        if (!want) p._saveSince = 0;
        p._saveForYard = want && w.t - p._saveSince < 40;
      }
      // keep the shipyard busy (deeper queue when resources pile up)
      const qMax = res().metal > 600 ? ECON.maxQueue : 3;
      if (S.cfg.ships && !p._saveForYard && shipyardLevel(p) > 0 && p.queue.filter((q) => q.kind === 'ship').length < qMax) {
        const sc = shipChoice(p);
        if (sc && sc.ok) orderShip(w, p.id, sc.ship, 1);
      }
    }
    hud.sig.right = null;
  }

  /** the whole (given) fleet goes for the Swarm nest; the camera rides along */
  function attackNest(nest, ships, quiet) {
    const ids = (ships || myShips()).map((s) => s.id);
    if (!ids.length) return;
    issueOrder(W(), ids, { type: 'attack', shipId: nest.id });
    if (quiet) return;
    hud.toast(t('simple.adv.nestBtn'), 'good');
    if (hud.controls && hud.controls.followShip) hud.controls.followShip(ids[0], 140, Math.atan2(nest.pos.z, nest.pos.x) + Math.PI - 1.1);
  }

  /* ---------- exploration pass: unknown signals ---------- */
  function nearestUnknown(from) {
    const w = W();
    if (!fogOn(w) || !from) return null;
    let best = null, bd = Infinity;
    for (const p of w.planets) {
      if (p.known) continue;
      const d = Math.hypot(p.pos.x - from.pos.x, p.pos.z - from.pos.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** an own ship is already flying to a still-unknown world */
  function scouting() {
    const w = W();
    return myShips().some((s) => s.order && s.order.scoutPid != null && w.planets[s.order.scoutPid] && !w.planets[s.order.scoutPid].known);
  }

  /* ---------- the advisor ---------- */
  function suggest(opt = {}) {
    const w = W(), mine = owned(), ships = opt.exclude ? myShips().filter((s) => !opt.exclude.has(s.id)) : myShips();
    if (!mine.length) return null;
    // 1. a planet of mine under attack
    for (const pid of opt.skipThreat ? [] : hud.threat || []) {
      const p = w.planets[pid];
      if (!p || p.owner !== 0) continue;
      if (ships.length) return { key: `def${pid}`, txt: t('simple.adv.threat', { name: p.name }), btn: t('simple.adv.defend'), warn: true, run: () => { doDefend(p); focus(p, 6); } };
      const dc = defChoice(p);
      if (dc && dc.ok) return { key: `tur${pid}`, txt: t('simple.adv.threat', { name: p.name }), btn: t('simple.adv.turret'), warn: true, run: () => doBuild(p, dc) };
    }
    // 1b. the Swarm nest, once the fleet is big enough (it keeps building machines while it lives)
    const nest = w.swarm && w.swarm.state === 'active' ? w.shipsById.get(w.swarm.nestId) : null;
    if (nest && !nest.dead && !nest.hid && ships.length >= 18) {
      const on = ships.filter((s2) => s2.order && s2.order.type === 'attack' && s2.order.shipId === nest.id).length;
      if (on < ships.length / 2) return { key: 'nest', txt: t('simple.adv.nest', { n: ships.length }), btn: t('simple.adv.nestBtn'), warn: true, run: () => attackNest(nest, ships) };
    }
    // 2. the fleet can take something (objective planet first, else the nearest non-owned planet)
    const home = w.planets[w.factions[0].homeId] || mine[0];
    const fog = fogOn(w), known = (p) => !fog || p.known;
    const obj = (w.objectives || []).find((o) => o.state === 'active' && o.planetId != null && w.planets[o.planetId] && w.planets[o.planetId].owner !== 0 && known(w.planets[o.planetId]));
    const ft = w.firstTargetId != null ? w.planets[w.firstTargetId] : null;
    let tgt = obj ? w.planets[obj.planetId] : ft && ft.owner !== 0 ? ft : null;
    if (!tgt || (ships.length && chance(tgt) !== 'good')) {
      // the most takeable of the 4 nearest non-owned worlds (independents first); keeps the pace up
      const atPeace = (p) => p.owner > 0 && w.factions[p.owner] && w.factions[p.owner].ai && w.factions[p.owner].ai.pact;   // phase 4
      const near = w.planets.filter((p) => p.owner !== 0 && known(p) && !atPeace(p))
        .map((p) => ({ p, d: Math.hypot(p.pos.x - home.pos.x, p.pos.z - home.pos.z) + (p.owner >= 0 ? 250 : 0) }))
        .sort((a, b) => a.d - b.d).slice(0, 4);
      const rank = { good: 0, even: 1, low: 2 };
      let best = null;
      for (const n of near) {
        const c = ships.length ? chance(n.p) : 'low';
        const k = rank[c] * 10000 + n.d;
        if (!best || k < best.k) best = { p: n.p, k };
      }
      if (best && (!tgt || best.k < 10000 * (rank[chance(tgt)] ?? 2))) tgt = best.p;
    }
    if (tgt && ships.length) {
      const attacking = (s) => s.order && s.order.type === 'attackPlanet' && w.planets[s.order.planetId] && w.planets[s.order.planetId].owner !== 0;
      const att = ships.filter(attacking).length;
      if (att >= Math.ceil(ships.length / 2)) {
        const ap = ships.find(attacking);
        const P = w.planets[ap.order.planetId];
        if (P) return { key: `go${P.id}`, txt: t('simple.adv.going', { name: P.name }), btn: t('simple.adv.see'), run: () => watchFleet(P), passive: true, also: true };
      }
      const c = chance(tgt, ships);
      // balance pass: don't throw a handful of ships away — wait for good odds and a real fleet (except the free first target)
      const isFirst = tgt.id === w.firstTargetId;
      if ((c === 'good' && (isFirst || ships.length >= 5)) || (c === 'even' && ships.length >= 12)) {
        return { key: `atk${tgt.id}`, txt: t('simple.adv.attack', { name: tgt.name, c: t(`simple.chs.${c}`) }), btn: t('simple.adv.attackBtn'), run: () => { doAttack(tgt); } };
      }
    }
    // 2a. exploration pass: an unknown signal nearby (one scout at a time) — the map grows as you explore
    const u = fog && ships.length && w.t > 15 && !scouting() ? nearestUnknown(home) : null;
    if (u) {
      let near = home, nd = Infinity;
      for (const p of w.planets) { if (!p.known) continue; const d = Math.hypot(p.pos.x - u.pos.x, p.pos.z - u.pos.z); if (d < nd) { nd = d; near = p; } }
      return { key: `scout${u.id}`, txt: t('simple.adv.fog', { name: near.name }), btn: t('simple.adv.fogBtn'), run: () => hud.exploreTo(u) };
    }
    // 2a'. phase 3: a site to explore on one of my worlds (or where my ships are in orbit)
    if (w.t > 60 && !S.siteT || (S.siteT && w.t - S.siteT > 90)) {
      const site = (w.poi || []).find((q) => q.state === 'open' && w.planets[q.pid] && (w.planets[q.pid].owner === 0 || canReach(w, w.planets[q.pid])));
      if (site) { const P = w.planets[site.pid]; return { key: `site${site.id}`, txt: t('simple.adv.site', { what: poiName(site.kind), name: P.name }), btn: t('simple.adv.siteBtn'), run: () => { S.siteT = w.t; if (hud.api.enterSurface) hud.api.enterSurface(P.id); } }; }
    }
    // 2b. exploration: send one fast idle ship to the nearest relic (nobody already heading there)
    const relics = (w.relics || []).filter((r) => chartedAt(w, r.pos.x, r.pos.z));
    if (relics.length && ships.length >= 2) {
      let best = null, bd = Infinity;
      for (const r of relics) {
        const going = ships.some((s2) => s2.order && s2.order.type === 'move' && s2.order.point && Math.hypot(s2.order.point.x - r.pos.x, s2.order.point.z - r.pos.z) < 20);
        if (going) continue;
        const d = Math.hypot(r.pos.x - home.pos.x, r.pos.z - home.pos.z);
        if (d < bd && d < 900) { bd = d; best = r; }
      }
      if (best && (w.t > 25)) {
        let near = home, nd = Infinity;
        for (const p of w.planets) { const d = Math.hypot(p.pos.x - best.pos.x, p.pos.z - best.pos.z); if (d < nd) { nd = d; near = p; } }
        const what = t(`simple.relic.${best.type}`);
        return { key: `rel${best.id}`, txt: t('simple.adv.explore', { what, name: near.name }), btn: t('simple.adv.scout'), run: () => sendScout(best, what) };
      }
    }
    // 3. with automatic management on, the planets handle economy and ships: show the fleet build-up instead
    if (S.auto && S.cfg.eco && S.cfg.ships) {
      if (tgt) {
        const c = ships.length ? chance(tgt) : 'low';
        return { key: `prep${tgt.id}`, txt: t('simple.adv.prep', { n: ships.length, name: tgt.name, c: t(`simple.chs.${c || 'low'}`) }), btn: t('simple.adv.target'), run: () => focus(tgt, 6), passive: true };
      }
      return { key: 'wait', txt: t('simple.adv.wait'), btn: '', run: null, passive: true };
    }
    // 4. economy / fleet, whichever is affordable (alternate: economy while income is small)
    const inc = w.factions[0].income || {};
    let eco = null, ship = null, yard = null;
    const manEco = !(S.auto && S.cfg.eco), manShips = !(S.auto && S.cfg.ships);
    for (const p of mine) {
      const e = manEco ? ecoChoice(p) : null; if (e && e.ok && !eco) eco = { p, c: e };
      const y = manShips ? yardChoice(p) : null; if (y && y.ok && !yard && p.home) yard = { p, c: y };
      const s = manShips ? shipChoice(p) : null; if (s && s.ok && !ship) ship = { p, c: s };
    }
    const wantEco = (inc.metal || 0) < 14 + ships.length * 0.4;
    const ecoS = eco && { key: `eco${eco.p.id}${eco.c.slot}`, txt: t('simple.adv.eco', { b: BUILDINGS[eco.c.b].name, name: eco.p.name }), btn: t(eco.c.lvl > 1 ? 'simple.upgrade' : 'simple.build'), run: () => doBuild(eco.p, eco.c) };
    const shipS = ship && { key: `shp${ship.p.id}`, txt: t('simple.adv.ship', { s: SHIPS[ship.c.ship].name, name: ship.p.name }), btn: t('simple.produce'), run: () => doShip(ship.p, ship.c, 1) };
    const yardS = yard && { key: `yrd${yard.p.id}`, txt: t('simple.adv.yard', { name: yard.p.name }), btn: t('simple.build'), run: () => doBuild(yard.p, yard.c) };
    if (yardS && !ship) return yardS;
    if (wantEco && ecoS) return ecoS;
    if (shipS) return shipS;
    if (ecoS) return ecoS;
    return { key: 'wait', txt: t('simple.adv.wait'), btn: '', run: null, passive: true };
  }

  function paintAdv() {
    const a = S.adv;
    adv.hidden = !a;
    if (!a) return;
    const sig = `${a.key}|${a.txt}|${a.btn}`;
    if (sig === S.advSig) return;
    S.advSig = sig;
    $lbl.textContent = t('simple.adv');
    $txt.textContent = a.txt;
    $go.hidden = !a.btn;
    $go.textContent = a.btn || '';
    adv.classList.toggle('warn', !!a.warn);
    adv.classList.toggle('passive', !!a.passive);
    adv.classList.remove('pop'); void adv.offsetWidth; adv.classList.add('pop');
  }

  function update(dt) {
    if (!S.on || !W() || hud.screen !== 'play' || W().phase === 'colony') { adv.hidden = true; lblBox.hidden = true; return; }
    lblBox.hidden = false;
    updateLabels();
    const w = W();
    // command powers unlock after the first capture (or after 6 minutes)
    if (!S.unlocked && (owned().length >= 2 || w.t > 360)) {
      S.unlocked = true;
      document.body.classList.add('pw-unlocked');
      if (w.t > 5) S.unlockMsgT = 4.5;   // after the capture banner
    }
    if (S.auto && !(hud.tuto && hud.tuto.active)) {
      S.autoT -= dt;
      if (S.autoT <= 0) { S.autoT = 1.5; autoTick(); }
    }
    if (S.unlockMsgT > 0) {
      S.unlockMsgT -= dt;
      if (S.unlockMsgT <= 0) { if (hud.cine && hud.cine.cur) S.unlockMsgT = 0.5; else hud.toast(t('simple.unlock'), 'good', 5); }
    }
    S.advT -= dt;
    if (S.advT > 0) return;
    S.advT = 0.6;
    S.adv = suggest();
    if (S.auto && S.cfg.fleet && !(hud.tuto && hud.tuto.active)) {
      S.fleetT -= 0.6;
      if (S.fleetT <= 0) {
        S.fleetT = 5;
        const w = W(), busy = new Set();
        if (!S.defAt) S.defAt = {};
        for (const pid of hud.threat || []) {
          const P = w.planets[pid];
          if (!P || P.owner !== 0) continue;
          const ids = defenders(P, busy);
          if (!ids.length) continue;
          issueOrder(w, ids, { type: 'defend', planetId: P.id });
          for (const id of ids) busy.add(id);
          if (!S.defAt[pid] || w.t - S.defAt[pid] > 30) { S.defAt[pid] = w.t; hud.toast(t('auto.fleetDef', { name: P.name }) + ' (' + ids.length + ')', 'warn', 3); }
        }
        // exploration pass: one ship keeps exploring the unknown signals (nearest to home first)
        if (fogOn(w) && !scouting() && myShips().length >= 3) {
          const home = w.planets[w.factions[0].homeId] && w.planets[w.factions[0].homeId].owner === 0 ? w.planets[w.factions[0].homeId] : owned()[0];
          const u = nearestUnknown(home);
          const sc = u && hud.exploreTo(u, { quiet: true, exclude: busy });
          if (sc) { busy.add(sc.id); hud.toast(t('auto.scout'), 'info', 2.5); }
        }
        const a = suggest({ skipThreat: true, exclude: busy });
        if (a && a.key === 'nest') {
          const rest = myShips().filter((s2) => !busy.has(s2.id));
          const nest = w.shipsById.get(w.swarm.nestId);
          if (nest && rest.length >= 12) { attackNest(nest, rest, true); hud.toast(t('auto.fleetNest') + ' (' + rest.length + ')', 'warn', 3); S.fleetT = 20; }
        } else if (a && (a.key || '').startsWith('atk')) {
          const P = w.planets[Number(a.key.replace(/\D+/g, ''))];
          const rest = myShips().filter((s2) => !busy.has(s2.id) && !(s2.order && s2.order.scoutPid != null && w.planets[s2.order.scoutPid] && !w.planets[s2.order.scoutPid].known)).map((s2) => s2.id);
          if (P && rest.length >= 3) {
            issueOrder(w, rest, { type: 'attackPlanet', planetId: P.id });
            hud.toast(t('auto.fleetGo', { name: P.name }) + ' (' + rest.length + ')', 'good', 3);
            S.fleetT = 15;
          }
        }
        S.adv = suggest();
      }
    }
    paintAdv();
  }

  function act(a, arg) {
    const w = W();
    if (!w) return;
    if (a === 'auto') { openMenu(menu.hidden); return; }
    if (a === 'auto-close') { openMenu(false); return; }
    if (a === 'cfg') {
      if (arg === 'master') { S.auto = !S.auto; writeAuto(S.auto); paintAuto(); }
      else if (arg in S.cfg) { S.cfg[arg] = !S.cfg[arg]; writeCfg(S.cfg); if (S.cfg[arg] && !S.auto) { S.auto = true; writeAuto(true); paintAuto(); } }
      paintMenu();
      S.advT = 0; S.advSig = '';
      return;
    }
    if (a === 'cfg-type') { S.cfg.type = arg; writeCfg(S.cfg); paintMenu(); return; }
    if (a === 'adv') {
      const s = S.adv;
      if (s && s.run) { s.run(); S.advT = 0; S.advSig = ''; }
      return;
    }
    const p = hud.selPlanet();
    if (!p) return;
    if (a === 'details') { hud.details = p.id; hud.sig.right = null; return; }
    if (a === 'eco') doBuild(p, ecoChoice(p));
    else if (a === 'def') doBuild(p, defChoice(p));
    else if (a === 'yard') doBuild(p, yardChoice(p));
    else if (a === 'ship') doShip(p, shipChoice(p), Number(arg) || 1);
    else if (a === 'attack') { if (doAttack(p)) closeSheet(); }
    S.advT = 0;
  }

  return {
    get on() { return S.on; },
    set(on) { S.on = !!on; writeSimple(S.on); document.body.classList.toggle('simple', S.on); hud.sig.right = null; },
    reset() { S.lastSheet = null; S.unlocked = false; S.adv = null; S.advSig = ''; S.fleetT = 0; document.body.classList.remove('pw-unlocked'); adv.hidden = true; openMenu(false); },
    renderSheet,
    update,
    paintAuto,
    get auto() { return S.auto; },
    act,
    chance,
  };
}
