// NOVARA 3D — engagement pass, agent 2 (ENGAGE.md §2). Pure JS, never imports three.js.
// 1. Veterancy: 'kill' events → killer xp → ranks (s.xp, s.rank) + 'rankUp' events.
// 2. Player objectives: one main objective at a time (+ optional bonus), rewards, 'objective' events.
// 3. Choice events: EVENT_DEFS are data; one opens in w.pendingEvent (source 'events') every 150-240 s
//    from 90 s; resolveChoice() applies it; a timeout applies the default choice.
// Texts are bilingual (FR/EN): read through t() when they are emitted or displayed.
import { COMBAT } from '../config.js';
import { SHIPS } from '../data.js';
import { rng } from '../core/util.js';
import { t, addStrings } from '../core/i18n.js';
import { spawnShip, issueOrder } from './units.js';
import { damageShip } from './combat.js';

/* ---------- translations: [fr, en] ---------- */
const PAIRS = {
  'ev.rank.0': ['Recrue', 'Recruit'],
  'ev.rank.1': ['Aguerri', 'Hardened'],
  'ev.rank.2': ['Vétéran', 'Veteran'],
  'ev.rank.3': ['Élite', 'Elite'],
  'ev.rankUp': ['{ship} promu {rank}', '{ship} promoted to {rank}'],
  'ev.ship.generic': ['Vaisseau', 'Ship'],
  'ev.res.metal': ['métal', 'metal'],
  'ev.res.crystal': ['cristal', 'crystal'],
  'ev.res.deut': ['deutérium', 'deuterium'],
  'ev.res.energy': ['énergie de commandement', 'command energy'],
  'ev.joinUnion': ["{name} rejoint l'Union de Novara !", '{name} joins the Novara Union!'],
  'ev.indep': ['monde indépendant', 'independent world'],
  'ev.obj.new': ['Nouvel objectif : {text}', 'New objective: {text}'],
  'ev.obj.done': ['Objectif accompli : {text} ({rewards})', 'Objective complete: {text} ({rewards})'],
  'ev.obj.failed': ['Objectif manqué : {text}', 'Objective failed: {text}'],
  'ev.obj.bonus': ['Bonus : ', 'Bonus: '],
  'ev.obj.destroy': ['Détruisez {goal} vaisseaux ennemis en 3 min', 'Destroy {goal} enemy ships within 3 min'],
  'ev.obj.build': ['Construisez 2 bâtiments sur vos planètes en 4 min', 'Build 2 buildings on your planets within 4 min'],
  'ev.obj.capture': ['Capturez {name} ({who}) en 4 min', 'Capture {name} ({who}) within 4 min'],
  'ev.obj.defend': ['Défendez {name} pendant 90 s : un raid de {faction} arrive', 'Defend {name} for 90 s: a raid from {faction} is incoming'],
  'ev.obj.hunt': ['Éliminez un destroyer ennemi en 5 min', 'Destroy an enemy heavy destroyer within 5 min'],
  'ev.ambush': ["Embuscade : des pirates surgissent de l'épave !", 'Ambush: pirates burst out of the wreck!'],
  'ev.timeout': ['Délai dépassé. {outcome}', "Time's up. {outcome}"],
  'ev.noChoice': ['Aucun choix en attente.', 'No choice pending.'],
  'ev.badChoice': ['Choix invalide.', 'Invalid choice.'],
  'ev.unavailable': ["Ce choix n'est pas disponible.", 'This choice is not available.'],
  'ev.none.colony': ['Plus aucune colonie à secourir.', 'No colony left to rescue.'],
  'ev.none.target': ['Aucune cible en vue.', 'No target in sight.'],
  'ev.none.planet': ['Aucune planète à renforcer.', 'No planet to reinforce.'],
  'ev.none.mutiny': ["La mutinerie s'éteint faute de témoins.", 'The mutiny fizzles out for lack of witnesses.'],
  'ev.none.embassy': ['La délégation a quitté le système.', 'The delegation has left the system.'],
  'ev.none.noTarget': ['Une agitation sans objet dans les flottes ennemies.', 'Unrest with no target in the enemy fleets.'],
  'ev.none.noEnvoy': ['Une délégation sans destinataire.', 'A delegation with no one to receive it.'],
  // épave
  'ev.epave.title': ['Épave en dérive', 'Drifting wreck'],
  'ev.epave.text': ["Un croiseur éventré dérive dans le secteur. Ses cales semblent pleines. La balise est trop propre pour être honnête.",
    'A gutted cruiser drifts through the sector. Its holds look full. Its beacon is too clean to be honest.'],
  'ev.epave.0': ['Récupérer la cale', 'Salvage the hold'],
  'ev.epave.0.hint': ["+320 métal, +120 cristal. Risque d'embuscade.", '+320 metal, +120 crystal. Risk of ambush.'],
  'ev.epave.0.out.ambush': ['Cale récupérée : +320 métal, +120 cristal. Des pirates ont surgi de l\'épave.', 'Hold salvaged: +320 metal, +120 crystal. Pirates burst out of the wreck.'],
  'ev.epave.0.out.safe': ['Cale récupérée : +320 métal, +120 cristal. Aucune embuscade.', 'Hold salvaged: +320 metal, +120 crystal. No ambush.'],
  'ev.epave.1': ['Laisser dériver', 'Let it drift'],
  'ev.epave.1.hint': ['Rien ne se passe. Votre attention reste sur la flotte.', 'Nothing happens. Your attention stays on the fleet.'],
  'ev.epave.1.out': ["L'épave poursuit sa dérive vers le soleil.", 'The wreck keeps drifting toward the sun.'],
  // transfuge
  'ev.transfuge.title': ["Transfuge d'Orion", 'Orion defector'],
  'ev.transfuge.text': ["Un capitaine d'Orion ouvre un canal chiffré. Il veut quitter l'Archonte Vex avec trois croiseurs, mais pas gratuitement : 300 de cristal avant le premier saut.",
    'An Orion captain opens an encrypted channel. He wants to leave Archon Vex with three cruisers, but not for free: 300 crystal before the first jump.'],
  'ev.transfuge.0': ['Payer 300 de cristal', 'Pay 300 crystal'],
  'ev.transfuge.0.hint': ['Trois croiseurs rejoignent la flotte à Novara Prime.', 'Three cruisers join the fleet at Novara Prime.'],
  'ev.transfuge.0.out': ["Trois croiseurs d'Orion ont rejoint votre flotte.", 'Three Orion cruisers have joined your fleet.'],
  'ev.transfuge.1': ['Refuser', 'Refuse'],
  'ev.transfuge.1.hint': ['Orion se méfie : son agressivité tombe à 70 % pendant 4 min.', 'Orion grows wary: its aggression drops to 70% for 4 min.'],
  'ev.transfuge.1.out': ['Le canal se ferme. Orion ralentit ses offensives, par prudence.', 'The channel closes. Orion slows its offensives out of caution.'],
  // tempête
  'ev.tempete.title': ['Tempête solaire', 'Solar storm'],
  'ev.tempete.text': ["Une éruption solaire est en route. Les particules atteignent l'orbite intérieure dans une vingtaine de secondes, et les boucliers vont en souffrir.",
    'A solar eruption is on its way. The particles reach the inner orbit in about twenty seconds, and the shields will suffer.'],
  'ev.tempete.0': ['Replier la flotte', 'Pull the fleet back'],
  'ev.tempete.0.hint': ['Toute la flotte gagne Novara Prime. Boucliers intacts.', 'The whole fleet heads to Novara Prime. Shields intact.'],
  'ev.tempete.0.out': ["La flotte s'est repliée. Les boucliers ont été épargnés.", 'The fleet pulled back. The shields were spared.'],
  'ev.tempete.1': ['Tenir la ligne', 'Hold the line'],
  'ev.tempete.1.hint': ['Boucliers réduits de moitié, mais cadence de tir +15 % pendant 30 s.', 'Shields halved, but fire rate +15% for 30 s.'],
  'ev.tempete.1.out': ['Les particules ont frappé. Boucliers à moitié, tireurs galvanisés.', 'The particles struck. Shields at half, gunners fired up.'],
  // convoi
  'ev.convoi.title': ['Convoi pirate', 'Pirate convoy'],
  'ev.convoi.text': ['Un convoi marchand à pavillon noir demande un péage de 150 de métal pour traverser votre secteur. Son escorte paraît trop nerveuse pour un simple péage.',
    'A black-flagged merchant convoy demands a toll of 150 metal to cross your sector. Its escort seems too jumpy for a simple toll.'],
  'ev.convoi.0': ['Payer le péage (150 métal)', 'Pay the toll (150 metal)'],
  'ev.convoi.0.hint': ['Aucune perte. Le convoi repart en silence.', 'No losses. The convoy leaves in silence.'],
  'ev.convoi.0.out': ['Le péage est payé. Le convoi disparaît dans le noir.', 'The toll is paid. The convoy vanishes into the dark.'],
  'ev.convoi.1': ["Escorter le convoi", 'Escort the convoy'],
  'ev.convoi.1.hint': ["+250 métal, +80 cristal. Deux pirates de l'escorte se retournent contre vous.", '+250 metal, +80 crystal. Two pirates from the escort turn on you.'],
  'ev.convoi.1.out': ['Le convoi est livré. Deux pirates ont suivi vos traces.', 'The convoy is delivered. Two pirates followed your trail.'],
  // colonie
  'ev.colonie.title': ['Colonie en détresse', 'Colony in distress'],
  'ev.colonie.text': ['Une colonie indépendante lance un signal de détresse. Ses tourelles tiennent encore, mais ses réserves ne dureront pas.',
    'An independent colony sends a distress signal. Its turrets still hold, but its reserves will not last.'],
  'ev.colonie.0': ['Accueillir la colonie', 'Welcome the colony'],
  'ev.colonie.0.hint': ['La planète passe immédiatement sous votre bannière.', 'The planet immediately comes under your banner.'],
  'ev.colonie.0.out': ["{name} a rejoint l'Union de Novara.", '{name} has joined the Novara Union.'],
  'ev.colonie.1': ['Envoyer une escorte', 'Send an escort'],
  'ev.colonie.1.hint': ['Si une de vos unités reste en orbite 60 s, la colonie se rallie.', 'If one of your units stays in orbit for 60 s, the colony rallies.'],
  'ev.colonie.1.out': ["L'escorte fait route vers {name}. Réponse dans une minute.", 'The escort is heading to {name}. Answer within a minute.'],
  'ev.colonie.late': ["{name} n'a pas attendu votre escorte.", '{name} did not wait for your escort.'],
  // prototype
  'ev.prototype.title': ['Prototype expérimental', 'Experimental prototype'],
  'ev.prototype.text': ["Un ingénieur de Novara vous présente un prototype d'arme instable. Il assure que « ça marche presque ». Il vous laisse choisir l'usage.",
    'A Novara engineer shows you an unstable weapon prototype. He swears it "almost works". He lets you choose how it is used.'],
  'ev.prototype.0': ['Canon à résonance', 'Resonance cannon'],
  'ev.prototype.0.hint': ['Dégâts +20 % et cadence +10 % pour toute la flotte pendant 90 s.', 'Damage +20% and fire rate +10% for the whole fleet for 90 s.'],
  'ev.prototype.0.out': ['Le canon à résonance est monté : la flotte frappe plus fort pendant 90 s.', 'The resonance cannon is mounted: the fleet hits harder for 90 s.'],
  'ev.prototype.1': ['Bouclier adaptatif', 'Adaptive shield'],
  'ev.prototype.1.hint': ['Dégâts subis −15 % pendant 120 s.', 'Damage taken −15% for 120 s.'],
  'ev.prototype.1.out': ["Le bouclier adaptatif s'active. Les coques encaissent mieux pendant 2 min.", 'The adaptive shield activates. Hulls take less damage for 2 min.'],
  'ev.prototype.2': ['Démonter le prototype', 'Dismantle the prototype'],
  'ev.prototype.2.hint': ['Composants récupérés : +100 métal, +200 cristal.', 'Components recovered: +100 metal, +200 crystal.'],
  'ev.prototype.2.out': ['Le prototype est démonté. Les composants sont à vous.', 'The prototype is dismantled. The components are yours.'],
  // mutinerie
  'ev.mutinerie.title': ['Mutinerie dans la flotte ennemie', 'Mutiny in the enemy fleet'],
  'ev.mutinerie.text': ["Des officiers de {faction} tentent de prendre le contrôle de leur flotte. Leur chef n'a pas encore réagi. Le moment est propice.",
    'Officers of {faction} are trying to seize control of their fleet. Their commander has not reacted yet. The moment is ripe.'],
  'ev.mutinerie.0': ['Soutenir les mutins', 'Back the mutineers'],
  'ev.mutinerie.0.hint': ["Un tiers de leur flotte est paralysé 12 s ; leur agressivité tombe à 60 % pendant 5 min.", 'A third of their fleet is paralyzed for 12 s; their aggression drops to 60% for 5 min.'],
  'ev.mutinerie.0.out': ['La mutinerie gagne du terrain : une partie de la flotte de {faction} est paralysée.', 'The mutiny gains ground: part of the {faction} fleet is paralyzed.'],
  'ev.mutinerie.1': ['Ne pas intervenir', 'Stay out of it'],
  'ev.mutinerie.1.hint': ['Vous laissez la flotte ennemie régler ses affaires.', 'You let the enemy fleet sort out its own affairs.'],
  'ev.mutinerie.1.out': ["Vous observez. La mutinerie s'éteint d'elle-même.", 'You watch. The mutiny dies down on its own.'],
  // comète
  'ev.comete.title': ['Comète riche en deutérium', 'Deuterium-rich comet'],
  'ev.comete.text': ['Une comète chargée en deutérium traverse le système, près de Novara Prime. Sa queue ionisée est dangereuse pour qui la suit de trop près.',
    'A deuterium-laden comet crosses the system near Novara Prime. Its ionized tail is dangerous to anyone who follows too closely.'],
  'ev.comete.0': ['Collecter la queue', 'Harvest the tail'],
  'ev.comete.0.hint': ['+220 deutérium. Les vaisseaux proches de la comète encaissent des dégâts.', '+220 deuterium. Ships near the comet take damage.'],
  'ev.comete.0.hit': ['+220 deutérium. {hit} vaisseau(x) touché(s) par la queue ionisée.', '+220 deuterium. {hit} ship(s) hit by the ionized tail.'],
  'ev.comete.0.safe': ['+220 deutérium. Aucun dégât : la queue a été évitée.', '+220 deuterium. No damage: the tail was avoided.'],
  'ev.comete.1': ['Observer et analyser', 'Observe and analyze'],
  'ev.comete.1.hint': ['+25 énergie de commandement.', '+25 command energy.'],
  'ev.comete.1.out': ['Les capteurs enregistrent la trajectoire : +25 énergie de commandement.', 'Sensors log the trajectory: +25 command energy.'],
  // ambassade
  'ev.ambassade.title': ['Ambassade ennemie', 'Enemy embassy'],
  'ev.ambassade.text': ["Une délégation de {faction} demande une trêve de quatre minutes. Ce genre de demande n'arrive jamais sans raison.",
    'A delegation from {faction} requests a four-minute truce. Requests like this never come without a reason.'],
  'ev.ambassade.0': ['Accepter la trêve', 'Accept the truce'],
  'ev.ambassade.0.hint': ["L'agressivité de la faction tombe à 50 % pendant 4 min.", "The faction's aggression drops to 50% for 4 min."],
  'ev.ambassade.0.out': ['Trêve signée avec {faction}. Ses offensives ralentissent.', 'Truce signed with {faction}. Its offensives slow down.'],
  'ev.ambassade.1': ['Rejeter avec éclat', 'Reject it publicly'],
  'ev.ambassade.1.hint': ["Provocation : l'agressivité monte à 140 % pendant 2 min.", 'Provocation: aggression rises to 140% for 2 min.'],
  'ev.ambassade.1.out': ['{faction} a entendu le message. Les prochaines attaques seront plus dures.', '{faction} got the message. The next attacks will be harder.'],
  // plans
  'ev.plans.title': ['Plans ennemis interceptés', 'Enemy plans intercepted'],
  'ev.plans.text': ["Un message intercepté annonce une attaque contre l'une de vos planètes. On ignore où et quand, mais le code de l'émetteur est connu.",
    "An intercepted message announces an attack on one of your planets. Where and when are unknown, but the sender's code is known."],
  'ev.plans.0': ['Renforcer la planète la plus exposée', 'Reinforce the most exposed planet'],
  'ev.plans.0.hint': ["Tourelles et dôme remis à neuf sur la planète la plus proche d'un ennemi.", 'Turrets and dome restored on the planet closest to an enemy.'],
  'ev.plans.0.out': ['{name} est remise en état : tourelles et dôme au maximum.', '{name} is repaired: turrets and dome at maximum.'],
  'ev.plans.1': ['Tendre une embuscade', 'Set an ambush'],
  'ev.plans.1.hint': ["Quatre chasseurs attaquent la planète ennemie la plus proche de vos bases.", 'Four fighters attack the enemy planet closest to your bases.'],
  'ev.plans.1.out': ['Quatre chasseurs ont quitté Novara Prime vers {name}.', 'Four fighters left Novara Prime for {name}.'],
};
addStrings({
  fr: Object.fromEntries(Object.entries(PAIRS).map(([k, v]) => [k, v[0]])),
  en: Object.fromEntries(Object.entries(PAIRS).map(([k, v]) => [k, v[1]])),
});

export const RANKS = [0, 1, 2, 3].map((i) => ({ get name() { return t(`ev.rank.${i}`); } }));
const RANK_XP = [4, 12, 30];                                   // xp needed for ranks 1, 2, 3
const XP_BY_TYPE = { fighter: 1, interceptor: 1.5, bomber: 2, cruiser: 4, frigate: 3, destroyer: 10, dreadnought: 20 };

const FIRST_EVENT_T = 90;      // first choice event (s)
const EVENT_GAP_MIN = 150;     // next choice event 150..240 s after the previous one opened
const EVENT_GAP_SPAN = 90;
const EVENT_TIMEOUT = 45;      // s to answer before the default choice applies
const OBJ_FIRST_T = 20;        // first main objective (s)
const OBJ_GAP = 25;            // next main objective ~25 s after the previous one ended
const OBJ_ENDED_KEEP = 8;      // finished objectives stay listed this long (s), for the HUD
const LOG_MAX = 60;
const EVENT_CAP = 4000;        // same cap as world.addEvent
const RES_KEYS = ['metal', 'crystal', 'deut'];
const REWARD_KEYS = ['metal', 'crystal', 'deut', 'energy'];
const resLabel = (k) => t(`ev.res.${k}`);

/* per-world scratch, kept outside the world object (WeakMap) */
const STATE = new WeakMap();
function stateOf(w) {
  let st = STATE.get(w);
  if (!st) {
    st = {
      idx: 0,            // w.events index already scanned
      mark: null,        // object at w.events[idx-1]: detects clears (main.js does events.length = 0)
      n: 0,              // objective counter
      r: rng(((Number(w.seed) || 1) ^ 0x2f6b1d) >>> 0),
      nextMainT: OBJ_FIRST_T, lastMain: null, firstDone: false,
      nextEventT: FIRST_EVENT_T, recent: [], timers: [],
    };
    STATE.set(w, st);
  }
  return st;
}

/* ---------- small helpers ---------- */
function addEv(w, ev) { if (w.events.length < EVENT_CAP) w.events.push(ev); }
function notifyP(w, text, kind = 'info') { addEv(w, { type: 'notify', text, kind, factionId: 0 }); }
function pick(arr, r) { return arr[Math.floor(r() * arr.length)]; }
function shipsOf(w, owner) {
  const out = [];
  for (const s of w.ships) if (s.owner === owner && !s.dead) out.push(s);
  return out;
}
function ownedBy(w, owner) { return w.planets.filter((p) => p.owner === owner); }
function neutralPlanets(w) { return w.planets.filter((p) => p.owner < 0); }
function aliveAIs(w) { return w.factions.filter((f) => f.id > 0 && f.alive); }
/** Most powerful alive AI (by ship count); deterministic, so text() and apply() agree. */
function targetAI(w) {
  let best = null, bn = -1;
  for (const f of aliveAIs(w)) { const n = shipsOf(w, f.id).length; if (n > bn) { bn = n; best = f; } }
  return best;
}
function homeOf(w) {
  const f = w.factions[0];
  const id = f ? f.homeId : -1;
  return id != null && id >= 0 ? w.planets[id] || null : null;
}
/** Planet used as a reference point: home, else first owned planet, else any. */
function anchor(w) { return homeOf(w) || ownedBy(w, 0)[0] || w.planets[0] || null; }
function dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
function planetDist(a, b) { return dist(a.pos.x, a.pos.z, b.pos.x, b.pos.z); }

/** Random point at orbit distance of planet p (+ extra), on the XZ plane. */
function posNear(p, r, extra) {
  const a = r() * Math.PI * 2;
  const d = p.radius * COMBAT.orbitDistance + 8 + extra;
  return { x: p.pos.x + Math.cos(a) * d, y: 0, z: p.pos.z + Math.sin(a) * d };
}
/** Spawns n ships of one type around planet p; returns their ids. */
function spawnWave(w, type, owner, p, n, r, extra, order) {
  const ids = [];
  for (let i = 0; i < n; i++) ids.push(spawnShip(w, type, owner, posNear(p, r, extra)).id);
  if (order && ids.length) issueOrder(w, ids, order);
  return ids;
}
function grant(w, r) {
  const f = w.factions[0];
  if (!f) return;
  for (const k of RES_KEYS) if (r[k]) f.res[k] += r[k];
  if (r.energy && f.cmd) f.cmd.energy = Math.min(f.cmd.max, f.cmd.energy + r.energy);
}
function pay(w, cost) {
  const f = w.factions[0];
  for (const k of RES_KEYS) if (cost[k]) f.res[k] -= cost[k];
}
function rewardText(r) {
  return REWARD_KEYS.filter((k) => r[k]).map((k) => `+${r[k]} ${resLabel(k)}`).join(', ');
}
function scaleReward(r, k) {
  const o = {};
  for (const key of Object.keys(r)) o[key] = Math.round(r[key] * k);
  return o;
}
/** Adds a temporary buff to ships: {id, until, speed?, fireRate?, damage?, damageTaken?}. */
function buffFleet(w, ships, id, dur, mods) {
  for (const s of ships) {
    if (!s.buffs) s.buffs = [];
    s.buffs.push({ id, until: w.t + dur, ...mods });
  }
}
/** Faction AI aggression multiplier, stored on faction.ai (restored after `dur` seconds in stepEvents). */
function setAiMood(w, fid, mul, dur) {
  const f = w.factions[fid];
  if (!f || !f.alive || f.player) return;
  if (!f.ai) f.ai = {};
  f.ai.aggression = mul;
  f.ai.aggressionUntil = w.t + dur;
}
/** Gives a planet to a faction (neutral planets joining, or a capture). */
function switchPlanet(w, p, who) {
  const prev = p.owner;
  p.owner = who;
  p.queue = [];
  p.rally = null;
  p.capture = { by: -1, p: 0 };
  addEv(w, { type: 'captured', planetId: p.id, owner: who, prev });
  if (who === 0) {
    w.stats.planetsCaptured++;
    notifyP(w, t('ev.joinUnion', { name: p.name }), 'good');
  }
}
function later(w, secs, fn) { stateOf(w).timers.push({ at: w.t + secs, fn }); }

/* ---------- veterancy ---------- */
function onKill(w, e) {
  if (e.killerId == null) return;                       // planets and environment: no credit
  const k = w.shipsById.get(e.killerId);
  if (!k || k.owner === e.victimOwner) return;
  k.xp = (k.xp || 0) + (XP_BY_TYPE[e.victimType] ?? 1);
  const before = k.rank || 0;
  let r = 0;
  while (r < RANK_XP.length && k.xp >= RANK_XP[r]) r++;
  k.rank = r;
  if (r > before) {
    addEv(w, { type: 'rankUp', shipId: k.id, owner: k.owner, rank: r, pos: { x: k.pos.x, y: k.pos.y, z: k.pos.z } });
    if (k.owner === 0) notifyP(w, t('ev.rankUp', { ship: SHIPS[k.type] ? SHIPS[k.type].name : t('ev.ship.generic'), rank: RANKS[r].name }), 'good');
  }
}

/* ---------- objectives ---------- */
/**
 * Objective kinds, data-driven. make(w, rng, first) → spec | null; start(w, o, rng) once created;
 * onEvent(w, o, ev) per new event; check(w, o) → 'done'|'failed'|null each step; expire(w, o) at timeout.
 * main / bonus: which slot the kind may fill.
 */
export const OBJECTIVE_KINDS = [
  {
    id: 'destroy', main: true, bonus: true, weight: 3,
    make(w, r, first) {
      const goal = first ? 3 : 3 + r.int(0, 2);
      return { text: t('ev.obj.destroy', { goal }), goal, timeLimit: 180,
        reward: { metal: 220, crystal: 90, energy: 15 } };
    },
    onEvent(w, o, e) { if (e.type === 'kill' && e.killerOwner === 0 && e.victimOwner !== 0) o.progress++; },
    check(w, o) { return o.progress >= o.goal ? 'done' : null; },
  },
  {
    id: 'build', main: true, bonus: true, weight: 2,
    make() {
      return { text: t('ev.obj.build'), goal: 2, timeLimit: 240,
        reward: { metal: 160, crystal: 150, energy: 8 } };
    },
    onEvent(w, o, e) { if (e.type === 'built' && e.owner === 0) o.progress++; },
    check(w, o) { return o.progress >= o.goal ? 'done' : null; },
  },
  {
    id: 'capture', main: true, bonus: false, weight: 2,
    make(w, r, first) {
      // first objective (start pass): the nearest independent world, so a new player knows where to go
      const ft = first && w.firstTargetId != null ? w.planets[w.firstTargetId] : null;
      const indep = ft && ft.owner < 0 ? [ft] : first ? w.planets.filter((p) => p.owner < 0) : [];
      const cands = indep.length ? indep : w.planets.filter((p) => p.owner !== 0);
      if (!cands.length) return null;
      const home = homeOf(w);
      if (home) cands.sort((a, b) => planetDist(a, home) - planetDist(b, home));
      const p = first ? cands[0] : pick(cands.slice(0, 3), r);
      const who = p.owner < 0 ? t('ev.indep') : w.factions[p.owner].name;
      return { text: t('ev.obj.capture', { name: p.name, who }), goal: 100, timeLimit: 240, planetId: p.id,
        reward: { metal: 260, crystal: 120, energy: 20 } };
    },
    check(w, o) {
      const p = w.planets[o.planetId];
      if (!p) return 'failed';
      if (p.owner === 0) return 'done';
      o.progress = p.capture.by === 0 ? Math.round(p.capture.p * 100) : 0;
      return null;
    },
  },
  {
    id: 'defend', main: true, bonus: false, weight: 2,
    make(w, r) {
      const mine = ownedBy(w, 0), ais = aliveAIs(w);
      if (!mine.length || !ais.length) return null;
      const p = pick(mine, r), f = pick(ais, r);
      return { text: t('ev.obj.defend', { name: p.name, faction: f.name }), goal: 100, timeLimit: 90,
        planetId: p.id, raiderOwner: f.id, reward: { metal: 180, crystal: 60, deut: 40, energy: 12 } };
    },
    start(w, o, r) {
      const p = w.planets[o.planetId];
      if (p) spawnWave(w, 'fighter', o.raiderOwner, p, 4, r, 240, { type: 'attackPlanet', planetId: p.id });
    },
    check(w, o) {
      const p = w.planets[o.planetId];
      if (!p || p.owner !== 0) return 'failed';
      o.progress = Math.min(100, Math.round(((w.t - o.startT) / 90) * 100));
      return null;
    },
    expire(w, o) { const p = w.planets[o.planetId]; return p && p.owner === 0 ? 'done' : 'failed'; },
  },
  {
    // phase 3: explore sites on the ground (only while known, still unexplored sites exist)
    id: 'expedition', main: true, bonus: true, weight: 2,
    available: (w) => (w.poi || []).some((q) => q.state === 'open' && w.planets[q.pid] && (w.planets[q.pid].known !== false)) && w.t > 120,
    make(w, r) {
      const goal = r() < 0.5 ? 1 : 2;
      return { text: t('ev.obj.expedition', { goal }), goal, timeLimit: 300, reward: { metal: 200, crystal: 180, deut: 60, energy: 15 } };
    },
    onEvent(w, o, e) { if (e.type === 'expedition' && e.phase === 'end' && e.owner === 0 && e.ok) o.progress++; },
    check(w, o) { return o.progress >= o.goal ? 'done' : null; },
  },
  {
    id: 'hunt', main: true, bonus: false, weight: 1,
    available: (w) => w.t > 200,
    make() {
      return { text: t('ev.obj.hunt'), goal: 1, timeLimit: 300,
        reward: { metal: 400, crystal: 250, deut: 100, energy: 25 } };
    },
    onEvent(w, o, e) {
      if (e.type === 'kill' && e.victimType === 'destroyer' && e.killerOwner === 0 && e.victimOwner !== 0) o.progress++;
    },
    check(w, o) { return o.progress >= o.goal ? 'done' : null; },
  },
];
const KIND_BY_ID = new Map(OBJECTIVE_KINDS.map((k) => [k.id, k]));

function pickKind(w, st, mode, exclude) {
  const cands = OBJECTIVE_KINDS.filter((k) => k[mode] && k.id !== exclude && (!k.available || k.available(w)));
  if (!cands.length) return null;
  let total = 0;
  for (const k of cands) total += k.weight || 1;
  let x = st.r() * total;
  for (const k of cands) { x -= k.weight || 1; if (x < 0) return k; }
  return cands[cands.length - 1];
}

function createObjective(w, st, kind, bonus, first) {
  const spec = kind.make(w, st.r, first);
  if (!spec) return null;
  const o = {
    id: `o${++st.n}`, kind: kind.id,
    text: (bonus ? t('ev.obj.bonus') : '') + spec.text,
    progress: 0, goal: spec.goal, startT: w.t, expiresT: w.t + spec.timeLimit,
    reward: bonus ? scaleReward(spec.reward, 0.5) : spec.reward,
    state: 'active', bonus, endedT: null,
    planetId: spec.planetId != null ? spec.planetId : null,
    raiderOwner: spec.raiderOwner != null ? spec.raiderOwner : null,
  };
  w.objectives.push(o);
  if (kind.start) kind.start(w, o, st.r);
  addEv(w, { type: 'objective', phase: 'new', id: o.id, text: o.text });
  notifyP(w, t('ev.obj.new', { text: o.text }), 'info');
  return o;
}

function finishObjective(w, st, o, result) {
  o.state = result;
  o.endedT = w.t;
  if (result === 'done') {
    grant(w, o.reward);
    addEv(w, { type: 'objective', phase: 'done', id: o.id, text: o.text });
    notifyP(w, t('ev.obj.done', { text: o.text, rewards: rewardText(o.reward) }), 'good');
  } else {
    addEv(w, { type: 'objective', phase: 'failed', id: o.id, text: o.text });
    notifyP(w, t('ev.obj.failed', { text: o.text }), 'bad');
  }
  if (!o.bonus) st.nextMainT = w.t + OBJ_GAP;
}

function progressObjectives(w, e) {
  for (const o of w.objectives) {
    if (o.state !== 'active') continue;
    const k = KIND_BY_ID.get(o.kind);
    if (k && k.onEvent) k.onEvent(w, o, e);
  }
}

function updateObjectives(w, st) {
  for (const o of w.objectives) {
    if (o.state !== 'active' || o.kind === 'campaign') continue;   // the campaign runs its own objectives
    const k = KIND_BY_ID.get(o.kind);
    let res = k && k.check ? k.check(w, o) : null;
    if (!res && w.t >= o.expiresT) res = k && k.expire ? k.expire(w, o) : 'failed';
    if (res) finishObjective(w, st, o, res);
  }
  // drop finished objectives after a short while
  let n = 0;
  for (const o of w.objectives) if (o.state === 'active' || w.t - o.endedT < OBJ_ENDED_KEEP) w.objectives[n++] = o;
  w.objectives.length = n;

  // schedule: one main objective at a time, optional bonus next to it
  const active = w.objectives.filter((o) => o.state === 'active');
  const mainActive = active.some((o) => !o.bonus);
  // the HUD sets w.onboarding while the "first steps" checklist runs: one guidance panel at a time (max 4 min)
  if (!w.campaign && !mainActive && w.t >= st.nextMainT && !(w.onboarding && w.t < 240)) {
    const first = !st.firstDone;
    const kind = first ? KIND_BY_ID.get('capture') : pickKind(w, st, 'main', st.lastMain);
    const o = kind ? createObjective(w, st, kind, false, first) : null;
    if (!o) {
      st.nextMainT = w.t + 10;   // nothing possible right now: retry shortly
    } else {
      st.firstDone = true;
      st.lastMain = kind.id;
      const bonusActive = active.some((b) => b.bonus);
      if (!first && !bonusActive && st.r() < 0.5) {
        const bk = pickKind(w, st, 'bonus', kind.id);
        if (bk) createObjective(w, st, bk, true, false);
      }
    }
  }
}

/* ---------- choice events (data) ---------- */
function safeDefault(def, w) {
  const want = def.defaultChoice != null ? def.defaultChoice : 0;
  const c = def.choices[want];
  if (c && !(c.enabled && !c.enabled(w))) return want;
  const i = def.choices.findIndex((x) => !x.enabled || x.enabled(w));
  return i >= 0 ? i : 0;
}

/**
 * Choice events. title/text/label/hint are read in the current language (getters, or text(w) for the body);
 * choices[].apply(w, rng) → outcome text (returns undefined = choice label).
 * enabled(w) optional: a disabled choice is shown greyed out and cannot be picked.
 */
export const EVENT_DEFS = [
  {
    id: 'epave', get title() { return t('ev.epave.title'); }, weight: 1, defaultChoice: 1,
    text: () => t('ev.epave.text'),
    condition: (w) => w.planets.length > 0,
    choices: [
      { get label() { return t('ev.epave.0'); }, get hint() { return t('ev.epave.0.hint'); },
        apply(w, r) {
          grant(w, { metal: 320, crystal: 120 });
          if (r() < 0.6) {
            const p = pick(w.planets, r);
            spawnWave(w, 'fighter', -1, p, 3, r, 60, null);
            spawnWave(w, 'interceptor', -1, p, 1, r, 60, null);
            notifyP(w, t('ev.ambush'), 'bad');
            return t('ev.epave.0.out.ambush');
          }
          return t('ev.epave.0.out.safe');
        } },
      { get label() { return t('ev.epave.1'); }, get hint() { return t('ev.epave.1.hint'); },
        apply: () => t('ev.epave.1.out') },
    ],
  },
  {
    id: 'transfuge', get title() { return t('ev.transfuge.title'); }, weight: 1, defaultChoice: 1,
    text: () => t('ev.transfuge.text'),
    condition: (w) => !!w.factions[1] && w.factions[1].alive,
    choices: [
      { get label() { return t('ev.transfuge.0'); }, get hint() { return t('ev.transfuge.0.hint'); },
        enabled: (w) => w.factions[0].res.crystal >= 300,
        apply(w, r) {
          pay(w, { crystal: 300 });
          const h = anchor(w);
          spawnWave(w, 'cruiser', 0, h, 3, r, 40, { type: 'defend', planetId: h.id });
          return t('ev.transfuge.0.out');
        } },
      { get label() { return t('ev.transfuge.1'); }, get hint() { return t('ev.transfuge.1.hint'); },
        apply(w) { setAiMood(w, 1, 0.7, 240); return t('ev.transfuge.1.out'); } },
    ],
  },
  {
    id: 'tempete', get title() { return t('ev.tempete.title'); }, weight: 1, defaultChoice: 0,
    text: () => t('ev.tempete.text'),
    condition: (w) => shipsOf(w, 0).length > 0,
    choices: [
      { get label() { return t('ev.tempete.0'); }, get hint() { return t('ev.tempete.0.hint'); },
        apply(w) {
          const ids = shipsOf(w, 0).map((s) => s.id);
          const h = anchor(w);
          if (ids.length && h) issueOrder(w, ids, { type: 'move', point: { x: h.pos.x + 60, y: 0, z: h.pos.z } });
          return t('ev.tempete.0.out');
        } },
      { get label() { return t('ev.tempete.1'); }, get hint() { return t('ev.tempete.1.hint'); },
        apply(w) {
          const ships = shipsOf(w, 0);
          for (const s of ships) s.shield *= 0.5;
          buffFleet(w, ships, 'solarRush', 30, { fireRate: 1.15 });
          return t('ev.tempete.1.out');
        } },
    ],
  },
  {
    id: 'convoi', get title() { return t('ev.convoi.title'); }, weight: 1, defaultChoice: 0,
    text: () => t('ev.convoi.text'),
    condition: (w) => ownedBy(w, 0).length > 0,
    choices: [
      { get label() { return t('ev.convoi.0'); }, get hint() { return t('ev.convoi.0.hint'); },
        enabled: (w) => w.factions[0].res.metal >= 150,
        apply(w) { pay(w, { metal: 150 }); grant(w, { energy: 5 }); return t('ev.convoi.0.out'); } },
      { get label() { return t('ev.convoi.1'); }, get hint() { return t('ev.convoi.1.hint'); },
        apply(w, r) {
          grant(w, { metal: 250, crystal: 80 });
          spawnWave(w, 'interceptor', -1, anchor(w), 2, r, 120, null);
          return t('ev.convoi.1.out');
        } },
    ],
  },
  {
    id: 'colonie', get title() { return t('ev.colonie.title'); }, weight: 1, defaultChoice: 1,
    text: () => t('ev.colonie.text'),
    condition: (w) => neutralPlanets(w).length > 0,
    choices: [
      { get label() { return t('ev.colonie.0'); }, get hint() { return t('ev.colonie.0.hint'); },
        enabled: (w) => neutralPlanets(w).length > 0,
        apply(w, r) {
          const p = pick(neutralPlanets(w), r);
          if (!p) return t('ev.none.colony');
          switchPlanet(w, p, 0);
          return t('ev.colonie.0.out', { name: p.name });
        } },
      { get label() { return t('ev.colonie.1'); }, get hint() { return t('ev.colonie.1.hint'); },
        enabled: (w) => neutralPlanets(w).length > 0,
        apply(w, r) {
          const p = pick(neutralPlanets(w), r);
          if (!p) return t('ev.none.colony');
          later(w, 60, (ww) => {
            if (p.owner !== -1) return;
            const R = p.radius * COMBAT.orbitDistance + 60;
            const near = shipsOf(ww, 0).some((s) => dist(s.pos.x, s.pos.z, p.pos.x, p.pos.z) <= R);
            if (near) switchPlanet(ww, p, 0);
            else notifyP(ww, t('ev.colonie.late', { name: p.name }), 'info');
          });
          return t('ev.colonie.1.out', { name: p.name });
        } },
    ],
  },
  {
    id: 'prototype', get title() { return t('ev.prototype.title'); }, weight: 1, defaultChoice: 2,
    text: () => t('ev.prototype.text'),
    condition: (w) => shipsOf(w, 0).length > 0,
    choices: [
      { get label() { return t('ev.prototype.0'); }, get hint() { return t('ev.prototype.0.hint'); },
        apply(w) { buffFleet(w, shipsOf(w, 0), 'resonance', 90, { damage: 1.2, fireRate: 1.1 }); return t('ev.prototype.0.out'); } },
      { get label() { return t('ev.prototype.1'); }, get hint() { return t('ev.prototype.1.hint'); },
        apply(w) { buffFleet(w, shipsOf(w, 0), 'adaptive', 120, { damageTaken: 0.85 }); return t('ev.prototype.1.out'); } },
      { get label() { return t('ev.prototype.2'); }, get hint() { return t('ev.prototype.2.hint'); },
        apply(w) { grant(w, { metal: 100, crystal: 200 }); return t('ev.prototype.2.out'); } },
    ],
  },
  {
    id: 'mutinerie', get title() { return t('ev.mutinerie.title'); }, weight: 1, defaultChoice: 1,
    text: (w) => {
      const f = targetAI(w);
      return f ? t('ev.mutinerie.text', { faction: f.name }) : t('ev.none.noTarget');
    },
    condition: (w) => { const f = targetAI(w); return !!f && shipsOf(w, f.id).length >= 3; },
    choices: [
      { get label() { return t('ev.mutinerie.0'); }, get hint() { return t('ev.mutinerie.0.hint'); },
        apply(w, r) {
          const f = targetAI(w);
          if (!f) return t('ev.none.mutiny');
          for (const s of shipsOf(w, f.id)) if (r() < 0.33) s.disabledUntil = w.t + 12;
          setAiMood(w, f.id, 0.6, 300);
          grant(w, { energy: 10 });
          return t('ev.mutinerie.0.out', { faction: f.name });
        } },
      { get label() { return t('ev.mutinerie.1'); }, get hint() { return t('ev.mutinerie.1.hint'); },
        apply: () => t('ev.mutinerie.1.out') },
    ],
  },
  {
    id: 'comete', get title() { return t('ev.comete.title'); }, weight: 1, defaultChoice: 1,
    text: () => t('ev.comete.text'),
    condition: (w) => !!homeOf(w),
    choices: [
      { get label() { return t('ev.comete.0'); }, get hint() { return t('ev.comete.0.hint'); },
        apply(w, r) {
          grant(w, { deut: 220 });
          const pt = posNear(anchor(w), r, 40);
          let hit = 0;
          for (const s of shipsOf(w, 0)) {
            if (dist(s.pos.x, s.pos.z, pt.x, pt.z) < 90) { damageShip(w, s, 60, -1, null); hit++; }
          }
          return hit ? t('ev.comete.0.hit', { hit }) : t('ev.comete.0.safe');
        } },
      { get label() { return t('ev.comete.1'); }, get hint() { return t('ev.comete.1.hint'); },
        apply(w) { grant(w, { energy: 25 }); return t('ev.comete.1.out'); } },
    ],
  },
  {
    id: 'ambassade', get title() { return t('ev.ambassade.title'); }, weight: 1, defaultChoice: 0,
    text: (w) => {
      const f = aliveAIs(w)[0];
      return f ? t('ev.ambassade.text', { faction: f.name }) : t('ev.none.noEnvoy');
    },
    condition: (w) => aliveAIs(w).length > 0,
    choices: [
      { get label() { return t('ev.ambassade.0'); }, get hint() { return t('ev.ambassade.0.hint'); },
        apply(w) {
          const f = aliveAIs(w)[0];
          if (!f) return t('ev.none.embassy');
          setAiMood(w, f.id, 0.5, 240);
          return t('ev.ambassade.0.out', { faction: f.name });
        } },
      { get label() { return t('ev.ambassade.1'); }, get hint() { return t('ev.ambassade.1.hint'); },
        apply(w) {
          const f = aliveAIs(w)[0];
          if (!f) return t('ev.none.embassy');
          setAiMood(w, f.id, 1.4, 120);
          return t('ev.ambassade.1.out', { faction: f.name });
        } },
    ],
  },
  {
    id: 'plans', get title() { return t('ev.plans.title'); }, weight: 1, defaultChoice: 0,
    text: () => t('ev.plans.text'),
    condition: (w) => ownedBy(w, 0).length > 0 && w.planets.some((p) => p.owner > 0),
    choices: [
      { get label() { return t('ev.plans.0'); }, get hint() { return t('ev.plans.0.hint'); },
        apply(w) {
          const p = mostExposed(w);
          if (!p) return t('ev.none.planet');
          p.defense.turretHp = p.defense.turretHpMax;
          p.defense.dome = p.defense.domeMax;
          return t('ev.plans.0.out', { name: p.name });
        } },
      { get label() { return t('ev.plans.1'); }, get hint() { return t('ev.plans.1.hint'); },
        apply(w, r) {
          const h = anchor(w);
          const target = nearestEnemyPlanet(w, h);
          if (!target) return t('ev.none.target');
          spawnWave(w, 'fighter', 0, h, 4, r, 40, { type: 'attackPlanet', planetId: target.id });
          return t('ev.plans.1.out', { name: target.name });
        } },
    ],
  },
];
const EVENT_BY_ID = new Map(EVENT_DEFS.map((d) => [d.id, d]));

function mostExposed(w) {
  const enemies = w.planets.filter((p) => p.owner > 0);
  const mine = ownedBy(w, 0);
  if (!mine.length) return null;
  if (!enemies.length) return anchor(w);
  let best = null, bd = Infinity;
  for (const p of mine) {
    for (const e of enemies) {
      const d = planetDist(p, e);
      if (d < bd) { bd = d; best = p; }
    }
  }
  return best;
}
function nearestEnemyPlanet(w, from) {
  let best = null, bd = Infinity;
  for (const p of w.planets) {
    if (p.owner <= 0) continue;
    const d = planetDist(p, from);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** Weighted random pick, skipping the last three events (no quick repeats). */
function pickEvent(w, st) {
  const usable = (d, skipRecent) => (!skipRecent || !st.recent.includes(d.id)) && (!d.condition || d.condition(w));
  let pool = EVENT_DEFS.filter((d) => usable(d, true));
  if (!pool.length) { st.recent = []; pool = EVENT_DEFS.filter((d) => usable(d, false)); }
  if (!pool.length) return null;
  let total = 0;
  for (const d of pool) total += d.weight || 1;
  let x = st.r() * total;
  for (const d of pool) { x -= d.weight || 1; if (x < 0) return d; }
  return pool[pool.length - 1];
}

function openEvent(w, st, def) {
  w.pendingEvent = {
    id: def.id, source: 'events', title: def.title, text: def.text(w),
    choices: def.choices.map((c) => ({ label: c.label, hint: c.hint || '', disabled: !!(c.enabled && !c.enabled(w)) })),
    expiresT: w.t + EVENT_TIMEOUT, defaultChoice: safeDefault(def, w),
  };
  st.recent.push(def.id);
  if (st.recent.length > 3) st.recent.shift();
  st.nextEventT = w.t + EVENT_GAP_MIN + st.r() * EVENT_GAP_SPAN;
  addEv(w, { type: 'storyEvent', phase: 'open', id: def.id, choice: null });
}

function closeEvent(w, st, def, idx, auto) {
  const c = def.choices[idx];
  const said = c.apply(w, st.r);
  const outcome = (said || c.label);
  const text = auto ? t('ev.timeout', { outcome }) : outcome;
  w.pendingEvent = null;
  if (!w.eventLog) w.eventLog = [];
  w.eventLog.push({ t: w.t, id: def.id, title: def.title, choice: c.label, outcome: text });
  if (w.eventLog.length > LOG_MAX) w.eventLog.splice(0, w.eventLog.length - LOG_MAX);
  addEv(w, { type: 'storyEvent', phase: 'resolved', id: def.id, choice: idx });
  notifyP(w, text, 'info');
  return { ok: true, outcomeText: text };
}

/** Applies choice i of the pending events-owned choice. Returns {ok, outcomeText}. */
export function resolveChoice(w, eventId, choiceIndex) {
  const p = w.pendingEvent;
  if (!p || p.source !== 'events' || p.id !== eventId) return { ok: false, outcomeText: t('ev.noChoice') };
  const def = EVENT_BY_ID.get(eventId);
  if (!def || !Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= def.choices.length) {
    return { ok: false, outcomeText: t('ev.badChoice') };
  }
  if (p.choices[choiceIndex] && p.choices[choiceIndex].disabled) return { ok: false, outcomeText: t('ev.unavailable') };
  return closeEvent(w, stateOf(w), def, choiceIndex, false);
}

/* ---------- step ---------- */
/**
 * Veterancy, objectives and choice events. Reads the 'kill', 'built' and 'captured' events added since
 * the previous call (seen-index). Clears of w.events (main.js) are detected through the marker object.
 */
export function stepEvents(w, dt) {
  const st = stateOf(w);
  const ev = w.events;

  // 1. new events: veterancy and objective progress
  let from = st.idx;
  if (from > ev.length || (from > 0 && ev[from - 1] !== st.mark)) from = 0;   // events were cleared
  const to = ev.length;
  for (let i = from; i < to; i++) {
    const e = ev[i];
    if (e.type === 'kill') { onKill(w, e); progressObjectives(w, e); }
    else if (e.type === 'built' || e.type === 'captured') progressObjectives(w, e);
  }

  // 2. faction aggression multipliers expire
  for (const f of w.factions) {
    if (f.ai && f.ai.aggressionUntil != null && w.t >= f.ai.aggressionUntil) {
      f.ai.aggression = 1;
      f.ai.aggressionUntil = null;
    }
  }

  // 3. objectives
  updateObjectives(w, st);

  // 4. delayed effects of choices
  if (st.timers.length) {
    for (let i = st.timers.length - 1; i >= 0; i--) {
      const tm = st.timers[i];
      if (w.t >= tm.at) { st.timers.splice(i, 1); tm.fn(w); }
    }
  }

  // 5. choice events: timeout, then opening (never while another choice, e.g. the story's, is pending)
  if (w.pendingEvent) {
    const p = w.pendingEvent;
    if (p.source === 'events' && w.t >= p.expiresT) {
      const def = EVENT_BY_ID.get(p.id);
      if (def) closeEvent(w, st, def, p.defaultChoice, true);
      else w.pendingEvent = null;
    }
  } else if (!w.campaign && w.t >= st.nextEventT) {   // campaign: no random choice events
    const def = pickEvent(w, st);
    if (def) openEvent(w, st, def);
    else st.nextEventT = w.t + 10;
  }

  // 6. remember where the scan stopped (events added after this point are new next time)
  st.idx = ev.length;
  st.mark = ev.length ? ev[ev.length - 1] : null;
}
