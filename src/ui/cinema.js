// NOVARA 3D — phase 5 (2026-12-02): cinematics. Letterbox bars, subtitles, a "Skip" button, and two kinds of scenes:
// - hologram scenes (render/hologram.js) for diplomacy: first contact with an empire, truce, alliance signing;
//   the war is paused while they play;
// - camera scenes in space: the Swarm awakening (fly to the nest), the end of the match (orbit around the home world).
import { t, addStrings } from '../core/i18n.js';
import { createHologramRoom } from '../render/hologram.js';

addStrings({
  fr: {
    'cn.skip': 'Passer',
    'cn.contact.1': '« Le Syndicat d’Orion vous salue, étrangers. Tout se négocie… même votre survie. »',
    'cn.contact.2': '« Je suis Ishara, Reine de l’Hégémonie Vael. Inclinez-vous, ou disparaissez. »',
    'cn.contact.3': '« Entité Novara détectée. Analyse en cours. Hostilité : indéterminée. »',
    'cn.you.contact': '« Ici l’Union de Novara. Nous ne cherchons pas la guerre… mais nous saurons la faire. »',
    'cn.truce.1': '« Une trêve, alors. Le commerce vaut mieux que les ruines. »',
    'cn.truce.2': '« La Reine vous accorde la paix. Ne l’oubliez pas. »',
    'cn.truce.3': '« Cessez-le-feu enregistré. Surveillance maintenue. »',
    'cn.ally.1': '« Nos flottes sont les vôtres. Tant que les profits suivent. »',
    'cn.ally.2': '« Ensemble, nos couronnes ne plieront devant rien. »',
    'cn.ally.3': '« Alliance optimale. Menace commune : la Nuée. »',
    'cn.you.ally': '« Alliance scellée. Que la Nuée tremble. »',
    'cn.swarm': 'Dans la ceinture, quelque chose s’éveille… et se multiplie.',
    'cn.arch': 'Sous la mer de {p}, une cité attend depuis des millénaires. Les Architectes ont laissé leur savoir.',
    'cn.capture': '{p} rejoint l’Union de Novara.',
    'cn.raid': 'Sortie d’hyperespace : {f} fond sur {p} !',
    'cn.mother': 'Un vaisseau-mère approche. Sa coque masque les étoiles.',
    'cn.comet': 'Une comète traverse le système.',
    'cn.storm': 'Le soleil s’embrase : tempête solaire !',
    'cn.ship': 'Premier {s} quitte le chantier.',
    'cn.landing': 'Novara Prime. Après des siècles de voyage, la colonie touche enfin le sol.',
    'cn.landing2': 'Construisez la colonie, puis l’astroport : les étoiles vous attendent.',
    'cn.opt': 'Cinématiques', 'cn.opt.all': 'toutes', 'cn.opt.key': 'principales', 'cn.opt.off': 'aucune',
    'cn.win': 'Le système est à vous.', 'cn.lose': 'La dernière lumière de Novara s’éteint.',
  },
  en: {
    'cn.skip': 'Skip',
    'cn.contact.1': '“The Orion Syndicate greets you, strangers. Everything is negotiable… even your survival.”',
    'cn.contact.2': '“I am Ishara, Queen of the Vael Hegemony. Bow, or vanish.”',
    'cn.contact.3': '“Novara entity detected. Analysis in progress. Hostility: undetermined.”',
    'cn.you.contact': '“This is the Novara Union. We do not seek war… but we know how to wage it.”',
    'cn.truce.1': '“A truce, then. Trade beats ruins.”',
    'cn.truce.2': '“The Queen grants you peace. Do not forget it.”',
    'cn.truce.3': '“Ceasefire logged. Monitoring continues.”',
    'cn.ally.1': '“Our fleets are yours. As long as the profits follow.”',
    'cn.ally.2': '“Together, our crowns will bow to nothing.”',
    'cn.ally.3': '“Optimal alliance. Common threat: the Swarm.”',
    'cn.you.ally': '“Alliance sealed. Let the Swarm tremble.”',
    'cn.swarm': 'In the belt, something wakes up… and multiplies.',
    'cn.arch': 'Off the shores of {p}, a city has waited for millennia. The Architects left their knowledge behind.',
    'cn.capture': '{p} joins the Novara Union.',
    'cn.raid': 'Out of hyperspace: {f} dives on {p}!',
    'cn.mother': 'A mothership approaches. Its hull blots out the stars.',
    'cn.comet': 'A comet crosses the system.',
    'cn.storm': 'The sun flares up: solar storm!',
    'cn.ship': 'The first {s} leaves the shipyard.',
    'cn.landing': 'Novara Prime. After centuries of travel, the colony finally touches the ground.',
    'cn.landing2': 'Build the colony, then the astroport: the stars are waiting.',
    'cn.opt': 'Cinematics', 'cn.opt.all': 'all', 'cn.opt.key': 'key ones', 'cn.opt.off': 'none',
    'cn.win': 'The system is yours.', 'cn.lose': 'The last light of Novara goes out.',
  },
});

export function createCinema({ hudRoot, getWorld, getControls }) {
  const room = createHologramRoom();
  const el = document.createElement('div');
  el.className = 'cinema';
  el.hidden = true;
  el.innerHTML = '<div class="cn-bar top"></div><div class="cn-bar bot"></div><div class="cn-sub"></div><button class="cn-skip"></button>';
  hudRoot.appendChild(el);
  const sub = el.querySelector('.cn-sub'), skip = el.querySelector('.cn-skip');
  let cur = null;          // { kind, t, dur, lines, onEnd, speed }
  const queue = [];
  // player setting: all | key | off (help panel). Minor scenes (capture, raid, comet…) respect a cooldown.
  const LEVELS = ['all', 'key', 'off'];
  let level = 'all';
  try { level = localStorage.getItem('novara.cine') || (document.body.classList.contains('mobile') ? 'key' : 'all'); } catch (_) { /* private mode */ }
  let lastMinorT = -1e9;

  function begin(spec) {
    const now = performance.now() / 1000;
    if (level === 'off' || (spec.minor && level !== 'all')) { if (spec.onEnd) spec.onEnd(); return; }
    if (spec.minor) {
      if (cur || queue.length || now - lastMinorT < 25) return;   // never pile up small scenes
      // controls audit: a small scene never steals the camera from a player who is touching the screen
      const c0 = getControls();
      if (c0 && c0.userIdle && c0.userIdle() < 4) { if (spec.onEnd) spec.onEnd(); return; }
      lastMinorT = now;
    }
    if (spec.kind === 'space' && (document.body.classList.contains('surface') || document.body.classList.contains('piloting') || document.body.classList.contains('tuto-on'))) { if (spec.onEnd) spec.onEnd(); return; }
    if (cur) { queue.push(spec); return; }
    const w = getWorld();
    cur = { ...spec, t: 0 };
    el.hidden = false;
    document.body.classList.add('cinema-on');
    skip.textContent = t('cn.skip');
    if (spec.kind === 'holo') {
      room.reset(); room.setCast(spec.cast); if (spec.bridge) setTimeout(() => cur && room.bridge(true), 1800);
      if (w) { cur.speed = w.speed; w.speed = 0; }   // the war waits during a conversation
    }
    const c = getControls();
    if (spec.kind === 'space' && c) {
      if (spec.back !== false && c.getState) cur.back = c.getState();   // return zoom at the end
      c.setEnabled(false);
      if (spec.slow) { try { window.dispatchEvent(new CustomEvent('nv:slowmo', { detail: spec.slow })); } catch (_) { /* ignore */ } }
      if (spec.shot) spec.shot(c);
    }
  }
  function end() {
    if (!cur) return;
    const w = getWorld(), c = getControls();
    if (cur.kind === 'holo' && w && cur.speed != null && w.speed === 0) w.speed = cur.speed;   // audit: a paused game stays paused
    if (cur.kind === 'space' && c) {
      c.setEnabled(true);
      const b = cur.back;
      if (b && b.target && c.flyTo && !cur.stay) c.flyTo({ x: b.target.x, y: 0, z: b.target.z }, b.dist, b.yaw, b.pitch, 1.3);   // zoom back to where the player was
    }
    const cb = cur.onEnd;
    cur = null;
    el.hidden = true; sub.textContent = '';
    document.body.classList.remove('cinema-on');
    if (cb) cb();
    if (queue.length) begin(queue.shift());
  }
  skip.addEventListener('click', end);

  function update(dt) {
    if (!cur) return;
    cur.t += dt;
    if (cur.kind === 'holo') room.update(dt, cur.t);
    const line = (cur.lines || []).filter((l) => cur.t >= l.at).pop();
    const txt = line ? line.text : '';
    if (sub.textContent !== txt) { sub.textContent = txt; sub.classList.remove('in'); void sub.offsetWidth; sub.classList.add('in'); }
    if (cur.t >= cur.dur) end();
  }

  const colorOf = (fid) => { const w = getWorld(); return w && w.factions[fid] ? w.factions[fid].color : '#5ef2e8'; };
  return {
    get holoOn() { return !!(cur && cur.kind === 'holo'); },
    get active() { return !!cur; },
    scene: room.scene, camera: room.camera,
    update, skip: end,
    resize() { room.resize(); },
    contact(fid) {
      begin({ kind: 'holo', dur: 8, cast: [{ fid, color: colorOf(fid) }],
        lines: [{ at: 0.6, text: t(`cn.contact.${fid}`) }, { at: 4.6, text: t('cn.you.contact') }] });
    },
    negotiation(fid, kind) {
      const ally = kind === 'ally';
      begin({ kind: 'holo', dur: ally ? 7.5 : 6, bridge: ally, cast: [{ fid: 0, color: colorOf(0) }, { fid, color: colorOf(fid) }],
        lines: [{ at: 0.6, text: t(`cn.${ally ? 'ally' : 'truce'}.${fid}`) }].concat(ally ? [{ at: 4.2, text: t('cn.you.ally') }] : []) });
    },
    architects(pos, name) {
      begin({ kind: 'space', dur: 5, lines: [{ at: 0.4, text: t('cn.arch', { p: name }) }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 120, Math.atan2(pos.z, pos.x) + 2.0, 0.5, 2.6); } });
    },
    swarmWake(pos) {
      begin({ kind: 'space', dur: 4.5, lines: [{ at: 0.3, text: t('cn.swarm') }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 260, Math.atan2(pos.z, pos.x) + 2.4, 0.45, 2.2); } });
    },
    capture(p) {
      begin({ kind: 'space', minor: true, dur: 3.6, slow: { scale: 0.5, duration: 1.0 }, lines: [{ at: 0.4, text: t('cn.capture', { p: p.name }) }],
        shot: (c) => { if (c.flyTo) c.flyTo(p.pos, p.radius * 4.2, Math.atan2(p.pos.z, p.pos.x) + Math.PI - 1.1, 0.45, 2.4); } });
    },
    raid(pos, f, p) {
      begin({ kind: 'space', minor: true, dur: 3.4, lines: [{ at: 0.3, text: t('cn.raid', { f, p }) }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 220, Math.atan2(pos.z, pos.x) + 2.2, 0.55, 1.8); } });
    },
    mothership(pos) {
      begin({ kind: 'space', dur: 4.2, slow: { scale: 0.6, duration: 1.5 }, lines: [{ at: 0.3, text: t('cn.mother') }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 150, Math.atan2(pos.z, pos.x) + 2.8, 0.28, 2.4); } });
    },
    comet(pos) {
      begin({ kind: 'space', minor: true, dur: 3.6, lines: [{ at: 0.3, text: t('cn.comet') }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 340, Math.atan2(pos.z, pos.x) + 1.6, 0.4, 2.0); } });
    },
    storm() {
      begin({ kind: 'space', minor: true, dur: 3.2, lines: [{ at: 0.2, text: t('cn.storm') }],
        shot: (c) => { if (c.flyTo) c.flyTo({ x: 0, y: 0, z: 0 }, 420, 0.8, 0.3, 1.8); } });
    },
    shipLaunch(pos, name) {
      begin({ kind: 'space', minor: true, dur: 3.0, lines: [{ at: 0.3, text: t('cn.ship', { s: name }) }],
        shot: (c) => { if (c.flyTo) c.flyTo(pos, 60, Math.atan2(pos.z, pos.x) + 2.0, 0.35, 1.6); } });
    },
    /** colony opening: subtitles over the landing (the surface view animates the lander) */
    landing(dur) {
      begin({ kind: 'overlay', dur, lines: [{ at: 0.6, text: t('cn.landing') }, { at: dur * 0.55, text: t('cn.landing2') }] });
    },
    get level() { return level; },
    cycleLevel() { level = LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length]; try { localStorage.setItem('novara.cine', level); } catch (_) { /* ignore */ } return level; },
    levelLabel() { return `${t('cn.opt')} : ${t('cn.opt.' + level)}`; },
    ending(win, home, onEnd) {
      begin({ kind: 'space', dur: 4.5, onEnd, stay: true, lines: [{ at: 0.5, text: t(win ? 'cn.win' : 'cn.lose') }],
        shot: (c) => { if (home && c.flyTo) c.flyTo(home.pos, home.radius * (win ? 9 : 14), Math.atan2(home.pos.z, home.pos.x) + (win ? 2.6 : 0.4), win ? 0.35 : 1.1, 4.2); } });
    },
  };
}
