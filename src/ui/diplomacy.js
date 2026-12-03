// NOVARA 3D — phase 4: the diplomacy panel (top-bar handshake button) and the empires' offer cards.
// One card per known empire: leader, state (war / truce / alliance), attitude gauge, and the actions that make sense
// now (truce, alliance, gift, trade, tribute, break). Offers from the empires show as a small card with Yes / No.
import { t, addStrings } from '../core/i18n.js';
import { fogOn } from '../sim/fog.js';
import { PERSONA, dipOn, dipState, proposeTruce, proposeAlliance, giftTo, trade, tradeRate, demandTribute, breakPact, answerOffer } from '../sim/diplomacy.js';

addStrings({
  fr: {
    'dp.title': 'Diplomatie', 'dp.btn': 'Diplomatie', 'dp.unknown': 'Empire inconnu : explorez pour le rencontrer',
    'dp.att': 'Attitude', 'dp.truce': 'Proposer une trêve', 'dp.ally': 'Proposer une alliance', 'dp.gift': 'Offrir 200 métal',
    'dp.trade': 'Échanger 200 métal → {c} cristal', 'dp.tribute': 'Exiger un tribut', 'dp.break': 'Rompre le pacte',
    'dp.dead': 'Empire détruit', 'dp.yes': 'Accepter', 'dp.no': 'Refuser', 'dp.hint.ally': 'Allié : il vous défend et combat la Nuée ; sa domination est une victoire partagée.',
    'dp.hint.truce': 'Trêve : personne n’attaque personne. Commerce possible.', 'dp.hint.war': 'Guerre : cadeaux et force rendent l’empire plus conciliant.',
  },
  en: {
    'dp.title': 'Diplomacy', 'dp.btn': 'Diplomacy', 'dp.unknown': 'Unknown empire: explore to meet it',
    'dp.att': 'Attitude', 'dp.truce': 'Propose a truce', 'dp.ally': 'Propose an alliance', 'dp.gift': 'Give 200 metal',
    'dp.trade': 'Trade 200 metal → {c} crystal', 'dp.tribute': 'Demand tribute', 'dp.break': 'Break the pact',
    'dp.dead': 'Empire destroyed', 'dp.yes': 'Accept', 'dp.no': 'Refuse', 'dp.hint.ally': 'Ally: defends you and fights the Swarm; its domination is a shared victory.',
    'dp.hint.truce': 'Truce: nobody attacks anybody. Trade is possible.', 'dp.hint.war': 'War: gifts and strength make the empire more willing.',
  },
});

export function createDiplomacy(hud, H) {
  const { icon, esc } = H;
  const panel = document.createElement('div');
  panel.className = 'dip-panel hud-panel hud-game';
  panel.hidden = true;
  hud.root.appendChild(panel);
  const offerEl = document.createElement('div');
  offerEl.className = 'dip-offer hud-panel hud-game';
  offerEl.hidden = true;
  hud.root.appendChild(offerEl);
  let sig = '', osig = '';
  const W = () => hud.world;
  const met = (w, f) => !fogOn(w) || (w.fog && w.fog.met && w.fog.met[f.id]) || w.planets.some((p) => p.owner === f.id && p.known);

  function render() {
    const w = W();
    if (!w || !w.dip) return;
    const rows = w.factions.filter((f) => !f.player).map((f) => {
      const d = w.dip[f.id];
      if (!d) return '';
      if (!met(w, f)) return `<div class="dp-row unknown"><span class="dp-emb" style="--c:#667"></span><div class="dp-main"><b>?</b><small>${esc(t('dp.unknown'))}</small></div></div>`;
      if (!f.alive) return `<div class="dp-row dead"><span class="dp-emb" style="--c:${f.color}"></span><div class="dp-main"><b>${esc(f.name)}</b><small>${esc(t('dp.dead'))}</small></div></div>`;
      const st = d.state, att = Math.round(d.att);
      const btn = (act, label, dis) => `<button class="btn-sm" data-dp="${act}" data-f="${f.id}"${dis ? ' disabled' : ''}>${esc(label)}</button>`;
      const r = tradeRate(w, f.id);
      const acts = [
        st === 'war' ? btn('truce', t('dp.truce'), (d.askT || 0) > w.t) : '',
        st === 'truce' ? btn('ally', t('dp.ally'), (d.askT || 0) > w.t) : '',
        btn('gift', t('dp.gift'), w.factions[0].res.metal < 200),
        st !== 'war' ? btn('trade', t('dp.trade', { c: Math.round(200 * r) }), w.factions[0].res.metal < 200) : '',
        st === 'war' ? btn('tribute', t('dp.tribute'), (d.tributeT || 0) > w.t) : '',
        st !== 'war' ? btn('break', t('dp.break')) : '',
      ].join('');
      return `<div class="dp-row st-${st}">
        <span class="dp-emb" style="--c:${f.color}"></span>
        <div class="dp-main"><b>${esc(f.name)}</b><small>${esc(f.leader)} · <span class="dp-st">${esc(t(`dip.${st}`))}</span></small>
          <div class="dp-att"><span>${esc(t('dp.att'))}</span><div class="bar"><i style="width:${(att + 100) / 2}%;background:${att >= 0 ? '#5ef2e8' : '#ff6a7a'}"></i></div><b>${att > 0 ? '+' : ''}${att}</b></div>
          <small class="dp-hint">${esc(t(`dp.hint.${st}`))}</small>
          <div class="dp-acts">${acts}</div></div></div>`;
    }).join('');
    panel.innerHTML = `<header class="ph-head"><span>${esc(t('dp.title'))}</span><button class="x" data-dp="close" title="${esc(t('hud.close'))}">${icon('close')}</button></header><div class="dp-list">${rows}</div>`;
  }

  panel.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-dp]') : null;
    if (!b) return;
    const w = W(), a = b.dataset.dp, fid = Number(b.dataset.f);
    if (a === 'close') { toggle(false); return; }
    const fn = { truce: proposeTruce, ally: proposeAlliance, gift: giftTo, trade, tribute: demandTribute, break: breakPact }[a];
    if (!fn) return;
    const r = fn(w, fid);
    if (hud.scenes && hud.scenes.negotiation && (a === 'truce' || a === 'ally') && r && r.ok) hud.scenes.negotiation(fid, a);
    sig = ''; render();
  });
  offerEl.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-of]') : null;
    if (!b) return;
    const w = W(), fid = Number(b.dataset.f), yes = b.dataset.of === 'yes';
    const kind = w.dip[fid] && w.dip[fid].offer && w.dip[fid].offer.kind;
    answerOffer(w, fid, yes);
    if (yes && hud.scenes && hud.scenes.negotiation && (kind === 'truce' || kind === 'ally')) hud.scenes.negotiation(fid, kind);
    osig = ''; sig = '';
  });
  document.addEventListener('pointerdown', (e) => {
    if (panel.hidden) return;
    const tg = e.target;
    if (tg instanceof Element && (panel.contains(tg) || tg.closest('[data-act="diplomacy"]'))) return;
    toggle(false);
  });

  function toggle(on) {
    panel.hidden = on == null ? !panel.hidden : !on;
    if (!panel.hidden) { sig = ''; render(); }
  }
  function update() {
    const w = W();
    if (!w || hud.screen !== 'play') return;
    const btn = hud.root.querySelector('[data-act="diplomacy"]');
    if (btn) btn.hidden = !dipOn(w) || w.phase === 'colony';
    if (!dipOn(w) || !w.dip) { offerEl.hidden = true; return; }
    if (!panel.hidden) {
      const s2 = JSON.stringify(Object.values(w.dip).map((d) => [d.state, Math.round(d.att / 5)])) + Math.floor(w.factions[0].res.metal / 200) + document.documentElement.lang;
      if (s2 !== sig) { sig = s2; render(); }
    }
    // the first pending offer becomes a card
    let off = null;
    for (const k in w.dip) if (w.dip[k].offer) { off = { fid: +k, o: w.dip[k].offer }; break; }
    offerEl.hidden = !off || w.phase === 'colony';
    if (btn) btn.classList.toggle('busy', !!off);
    if (off) {
      const f = w.factions[off.fid];
      const k = `${off.fid}|${off.o.kind}|${document.documentElement.lang}`;
      if (k !== osig) {
        osig = k;
        const txt = off.o.kind === 'tribute' ? t('dip.offer.tribute', { f: f.name, m: off.o.m }) : t(`dip.offer.${off.o.kind}`, { f: f.name });
        offerEl.innerHTML = `<span class="dp-emb" style="--c:${f.color}"></span><div class="dp-main"><b>${esc(f.leader)}</b><small>${esc(txt)}</small>
          <div class="dp-acts"><button class="btn-sm good" data-of="yes" data-f="${off.fid}">${esc(t('dp.yes'))}</button><button class="btn-sm" data-of="no" data-f="${off.fid}">${esc(t('dp.no'))}</button></div></div>`;
      }
    }
    void PERSONA; void dipState;
  }
  return { toggle, update, reset() { toggle(false); sig = ''; osig = ''; } };
}
