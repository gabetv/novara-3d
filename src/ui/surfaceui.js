// NOVARA 3D — ground UI (2026-12-02): the colony phase and visits to a planet's surface from orbit.
// Tap a tile: a sheet lists what can be built there (colony buildings during the colony phase, the planet's economic
// slot later). Drag to turn the camera, pinch or wheel to zoom. Colony phase: objective strip, colonists / power,
// "skip" and, once the astroport stands, the big LIFT-OFF button. Visit: "back to orbit".
import { t, addStrings } from '../core/i18n.js';
import { BUILDINGS } from '../data.js';
import { slotActions, orderBuild } from '../sim/economy.js';
import { COLONY, COLONY_IDS, colName, colDesc, colonyCheck, colonyBuild, colonyStats, colonyDemolish, surfaceOf, slotTile } from '../sim/surface.js';
import { traitName } from '../sim/traits.js';
import { ROOMS, roomName, roomDesc, roomCost, roomTime, roomCheck, wakeRoom, roomProgress, archJump } from '../sim/architects.js';
import { poiAt, poiOn, poiName, poiDesc, expeditionCheck, launchExpedition, expeditionCost, expeditionTime, expeditionProgress } from '../sim/expeditions.js';

addStrings({
  fr: {
    'su.colony': 'Colonie', 'su.surface': 'Surface', 'su.back': 'Retour en orbite', 'su.skip': 'Passer la colonie', 'su.skipSure': 'Confirmer : passer ?',
    'su.launch': 'DÉCOLLAGE !', 'su.pop': 'Colons', 'su.power': 'Énergie', 'su.tap': 'Touchez une case de l’île pour construire',
    'su.k.land': 'Terrain libre', 'su.k.ore': 'Filon de métal', 'su.k.crystal': 'Champ de cristal', 'su.k.water': 'Mer', 'su.k.rock': 'Montagne',
    'su.building': 'En construction : {p} %', 'su.noSlot': 'Pas d’emplacement de construction ici. Les cases avec un bâtiment ou un contour vert en ont un.',
    'su.slot': 'Emplacement {n}', 'su.lvl': 'niv. {n}', 'su.brown': 'Énergie insuffisante : la colonie tourne au ralenti',
    'su.goal': 'Objectif', 'su.skipConfirm': 'Passer la phase de colonie ? Une colonie standard sera construite automatiquement.',
    'su.ready': 'Fusée prête au décollage', 'su.visitOnly': 'Visite : cette planète ne vous appartient pas', 'su.demolish': 'Démolir (rembourse {m} métal, {c} cristal)',
  },
  en: {
    'su.colony': 'Colony', 'su.surface': 'Surface', 'su.back': 'Back to orbit', 'su.skip': 'Skip the colony', 'su.skipSure': 'Confirm: skip?',
    'su.launch': 'LIFT-OFF!', 'su.pop': 'Colonists', 'su.power': 'Power', 'su.tap': 'Tap a tile of the island to build',
    'su.k.land': 'Open ground', 'su.k.ore': 'Metal vein', 'su.k.crystal': 'Crystal field', 'su.k.water': 'Sea', 'su.k.rock': 'Mountain',
    'su.building': 'Under construction: {p}%', 'su.noSlot': 'No building slot here. Tiles with a building or a green outline have one.',
    'su.slot': 'Slot {n}', 'su.lvl': 'lvl {n}', 'su.brown': 'Not enough power: the colony runs at half speed',
    'su.goal': 'Goal', 'su.skipConfirm': 'Skip the colony phase? A standard colony will be built automatically.',
    'su.ready': 'Rocket ready for lift-off', 'su.visitOnly': 'Visit: this planet is not yours', 'su.demolish': 'Demolish (refunds {m} metal, {c} crystal)',
  },
});

const ICO = { hab: 'home', drill: 'metal', crystal: 'crystal', solar: 'bolt', pump: 'deut', lab: 'flask', port: 'ship', hq: 'home' };

export function createSurfaceUI(hud, H, api) {
  const { icon, esc, costHtml, fmt } = H;
  const el = document.createElement('div');
  el.className = 'surf-ui';
  el.hidden = true;
  el.innerHTML = `
    <div class="su-head hud-panel"><b class="su-title"></b><span class="su-sub"></span><div class="su-stats"></div></div>
    <div class="su-goal hud-panel"><span class="su-goal-l"></span><b class="su-goal-t"></b><div class="su-steps"></div></div>
    <div class="su-sheet hud-panel" hidden></div>
    <div class="su-tap"></div>
    <div class="su-actions">
      <button class="btn-sm su-skip" data-su="skip"></button>
      <button class="btn-primary su-launch" data-su="launch" hidden></button>
      <button class="btn-primary su-back" data-su="back" hidden></button>
    </div>`;
  hud.root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  let sel = null, sig = '', sheetSig = '';

  const W = () => hud.world;
  const planet = () => { const v = api.surfaceView; const w = W(); return v && w && v.planetId != null ? w.planets[v.planetId] : null; };
  const colony = () => { const w = W(); return !!(w && w.phase === 'colony'); };

  /* ---------- the tile sheet ---------- */
  function sheetHtml() {
    const w = W(), p = planet();
    if (!w || !p || sel == null) return '';
    if (sel === -1 && w.arch) {   // phase 6: the city of the Architects
      const A = w.arch;
      let body = ROOMS.map((k) => {
        const st = A.rooms[k].state, pr = roomProgress(w, k);
        const why = st === 'sleep' ? roomCheck(w, k) : null;
        const head = `<span class="su-main"><b>${esc(roomName(k))}${st === 'awake' ? ' ✦' : ''}</b><small>${esc(roomDesc(k))}</small>`;
        if (st === 'awake') return `<div class="su-opt room awake">${head}<em class="ok">${esc(t('ar.awake'))}</em></span></div>`;
        if (st === 'waking') return `<div class="su-opt room">${head}<div class="su-prog"><i style="width:${Math.round(pr * 100)}%"></i></div><small>${esc(t('ar.waking', { p: Math.round(pr * 100) }))}</small></span></div>`;
        return `<button class="su-opt room${why ? ' off' : ''}" data-su="room" data-room="${k}"${why ? ' disabled' : ''}>${head}<span class="su-cost">${esc(t('ar.wake', { d: roomCost(k), s: fmt.time(roomTime(k)) }))}</span>${why ? `<em>${esc(why)}</em>` : ''}</span></button>`;
      }).join('');
      if (A.rooms.arch.state === 'awake') {
        const cd = A.jumpCd > 0 ? `<small class="su-muted">${esc(t('ar.jump.cd', { s: Math.ceil(A.jumpCd) }))}</small>` : '';
        body += `<div class="sb-row"><button class="sbig explore" data-su="jump" data-dir="city"${A.jumpCd > 0 ? ' disabled' : ''}>${icon('jump')}<b>${esc(t('ar.jump.toCity'))}</b></button></div>`;
        body += `<div class="sb-row"><button class="sbig explore" data-su="jump" data-dir="home"${A.jumpCd > 0 ? ' disabled' : ''}>${icon('jump')}<b>${esc(t('ar.jump.toHome'))}</b></button></div>${cd}`;
      }
      return `<header class="ph-head"><span class="su-kind k-arch">${esc(t('ar.city'))}</span><button class="x" data-su="close" title="${esc(t('hud.close'))}">${icon('close')}</button></header><div class="su-list">${body}</div>`;
    }
    const S = surfaceOf(w, p), tl = S.tiles[sel];
    const kind = `<span class="su-kind k-${tl.kind}">${esc(t(`su.k.${tl.kind}`))}</span>`;
    let body = '';
    // phase 3: a site to explore on this tile
    const q = !colony() ? poiAt(w, p.id, sel) : null;
    if (q) {
      body += `<div class="su-bld su-poi">${icon('warn')}<div><b>${esc(poiName(q.kind))}</b><small>${esc(poiDesc(q.kind))}</small></div></div>`;
      const pr = expeditionProgress(w, q.id);
      if (q.state === 'running' && pr != null) body += `<div class="su-prog"><i style="width:${Math.round(pr * 100)}%"></i></div><small>${esc(t('ex.running', { p: Math.round(pr * 100) }))}</small>`;
      else if (q.state === 'done') body += `<small class="su-muted">${esc(t('ex.done'))}</small>`;
      else {
        const why = expeditionCheck(w, q);
        body += `<button class="su-opt${why ? ' off' : ''}" data-su="expedition" data-poi="${q.id}"${why ? ' disabled' : ''}><span class="su-ico">${icon('jump')}</span><span class="su-main"><b>${esc(t('ex.go'))}</b><span class="su-cost">${esc(t('ex.cost', { d: expeditionCost(q.kind), s: fmt.time(expeditionTime(q.kind)) }))}</span>${why ? `<em>${esc(why)}</em>` : ''}</span></button>`;
      }
      return `<header class="ph-head"><span>${kind}</span><button class="x" data-su="close" title="${esc(t('hud.close'))}">${icon('close')}</button></header><div class="su-list">${body}</div>`;
    }
    if (colony()) {
      if (tl.b) {
        const B = COLONY[tl.b];
        body += `<div class="su-bld">${icon(ICO[tl.b] || 'home')}<div><b>${esc(colName(tl.b))}</b><small>${esc(colDesc(tl.b))}</small></div></div>`;
        if (tl.t > 0) body += `<div class="su-prog"><i style="width:${Math.round(100 * (1 - tl.t / tl.total))}%"></i></div><small>${esc(t('su.building', { p: Math.round(100 * (1 - tl.t / tl.total)) }))}</small>`;
        if (tl.b !== 'hq' && B.cost) body += `<button class="btn-sm su-demo" data-su="demolish">${esc(t('su.demolish', { m: Math.round(B.cost.metal / 2), c: Math.round(B.cost.crystal / 2) }))}</button>`;
      } else if (tl.kind === 'water' || tl.kind === 'rock') {
        body += `<small class="su-muted">${esc(t('col.err.tile'))}</small>`;
      } else {
        const f = w.factions[0];
        body += COLONY_IDS.map((b) => {
          const B = COLONY[b];
          if (!B.on.includes(tl.kind)) return '';
          const why = colonyCheck(w, sel, b);
          const best = (b === 'drill' && tl.kind === 'ore') || (b === 'crystal' && tl.kind === 'crystal');
          return `<button class="su-opt${why ? ' off' : ''}${best ? ' best' : ''}" data-build="${b}"${why ? ' disabled' : ''}>
            <span class="su-ico">${icon(ICO[b] || 'home')}</span>
            <span class="su-main"><b>${esc(colName(b))}${best ? ' ★' : ''}</b><small>${esc(colDesc(b))}</small>
            <span class="su-cost">${costHtml(B.cost, f.res)} · ${fmt.time(B.time)}</span>${why ? `<em>${esc(why)}</em>` : ''}</span></button>`;
        }).join('');
      }
    } else {
      const slot = tl.slot;
      if (slot == null) {
        if (tl.b) body += `<div class="su-bld">${icon(ICO[tl.b] || 'home')}<div><b>${esc(colName(tl.b))}</b><small>${esc(colDesc(tl.b))}</small></div></div>`;
        else body += `<small class="su-muted">${esc(t('su.noSlot'))}</small>`;
      } else {
        const sl = p.slots[slot];
        const q = p.queue.find((it) => it.kind === 'build' && it.slot === slot);
        body += `<div class="su-bld">${icon(sl.b ? 'metal' : 'plus')}<div><b>${esc(sl.b ? `${BUILDINGS[sl.b].name} · ${t('su.lvl', { n: sl.lvl })}` : t('su.slot', { n: slot + 1 }))}</b>${sl.b ? `<small>${esc(BUILDINGS[sl.b].desc || '')}</small>` : ''}</div></div>`;
        if (q) body += `<div class="su-prog"><i style="width:${Math.round(100 * (1 - q.t / q.total))}%"></i></div><small>${esc(t('su.building', { p: Math.round(100 * (1 - q.t / q.total)) }))}</small>`;
        if (p.owner === 0) {
          body += slotActions(w, p, slot).map((a) => `<button class="su-opt${a.ok ? '' : ' off'}" data-slot="${slot}" data-b="${a.b}"${a.ok ? '' : ' disabled'}>
            <span class="su-ico">${icon('plus')}</span><span class="su-main"><b>${esc(BUILDINGS[a.b].name)} ${a.lvl > 1 ? `→ ${esc(t('su.lvl', { n: a.lvl }))}` : ''}</b>
            ${a.cost ? `<span class="su-cost">${costHtml(a.cost, w.factions[0].res)} · ${fmt.time(a.time)}</span>` : ''}${a.reason ? `<em>${esc(a.reason)}</em>` : ''}</span></button>`).join('');
        }
      }
    }
    return `<header class="ph-head"><span>${kind}</span><button class="x" data-su="close" title="${esc(t('hud.close'))}">${icon('close')}</button></header><div class="su-list">${body}</div>`;
  }

  /* ---------- frame ---------- */
  function update() {
    const w = W(), p = planet();
    el.hidden = !p;
    document.body.classList.toggle('surface', !!p);
    if (!p) return;
    const col = colony(), st = col ? colonyStats(w) : null;
    const s2 = `${poiOn(w, p.id).map((q) => q.state).join()}|${p.id}|${col}|${document.documentElement.lang}|${st ? `${st.workers}/${st.pop}|${st.powerUse}/${st.power}|${w.colony.obj}|${w.colony.done}` : ''}|${p.trait}`;
    if (s2 !== sig) {
      sig = s2;
      $('.su-title').textContent = p.name;
      const open = poiOn(w, p.id).filter((q) => q.state === 'open').length;
      $('.su-sub').textContent = col ? t('su.colony') : `${t('su.surface')}${p.trait ? ` · ★ ${traitName(p.trait)}` : ''}${open ? ` · ${t('ex.sites', { n: open })}` : ''}`;
      $('.su-stats').innerHTML = st ? `<span title="${esc(t('su.pop'))}">${icon('home')} ${st.workers}/${st.pop}</span><span class="${st.powered ? '' : 'bad'}" title="${esc(t('su.power'))}">${icon('bolt')} ${st.powerUse}/${st.power}</span>` : '';
      $('.su-goal').hidden = !col;
      if (col) {
        const o = Math.min(7, w.colony.obj);
        $('.su-goal-l').textContent = t('su.goal');
        $('.su-goal-t').textContent = t(`col.obj.${o}`);
        $('.su-steps').innerHTML = Array.from({ length: 7 }, (_, i) => `<i class="${i < o ? 'on' : i === o ? 'cur' : ''}"></i>`).join('');
      }
      $('.su-skip').hidden = !col || w.colony.done;
      if (!$('.su-skip').classList.contains('armed')) $('.su-skip').textContent = t('su.skip');
      $('.su-launch').hidden = !col || !w.colony.done || api.surfaceView.launching;
      $('.su-launch').textContent = t('su.launch');
      $('.su-back').hidden = col;
      $('.su-back').textContent = t('su.back');
      $('.su-tap').textContent = col || p.owner === 0 ? t('su.tap') : t('su.visitOnly');
      if (st && !st.powered) hud.toast(t('su.brown'), 'warn', 3);
    }
    $('.su-tap').hidden = sel != null || api.surfaceView.launching;
    if (api.surfaceView.launching) { $('.su-launch').hidden = true; $('.su-skip').hidden = true; }
    const sh = $('.su-sheet');
    sh.hidden = sel == null || api.surfaceView.launching;
    if (sel != null) {
      const tl = sel >= 0 ? surfaceOf(w, p).tiles[sel] : { b: 'city', t: 0, total: 1 };
      const q = !col && tl.slot != null ? p.queue.find((it) => it.kind === 'build' && it.slot === tl.slot) : null;
      const qq = sel >= 0 ? poiAt(w, p.id, sel) : null;
      const archSig = sel === -1 && w.arch ? Object.values(w.arch.rooms).map((r) => r.state + Math.floor((r.total ? 1 - r.t / r.total : 0) * 20)).join() + Math.ceil(w.arch.jumpCd / 5) : '';
      const s3 = `${archSig}|${qq ? qq.state + Math.floor((expeditionProgress(w, qq.id) || 0) * 20) : ''}|${sel}|${tl.b}|${tl.t > 0 ? Math.floor(10 * tl.t / Math.max(1, tl.total)) : 0}|${q ? Math.floor(10 * q.t / q.total) : ''}|${Math.floor(w.factions[0].res.metal / 15)}|${Math.floor(w.factions[0].res.crystal / 15)}|${Math.floor(w.factions[0].res.deut / 10)}|${p.slots.map((x) => x.b + x.lvl).join()}|${sig}`;
      if (s3 !== sheetSig) { sheetSig = s3; sh.innerHTML = sheetHtml(); }
    }
    // green outlines where something can be built
    if (Math.floor(performance.now() / 500) !== hud._suHintT) {
      hud._suHintT = Math.floor(performance.now() / 500);
      const S = surfaceOf(w, p), list = [];
      if (col) { for (const tl of S.tiles) if (!tl.b && tl.kind !== 'water' && tl.kind !== 'rock' && COLONY_IDS.some((b) => !colonyCheck(w, tl.i, b))) list.push(tl.i); }
      else if (p.owner === 0) { slotTile(w, p, 0); for (const tl of S.tiles) if (tl.slot != null && !p.slots[tl.slot].b && !p.queue.some((it) => it.slot === tl.slot)) list.push(tl.i); }
      if (!col) for (const q of poiOn(w, p.id)) if (q.state === 'open') list.push(q.tile);   // phase 3: open sites glow too
      api.surfaceView.hint(list);
    }
  }

  function selectTile(i) {
    sel = i; sheetSig = '';
    api.surfaceView.select(i);
    if (i != null) api.surfaceView.focusTile(i);
  }

  let skipArmed = 0;   // two-tap skip (see the 'skip' button below)
  el.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-su],[data-build],[data-slot]') : null;
    if (!b) return;
    const w = W(), p = planet();
    if (b.dataset.su === 'close') { selectTile(null); return; }
    if (b.dataset.su === 'room') { const r = wakeRoom(w, b.dataset.room); if (!r.ok) hud.toast(r.error, 'bad'); sheetSig = ''; return; }
    if (b.dataset.su === 'jump') { const r = archJump(w, b.dataset.dir === 'city'); if (!r.ok) hud.toast(r.error, 'bad'); sheetSig = ''; return; }
    if (b.dataset.su === 'expedition') { const r = launchExpedition(w, Number(b.dataset.poi)); if (!r.ok) hud.toast(r.error, 'bad'); else { sheetSig = ''; hud.toast(t('ex.running', { p: 0 }), 'good'); } return; }
    if (b.dataset.su === 'demolish' && sel != null) { const r = colonyDemolish(w, sel); if (!r.ok) hud.toast(r.error, 'bad'); sheetSig = ''; return; }
    if (b.dataset.su === 'back') { selectTile(null); api.exitSurface(); return; }
    if (b.dataset.su === 'launch') { selectTile(null); api.launch(); return; }
    // two taps instead of window.confirm (player: "can't skip the first planet any more": the native dialog can be
    // blocked or auto-dismissed on phones and installed apps, so the button seemed to do nothing)
    if (b.dataset.su === 'skip') {
      const now = performance.now();
      if (skipArmed && now - skipArmed < 4000) { skipArmed = 0; b.classList.remove('armed'); selectTile(null); api.skipColony(); return; }
      skipArmed = now; b.classList.add('armed'); b.textContent = t('su.skipSure');
      hud.toast(t('su.skipConfirm'), 'warn', 4);
      setTimeout(() => { if (skipArmed && performance.now() - skipArmed >= 3900) { skipArmed = 0; b.classList.remove('armed'); b.textContent = t('su.skip'); } }, 4000);
      return;
    }
    if (b.dataset.build && sel != null) {
      const r = colonyBuild(w, sel, b.dataset.build);
      if (!r.ok) hud.toast(r.error, 'bad'); else { sheetSig = ''; if (navigator.vibrate) { try { navigator.vibrate(12); } catch (_) { /* ignore */ } } }
      return;
    }
    if (b.dataset.slot != null && p) {
      const r = orderBuild(w, p.id, Number(b.dataset.slot), b.dataset.b);
      if (!r.ok) hud.toast(r.error, 'bad'); else sheetSig = '';
    }
  });

  /* ---------- camera and taps on the canvas ---------- */
  const dom = api.canvas;
  const pts = new Map();
  let drag = null, pinch = null;
  const on = () => !el.hidden && !api.surfaceView.launching;
  dom.addEventListener('pointerdown', (e) => {
    if (!on()) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0 };
    if (pts.size === 2) { const [a, b2] = [...pts.values()]; pinch = Math.hypot(a.x - b2.x, a.y - b2.y); drag = null; }
  });
  window.addEventListener('pointermove', (e) => {
    if (!on() || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b2] = [...pts.values()], d = Math.hypot(a.x - b2.x, a.y - b2.y);
      api.surfaceView.zoom(pinch / Math.max(1, d)); pinch = d;
    } else if (drag) {
      api.surfaceView.orbit(e.clientX - drag.x, e.clientY - drag.y);
      drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
      drag.x = e.clientX; drag.y = e.clientY;
    }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (drag && pts.size === 0 && drag.moved < 8 && on()) {
      const i = api.surfaceView.pick(e.clientX, e.clientY, dom);
      selectTile(i);
    }
    if (pts.size === 0) { drag = null; pinch = null; }
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  dom.addEventListener('wheel', (e) => { if (!on()) return; e.preventDefault(); api.surfaceView.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });

  return { update, reset() { selectTile(null); sig = ''; }, get selected() { return sel; } };
}
