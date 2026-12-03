// NOVARA 3D — phase 4 (2026-12-02): alliances and diplomacy. Pure JS, never imports three.js.
// Each AI empire has a personality and an attitude towards the player (-100..100) built from what the player does:
// attacks and captures make them angry, gifts and fair trade warm them up, a shared threat (the Swarm) and the
// player's strength weigh in. States: war -> truce (non-aggression: no fighting, no attacks) -> alliance (they also
// help: defend your worlds, fight the Swarm, and their domination counts as a shared victory).
// The player proposes, gifts, trades, demands tribute or breaks a pact; the empires make their own offers too.
// Off in story mode (it has its own pact) and with FEATURES.diplomacy === false.
import { FEATURES, dominationNeed } from '../config.js';
import { addStrings, t as tx } from '../core/i18n.js';
import { addEvent, notify } from './world.js';
import { issueOrder } from './units.js';
import { shipPower } from './combat.js';

addStrings({
  fr: {
    'dip.war': 'Guerre', 'dip.truce': 'Trêve', 'dip.ally': 'Alliance',
    'dip.truce.ok': '{f} accepte la trêve.', 'dip.truce.no': '{f} refuse la trêve.',
    'dip.ally.ok': '{f} rejoint votre alliance !', 'dip.ally.no': '{f} refuse l’alliance.',
    'dip.gift': 'Vous offrez {n} métal à {f}.', 'dip.trade': 'Échange avec {f} : {m} métal contre {c} cristal.',
    'dip.trade.no': '{f} refuse de commercer avec vous.', 'dip.tribute.ok': '{f} vous verse un tribut : +{m} métal, +{c} cristal.',
    'dip.tribute.no': '{f} refuse le tribut et vous déclare la guerre !', 'dip.break': 'Vous rompez le pacte avec {f}. Les autres empires s’en souviendront.',
    'dip.offer.truce': '{f} vous propose une trêve', 'dip.offer.ally': '{f} propose une alliance contre la Nuée',
    'dip.offer.tribute': '{f} exige un tribut de {m} métal',
    'dip.war.declared': '{f} vous déclare la guerre !', 'dip.betray': '{f} rompt son pacte avec vous !',
    'dip.help': '{f}, votre allié, envoie des renforts vers {p}',
    'dip.say.orion.yes': '« Les affaires sont les affaires. Marché conclu. »', 'dip.say.orion.no': '« Revenez avec une meilleure offre. »',
    'dip.say.vael.yes': '« La Reine accepte. Ne trahissez pas sa parole. »', 'dip.say.vael.no': '« La Reine ne traite pas avec les faibles. »',
    'dip.say.nyx.yes': '« Calcul favorable. Coopération initiée. »', 'dip.say.nyx.no': '« Probabilité de bénéfice insuffisante. »',
  },
  en: {
    'dip.war': 'War', 'dip.truce': 'Truce', 'dip.ally': 'Alliance',
    'dip.truce.ok': '{f} accepts the truce.', 'dip.truce.no': '{f} refuses the truce.',
    'dip.ally.ok': '{f} joins your alliance!', 'dip.ally.no': '{f} refuses the alliance.',
    'dip.gift': 'You give {n} metal to {f}.', 'dip.trade': 'Trade with {f}: {m} metal for {c} crystal.',
    'dip.trade.no': '{f} refuses to trade with you.', 'dip.tribute.ok': '{f} pays you tribute: +{m} metal, +{c} crystal.',
    'dip.tribute.no': '{f} refuses the tribute and declares war!', 'dip.break': 'You break the pact with {f}. The other empires will remember.',
    'dip.offer.truce': '{f} offers you a truce', 'dip.offer.ally': '{f} proposes an alliance against the Swarm',
    'dip.offer.tribute': '{f} demands a tribute of {m} metal',
    'dip.war.declared': '{f} declares war on you!', 'dip.betray': '{f} breaks its pact with you!',
    'dip.help': '{f}, your ally, sends reinforcements to {p}',
    'dip.say.orion.yes': '“Business is business. Deal.”', 'dip.say.orion.no': '“Come back with a better offer.”',
    'dip.say.vael.yes': '“The Queen accepts. Do not betray her word.”', 'dip.say.vael.no': '“The Queen does not deal with the weak.”',
    'dip.say.nyx.yes': '“Favourable computation. Cooperation initiated.”', 'dip.say.nyx.no': '“Insufficient probability of benefit.”',
  },
});

// greed: likes gifts and trade; honor: keeps pacts, hates betrayal; fear: respects strength
export const PERSONA = {
  1: { key: 'orion', greed: 0.9, honor: 0.35, fear: 0.5 },
  2: { key: 'vael', greed: 0.4, honor: 0.95, fear: 0.3 },
  3: { key: 'nyx', greed: 0.5, honor: 0.6, fear: 0.85 },
};
export const dipOn = (w) => FEATURES.diplomacy !== false && !w.story;

export function initDiplomacy(w) {
  w.dip = {};
  for (const f of w.factions) if (!f.player) w.dip[f.id] = { att: -10, state: 'war', since: 0, offer: null, nextOfferT: 200 + f.id * 70, helpT: 0, betrayed: 0 };
}
const D = (w, fid) => w.dip && w.dip[fid];
export const dipState = (w, fid) => (D(w, fid) ? D(w, fid).state : 'war');
export const dipSay = (fid, yes) => tx(`dip.say.${(PERSONA[fid] || PERSONA[1]).key}.${yes ? 'yes' : 'no'}`);

function power(w, fid) { let s = 0; for (const x of w.ships) if (!x.dead && x.owner === fid) s += shipPower(x) || 0; return s + 400 * w.planets.filter((p) => p.owner === fid).length; }
/** what the empire weighs before it answers (attitude + fear of the player + the Swarm) */
function mood(w, fid) {
  const d = D(w, fid), P = PERSONA[fid] || PERSONA[1];
  const ratio = power(w, 0) / Math.max(1, power(w, fid));
  let m = d.att + P.fear * 30 * Math.min(2, ratio - 1);
  if (w.swarm && w.swarm.state === 'active') m += 20;
  return m;
}

function setState(w, fid, st) {
  const d = D(w, fid);
  d.state = st; d.since = w.t;
  const f = w.factions[fid];
  if (!f.ai) f.ai = {};
  f.ai.pact = st !== 'war';        // combat.js / ai.js read it: no fighting, no attacks on the player
  f.ai.ally = st === 'ally';       // combat.js: an ally's domination is a shared victory
  addEvent(w, { type: 'diplomacy', fid, state: st });
}

function reply(w, fid, yes, key) {
  const f = w.factions[fid];
  notify(w, `${tx(key, { f: f.name })} ${dipSay(fid, yes)}`, yes ? 'good' : 'warn', 0, 'dip');
  addEvent(w, { type: 'dipReply', fid, yes, key });
  return { ok: yes, text: `${tx(key, { f: f.name })} ${dipSay(fid, yes)}` };
}

/* ---------- player actions ---------- */
export function proposeTruce(w, fid) {
  const d = D(w, fid);
  if (!d || d.state !== 'war' || (d.askT || 0) > w.t) return { ok: false, text: '' };
  d.askT = w.t + 30;
  const yes = mood(w, fid) >= 5;
  if (yes) setState(w, fid, 'truce'); else d.att -= 3;
  return reply(w, fid, yes, yes ? 'dip.truce.ok' : 'dip.truce.no');
}
export function proposeAlliance(w, fid) {
  const d = D(w, fid);
  if (!d || d.state !== 'truce' || (d.askT || 0) > w.t) return { ok: false, text: '' };
  d.askT = w.t + 30;
  const yes = mood(w, fid) >= 45 && w.t - d.since > 30;
  if (yes) setState(w, fid, 'ally'); else d.att -= 2;
  return reply(w, fid, yes, yes ? 'dip.ally.ok' : 'dip.ally.no');
}
export function giftTo(w, fid, n = 200) {
  const d = D(w, fid), f0 = w.factions[0];
  if (!d || f0.res.metal < n) return { ok: false, text: '' };
  f0.res.metal -= n; w.factions[fid].res.metal += n;
  d.att = Math.min(100, d.att + (n / 200) * (8 + 10 * (PERSONA[fid] || PERSONA[1]).greed));
  const text = tx('dip.gift', { n, f: w.factions[fid].name });
  notify(w, text, 'info', 0, 'dip');
  return { ok: true, text };
}
/** metal -> crystal; the rate improves with attitude (war: no trade) */
export function tradeRate(w, fid) { const d = D(w, fid); if (!d || d.state === 'war') return 0; return 0.35 + 0.25 * Math.max(0, d.att) / 100 + (d.state === 'ally' ? 0.1 : 0); }
export function trade(w, fid, m = 200) {
  const r = tradeRate(w, fid), f0 = w.factions[0];
  if (!r) return reply(w, fid, false, 'dip.trade.no');
  if (f0.res.metal < m) return { ok: false, text: '' };
  const c = Math.round(m * r);
  f0.res.metal -= m; f0.res.crystal += c; w.factions[fid].res.metal += m;
  D(w, fid).att = Math.min(100, D(w, fid).att + 2);
  const text = tx('dip.trade', { f: w.factions[fid].name, m, c });
  notify(w, text, 'good', 0, 'dip');
  return { ok: true, text };
}
export function demandTribute(w, fid) {
  const d = D(w, fid);
  if (!d || (d.tributeT || 0) > w.t) return { ok: false, text: '' };
  d.tributeT = w.t + 180;   // audit: once every 3 minutes, not a metal tap
  const ratio = power(w, 0) / Math.max(1, power(w, fid)), P = PERSONA[fid] || PERSONA[1];
  const yes = ratio > 1.6 && ratio * P.fear > 1.2 && w.factions[fid].res.metal > 200;
  if (yes) {
    const f = w.factions[fid], m = Math.round(Math.min(500, f.res.metal * 0.3)), c = Math.round(Math.min(300, f.res.crystal * 0.3));
    f.res.metal -= m; f.res.crystal -= c; w.factions[0].res.metal += m; w.factions[0].res.crystal += c;
    d.att -= 15;
    const text = tx('dip.tribute.ok', { f: f.name, m, c });
    notify(w, text, 'good', 0, 'dip');
    return { ok: true, text };
  }
  d.att -= 25;
  if (d.state !== 'war') setState(w, fid, 'war');
  return reply(w, fid, false, 'dip.tribute.no');
}
export function breakPact(w, fid) {
  const d = D(w, fid);
  if (!d || d.state === 'war') return { ok: false, text: '' };
  setState(w, fid, 'war');
  d.att -= 60;
  for (const k in w.dip) if (+k !== fid) w.dip[k].att -= 25 * (PERSONA[k] || PERSONA[1]).honor;   // everybody remembers
  const text = tx('dip.break', { f: w.factions[fid].name });
  notify(w, text, 'warn', 0, 'dip');
  return { ok: true, text };
}

/* ---------- offers from the empires (the HUD shows them as a card with two answers) ---------- */
export function answerOffer(w, fid, accept) {
  const d = D(w, fid);
  if (!d || !d.offer) return;
  const o = d.offer; d.offer = null;
  if (o.kind === 'truce' && accept) setState(w, fid, 'truce');
  else if (o.kind === 'ally' && accept) setState(w, fid, 'ally');
  else if (o.kind === 'tribute') {
    if (accept && w.factions[0].res.metal >= o.m) { w.factions[0].res.metal -= o.m; w.factions[fid].res.metal += o.m; d.att += 10; }
    else { d.att -= 20; if (d.state !== 'war') setState(w, fid, 'war'); notify(w, tx('dip.war.declared', { f: w.factions[fid].name }), 'bad', 0, 'dip'); }
  }
  if (!accept && o.kind !== 'tribute') d.att -= 5;
}

/* ---------- step ---------- */
const seen = new WeakMap();
export function stepDiplomacy(w, dt) {
  if (!w.dip || !dipOn(w) || w.phase === 'colony') return;
  // attitude from this step's events: attacks on their ships and planets
  for (const e of w.events) {
    if (seen.has(e)) continue; seen.set(e, 1);
    if (e.type === 'kill' && e.killerOwner === 0 && D(w, e.victimOwner)) D(w, e.victimOwner).att -= 1.5;
    else if (e.type === 'captured' && e.owner === 0 && D(w, e.prev)) D(w, e.prev).att -= 25;
    else if (e.type === 'kill' && e.killerOwner === -2 && e.victimOwner === 0) for (const k in w.dip) w.dip[k].att += 0.3;   // shared suffering
  }
  for (const k in w.dip) {
    const fid = +k, d = w.dip[k], f = w.factions[fid];
    if (!f || !f.alive) continue;
    d.att = Math.max(-100, Math.min(100, d.att + dt * (d.state === 'war' ? 0.01 : 0.04)));   // time heals a little
    // a low-honour empire may betray a pact when it feels strong
    if (d.state !== 'war' && d.att < -30 && (PERSONA[fid] || PERSONA[1]).honor < 0.5) {
      setState(w, fid, 'war');
      notify(w, tx('dip.betray', { f: f.name }), 'bad', 0, 'dip');
    }
    // their offers, every few minutes
    if (!d.offer && w.t > d.nextOfferT) {
      d.nextOfferT = w.t + 150 + fid * 20;
      const m = mood(w, fid);
      if (d.state === 'war' && m > 0) d.offer = { kind: 'truce', t: w.t };
      else if (d.state === 'truce' && w.swarm && w.swarm.state === 'active' && m > 30) d.offer = { kind: 'ally', t: w.t };
      else if (d.state === 'war' && power(w, fid) > power(w, 0) * 1.8 && w.factions[0].res.metal > 300) d.offer = { kind: 'tribute', m: 250, t: w.t };
      if (d.offer) addEvent(w, { type: 'dipOffer', fid, kind: d.offer.kind });
    }
    if (d.offer && w.t - d.offer.t > 45) answerOffer(w, fid, false);   // no answer = no
    // allies help: defend a threatened world of the player, hunt the Swarm nest
    if (d.state === 'ally') {
      d.helpT -= dt;
      if (d.helpT <= 0) {
        d.helpT = 20;
        const idle = w.ships.filter((s) => !s.dead && s.owner === fid && !s.noAI && (!s.order || s.order.type === 'idle' || s.order.type === 'defend'));
        if (idle.length >= 4) {
          const mine = w.planets.filter((p) => p.owner === 0);
          const threatened = mine.find((p) => w.ships.some((s) => !s.dead && s.owner !== 0 && s.owner !== fid && dipState(w, s.owner) !== 'ally' && (s.pos.x - p.pos.x) ** 2 + (s.pos.z - p.pos.z) ** 2 < 150 * 150));
          const nest = w.swarm && w.swarm.state === 'active' ? w.shipsById.get(w.swarm.nestId) : null;
          const send = idle.slice(0, Math.ceil(idle.length / 2)).map((s) => s.id);
          if (threatened) { issueOrder(w, send, { type: 'defend', planetId: threatened.id }); notify(w, tx('dip.help', { f: f.name, p: threatened.name }), 'good', 0, 'dip'); }
          else if (nest && !nest.dead) issueOrder(w, send, { type: 'attack', shipId: nest.id });
        }
      }
    }
  }
}

/** an allied empire reaching domination is a shared victory (combat.js asks) */
export function alliedWith(w, fid) { return !!(w.dip && w.dip[fid] && w.dip[fid].state === 'ally' && dipOn(w)); }
export { dominationNeed };
