// NOVARA 3D — the orbital shipyard view's UI (2026-12-03): what is being built (progress per berth), the ships this
// yard can make, the planet's defences (turret / shield dome), and "back". Drag to turn, pinch / wheel to zoom.
import { t, addStrings } from '../core/i18n.js';
import { SHIPS, BUILDINGS, BUILD_IDS } from '../data.js';
import { orderShip, orderBuild, availableShips, shipyardLevel, slotActions } from '../sim/economy.js';

addStrings({
  fr: { 'dk.title': 'Chantier orbital', 'dk.back': 'Retour', 'dk.queue': 'En production', 'dk.empty': 'Aucun vaisseau en production : choisissez-en un ci-dessous',
    'dk.ships': 'Construire', 'dk.def': 'Défenses', 'dk.btn': 'Chantier 3D', 'dk.lvl': 'Chantier niveau {n}' },
  en: { 'dk.title': 'Orbital shipyard', 'dk.back': 'Back', 'dk.queue': 'In production', 'dk.empty': 'Nothing in production: pick a ship below',
    'dk.ships': 'Build', 'dk.def': 'Defences', 'dk.btn': '3D shipyard', 'dk.lvl': 'Shipyard level {n}' },
});

export function createDockUI(hud, H, api) {
  const { icon, esc, costHtml, fmt } = H;
  const el = document.createElement('div');
  el.className = 'dock-ui';
  el.hidden = true;
  el.innerHTML = '<div class="dk-panel hud-panel"></div><button class="btn-primary dk-back" data-dk="back"></button>';
  hud.root.appendChild(el);
  const panel = el.querySelector('.dk-panel');
  let sig = '';
  const planet = () => { const w = hud.world, v = api.dockView; return w && v && v.planetId != null ? w.planets[v.planetId] : null; };

  /** the defence slot to work on: an existing turret / dome to upgrade, else a free slot */
  function defSlot(p, b) {
    let i = p.slots.findIndex((s) => s.b === b);
    if (i < 0) i = p.slots.findIndex((s) => !s.b && !p.queue.some((q) => q.slot === p.slots.indexOf(s)));
    return i;
  }
  function render(w, p) {
    const res = w.factions[0].res;
    const ships = p.queue.filter((it) => it.kind === 'ship');
    const q = ships.length ? ships.slice(0, 6).map((it) => `<div class="dk-q"><b>${esc(SHIPS[it.ship].name)}</b><div class="su-prog"><i style="width:${Math.round(100 * (1 - it.t / it.total))}%"></i></div></div>`).join('') : `<small class="su-muted">${esc(t('dk.empty'))}</small>`;
    const avail = availableShips(p);
    const btns = BUILD_IDS.filter((id) => avail.includes(id)).map((id) => {
      const S = SHIPS[id];
      return `<button class="dk-ship" data-dk="ship" data-s="${id}"><b>${esc(S.name)}</b><span>${costHtml(S.cost, res)} · ${fmt.time(S.time)}</span></button>`;
    }).join('');
    const def = ['turret', 'shieldDome'].map((b) => {
      const i = defSlot(p, b);
      if (i < 0) return '';
      const a = slotActions(w, p, i).find((x) => x.b === b);
      if (!a || !a.cost) return '';
      return `<button class="dk-ship${a.ok ? '' : ' off'}" data-dk="def" data-b="${b}" data-slot="${i}"${a.ok ? '' : ' disabled'}><b>${esc(BUILDINGS[b].name)} ${a.lvl > 1 ? `→ ${a.lvl}` : ''}</b><span>${costHtml(a.cost, res)}</span>${a.reason ? `<em>${esc(a.reason)}</em>` : ''}</button>`;
    }).join('');
    panel.innerHTML = `<header class="ph-head"><span>${icon('ship')} ${esc(t('dk.title'))} · ${esc(p.name)}</span><small>${esc(t('dk.lvl', { n: shipyardLevel(p) }))}</small></header>
      <div class="dk-sec">${esc(t('dk.queue'))}</div><div class="dk-qs">${q}</div>
      <div class="dk-sec">${esc(t('dk.ships'))}</div><div class="dk-grid">${btns}</div>
      ${def ? `<div class="dk-sec">${esc(t('dk.def'))}</div><div class="dk-grid">${def}</div>` : ''}`;
    el.querySelector('.dk-back').textContent = t('dk.back');
  }
  function update() {
    const w = hud.world, p = planet();
    el.hidden = !p;
    document.body.classList.toggle('docked', !!p);
    if (!p) return;
    const s2 = `${p.queue.map((it) => (it.ship || it.b) + Math.floor(10 * (1 - it.t / it.total))).join()}|${Math.floor(w.factions[0].res.metal / 20)}|${Math.floor(w.factions[0].res.crystal / 20)}|${p.slots.map((s) => s.b + s.lvl).join()}|${document.documentElement.lang}`;
    if (s2 !== sig) { sig = s2; render(w, p); }
  }
  el.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-dk]') : null;
    if (!b) return;
    const w = hud.world, p = planet();
    if (b.dataset.dk === 'back') { api.exitDock(); return; }
    if (!p) return;
    let r = null;
    if (b.dataset.dk === 'ship') r = orderShip(w, p.id, b.dataset.s, 1);
    else if (b.dataset.dk === 'def') r = orderBuild(w, p.id, Number(b.dataset.slot), b.dataset.b);
    if (r && !r.ok) hud.toast(r.error, 'bad'); else sig = '';
  });
  // camera input on the canvas while the dock is open
  const dom = api.canvas, pts = new Map();
  let drag = null, pinch = null;
  const on = () => !el.hidden;
  dom.addEventListener('pointerdown', (e) => { if (!on()) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) drag = { x: e.clientX, y: e.clientY }; if (pts.size === 2) { const [a, c] = [...pts.values()]; pinch = Math.hypot(a.x - c.x, a.y - c.y); drag = null; } });
  window.addEventListener('pointermove', (e) => {
    if (!on() || !pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) { const [a, c] = [...pts.values()], d = Math.hypot(a.x - c.x, a.y - c.y); api.dockView.zoom(pinch / Math.max(1, d)); pinch = d; }
    else if (drag) { api.dockView.orbit(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; }
  });
  const up = (e) => { pts.delete(e.pointerId); if (!pts.size) { drag = null; pinch = null; } };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  dom.addEventListener('wheel', (e) => { if (!on()) return; e.preventDefault(); api.dockView.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  return { update, reset() { sig = ''; } };
}
