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
import { issueOrder } from '../sim/units.js';
import { BUILDINGS, SHIPS } from '../data.js';

const KEY = 'novara.simple';
const AUTO_KEY = 'novara.auto';
const readAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch (_) { return true; } };
const writeAuto = (on) => { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch (_) { /* ignore */ } };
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
  },
});

export function createSimple(hud, H) {
  const { icon, esc, costHtml, fmt, ownerName } = H;
  const S = { on: readSimple(), auto: readAuto(), advT: 0, autoT: 0, adv: null, advSig: '', unlocked: false, holdT: 0 };
  document.body.classList.toggle('simple', S.on);
  const paintAuto = () => {
    for (const b of hud.root.querySelectorAll('[data-sact="auto"]')) { b.classList.toggle('on', S.auto); b.setAttribute('aria-pressed', S.auto ? 'true' : 'false'); }
  };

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
    // the empire's scarcest resource (target income ratio metal 4 : crystal 2 : deuterium 1; deuterium gates
    // cruisers and destroyers), with stock taken into account
    const inc = W().factions[0].income || {}, R = res();
    const score = (r, wgt) => ((inc[r] || 0) + (R[r] || 0) / 300) / wgt;
    const sm = score('metal', 4), sc = score('crystal', 2), sd = score('deut', 1);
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
    const full = p.queue.length >= 5;
    let pick = null;
    for (const id of av) if (canAfford(f, SHIPS[id].cost)) pick = id;   // most advanced affordable
    const id = pick || av[0];
    return { ship: id, cost: { metal: 0, crystal: 0, deut: 0, ...SHIPS[id].cost }, ok: !!pick && !full, reason: full ? t('simple.queueFull') : pick ? null : t('simple.noRes') };
  }

  /* ---------- battle estimate (plain words for the player) ---------- */
  function chance(p) {
    const ships = myShips();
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
  function doDefend(p) {
    const ids = myShips().map((s) => s.id);
    if (!ids.length) return false;
    issueOrder(W(), ids, { type: 'defend', planetId: p.id });
    hud.toast(t('simple.defending', { name: p.name }), 'good');
    return true;
  }
  /** camera yaw that puts the sun behind the camera, a little off-axis (lit 3/4 view, never into the glare) */
  const sunSide = (p) => Math.atan2(p.pos.z, p.pos.x) + Math.PI - 0.5;
  function focus(p, k = 5.5) { if (hud.controls && p) hud.controls.focus({ x: p.pos.x, y: p.pos.y, z: p.pos.z }, p.radius * k, false, sunSide(p)); }
  function closeSheet() { const w = W(); w.selection.planetId = null; bus.emit('selection', w.selection); }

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
      <div class="ss-owner"><i class="dot" style="background:${col}"></i>${esc(oName)}</div>`;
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
    }
    const det = own ? `<button class="ss-det" data-sact="details">${esc(t('simple.details'))}</button>` : '';
    return `<section class="hud-panel simple-sheet">${head}<div class="ss-body">${body}</div>${det}</section>`;
  }

  function renderSheet(p) {
    const w = W(), R = res();
    const sig = `s|${p.id}|${p.owner}|${p.queue.length}|${p.queue[0] ? Math.ceil(p.queue[0].t) : ''}|${Math.floor(R.metal / 10)}|${Math.floor(R.crystal / 10)}|${Math.floor(R.deut / 10)}|${myShips().length}|${p.slots.map((s) => s.b + s.lvl).join()}|${Math.round((p.defense || {}).turretHp || 0)}|${document.documentElement.lang}`;
    if (hud.sig.right === sig) return;
    hud.sig.right = sig;
    hud.closePop();
    hud.planetRefs = null;
    hud.k.right.innerHTML = sheetHtml(p);
    void w;
  }

  /* ---------- automatic management (pace pass): planets build and the shipyards produce by themselves ---------- */
  function autoTick() {
    const w = W();
    for (const p of owned()) {
      // one building job at a time per planet: economy first, defence when threatened or far behind
      if (!p.queue.some((q) => q.kind === 'build') && p.queue.length < ECON.maxQueue) {
        const eco = lvlOf(p, 'metalMine') + lvlOf(p, 'crystalMine') + lvlOf(p, 'deutRig');
        const def = lvlOf(p, 'turret') + lvlOf(p, 'shieldDome');
        const wantDef = (hud.threat && hud.threat.has(p.id)) || def * 2 < eco - 3;
        const a = wantDef ? defChoice(p) : ecoChoice(p);
        const b = wantDef ? ecoChoice(p) : defChoice(p);
        const rich = res().metal > 1500 && res().crystal > 800;
        const y = p.home || rich ? yardChoice(p) : null;   // when rich, captured worlds get their own shipyard
        // grow the shipyard with time so the fleet gets interceptors, cruisers, destroyers (not fighters forever)
        const wantYard = w.t < 150 ? 1 : w.t < 360 ? 2 : w.t < 660 ? 3 : 4;
        const yu = shipyardLevel(p) > 0 && shipyardLevel(p) < wantYard ? bestUpgrade(p, ['shipyard']) : null;
        const c = [y, yu, a, b].find((x) => x && x.ok);
        if (c) orderBuild(w, p.id, c.slot, c.b);
      }
      // keep the shipyard busy (deeper queue when resources pile up)
      const qMax = res().metal > 1200 ? ECON.maxQueue - 1 : 3;
      if (shipyardLevel(p) > 0 && p.queue.filter((q) => q.kind === 'ship').length < qMax) {
        const sc = shipChoice(p);
        if (sc && sc.ok) orderShip(w, p.id, sc.ship, 1);
      }
    }
    hud.sig.right = null;
  }

  /* ---------- the advisor ---------- */
  function suggest() {
    const w = W(), mine = owned(), ships = myShips();
    if (!mine.length) return null;
    // 1. a planet of mine under attack
    for (const pid of hud.threat || []) {
      const p = w.planets[pid];
      if (!p || p.owner !== 0) continue;
      if (ships.length) return { key: `def${pid}`, txt: t('simple.adv.threat', { name: p.name }), btn: t('simple.adv.defend'), warn: true, run: () => { doDefend(p); focus(p, 6); } };
      const dc = defChoice(p);
      if (dc && dc.ok) return { key: `tur${pid}`, txt: t('simple.adv.threat', { name: p.name }), btn: t('simple.adv.turret'), warn: true, run: () => doBuild(p, dc) };
    }
    // 2. the fleet can take something (objective planet first, else the nearest non-owned planet)
    const home = w.planets[w.factions[0].homeId] || mine[0];
    const obj = (w.objectives || []).find((o) => o.state === 'active' && o.planetId != null && w.planets[o.planetId] && w.planets[o.planetId].owner !== 0);
    const ft = w.firstTargetId != null ? w.planets[w.firstTargetId] : null;
    let tgt = obj ? w.planets[obj.planetId] : ft && ft.owner !== 0 ? ft : null;
    if (!tgt || (ships.length && chance(tgt) !== 'good')) {
      // the most takeable of the 4 nearest non-owned worlds (independents first); keeps the pace up
      const near = w.planets.filter((p) => p.owner !== 0)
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
      const c = chance(tgt);
      if (c === 'good' || (c === 'even' && ships.length >= 8)) {
        return { key: `atk${tgt.id}`, txt: t('simple.adv.attack', { name: tgt.name, c: t(`simple.chs.${c}`) }), btn: t('simple.adv.attackBtn'), run: () => { doAttack(tgt); } };
      }
    }
    // 3. with automatic management on, the planets handle economy and ships: show the fleet build-up instead
    if (S.auto) {
      if (tgt) {
        const c = ships.length ? chance(tgt) : 'low';
        return { key: `prep${tgt.id}`, txt: t('simple.adv.prep', { n: ships.length, name: tgt.name, c: t(`simple.chs.${c || 'low'}`) }), btn: t('simple.adv.target'), run: () => focus(tgt, 6), passive: true };
      }
      return { key: 'wait', txt: t('simple.adv.wait'), btn: '', run: null, passive: true };
    }
    // 4. economy / fleet, whichever is affordable (alternate: economy while income is small)
    const inc = w.factions[0].income || {};
    let eco = null, ship = null, yard = null;
    for (const p of mine) {
      const e = ecoChoice(p); if (e && e.ok && !eco) eco = { p, c: e };
      const y = yardChoice(p); if (y && y.ok && !yard && p.home) yard = { p, c: y };
      const s = shipChoice(p); if (s && s.ok && !ship) ship = { p, c: s };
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
    if (!S.on || !W() || hud.screen !== 'play') { adv.hidden = true; return; }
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
    paintAdv();
  }

  function act(a, arg) {
    const w = W();
    if (!w) return;
    if (a === 'auto') {
      S.auto = !S.auto; writeAuto(S.auto); paintAuto();
      hud.toast(t(S.auto ? 'simple.autoOn' : 'simple.autoOff'), 'info', 3.5);
      S.advT = 0; S.advSig = '';
      return;
    }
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
    reset() { S.unlocked = false; S.adv = null; S.advSig = ''; document.body.classList.remove('pw-unlocked'); adv.hidden = true; },
    renderSheet,
    update,
    paintAuto,
    get auto() { return S.auto; },
    act,
    chance,
  };
}
