// NOVARA 3D — mode histoire : ÆON, nœuds, ordres, choix-clés et fins (ENGAGE.md §8). Pur JS, sans three.
// Le profil (cycles, fins vues) vit dans localStorage ; l'état de la partie vit dans w.story.
// Toute étape est protégée par try/catch : une erreur ne doit jamais casser la simulation.
import { issueOrder } from '../sim/units.js';
import { rng } from '../core/util.js';
import { LINES, ENDINGS, ORDER_DEFS, ORDER_SEQ, KEY_CARD, BOUCLE_CARD, CHOICES } from './lines.js';
import { getLang, addStrings, t } from '../core/i18n.js';

addStrings({
  fr: {
    'story.err.none': "Aucun choix d'ÆON en attente",
    'story.sunAlarm': 'ALERTE : trop près du soleil ! Éloignez-vous (5 s)',
    'story.err.choice': 'Choix invalide',
    'story.err.generic': 'Erreur ÆON',
    'story.ending.hidden': '???',
    'story.ending.secret': 'Fin secrète.',
    'story.home.default': 'Novara Prime',
  },
  en: {
    'story.err.none': 'No ÆON choice is pending',
    'story.sunAlarm': 'WARNING: too close to the sun! Pull away (5 s)',
    'story.err.choice': 'Invalid choice',
    'story.err.generic': 'ÆON error',
    'story.ending.hidden': '???',
    'story.ending.secret': 'Secret ending.',
    'story.home.default': 'Novara Prime',
  },
});

const STORE_KEY = 'novara3d_story';
const LINE_GAP = 6;               // s entre deux répliques (sauf priorité >= 2)
const QUEUE_MAX = 8;
const SILENCE_S = 180;            // aucune action du joueur pendant ce temps → fin « Le Silence »
const NUDGES = [[45, 'idle.1'], [100, 'idle.2'], [150, 'idle.3']];
const DEFY_MAX = 3;               // désobéissances avant « Insubordination »
const KEY_TIMEOUT = 60;           // s avant le choix par défaut du choix-clé
const BOUCLE_TIMEOUT = 120;
const HOME_LEASH = 300, HOME_MAX = 3;
const FORBID_R = 200;
const PACT_PLANET_R = 260, PACT_SHIP_R = 220, PACT_PERIOD = 1;
const ORION_KILLS_MAX = 12;       // pertes infligées à Orion par le joueur qui rompent la trêve
const SUN_R = 80;                 // « Icare » : pilote à moins de 80 du centre (units.js épingle les vaisseaux à ~71)
const SUN_WARN = 130;
const ICARE_HOLD = 5;             // s passées dans cette zone (2 → 5 : le pilotage rapide y entrait par accident)
const INTRO_END = 15;             // s avant le premier ordre (une fois l'intro lue)

/* ---------- profil ---------- */
function freshProfile() {
  return { cycle: 1, flags: {}, endings: {}, stats: { obeyed: 0, defied: 0, runs: 0 } };
}

function storage() {
  try { return globalThis.localStorage || null; } catch (e) { return null; }
}

/** Profil persistant : { cycle, flags, endings:{id:true}, stats }. Ne lève jamais. */
export function loadProfile() {
  const p = freshProfile();
  try {
    const ls = storage();
    const raw = ls ? ls.getItem(STORE_KEY) : null;
    if (!raw) return p;
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return p;
    p.cycle = Math.max(1, Math.min(9999, Math.floor(Number(d.cycle)) || 1));
    if (d.flags && typeof d.flags === 'object') p.flags = { ...d.flags };
    if (d.endings && typeof d.endings === 'object') p.endings = { ...d.endings };
    if (d.stats && typeof d.stats === 'object') p.stats = { ...p.stats, ...d.stats };
  } catch (e) { /* profil illisible : on repart de zéro */ }
  return p;
}

export function saveProfile(p) {
  try {
    const ls = storage();
    if (ls && p) ls.setItem(STORE_KEY, JSON.stringify(p));
  } catch (e) { /* stockage indisponible (navigation privée, quota) */ }
}

/* ---------- helpers ---------- */
function push(w, ev) { if (w.events.length < 4000) w.events.push(ev); }
function homeOf(w) {
  const f = w.factions[0];
  return f && f.homeId >= 0 ? w.planets[f.homeId] || null : null;
}
function d2(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z; return dx * dx + dy * dy + dz * dz; }
function fill(text, names) {
  return text.replace(/\{(\w+)\}/g, (m, k) => (names[k] != null ? String(names[k]) : m));
}
function seenCount(endings) {
  let n = 0;
  for (const id of Object.keys(endings || {})) if (id !== 'vraie' && endings[id]) n++;
  return n;
}
/** Titre de la dernière fin vue, dans la langue courante (identifiant mémorisé, sinon titre enregistré). */
function lastEndingTitle(profile) {
  const f = profile.flags || {};
  const def = f.lastEndingId && ENDINGS[f.lastEndingId];
  if (def) return pick(def, 'title');
  return f.lastEnding || '';
}

/* ---------- langue ---------- */
/** Langue courante, lue au moment de l'émission. */
const isEn = () => getLang() === 'en';
/** Version de la langue courante : bi(fr, en). Retombe sur le français si la version anglaise manque. */
function bi(fr, en) { return isEn() && en != null && en !== '' ? en : fr; }
/** Champ bilingue d'une donnée : pick(def, 'title') lit def.title ou def.titleEn. */
function pick(o, k) { return bi(o[k], o[k + 'En']); }

/* ---------- répliques ---------- */
/** Textes d'une réplique dans les deux langues (la langue est choisie à l'émission, pas à la création). */
function lineTexts(l, names) { return { fr: fill(l.t, names), en: fill(l.en || l.t, names) }; }
function speakerTexts(l) { return { fr: l.sp || null, en: l.spEn || l.sp || null }; }

/** Choisit une réplique de la clé : humeur et cycle filtrent, les répliques déjà dites sont évitées. */
function pickLine(st, key) {
  const pool = LINES[key];
  if (!pool || !pool.length) return null;
  let cand = null;
  for (let pass = 0; pass < 3 && !cand; pass++) {
    const list = [];
    for (const l of pool) {
      if (l.c && st.cycle < l.c) continue;
      if (pass === 0 && l.m && l.m !== st.mood) continue;
      if (pass < 2 && st.said[l.t]) continue;
      list.push(l);
    }
    if (list.length) cand = list;
  }
  if (!cand) cand = pool;
  const l = cand[Math.floor(st.rnd() * cand.length)] || cand[0];
  st.said[l.t] = true;
  return l;
}

function enqueue(st, item) {
  const q = st.queue;
  let i = q.length;
  while (i > 0 && q[i - 1].p < item.p) i--;
  q.splice(i, 0, item);
  if (q.length > QUEUE_MAX) q.pop();
}

/** Met une réplique de ÆON en file. Retourne son texte (ou null si muet / inconnue). */
function say(w, st, key, names, opts) {
  if (st.silent) return null;
  const l = pickLine(st, key);
  if (!l) return null;
  const tx = lineTexts(l, Object.assign({}, st.names, names || {}));
  enqueue(st, { tx, mood: l.m || null, p: (opts && opts.p) || l.p || 1, id: key, sp: speakerTexts(l) });
  return bi(tx.fr, tx.en);
}

/** Émet au plus une réplique toutes les LINE_GAP secondes (priorité >= 2 : tout de suite). */
function flushLines(w, st) {
  const q = st.queue;
  if (!q.length) return;
  const head = q[0];
  if (head.p < 2 && w.t - st.lastLineT < LINE_GAP) return;
  q.shift();
  st.lastLineT = w.t;
  st.emitN++;
  let tx = head.tx, mood = head.mood || st.mood, id = head.id;
  // cycle 3 et plus : de temps en temps, ÆON « bégaie » (répliques brisées, humeur brisée)
  if (st.cycle >= 3 && st.emitN % 3 === 0 && head.p < 2 && /^(idle|planet|wake|sun)/.test(id)) {
    const g = pickLine(st, 'glitch');
    if (g) { tx = lineTexts(g, st.names); mood = 'brisé'; id = 'glitch'; }
  }
  push(w, { type: 'narrator', text: bi(tx.fr, tx.en), mood, priority: head.p, id, speaker: bi(head.sp.fr, head.sp.en) || 'ÆON' });
}

function updateMood(st) {
  let m = 'calme';
  if (st.cold) m = 'agacé';
  if (st.obeyed >= 2 && st.defied === 0) m = 'complice';
  if (st.defied === 1) m = 'agacé';
  if (st.defied >= 2) m = 'inquiet';
  if (st.idleT >= 90) m = 'inquiet';
  st.mood = m;
}

/* ---------- observation du monde ---------- */
/** Lit les événements nouveaux depuis le dernier pas (main.js ne les vide qu'après la frame). */
function scanEvents(w, st) {
  const ev = w.events;
  let i = st._ei;
  if (i > ev.length || (i > 0 && ev[i - 1] !== st._le)) i = 0;
  for (; i < ev.length; i++) {
    const e = ev[i];
    if (!e) continue;
    if (e.type === 'built') {
      if (e.owner === 0) st._built++;
    } else if (e.type === 'kill') {
      if (e.killerOwner === 0 && e.victimOwner === 1 && e.killerId != null) {
        st._orionKills++;
        if (st._orionKills >= ORION_KILLS_MAX) breakPact(w, st);
      }
    } else if (e.type === 'captured') {
      if (e.prev === 1 && e.owner === 0) breakPact(w, st);
      if (e.prev === 0 && e.owner !== 0) say(w, st, 'planet.lost');
    }
  }
  st._ei = ev.length;
  st._le = ev.length ? ev[ev.length - 1] : null;
}

/**
 * Détecte les actions du joueur : sélection, nouvelle file de production, nouvel ordre donné à un
 * vaisseau (identité de l'objet order changée hors « idle »), changement de pilote. Retourne true si action.
 */
function detectActions(w, st) {
  let act = false;
  const sel = w.selection;
  const n = sel && sel.ships ? sel.ships.size : 0;
  let h = 0;
  if (sel && sel.ships) for (const id of sel.ships) h = (h * 31 + id) % 1000000007;
  const pl = sel ? sel.planetId : null;
  if (n !== st._selN || h !== st._selH || pl !== st._selP) act = true;
  st._selN = n; st._selH = h; st._selP = pl;

  for (let i = 0; i < w.ships.length; i++) {
    const s = w.ships[i];
    if (s.owner !== 0 || s.dead) continue;
    const prev = st._ord.get(s);
    if (prev !== undefined && prev !== s.order && s.order && s.order.type !== 'idle') act = true;
    st._ord.set(s, s.order);
  }

  for (const p of w.planets) {
    if (p.owner !== 0) continue;
    for (const q of p.queue) {
      if (!st._q.has(q)) { st._q.add(q); st._newQ++; act = true; }
    }
  }

  const pid = w.pilotId == null ? null : w.pilotId;
  if (pid !== st._pilot) { st._pilot = pid; act = true; }
  return act;
}

function anyPlayerShipNear(w, pos, r) {
  const r2 = r * r;
  for (const s of w.ships) if (!s.dead && s.owner === 0 && d2(s.pos, pos) <= r2) return true;
  return false;
}
function countPlayerBeyond(w, pos, r) {
  const r2 = r * r;
  let n = 0;
  for (const s of w.ships) if (!s.dead && s.owner === 0 && d2(s.pos, pos) > r2) n++;
  return n;
}
function nearPlayer(w, pos) {
  for (const p of w.planets) {
    if (p.owner === 0 && d2(p.pos, pos) <= PACT_PLANET_R * PACT_PLANET_R) return true;
  }
  return anyPlayerShipNear(w, pos, PACT_SHIP_R);
}

/* ---------- ordres ---------- */
function targetFor(w, kind, home) {
  if (!home || !kind) return null;
  const want = kind === 'neutral' ? -1 : 1;
  let best = null, bd = Infinity;
  for (const p of w.planets) {
    if (kind === 'neutral' ? p.owner !== -1 : p.owner !== want) continue;
    const dd = d2(p.pos, home.pos);
    if (dd < bd) { bd = dd; best = p; }
  }
  if (!best && kind === 'orion') {
    for (const p of w.planets) {
      if (p.owner <= 0) continue;
      const dd = d2(p.pos, home.pos);
      if (dd < bd) { bd = dd; best = p; }
    }
  }
  return best;
}

/** Passe à l'ordre suivant de la séquence du cycle (ordres sans cible possible sont sautés). */
function nextOrder(w, st) {
  const home = homeOf(w);
  while (st.orderIdx < ORDER_SEQ.length) {
    const id = ORDER_SEQ[st.orderIdx];
    const def = ORDER_DEFS[id];
    if (def.cycleMin && st.cycle < def.cycleMin) { st.orderIdx++; continue; }
    const target = def.target ? targetFor(w, def.target, home) : null;
    if (def.target && !target) { st.orderIdx++; continue; }
    const names = target ? { near: target.name, forbid: target.name } : {};
    const o = {
      id, kind: def.kind, hidden: !!def.hidden, planetId: target ? target.id : -1, name: target ? target.name : '',
      deadlineT: def.limit ? w.t + def.limit : Infinity, holdT: def.hold || 0, hold: 0,
      built0: st._built, q0: st._newQ, text: '',
    };
    const text = say(w, st, 'order.' + id + '.issue', names);
    o.text = def.hidden ? '' : (text || '');
    st.order = o;
    st.lastOrder = id;
    st.ordersGiven++;
    return;
  }
  st.order = null;
  st.node = 'key';
}

function orderDone(w, st) {
  const o = st.order;
  st.obeyed++;
  say(w, st, 'order.' + o.id + '.done', { forbid: o.name, near: o.name });
  st.order = null;
  st.orderIdx++;
  nextOrder(w, st);
}

function orderFail(w, st, why) {
  const o = st.order;
  st.defied++;
  const key = why === 'timeout' ? 'order.' + o.id + '.timeout' : 'order.' + o.id + '.defy';
  say(w, st, key, { forbid: o.name, near: o.name });
  st.order = null;
  st.orderIdx++;
  if (st.defied === DEFY_MAX - 1) say(w, st, 'insub.warn');
  if (checkDefiance(w, st)) return;
  nextOrder(w, st);
}

/** Vérifie l'ordre en cours. Violation = défaite de l'ordre ; tenir assez longtemps = obéissance. */
function runOrder(w, st, dt) {
  const o = st.order;
  if (!o) { st.node = 'key'; return; }
  if (o.kind === 'capture') {
    const p = w.planets[o.planetId];
    if (p && p.owner === 0) return orderDone(w, st);
    if (w.t >= o.deadlineT) return orderFail(w, st, 'timeout');
    return;
  }
  if (o.kind === 'build') {
    if (st._built > o.built0) return orderDone(w, st);
    if (w.t >= o.deadlineT) return orderFail(w, st, 'timeout');
    return;
  }
  let violated = false;
  if (o.kind === 'forbid') {
    const p = w.planets[o.planetId];
    violated = !!p && anyPlayerShipNear(w, p.pos, FORBID_R);
  } else if (o.kind === 'home') {
    const h = homeOf(w);
    violated = !!h && countPlayerBeyond(w, h.pos, HOME_LEASH) >= HOME_MAX;
  } else if (o.kind === 'quiet') {
    violated = st._newQ > o.q0;
  }
  if (violated) return orderFail(w, st, 'defy');
  o.hold += dt;
  if (o.hold >= o.holdT) orderDone(w, st);
}

/* ---------- choix-clés ---------- */
function choiceOf(key) {
  const c = CHOICES[key];
  return { label: pick(c, 'label'), hint: pick(c, 'hint'), key };
}

function openKey(w, st) {
  const choices = [choiceOf('negotiate'), choiceOf('defy'), choiceOf('cut')];
  if (seenCount(st.profile.endings) >= 4) choices.push(choiceOf('vraie'));
  w.pendingEvent = {
    id: 'story.key.' + st.cycle, source: 'story', kind: 'key',
    title: pick(KEY_CARD, 'title'), text: pick(KEY_CARD, 'text'), choices,
    expiresT: w.t + KEY_TIMEOUT, defaultChoice: 0,
  };
  push(w, { type: 'storyEvent', phase: 'open', id: w.pendingEvent.id });
  say(w, st, 'key.open');
}

function openBoucle(w, st) {
  w.pendingEvent = {
    id: 'story.boucle.' + st.cycle, source: 'story', kind: 'boucle',
    title: pick(BOUCLE_CARD, 'title'), text: pick(BOUCLE_CARD, 'text'),
    choices: [choiceOf('breakLoop'), choiceOf('continue')],
    expiresT: w.t + BOUCLE_TIMEOUT, defaultChoice: 1,
  };
  push(w, { type: 'storyEvent', phase: 'open', id: w.pendingEvent.id });
  say(w, st, 'boucle.offer');
}

function setPact(w, on) {
  const f = w.factions[1];
  if (!f) return;
  if (!f.ai) f.ai = {};
  f.ai.pact = on;
}

function breakPact(w, st) {
  if (!st.flags.negotiated || st.flags.pactBroken) return;
  st.flags.pactBroken = true;
  setPact(w, false);
  say(w, st, 'pact.broken');
}

/** Applique un choix (joueur ou délai). Retourne le texte de réaction de ÆON. */
function applyChoice(w, st, pe, idx) {
  const c = pe.choices[idx];
  w.pendingEvent = null;
  push(w, { type: 'storyEvent', phase: 'resolved', id: pe.id, choice: idx });
  let text = '';
  switch (c.key) {
    case 'negotiate':
      st.flags.negotiated = true;
      setPact(w, true);
      st.node = 'free';
      text = say(w, st, 'key.negotiate') || '';
      break;
    case 'defy':
      st.flags.openWar = true;
      st.node = 'free';
      st.defied++;
      text = say(w, st, 'key.defy') || '';
      break;
    case 'cut':
      text = say(w, st, 'key.cut') || '';
      st.flags.cut = true;
      st.silent = true;
      st.node = 'free';
      st.defied++;
      break;
    case 'vraie':
      endEnding(w, st, 'vraie', 0);
      return pick(ENDINGS.vraie, 'text');
    case 'breakLoop':
      endEnding(w, st, 'boucle', 0);
      return pick(ENDINGS.boucle, 'text');
    case 'continue':
      st.flags.loopRefused = true;
      text = say(w, st, 'boucle.continue') || '';
      break;
    default: break;
  }
  if (c.key === 'defy' || c.key === 'cut') checkDefiance(w, st);
  return text;
}

/* ---------- fins ---------- */
/** Termine la partie : w.outcome.ending, profil (cycle+1, fin vue, stats), sauvegarde. Une seule fois. */
function endEnding(w, st, id, winner) {
  const def = ENDINGS[id];
  if (!def || st.ended) return;
  st.ended = id;
  st.silent = false;
  const ending = { id, title: pick(def, 'title'), text: pick(def, 'text') };
  if (w.outcome) w.outcome.ending = ending;
  else w.outcome = { winner, t: w.t, ending };
  w.pendingEvent = null;
  const key = 'ending.' + id;
  const l = pickLine(st, key);
  const lt = l ? lineTexts(l, st.names) : null;
  push(w, { type: 'narrator', text: lt ? bi(lt.fr, lt.en) : ending.text, mood: st.mood, priority: 3, id: key, speaker: 'ÆON' });

  const p = st.profile;
  p.cycle = (p.cycle | 0) + 1;
  p.endings = { ...p.endings, [id]: true };
  p.stats = {
    ...p.stats,
    obeyed: (p.stats.obeyed | 0) + st.obeyed,
    defied: (p.stats.defied | 0) + st.defied,
    runs: (p.stats.runs | 0) + 1,
  };
  p.flags = { ...p.flags, lastEnding: def.title, lastEndingId: id };
  saveProfile(p);
}

/** true si la désobéissance a déclenché « Insubordination ». */
function checkDefiance(w, st) {
  if (st.ended || st.defied < DEFY_MAX) return false;
  endEnding(w, st, 'insubordination', -1);
  return true;
}

/** Victoire/défaite décidée par le combat : fin selon le bilan. */
function finishFromCombat(w, st) {
  if (st.ended) return;
  if (w.outcome.winner === 0) endEnding(w, st, st.defied > 0 ? 'rebellion' : 'commandant', 0);
  else endEnding(w, st, 'cendres', -1);
}

/* ---------- nœuds ---------- */
function runNode(w, st, dt) {
  switch (st.node) {
    case 'wake':
      if (w.t >= INTRO_END && st.queue.length === 0) { st.node = 'order'; nextOrder(w, st); }
      break;
    case 'order':
      runOrder(w, st, dt);
      break;
    case 'key':
      if (!w.pendingEvent) openKey(w, st);
      break;
    default:
      break;
  }
}

function nudges(w, st) {
  if (st.silent || st.node === 'wake') return;
  for (const [t, key] of NUDGES) {
    if (st.idleT >= t && !st.nudged[key]) { st.nudged[key] = true; say(w, st, key); }
  }
}

/** Trêve : les vaisseaux d'Orion proches des planètes du joueur reçoivent un ordre d'arrêt. */
function pactTick(w, st) {
  if (st.ended || !st.flags.negotiated || st.flags.pactBroken) return;
  if (w.t < st._pactT) return;
  st._pactT = w.t + PACT_PERIOD;
  const f1 = w.factions[1];
  if (!f1 || !f1.alive) return;
  const ids = [];
  for (const s of w.ships) {
    if (s.dead || s.owner !== 1) continue;
    if (nearPlayer(w, s.pos)) ids.push(s.id);
  }
  if (!ids.length) return;
  issueOrder(w, ids, { type: 'stop' });
  for (const id of ids) {
    const s = w.shipsById.get(id);
    if (s) s.targetId = null;
  }
  if (!st._pactSaid) { st._pactSaid = true; say(w, st, 'pact.hold'); }
}

/** « Icare » : un vaisseau piloté reste trop longtemps près du soleil. */
function checkIcare(w, st, dt) {
  if (st.ended) return;
  const s = w.pilotId != null ? w.shipsById.get(w.pilotId) : null;
  if (!s || s.dead) { st._sunT = 0; return; }
  const r = Math.hypot(s.pos.x, s.pos.y || 0, s.pos.z);   // en 3D : passer au-dessus du soleil n'est pas s'y jeter
  if (r < SUN_WARN && !st._sunWarned) { st._sunWarned = true; say(w, st, 'sun.warn'); }
  if (r >= SUN_WARN) st._sunWarned = false;                  // nouvel avertissement à chaque approche
  if (r < SUN_R) {
    if (!st._sunT) push(w, { type: 'notify', text: t('story.sunAlarm'), kind: 'bad', factionId: 0 });
    st._sunT += dt;
    if (st._sunT >= ICARE_HOLD) endEnding(w, st, 'icare', -1);
  } else st._sunT = 0;
}

/** Choix de ÆON ouvert depuis trop longtemps : on applique le choix par défaut. */
function checkPending(w, st) {
  const pe = w.pendingEvent;
  if (pe && pe.source === 'story' && w.t >= pe.expiresT) applyChoice(w, st, pe, pe.defaultChoice | 0);
}

function otherAIsDead(w) {
  for (const f of w.factions) if (f.id >= 2 && f.alive) return false;
  return true;
}

function checkEndings(w, st) {
  if (st.ended) return;
  if (st.idleT >= SILENCE_S) { endEnding(w, st, 'silence', -1); return; }
  if (st.flags.negotiated && !st.flags.pactBroken) {
    const f1 = w.factions[1];
    if (f1 && f1.alive && otherAIsDead(w)) endEnding(w, st, 'pacte', 0);
  }
}

/* ---------- API ---------- */

/** Démarre le suivi ÆON pour cette partie (main.js, juste après createWorld en mode histoire). */
export function initStory(w) {
  const profile = loadProfile();
  const endings = profile.endings;
  const cycle = profile.cycle;
  const home = homeOf(w);
  const names = { home: home ? home.name : t('story.home.default'), cycle: String(cycle), last: lastEndingTitle(profile) };
  const seed = ((w.seed | 0) ^ Math.imul(cycle, 2654435761)) >>> 0;
  const st = {
    cycle, node: 'wake', flags: { ...profile.flags }, ordersGiven: 0, lastOrder: null, mood: 'calme', idleT: 0,
    obeyed: 0, defied: 0, orderIdx: 0, order: null, queue: [], lastLineT: -99, emitN: 0,
    said: {}, nudged: {}, names, profile, rnd: rng(seed || 1),
    ended: null, silent: false, cold: !!endings.insubordination, hudCut: !!endings.rebellion,
    _ei: 0, _le: null, _built: 0, _newQ: 0, _orionKills: 0, _ord: new WeakMap(), _q: new WeakSet(),
    _selN: -1, _selH: 0, _selP: null, _pilot: null, _sunT: 0, _sunWarned: false, _pactT: 0, _pactSaid: false,
    _err: false,
  };
  w.story = st;
  // amorce : état actuel du monde pris comme référence (pas d'action fictive au départ)
  detectActions(w, st);
  st._ei = w.events.length;
  st._le = w.events.length ? w.events[w.events.length - 1] : null;

  // variations du cycle
  if (st.cold) {
    const f = w.factions[0];
    if (f) for (const r of ['metal', 'crystal', 'deut']) f.res[r] *= 0.75;
  }
  if (endings.pacte) { say(w, st, 'orion.greet', null, { p: 2 }); say(w, st, 'orion.greet', null, { p: 2 }); }
  const intro = st.cold ? 'wake.cold' : 'wake';
  say(w, st, intro);
  say(w, st, intro);
  if (st.hudCut) say(w, st, 'wake.hud');
  if (cycle >= 2) {
    say(w, st, 'cycle.' + Math.min(cycle, 5), names);
    if (profile.flags.lastEnding) say(w, st, 'seen.reminder', names);
  }
  if (cycle >= 5) openBoucle(w, st);
}

/** Appelé par world.step après stepEvents, si w.story existe. Ne lève jamais. */
export function stepStory(w, dt) {
  const st = w && w.story;
  if (!st) return;
  try {
    if (st.ended) return;
    if (w.outcome) { finishFromCombat(w, st); return; }
    const step = dt > 0 ? dt : 0;
    scanEvents(w, st);
    if (detectActions(w, st)) st.idleT = 0;
    else st.idleT += step;
    updateMood(st);
    runNode(w, st, step);
    nudges(w, st);
    pactTick(w, st);
    checkIcare(w, st, step);
    checkPending(w, st);
    checkEndings(w, st);
    if (st.ended) return;
    flushLines(w, st);
  } catch (e) {
    if (!st._err) { st._err = true; console.error('[story]', e); }
  }
}

/** Réponse du joueur à une carte de ÆON (pendingEvent.source === 'story'). */
export function resolveStoryChoice(w, eventId, choiceIndex) {
  try {
    const st = w && w.story;
    const pe = w && w.pendingEvent;
    if (!st || st.ended || !pe || pe.source !== 'story' || pe.id !== eventId) {
      return { ok: false, error: t('story.err.none') };
    }
    const idx = Math.floor(Number(choiceIndex));
    if (!pe.choices || !pe.choices[idx]) return { ok: false, error: t('story.err.choice') };
    st.idleT = 0;   // un choix est une action
    return { ok: true, outcomeText: applyChoice(w, st, pe, idx) };
  } catch (e) {
    return { ok: false, error: t('story.err.generic') };
  }
}

/** Galerie des fins : les fins secrètes non vues sont masquées. */
export function endingsCatalog() {
  let seen = {};
  try { seen = loadProfile().endings || {}; } catch (e) { seen = {}; }
  return Object.keys(ENDINGS).map((id) => {
    const d = ENDINGS[id];
    const ok = !!seen[id];
    const hidden = d.secret && !ok;
    return {
      id,
      title: hidden ? t('story.ending.hidden') : pick(d, 'title'),
      hint: hidden ? t('story.ending.secret') : pick(d, 'hint'),
      seen: ok, secret: !!d.secret,
    };
  });
}
