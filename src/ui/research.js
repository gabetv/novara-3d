// NOVARA 3D — research panel (2026-12-02). Top-bar button "Recherche" opens a panel with the six technologies:
// level pips, what the next level gives, cost, a Research button, and the running research with its progress.
import { t, addStrings } from '../core/i18n.js';
import { TECH_IDS, TECH_MAX, techName, techDesc, techCost, techTime, orderResearch } from '../sim/tech.js';

addStrings({
  fr: { 'res.title': 'Recherche', 'res.go': 'Rechercher', 'res.running': 'En cours : {name} {lvl}', 'res.idle': 'Aucune recherche en cours', 'res.max': 'Maximum', 'res.btn': 'Recherche' },
  en: { 'res.title': 'Research', 'res.go': 'Research', 'res.running': 'Running: {name} {lvl}', 'res.idle': 'No research running', 'res.max': 'Maximum', 'res.btn': 'Research' },
});

const ICO = { weapons: 'strike', armor: 'hull', shields: 'shield', engines: 'jump', command: 'bolt', economy: 'metal' };

export function createResearch(hud, H) {
  const { icon, esc, costHtml, fmt } = H;
  const panel = document.createElement('div');
  panel.className = 'research-panel hud-panel hud-game';
  panel.hidden = true;
  hud.root.appendChild(panel);
  let sig = '';

  function render() {
    const w = hud.world;
    if (!w) return;
    const f = w.factions[0], T = f.tech || {}, R = f.research;
    const s2 = `${JSON.stringify(T)}|${R ? R.id + R.lvl : ''}|${Math.floor(f.res.metal / 20)}|${Math.floor(f.res.crystal / 20)}|${Math.floor(f.res.deut / 20)}|${document.documentElement.lang}`;
    if (s2 !== sig) {
      sig = s2;
      const rows = TECH_IDS.map((id) => {
        const L = T[id] || 0, max = L >= TECH_MAX;
        const c = max ? null : techCost(id, L + 1);
        const can = !max && !R && f.res.metal >= c.metal && f.res.crystal >= c.crystal && f.res.deut >= c.deut;
        const pips = Array.from({ length: TECH_MAX }, (_, i) => `<i class="${i < L ? 'on' : ''}"></i>`).join('');
        return `<div class="rs-row">
          <span class="rs-ico">${icon(ICO[id] || 'bolt')}</span>
          <div class="rs-main"><b>${esc(techName(id))}</b><span class="rs-pips">${pips}</span><small>${esc(techDesc(id))}</small>
            ${max ? '' : `<span class="rs-cost">${costHtml(c, f.res)} · ${fmt.time(techTime(L + 1))}</span>`}</div>
          <button class="btn-sm rs-go" data-tech="${id}"${can ? '' : ' disabled'}>${esc(max ? t('res.max') : t('res.go'))}</button>
        </div>`;
      }).join('');
      panel.innerHTML = `<header class="ph-head"><span>${esc(t('res.title'))}</span><button class="x" data-tech="close" title="${esc(t('hud.close'))}">${icon('close')}</button></header>
        <div class="rs-cur"><span class="rs-cur-t"></span><div class="bar"><i class="rs-bar"></i></div></div>
        <div class="rs-list">${rows}</div>`;
    }
    const cur = panel.querySelector('.rs-cur-t'), bar = panel.querySelector('.rs-bar');
    if (R) { cur.textContent = t('res.running', { name: techName(R.id), lvl: R.lvl }); bar.style.width = `${Math.round(100 * (1 - R.t / R.total))}%`; }
    else { cur.textContent = t('res.idle'); bar.style.width = '0%'; }
  }

  panel.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-tech]') : null;
    if (!el) return;
    const id = el.dataset.tech;
    if (id === 'close') { toggle(false); return; }
    const r = orderResearch(hud.world, 0, id);
    if (!r.ok) hud.toast(r.error, 'bad'); else { sig = ''; render(); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (panel.hidden) return;
    const tg = e.target;
    if (tg instanceof Element && (panel.contains(tg) || tg.closest('[data-act="research"]'))) return;
    toggle(false);
  });

  function toggle(on) {
    panel.hidden = on == null ? !panel.hidden : !on;
    if (!panel.hidden) { sig = ''; render(); }
  }
  /** small badge on the top-bar button: progress of the running research */
  function update() {
    const w = hud.world;
    if (!w || hud.screen !== 'play') return;
    if (!panel.hidden) render();
    const b = hud.root.querySelector('[data-act="research"]');
    if (b) {
      const R = w.factions[0].research;
      b.classList.toggle('busy', !!R);
      b.style.setProperty('--p', R ? String(1 - R.t / R.total) : '0');
    }
  }
  return { toggle, update, reset() { toggle(false); sig = ''; } };
}
