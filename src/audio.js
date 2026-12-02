// NOVARA 3D — audio procédural (Web Audio pur, aucun fichier). Propriétaire : agent F (ENGAGE §7/§8).
// Contrat : createAudio() → { consume(events, world), update(dt, camera, world), setVolume(v), getVolume(),
// unlock(), dispose() }. Ne lève jamais d'exception ; sans AudioContext, devient un no-op (la voix narrateur
// via speechSynthesis reste possible si elle est activée). Rien ne joue avant unlock() (politique autoplay).

import { voiceLocale } from './core/i18n.js';
import { eventHidden } from './sim/fog.js';

const STORAGE_KEY = 'novara3d_volume';
const VOICE_KEY = 'novara3d_voice';      // '1' = voix du narrateur (speechSynthesis fr-FR), désactivée par défaut
const DEFAULT_VOL = 0.7;
const MAX_VOICES = 24;          // sons d'effets simultanés
const MAX_PER_FRAME = 16;       // nouveaux sons déclenchés par trame
const MAX_DIST = 1500;          // au-delà, l'événement est ignoré
const CHORD_LEN = 8;            // secondes par accord
const ARP_STEP = 0.5;           // pas de l'arpège (s)
const KICK_STEP = 0.75;         // pas de la pulsation basse (s)
const OWNER_FREQ = [1100, 820, 660, 1250]; // fréquence de base par faction (0 = joueur)
const MUSIC_GAIN = 0.5;         // gain du bus musique (busMusic) hors ducking
// Accords Am – F – C – G, 4 notes chacun (Hz)
const CHORDS = [
  [110, 130.81, 164.81, 220],
  [87.31, 110, 130.81, 174.61],
  [130.81, 164.81, 196, 261.63],
  [98, 123.47, 146.83, 196],
];
// Limites par seconde (fenêtre glissante par type d'événement)
const RATE = {
  fire: 25, hit: 20, explode: 10, spawn: 6, domeHit: 8, notify: 3, turretDown: 3, built: 6,
  ability: 12, missile: 14, rankUp: 2, objective: 4, story: 3, pilotKill: 8, narrator: 4,
};
const AB_DEDUPE = 2.5;          // fenêtre (s) pendant laquelle une charge déjà jouée n'est pas rejouée
const IDENT_Q = { x: 0, y: 0, z: 0, w: 1 };

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

function readVolume() {
  try {
    const raw = globalThis.localStorage ? globalThis.localStorage.getItem(STORAGE_KEY) : null;
    const v = parseFloat(raw);
    return Number.isFinite(v) ? clamp(v, 0, 1) : DEFAULT_VOL;
  } catch (_) { return DEFAULT_VOL; }
}

function writeVolume(v) {
  try { if (globalThis.localStorage) globalThis.localStorage.setItem(STORAGE_KEY, String(v)); } catch (_) { /* ignore */ }
}

function voiceEnabled() {
  try {
    return !!globalThis.localStorage && globalThis.localStorage.getItem(VOICE_KEY) === '1';
  } catch (_) { return false; }
}

// Voix dans la langue du jeu (fr-FR ou en-US, via i18n.voiceLocale()). Préfère les voix naturelles
// (« Natural », « Online », « Google ») quand le navigateur en expose ; sinon null (voix par défaut).
function pickVoice(ss, locale) {
  try {
    const list = typeof ss.getVoices === 'function' ? ss.getVoices() : null;
    if (!list || !list.length) return null;
    const pre = locale.slice(0, 2).toLowerCase();
    const score = (v) => {
      const l = String(v.lang || '').replace('_', '-').toLowerCase();
      if (!l.startsWith(pre)) return -1;
      let s = l === locale.toLowerCase() ? 4 : 1;
      if (/natural|neural|online/i.test(v.name || '')) s += 6;
      else if (/google/i.test(v.name || '')) s += 3;
      return s;
    };
    let best = null, bs = -1;
    for (const v of list) { const s = v ? score(v) : -1; if (s > bs) { bs = s; best = v; } }
    return bs >= 0 ? best : null;
  } catch (_) { return null; }
}

// Parle une réplique du narrateur. Retourne la durée estimée (s) si la parole a démarré, sinon 0.
// Une réplique « haute priorité » coupe la précédente ; une réplique normale est écartée si l'on parle déjà.
function speakLine(text, high) {
  try {
    const g = globalThis;
    const ss = g.speechSynthesis;
    const Utt = g.SpeechSynthesisUtterance;
    if (!ss || typeof Utt !== 'function' || !voiceEnabled()) return 0;
    if (ss.speaking) {
      if (!high) return 0;
      if (typeof ss.cancel === 'function') ss.cancel();
    }
    const u = new Utt(text);
    const loc = voiceLocale();
    u.lang = loc;
    u.rate = 1.02;
    u.pitch = 0.8;
    const fv = pickVoice(ss, loc);
    if (fv) u.voice = fv;
    ss.speak(u);
    return Math.min(12, 0.6 + text.length / 13);
  } catch (_) { return 0; }
}

export function createAudio() {
  let vol = readVolume();
  let ctx = null;
  let disposed = false;
  let master = null, busMusic = null, busSfx = null, busUi = null;
  let noiseBuf = null;
  let padOscs = [], padGain = null, pluckBus = null, delayIn = null;
  let engGain = null, engSaw = null, engLp = null, engBp = null, engNz = null, engNzGain = null;
  let curChord = -1;
  let nextArp = 0, nextKick = 0;
  let intensity = 0;
  let duckUntil = 0;              // fin (temps audio) du ducking de la musique par le narrateur
  let curWorld = null;            // dernier monde reçu (pilotId pour les kills et le moteur)
  const voices = [];              // { end, nodes[], sfx }
  let sfxActive = 0;
  let framePlays = 0;
  const fireTimes = [];           // horodatages (temps audio) des tirs récents
  const rates = {};
  const abLast = {};              // dernier déclenchement d'une charge de capacité : « id:owner » → t
  let camera = null;
  const S = { att: 1, pan: 0 };   // résultat de spatial()

  const ok = () => ctx !== null && !disposed;

  // Fenêtre glissante « n événements par seconde » par type.
  function allow(key, now) {
    let r = rates[key];
    if (!r) r = rates[key] = { t0: now, n: 0 };
    if (now - r.t0 >= 1) { r.t0 = now; r.n = 0; }
    if (r.n >= (RATE[key] || 10)) return false;
    r.n++;
    return true;
  }

  // Calcule atténuation et panoramique depuis la position caméra. false = hors portée.
  function spatial(pos) {
    if (!pos || typeof pos.x !== 'number' || typeof pos.z !== 'number') return false;
    if (!camera || !camera.position) { S.att = 1; S.pan = 0; return true; }
    const cp = camera.position;
    const dx = pos.x - cp.x, dy = (pos.y || 0) - (cp.y || 0), dz = pos.z - cp.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (!(dist < MAX_DIST)) return false;
    // Axe droit de la caméra = première colonne de la matrice de rotation du quaternion.
    const q = camera.quaternion || IDENT_Q;
    const rx = 1 - 2 * (q.y * q.y + q.z * q.z);
    const ry = 2 * (q.x * q.y + q.z * q.w);
    const rz = 2 * (q.x * q.z - q.y * q.w);
    const side = dx * rx + dy * ry + dz * rz;
    S.pan = clamp(side / (dist * 1.2 + 1), -1, 1);
    const f = 1 - dist / MAX_DIST;
    S.att = 0.08 + 0.92 * f * f;
    return true;
  }

  // Événements « du joueur » : jouer au centre, sans atténuation ; sinon spatialisé.
  function placeOn(e) {
    if (e.owner === 0) { S.pan = 0; S.att = 1; return true; }
    return spatial(e.pos);
  }

  // Voix d'effet : un GainNode à enveloppe (attaque/décroissance), panoramique optionnel.
  // Retourne null si la limite de voix est atteinte.
  function voice(bus, pan, dur, peak, attack, sfx, delay) {
    if (framePlays >= MAX_PER_FRAME) return null;
    if (sfx && sfxActive >= MAX_VOICES) return null;
    framePlays++;
    const t0 = ctx.currentTime + (delay || 0);
    const t1 = t0 + dur;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(peak, 0.0002), t0 + Math.min(attack, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    const nodes = [g];
    if (pan !== undefined && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p); p.connect(bus); nodes.push(p);
    } else {
      g.connect(bus);
    }
    voices.push({ end: t1 + 0.1, nodes, sfx: !!sfx });
    if (sfx) sfxActive++;
    return { g, t0, t1, nodes };
  }

  // Oscillateur entre t0 et t1 (fréquence glissante f0 → f1), relié à dest.
  function tone(v, type, f0, f1, dest, detune) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, v.t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, v.t1);
    if (detune) o.detune.value = detune;
    o.connect(dest || v.g);
    o.start(v.t0);
    o.stop(v.t1 + 0.02);
    v.nodes.push(o);
    return o;
  }

  // Bruit filtré (buffer partagé) avec balayage de fréquence optionnel.
  function noise(v, ftype, f0, f1, q, dest) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = ftype;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, v.t0);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, v.t1);
    s.connect(f);
    f.connect(dest || v.g);
    s.start(v.t0, Math.random() * 1.5);
    s.stop(v.t1 + 0.02);
    v.nodes.push(s, f);
    return f;
  }

  // Bip court sur le bus UI (ou sur busSfx) à une fréquence donnée.
  function beep(freq, delay, dur, peak, type) {
    const v = voice(busUi, undefined, dur, peak, 0.01, false, delay);
    if (v) tone(v, type || 'sine', freq, freq);
  }

  // ---- SFX ----
  function playFire(e) {
    const base = OWNER_FREQ[e.owner] || 900;
    const pan = S.pan, a = S.att;
    if (e.weapon === 'beam') {
      const v = voice(busSfx, pan, 0.32, 0.05 * a, 0.02, true);
      if (!v) return;
      tone(v, 'sawtooth', base * 0.4, base * 0.8);
      noise(v, 'bandpass', 800, 2600, 4);
    } else if (e.weapon === 'heavy') {
      const v = voice(busSfx, pan, 0.3, 0.09 * a, 0.01, true);
      if (!v) return;
      tone(v, 'triangle', base * 0.22, base * 0.09);
      noise(v, 'lowpass', 900, 200, 1);
    } else if (e.weapon === 'turret') {
      const v = voice(busSfx, pan, 0.35, 0.09 * a, 0.01, true);
      if (!v) return;
      tone(v, 'sine', 150, 45);
      noise(v, 'lowpass', 500, 120, 0.7);
    } else {
      const v = voice(busSfx, pan, 0.14, 0.025 * a, 0.003, true);
      if (!v) return;
      tone(v, 'square', base, base * 0.35);
    }
  }

  function playCaptured(e) {
    if (e.owner === 0) {
      // Accord triomphal (joueur)
      const v = voice(busUi, undefined, 1.8, 0.06, 0.03, true);
      if (!v) return;
      for (const f of [261.63, 329.63, 392, 523.25]) tone(v, 'triangle', f, f);
      tone(v, 'sine', 1046.5, 1046.5);
    } else if (e.prev === 0) {
      // Accord sombre et grave (planète perdue)
      const v = voice(busSfx, undefined, 2.2, 0.07, 0.4, true);
      if (!v) return;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 500;
      lp.connect(v.g);
      v.nodes.push(lp);
      for (const f of [110, 130.81, 155.56]) tone(v, 'sawtooth', f, f * 0.98, lp);
    }
  }

  // ---- Capacités (ENGAGE §7 : 'ability' par id et phase) ----
  // Phases : start | charge (= charge en cours) | impact | end (silencieux).
  function playAbility(e, now) {
    const id0 = String(e.id || '');
    // powers rework: stasis sounds like the old shield, reinforcements like a jump, sabotage like an EMP
    const id = { stasisField: 'emergencyShield', reinforcements: 'warpJump', sabotage: 'emp' }[id0] || id0;
    const phase = String(e.phase || 'start');
    if (phase === 'end') return;
    const charge = phase === 'start' || phase === 'charge';
    // Une même charge (start puis charge) ne se rejoue pas dans la fenêtre de déduplication.
    if (charge) {
      const k = id + ':' + (e.owner | 0);
      const last = abLast[k];
      if (last !== undefined && now - last < AB_DEDUPE) return;
      abLast[k] = now;
    }
    if (!allow('ability', now)) return;
    if (!placeOn(e)) return;
    abilitySound(id, phase, charge, S.pan, S.att, e.owner, now);
  }

  function abilitySound(id, phase, charge, pan, a, owner, now) {
    const impact = phase === 'impact';
    switch (id) {
      case 'orbitalStrike': {
        if (charge) {
          // Alarme montante pendant les 2 s d'alerte
          const v = voice(busSfx, pan, 2.0, 0.05 * a, 0.08, true);
          if (v) { tone(v, 'sawtooth', 320, 900); tone(v, 'triangle', 326, 910); }
        } else if (impact) {
          // Impact massif : sub-basse + traîne de grondement
          const v = voice(busSfx, pan, 4.0, 0.42 * a, 0.004, true);
          if (v) { tone(v, 'sine', 62, 22); noise(v, 'lowpass', 420, 45, 0.7); }
          const w = voice(busSfx, pan, 0.4, 0.2 * a, 0.002, true);
          if (w) noise(w, 'lowpass', 1800, 200, 0.7);
        }
        return;
      }
      case 'mainCannon': {
        if (charge) {
          // Sifflement montant de la charge (2 s)
          const v = voice(busSfx, pan, 2.0, 0.035 * a, 0.3, true);
          if (v) { tone(v, 'sine', 200, 1800); tone(v, 'sine', 400, 3600); }
        } else if (impact) {
          // Craquement de décharge puis boum
          const c = voice(busSfx, pan, 0.2, 0.22 * a, 0.002, true);
          if (c) noise(c, 'highpass', 3000, 800, 1);
          const b = voice(busSfx, pan, 1.4, 0.34 * a, 0.005, true);
          if (b) { tone(b, 'sine', 110, 28); noise(b, 'lowpass', 900, 120, 0.7); }
        }
        return;
      }
      case 'warpJump': {
        if (charge) {
          // Bourdonnement de distorsion
          const v = voice(busSfx, pan, 2.5, 0.05 * a, 0.6, true);
          if (v) { tone(v, 'sine', 55, 110); tone(v, 'triangle', 110.5, 220); }
        } else if (impact) {
          // Whoosh de sortie de saut
          const v = voice(busSfx, pan, 1.4, 0.16 * a, 0.25, true);
          if (v) noise(v, 'bandpass', 300, 3000, 1.5);
        }
        return;
      }
      case 'emergencyShield': {
        if (charge) {
          // Nappe vitreuse qui monte
          const v = voice(busSfx, pan, 1.8, 0.03 * a, 0.6, true);
          if (v) { tone(v, 'sine', 600, 1200); tone(v, 'sine', 900, 1800); tone(v, 'triangle', 2000, 2400); }
        }
        return;
      }
      case 'repairDrones': {
        if (charge) {
          // Petites scintillations douces
          for (let i = 0; i < 5; i++) {
            const f = 1200 + Math.random() * 1200;
            const v = voice(busSfx, pan, 0.14, 0.018 * a, 0.004, true, i * 0.22 + Math.random() * 0.1);
            if (v) tone(v, 'sine', f, f * 1.1);
          }
        }
        return;
      }
      case 'overcharge': {
        if (charge) {
          // Bourdonnement granuleux
          const v = voice(busSfx, pan, 1.0, 0.045 * a, 0.05, true);
          if (v) { tone(v, 'sawtooth', 92, 86); noise(v, 'bandpass', 900, 700, 2); }
        }
        return;
      }
      case 'afterburner': {
        if (charge) {
          // Whoosh de postcombustion
          const v = voice(busSfx, pan, 1.4, 0.1 * a, 0.4, true);
          if (v) noise(v, 'bandpass', 200, 2500, 1);
        }
        return;
      }
      case 'emp': {
        if (charge || impact) {
          // Zap électrique + crépitement
          const z = voice(busSfx, pan, 0.28, 0.05 * a, 0.002, true);
          if (z) tone(z, 'square', 1500, 200);
          const c = voice(busSfx, pan, 0.5, 0.045 * a, 0.01, true, 0.02);
          if (c) noise(c, 'bandpass', 3000, 1500, 3);
        }
        return;
      }
      case 'missileBarrage': {
        if (charge) {
          // Un sifflement court par missile lancé (limité en débit)
          for (let i = 0; i < 3; i++) {
            if (!allow('missile', now)) break;
            const v = voice(busSfx, pan, 0.5, 0.03 * a, 0.04, true, i * 0.12);
            if (v) noise(v, 'bandpass', 1200, 4000, 1.5);
          }
        } else if (impact) {
          // Petites explosions à l'impact
          for (let i = 0; i < 3; i++) {
            if (!allow('missile', now)) break;
            const v = voice(busSfx, pan, 0.4, 0.08 * a, 0.005, true, 0.05 + i * 0.13);
            if (v) { noise(v, 'lowpass', 1500, 200, 0.7); tone(v, 'sine', 110, 50); }
          }
        }
        return;
      }
      default: {
        // Capacité inconnue : simple blip sur la base de la faction
        if (phase === 'start') {
          const b = OWNER_FREQ[owner] || 900;
          const v = voice(busUi, undefined, 0.2, 0.03, 0.01, false);
          if (v) tone(v, 'sine', b, b * 1.5);
        }
      }
    }
  }

  // Fanfare courte (3 notes puis accord) pour la promotion du vaisseau du joueur.
  function playFanfare() {
    const notes = [523.25, 659.25, 783.99];
    for (let i = 0; i < 3; i++) {
      const v = voice(busUi, undefined, 0.22 + (i === 2 ? 0.5 : 0), 0.05, 0.008, false, i * 0.13);
      if (v) { tone(v, 'triangle', notes[i], notes[i]); tone(v, 'sine', notes[i] * 2, notes[i] * 2); }
    }
    const c = voice(busUi, undefined, 1.0, 0.045, 0.02, false, 0.4);
    if (c) for (const f of [523.25, 659.25, 783.99, 1046.5]) tone(c, 'triangle', f, f);
  }

  // Objectifs : nouveau (deux bips doux) / accompli (accord lumineux) / échoué (grave descendant).
  function playObjective(phase) {
    if (phase === 'new') {
      beep(660, 0, 0.14, 0.035);
      beep(880, 0.16, 0.18, 0.035);
    } else if (phase === 'done') {
      const v = voice(busUi, undefined, 1.6, 0.045, 0.02, false);
      if (v) { for (const f of [523.25, 659.25, 783.99]) tone(v, 'triangle', f, f); tone(v, 'sine', 1046.5, 1046.5); }
    } else if (phase === 'failed') {
      const v = voice(busUi, undefined, 0.9, 0.05, 0.02, false);
      if (v) tone(v, 'triangle', 220, 97);
    }
  }

  // Événement à choix : « open » = salve de statique radio + signal à deux tons ; « resolved » = deux notes.
  function playStory(phase) {
    if (phase === 'open') {
      const s = voice(busUi, undefined, 0.6, 0.03, 0.05, false);
      if (s) noise(s, 'bandpass', 1500, 1500, 0.6);
      beep(1000, 0.5, 0.18, 0.04);
      beep(1500, 0.72, 0.25, 0.04);
    } else if (phase === 'resolved') {
      beep(880, 0, 0.15, 0.03);
      beep(660, 0.14, 0.25, 0.03);
    }
  }

  // Kill par le vaisseau piloté : « tic » sec + petit carillon.
  function playPilotKill() {
    const t = voice(busUi, undefined, 0.03, 0.05, 0.002, false);
    if (t) tone(t, 'square', 1800, 1200);
    const c = voice(busUi, undefined, 0.35, 0.03, 0.01, false, 0.04);
    if (c) tone(c, 'sine', 1320, 1320);
  }

  // Bip radio + statique légère sous chaque réplique du narrateur.
  function playNarratorBip() {
    const a = voice(busUi, undefined, 0.09, 0.05, 0.003, false);
    if (a) tone(a, 'square', 1000, 1000);
    const s = voice(busUi, undefined, 0.35, 0.015, 0.05, false, 0.09);
    if (s) noise(s, 'bandpass', 2200, 2200, 0.8);
  }

  // Ducking de la musique (−6 dB) pendant que le narrateur parle ; restauré dans update().
  function duckMusic(now, dur) {
    if (!busMusic) return;
    busMusic.gain.setTargetAtTime(MUSIC_GAIN * 0.5, now, 0.08);
    duckUntil = now + dur;
  }

  // Réplique du narrateur : fonctionne aussi sans AudioContext (voix seule).
  function narrate(e, now, live) {
    try {
      const high = e.priority === 'high' || (typeof e.priority === 'number' && e.priority >= 2);
      if (live && (high || allow('narrator', now))) playNarratorBip();
      const text = typeof e.text === 'string' ? e.text.slice(0, 400) : '';
      const dur = text ? speakLine(text, high) : 0;
      if (live && dur > 0) duckMusic(now, dur);
    } catch (_) { /* no-op */ }
  }

  // Moteur du vaisseau piloté : bruit filtré + sawtooth grave, suivent la vitesse et le boost.
  function updateEngine(now, world) {
    if (!engGain) return;
    let ship = null;
    if (world && world.pilotId !== null && world.pilotId !== undefined) {
      const map = world.shipsById;
      ship = map && typeof map.get === 'function' ? map.get(world.pilotId) : null;
    }
    const on = !!(ship && ship.piloted && !ship.dead);
    let throttle = 0, boost = 0;
    if (on) {
      const vx = ship.vel ? ship.vel.x || 0 : 0, vz = ship.vel ? ship.vel.z || 0 : 0;
      const sp = clamp(Math.sqrt(vx * vx + vz * vz) / 45, 0, 1);
      const p = ship.pilot || null;
      const th = p ? clamp(Math.abs(p.thrust || 0), 0, 1) : 0;
      boost = p && p.boost ? 1 : 0;
      throttle = Math.max(sp, th * 0.7);
      engSaw.frequency.setTargetAtTime(48 + 70 * throttle + 30 * boost, now, 0.12);
      engLp.frequency.setTargetAtTime(200 + 900 * throttle + 500 * boost, now, 0.12);
      engBp.frequency.setTargetAtTime(280 + 1000 * throttle + 300 * boost, now, 0.12);
      engNzGain.gain.setTargetAtTime(0.5 + 0.5 * throttle + 0.4 * boost, now, 0.12);
    }
    const level = on ? 0.03 + 0.05 * throttle + 0.02 * boost : 0;
    engGain.gain.setTargetAtTime(level, now, on ? 0.4 : 0.25);
  }

  function handle(e, now) {
    switch (e.type) {
      case 'fire': {
        fireTimes.push(now);
        if (fireTimes.length > 400) fireTimes.shift();
        if (!allow('fire', now)) return;
        if (!spatial(e.from || e.to)) return;
        playFire(e);
        return;
      }
      case 'hit': {
        if (!allow('hit', now) || !spatial(e.pos)) return;
        if (e.shield) {
          const v = voice(busSfx, S.pan, 0.18, 0.03 * S.att, 0.005, true);
          if (v) tone(v, 'sine', 2200, 2800);
        } else {
          const v = voice(busSfx, S.pan, 0.06, 0.02 * S.att, 0.002, true);
          if (v) noise(v, 'bandpass', 2000, 2000, 1);
        }
        return;
      }
      case 'explode': {
        if (!allow('explode', now) || !spatial(e.pos)) return;
        const size = clamp(Number(e.size) || 2, 1, 8);
        const k = size / 8;
        const v = voice(busSfx, S.pan, 0.5 + 1.1 * k, (0.12 + 0.3 * k) * S.att, 0.01, true);
        if (!v) return;
        noise(v, 'lowpass', 2500, 250, 0.7);
        tone(v, 'sine', 120, 35);
        return;
      }
      case 'spawn': {
        if (!allow('spawn', now) || !spatial(e.pos)) return;
        const v = voice(busSfx, S.pan, 0.9, 0.045 * S.att, 0.2, true);
        if (v) noise(v, 'bandpass', 300, 1500, 1.5);
        return;
      }
      case 'built': {
        if (e.owner !== 0 || !allow('built', now)) return;
        const a = voice(busUi, undefined, 0.5, 0.05, 0.01, false);
        if (a) tone(a, 'sine', 880, 880);
        const b = voice(busUi, undefined, 0.5, 0.05, 0.01, false, 0.08);
        if (b) tone(b, 'sine', 1320, 1320);
        return;
      }
      case 'captured':
        playCaptured(e);
        return;
      case 'notify': {
        const alarm = e.kind === 'warn' || e.kind === 'bad';
        if (!alarm && e.kind !== 'good') return;
        if (e.factionId !== undefined && e.factionId !== null && e.factionId !== 0) return;
        if (!allow('notify', now)) return;
        if (alarm) {
          const a = voice(busUi, undefined, 0.16, 0.035, 0.005, false);
          if (a) tone(a, 'square', 660, 660);
          const b = voice(busUi, undefined, 0.16, 0.035, 0.005, false, 0.16);
          if (b) tone(b, 'square', 440, 440);
        } else {
          const a = voice(busUi, undefined, 0.3, 0.035, 0.01, false);
          if (a) tone(a, 'sine', 784, 784);
          const b = voice(busUi, undefined, 0.3, 0.035, 0.01, false, 0.1);
          if (b) tone(b, 'sine', 988, 988);
        }
        return;
      }
      case 'domeHit': {
        if (!allow('domeHit', now) || !spatial(e.pos)) return;
        const v = voice(busSfx, S.pan, 0.35, 0.09 * S.att, 0.01, true);
        if (v) tone(v, 'sine', 220, 140);
        return;
      }
      case 'turretDown': {
        if (!allow('turretDown', now)) return;
        const v = voice(busSfx, undefined, 0.5, 0.1, 0.01, true);
        if (!v) return;
        tone(v, 'sine', 90, 40);
        noise(v, 'lowpass', 400, 120, 0.7);
        return;
      }
      case 'ability':
        playAbility(e, now);
        return;
      case 'rankUp':
        // Promotions du joueur uniquement (les IA montent en rang sans fanfare)
        if (e.owner !== 0 || !allow('rankUp', now)) return;
        playFanfare();
        return;
      case 'objective':
        if (!allow('objective', now)) return;
        playObjective(e.phase);
        return;
      case 'storyEvent':
        if (!allow('story', now)) return;
        playStory(e.phase);
        return;
      case 'kill': {
        // Seul le kill réalisé par le vaisseau piloté produit un son
        const mine = e.piloted === true ||
          (!!curWorld && curWorld.pilotId !== null && curWorld.pilotId !== undefined && e.killerId === curWorld.pilotId);
        if (!mine || !allow('pilotKill', now)) return;
        playPilotKill();
        return;
      }
      default:
        return;
    }
  }

  // ---- Musique générative ----
  function scheduleArp(t) {
    if (curChord < 0 || Math.random() > 0.2 + 0.6 * intensity) return;
    const f = CHORDS[curChord][(Math.random() * 4) | 0] * (Math.random() < 0.5 ? 2 : 4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    const o = ctx.createOscillator();
    o.type = Math.random() < 0.5 ? 'triangle' : 'sine';
    o.frequency.setValueAtTime(f, t);
    o.connect(g);
    g.connect(pluckBus);
    g.connect(delayIn);
    o.start(t);
    o.stop(t + 1.65);
    voices.push({ end: t + 1.7, nodes: [o, g], sfx: false });
  }

  function scheduleKick(t) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * intensity, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.35);
    o.connect(g);
    g.connect(busMusic);
    o.start(t);
    o.stop(t + 0.42);
    voices.push({ end: t + 0.45, nodes: [o, g], sfx: false });
  }

  function build(AC) {
    ctx = new AC();
    const sr = ctx.sampleRate || 44100;

    master = ctx.createGain();
    master.gain.value = vol * 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ctx.destination);

    busMusic = ctx.createGain(); busMusic.gain.value = MUSIC_GAIN; busMusic.connect(master);
    busSfx = ctx.createGain(); busSfx.gain.value = 0.8; busSfx.connect(master);
    busUi = ctx.createGain(); busUi.gain.value = 0.6; busUi.connect(master);

    // Bruit blanc partagé (créé une seule fois)
    const len = Math.floor(sr * 2);
    noiseBuf = ctx.createBuffer(1, len, sr);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    // Nappe : 4 notes × (scie + triangle désaccordées), filtre passe-bas à LFO lent
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 800;
    padFilter.Q.value = 0.8;
    padGain = ctx.createGain();
    padGain.gain.value = 0;
    padFilter.connect(padGain);
    padGain.connect(busMusic);
    padGain.gain.setTargetAtTime(0.03, ctx.currentTime, 3);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.04;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 250;
    lfo.connect(lfoGain);
    lfoGain.connect(padFilter.frequency);
    lfo.start();
    padOscs = [];
    for (let i = 0; i < 4; i++) {
      for (const [type, det] of [['sawtooth', 6], ['triangle', -6]]) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = CHORDS[0][i];
        o.detune.value = det;
        o.connect(padFilter);
        o.start();
        padOscs.push(o);
      }
    }

    // Arpège : plaques + delay à feedback 0.35 s
    pluckBus = ctx.createGain(); pluckBus.gain.value = 0.6; pluckBus.connect(busMusic);
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.35;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const wet = ctx.createGain(); wet.gain.value = 0.5;
    delay.connect(fb); fb.connect(delay);
    delay.connect(wet); wet.connect(busMusic);
    delayIn = delay;

    // Moteur du vaisseau piloté : sawtooth grave + bruit filtré, silencieux tant qu'on ne pilote pas
    engGain = ctx.createGain(); engGain.gain.value = 0; engGain.connect(busSfx);
    engLp = ctx.createBiquadFilter(); engLp.type = 'lowpass'; engLp.frequency.value = 200; engLp.Q.value = 1.5;
    engLp.connect(engGain);
    engSaw = ctx.createOscillator(); engSaw.type = 'sawtooth'; engSaw.frequency.value = 48;
    engSaw.connect(engLp); engSaw.start();
    engBp = ctx.createBiquadFilter(); engBp.type = 'bandpass'; engBp.frequency.value = 280; engBp.Q.value = 0.9;
    engNzGain = ctx.createGain(); engNzGain.gain.value = 0.5; engNzGain.connect(engGain);
    engBp.connect(engNzGain);
    engNz = ctx.createBufferSource(); engNz.buffer = noiseBuf; engNz.loop = true;
    engNz.connect(engBp); engNz.start(0);

    curChord = 0;
    intensity = 0;
    nextArp = ctx.currentTime + 0.5;
    nextKick = ctx.currentTime + 0.5;
  }

  function prune(now) {
    for (let i = voices.length - 1; i >= 0; i--) {
      const v = voices[i];
      if (v.end >= now) continue;
      if (v.sfx) sfxActive--;
      for (const n of v.nodes) { try { n.disconnect(); } catch (_) { /* ignore */ } }
      voices.splice(i, 1);
    }
  }

  return {
    consume(events, world) {
      try {
        if (!events || typeof events.length !== 'number') return;
        if (world) curWorld = world;
        const live = ok() && ctx.state === 'running';
        const now = live ? ctx.currentTime : 0;
        if (live) framePlays = 0;
        for (let i = 0; i < events.length; i++) {
          const e = events[i];
          if (!e || typeof e !== 'object') continue;
          try {
            if (e.type === 'narrator') { narrate(e, now, live); continue; }
            if (live && !(curWorld && eventHidden(curWorld, e))) handle(e, now);   // fog: fights out of sight stay silent
          } catch (_) { /* un événement malformé ne doit pas casser la trame */ }
        }
      } catch (_) { /* no-op */ }
    },

    update(dt, cam, world) {
      try {
        if (!ok()) return;
        if (cam) camera = cam;
        if (world) curWorld = world;
        const now = ctx.currentTime;
        prune(now);
        if (ctx.state !== 'running') return;

        // Fin du ducking narrateur : retour progressif au niveau musique normal.
        if (duckUntil && now > duckUntil) {
          duckUntil = 0;
          busMusic.gain.setTargetAtTime(MUSIC_GAIN, now, 0.4);
        }

        // Intensité de combat : tirs dans les 3 dernières secondes, lissée.
        const cutoff = now - 3;
        while (fireTimes.length && fireTimes[0] < cutoff) fireTimes.shift();
        const target = clamp(fireTimes.length / 30, 0, 1);
        const d = clamp(typeof dt === 'number' && dt === dt ? dt : 0.016, 0, 0.25);
        intensity += (target - intensity) * Math.min(1, d * 0.8);

        // Changement d'accord (glissement doux)
        const ci = Math.floor(now / CHORD_LEN) % CHORDS.length;
        if (ci !== curChord) {
          curChord = ci;
          const notes = CHORDS[ci];
          for (let i = 0; i < 4; i++) {
            padOscs[i * 2].frequency.setTargetAtTime(notes[i], now, 1.2);
            padOscs[i * 2 + 1].frequency.setTargetAtTime(notes[i], now, 1.2);
          }
        }
        padGain.gain.setTargetAtTime(0.03 + 0.02 * intensity, now, 1.2);

        if (nextArp < now - 1) nextArp = now;
        while (nextArp < now + 0.2) { scheduleArp(nextArp); nextArp += ARP_STEP; }

        if (intensity > 0.12) {
          if (nextKick < now - 1) nextKick = now;
          while (nextKick < now + 0.2) { scheduleKick(nextKick); nextKick += KICK_STEP; }
        } else if (nextKick < now) {
          nextKick = now + 0.05;
        }

        // Moteur du vaisseau piloté (fondu entrée/sortie selon world.pilotId)
        updateEngine(now, curWorld);
      } catch (_) { /* no-op */ }
    },

    setVolume(v) {
      try {
        const n = Number(v);
        if (Number.isFinite(n)) vol = clamp(n, 0, 1);
        writeVolume(vol);
        if (ok() && master) master.gain.setTargetAtTime(vol * 0.9, ctx.currentTime, 0.05);
      } catch (_) { /* no-op */ }
    },

    getVolume() { return vol; },

    unlock() {
      try {
        if (disposed) return;
        if (!ctx) {
          const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
          if (!AC) return;
          try { build(AC); } catch (_) { ctx = null; return; }
        }
        if (ctx.state === 'suspended' && ctx.resume) {
          const p = ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
      } catch (_) { /* no-op */ }
    },

    dispose() {
      try {
        disposed = true;
        for (const v of voices) for (const n of v.nodes) { try { n.disconnect(); } catch (_) { /* ignore */ } }
        voices.length = 0;
        sfxActive = 0;
        try { if (globalThis.speechSynthesis && globalThis.speechSynthesis.cancel) globalThis.speechSynthesis.cancel(); } catch (_) { /* ignore */ }
        if (ctx) {
          const p = ctx.close ? ctx.close() : null;
          if (p && p.catch) p.catch(() => {});
        }
      } catch (_) { /* no-op */ }
      ctx = null;
    },
  };
}
