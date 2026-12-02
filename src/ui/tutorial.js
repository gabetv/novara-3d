// NOVARA 3D — guided tutorial (replaces the "first steps" checklist).
// One coach card at a time + a spotlight ring on the thing to touch (a HUD element or a 3D planet).
// The match is paused for the whole tutorial; action steps advance by themselves when the player does the thing.
// Runs once per browser (localStorage), can be replayed from the help overlay, skipped at any time.
import { t, addStrings } from '../core/i18n.js';
import { bus } from '../core/util.js';

const DONE_KEY = 'novara.tuto.done';

addStrings({
  fr: {
    'tuto.skip': 'Passer le tutoriel',
    'tuto.next': 'Suivant',
    'tuto.go': 'Commencer',
    'tuto.play': 'Jouer !',
    'tuto.yourTurn': 'À vous',
    'tuto.replay': 'Revoir le tutoriel',
    'tuto.paused': 'Partie en pause pendant le tutoriel',
    'tuto.welcome.t': 'Bienvenue, commandant',
    'tuto.welcome.x': 'Vous dirigez l’Union de Novara (en cyan). Votre but : prendre les planètes du système. Ce tutoriel dure une minute ; la partie attend.',
    'tuto.res.t': 'Vos ressources',
    'tuto.res.x': 'Métal, cristal et deutérium. Vos planètes les produisent en continu ; ils paient les bâtiments et les vaisseaux.',
    'tuto.home.t': 'Votre planète',
    'tuto.home.x': 'Cliquez sur Novara Prime, entourée ici, pour ouvrir sa fiche.',
    'tuto.home.xm': 'Touchez Novara Prime, entourée ici, pour ouvrir sa fiche.',
    'tuto.build.t': 'Construire',
    'tuto.build.x': 'Choisissez un emplacement libre, puis « Construire » sur un bâtiment. Une mine de plus = plus de ressources.',
    'tuto.build.x2': 'Choisissez un bâtiment et appuyez sur « Construire ».',
    'tuto.ship.t': 'Produire un vaisseau',
    'tuto.ship.x': 'Votre chantier orbital fabrique la flotte. Lancez un Chasseur.',
    'tuto.close.t': 'Fermer une fiche',
    'tuto.close.x': 'Fermez la fiche avec ✕. Toucher l’espace vide la ferme aussi.',
    'tuto.fleet.t': 'Votre flotte',
    'tuto.fleet.x': 'Ce bouton sélectionne tous vos vaisseaux d’un coup.',
    'tuto.send.t': 'Capturer une planète',
    'tuto.send.x': 'Faites un clic droit sur {name}, entourée : la flotte y va, détruit ses défenses et la capture.',
    'tuto.send.xm': 'Touchez {name}, entourée : la flotte y va, détruit ses défenses et la capture.',
    'tuto.power.t': 'Pouvoirs de commandement',
    'tuto.power.x': 'Frappe, Stase (fige l’ennemi), Renforts, Réparer, Sabotage (coupe les défenses d’une planète). Ils se rechargent avec l’énergie (barre violette) : touchez-en un, puis visez.',
    'tuto.map.t': 'C’est parti',
    'tuto.map.x': 'Au début, vous ne connaissez qu’un petit coin du système : chaque « ? » est une planète inexplorée. Envoyez-y un vaisseau, la carte s’agrandit. Touchez la carte pour y aller. Vos objectifs apparaissent en haut à gauche. Le bouton ? rouvre l’aide et ce tutoriel.',
    'tuto.swelcome.t': 'Bienvenue, commandant',
    'tuto.swelcome.x': 'Votre but : capturer les planètes du système. C’est simple : touchez une planète, puis un gros bouton. La partie attend pendant ce tutoriel.',
    'tuto.sship.t': 'Produire un vaisseau',
    'tuto.sship.x': 'Touchez « Flotte » : votre chantier fabrique un vaisseau.',
    'tuto.seco.t': 'Plus de ressources',
    'tuto.seco.x': 'Touchez « Économie » : une mine de plus, c’est plus de ressources, donc plus de vaisseaux.',
    'tuto.starget.t': 'Votre première cible',
    'tuto.starget.x': 'Touchez {name}, entourée : un avant-poste indépendant sans défense, facile à prendre.',
    'tuto.sattack.t': 'Attaquer',
    'tuto.sattack.x': 'Touchez « Attaquer avec toute la flotte ». Vos vaisseaux y vont et restent en orbite jusqu’à la capture.',
    'tuto.sadv.t': 'Toujours savoir quoi faire',
    'tuto.sadv.x': 'Ce bandeau propose la prochaine action. Un toucher sur son bouton suffit. Chaque « ? » dans l’espace est une planète inexplorée : touchez-la puis « Explorer », la carte s’agrandit.',
  },
  en: {
    'tuto.skip': 'Skip tutorial',
    'tuto.next': 'Next',
    'tuto.go': 'Start',
    'tuto.play': 'Play!',
    'tuto.yourTurn': 'Your move',
    'tuto.replay': 'Replay the tutorial',
    'tuto.paused': 'Game paused during the tutorial',
    'tuto.welcome.t': 'Welcome, commander',
    'tuto.welcome.x': 'You lead the Novara Union (cyan). Your goal: take the planets of the system. This tutorial takes a minute; the game waits.',
    'tuto.res.t': 'Your resources',
    'tuto.res.x': 'Metal, crystal and deuterium. Your planets produce them all the time; they pay for buildings and ships.',
    'tuto.home.t': 'Your planet',
    'tuto.home.x': 'Click Novara Prime, circled here, to open its sheet.',
    'tuto.home.xm': 'Tap Novara Prime, circled here, to open its sheet.',
    'tuto.build.t': 'Build',
    'tuto.build.x': 'Pick a free slot, then “Build” on a building. One more mine = more resources.',
    'tuto.build.x2': 'Pick a building and press “Build”.',
    'tuto.ship.t': 'Make a ship',
    'tuto.ship.x': 'Your orbital shipyard builds the fleet. Order a Fighter.',
    'tuto.close.t': 'Close a sheet',
    'tuto.close.x': 'Close the sheet with ✕. Tapping empty space closes it too.',
    'tuto.fleet.t': 'Your fleet',
    'tuto.fleet.x': 'This button selects all your ships at once.',
    'tuto.send.t': 'Capture a planet',
    'tuto.send.x': 'Right-click {name}, circled: the fleet flies there, destroys its defences and captures it.',
    'tuto.send.xm': 'Tap {name}, circled: the fleet flies there, destroys its defences and captures it.',
    'tuto.power.t': 'Command powers',
    'tuto.power.x': 'Strike, Stasis (freezes enemies), Reinforcements, Repair, Sabotage (shuts a planet’s defences down). They recharge with energy (purple bar): tap one, then aim.',
    'tuto.map.t': 'Off you go',
    'tuto.map.x': 'At first you only know a small corner of the system: every “?” is an unexplored planet. Send a ship there and the map grows. Tap the map to jump there. Your objectives appear top left. The ? button reopens help and this tutorial.',
    'tuto.swelcome.t': 'Welcome, commander',
    'tuto.swelcome.x': 'Your goal: capture the planets of the system. It is simple: tap a planet, then a big button. The game waits during this tutorial.',
    'tuto.sship.t': 'Make a ship',
    'tuto.sship.x': 'Tap “Fleet”: your shipyard builds a ship.',
    'tuto.seco.t': 'More resources',
    'tuto.seco.x': 'Tap “Economy”: one more mine means more resources, so more ships.',
    'tuto.starget.t': 'Your first target',
    'tuto.starget.x': 'Tap {name}, circled: an undefended independent outpost, easy to take.',
    'tuto.sattack.t': 'Attack',
    'tuto.sattack.x': 'Tap “Attack with the whole fleet”. Your ships fly there and stay in orbit until it is captured.',
    'tuto.sadv.t': 'Always know what to do',
    'tuto.sadv.x': 'This bar suggests the next move. One tap on its button does it. Every “?” in space is an unexplored planet: tap it, then “Explore”, and the map grows.',
  },
});

const isMobile = () => document.body.classList.contains('mobile');
const readDone = () => { try { return localStorage.getItem(DONE_KEY) === '1'; } catch (_) { return false; } };
const writeDone = () => { try { localStorage.setItem(DONE_KEY, '1'); } catch (_) { /* ignore */ } };

export function createTutorial(hud) {
  const root = hud.root;
  const box = document.createElement('div');
  box.className = 'tuto';
  box.hidden = true;
  box.innerHTML = `<div class="tuto-ring"></div>
    <div class="tuto-card hud-panel" role="dialog" aria-live="polite">
      <div class="tuto-hd"><span class="tuto-n"></span><button class="tuto-skip" data-act="tuto-skip"></button></div>
      <div class="tuto-t"></div>
      <p class="tuto-x"></p>
      <div class="tuto-foot"><span class="tuto-wait"></span><button class="btn-primary tuto-next" data-act="tuto-next"></button></div>
    </div>`;
  root.appendChild(box);
  const ring = box.querySelector('.tuto-ring'), card = box.querySelector('.tuto-card');
  const $n = box.querySelector('.tuto-n'), $t = box.querySelector('.tuto-t'), $x = box.querySelector('.tuto-x');
  const $skip = box.querySelector('.tuto-skip'), $next = box.querySelector('.tuto-next'), $wait = box.querySelector('.tuto-wait');

  const S = { active: false, i: 0, delay: 0, base: null, target: null, prevSpeed: 1, sig: '' };

  const W = () => hud.world;
  const home = () => { const w = W(); return w && (w.planets[w.factions[0].homeId] || w.planets.find((p) => p.owner === 0)); };
  const captureTarget = () => {
    const w = W(), h = home();
    if (!w || !h) return null;
    const ft = w.firstTargetId != null ? w.planets[w.firstTargetId] : null;
    if (ft && ft.owner !== 0) return ft;
    let best = null, bd = Infinity;
    for (const p of w.planets) {
      if (p.owner >= 0) continue;
      const d = (p.pos.x - h.pos.x) ** 2 + (p.pos.z - h.pos.z) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  };
  const queueKinds = () => {
    const w = W(); let b = 0, s = 0;
    for (const p of w.planets) if (p.owner === 0) for (const it of p.queue) { if (it.kind === 'build') b++; else s++; }
    return { b, s };
  };
  const q = (sel) => root.querySelector(sel);
  const visible = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? el : null; };

  // ---- steps: text, target() → {el} | {planet} | null, done() → bool (null = needs the Next button)
  const shipsOrdered = () => {
    for (const s of W().ships) if (s.owner === 0 && !s.dead && s.order && s.order.type !== 'idle' && s.order.type !== 'stop') return true;
    return false;
  };
  const sheetOpenOnHome = () => { const p = hud.selPlanet(); return !!p && p.owner === 0; };
  // simple mode: the sheet's big buttons do everything
  const SIMPLE = [
    { id: 'swelcome', next: 'tuto.go' },
    {
      id: 'home', mob: true,
      enter: () => { const h = home(); if (h && hud.controls) hud.controls.focus(h.pos, h.radius * 6, false); },
      target: () => ({ planet: home() }),
      done: sheetOpenOnHome,
    },
    {
      id: 'sship',
      target: () => (sheetOpenOnHome() ? { el: visible(q('.simple-sheet [data-sact="ship"]')) || visible(q('.simple-sheet [data-sact="yard"]')), avoid: ['.hud-right'] } : { planet: home() }),
      done: () => queueKinds().s > S.base.s || queueKinds().b > S.base.b,
    },
    {
      id: 'seco',
      target: () => (sheetOpenOnHome() ? { el: visible(q('.simple-sheet [data-sact="eco"]')), avoid: ['.hud-right'] } : { planet: home() }),
      done: () => queueKinds().b > S.base.b || hud.slotLevels(W()) > S.base.lv,
    },
    {
      id: 'starget',
      enter: () => {
        const w = W();
        if (w.selection.planetId != null) { w.selection.planetId = null; bus.emit('selection', w.selection); }   // close the home sheet
        const c = captureTarget(); if (c && hud.controls) hud.controls.focus(c.pos, Math.max(110, c.radius * 7.5), false);
      },
      vars: () => ({ name: (captureTarget() || {}).name || '' }),
      target: () => ({ planet: captureTarget() }),
      done: () => { const p = hud.selPlanet(), c = captureTarget(); return !!p && !!c && p.id === c.id; },
    },
    {
      id: 'sattack',
      target: () => (hud.selPlanet() ? { el: visible(q('.simple-sheet [data-sact="attack"]')), avoid: ['.hud-right'] } : { planet: captureTarget() }),
      done: shipsOrdered,
    },
    { id: 'sadv', next: 'tuto.play', target: () => ({ el: visible(q('.advisor .adv-card')) }) },
  ];
  const FULL = [
    { id: 'welcome', next: 'tuto.go' },
    { id: 'res', target: () => ({ el: q('.res-bar') }) },
    {
      id: 'home', mob: true,
      enter: () => { const h = home(); if (h && hud.controls) hud.controls.focus(h.pos, h.radius * 6, false); },
      target: () => ({ planet: home() }),
      done: () => { const p = hud.selPlanet(); return !!p && p.owner === 0; },
    },
    {
      id: 'build',
      text: () => (hud.pop ? 'tuto.build.x2' : 'tuto.build.x'),
      target: () => {
        if (!hud.selPlanet()) return { planet: home(), reopen: true };
        if (hud.pop) return { el: visible(q('.hud-pop [data-buy]:not([disabled])')) || visible(q('.hud-pop')), avoid: ['.hud-pop'] };
        return { el: visible(q('.hud-right .slot.empty')) || visible(q('.hud-right .slots')), avoid: ['.hud-right'] };
      },
      done: () => queueKinds().b > S.base.b || hud.slotLevels(W()) > S.base.lv,
    },
    {
      id: 'ship',
      target: () => {
        if (!hud.selPlanet()) return { planet: home(), reopen: true };
        return { el: visible(q('.hud-right .prod-btn:not([disabled])')) || visible(q('.hud-right .prod')), avoid: ['.hud-right'] };
      },
      done: () => queueKinds().s > S.base.s || ((W().stats && W().stats.shipsBuilt) || 0) > S.base.built,
    },
    {
      id: 'close',
      target: () => ({ el: visible(q('.hud-right [data-act="close-planet"]')), avoid: ['.hud-right'] }),
      done: () => !hud.selPlanet(),
    },
    {
      id: 'fleet',
      target: () => ({ el: visible(q('[data-fleet="all"]')) }),
      done: () => hud.playerSel().length > 0,
    },
    {
      id: 'send', mob: true,
      enter: () => {
        const h = home(), c = captureTarget();
        if (!h || !c || !hud.controls) return;
        // the planet to capture in the middle of the screen, big enough to tap
        hud.controls.focus(c.pos, Math.max(110, c.radius * 7.5), false);
      },
      vars: () => ({ name: (captureTarget() || {}).name || '' }),
      target: () => (hud.playerSel().length ? { planet: captureTarget() } : { el: visible(q('[data-fleet="all"]')) }),
      done: () => {
        for (const s of W().ships) if (s.owner === 0 && !s.dead && s.order && s.order.type !== 'idle' && s.order.type !== 'stop') return true;
        return false;
      },
    },
    { id: 'power', target: () => ({ el: visible(q('.pw-card')) }) },
    { id: 'map', next: 'tuto.play', target: () => ({ el: visible(q('.hud-minimap canvas')) }) },
  ];
  let STEPS = FULL;

  function snapshot() {
    const w = W(), k = queueKinds();
    S.base = { b: k.b, s: k.s, lv: hud.slotLevels(w), built: (w.stats && w.stats.shipsBuilt) || 0 };
  }

  function enter(i) {
    S.i = i;
    S.sig = '';
    snapshot();
    const st = STEPS[i];
    document.body.dataset.tutoStep = st ? st.id : '';
    if (st && st.enter) { try { st.enter(); } catch (e) { console.error('[tuto]', e); } }
    paint();
  }

  function paint() {
    const st = STEPS[S.i];
    if (!st) return;
    const key = st.text ? st.text() : `tuto.${st.id}.x${st.mob && isMobile() ? 'm' : ''}`;
    const sig = `${S.i}|${key}|${document.documentElement.lang}|${t('tuto.next')}`;
    if (sig === S.sig) return;
    S.sig = sig;
    $n.textContent = `${S.i + 1} / ${STEPS.length}`;
    $t.textContent = t(`tuto.${st.id}.t`);
    $x.textContent = t(key, st.vars ? st.vars() : undefined);
    $skip.textContent = t('tuto.skip');
    const needsNext = !st.done;
    $next.hidden = !needsNext;
    $next.textContent = t(st.next || 'tuto.next');
    $wait.textContent = needsNext ? t('tuto.paused') : t('tuto.yourTurn');
    $wait.classList.toggle('act', !needsNext);
  }

  function start(force = false) {
    const w = W();
    if (!w || hud.screen !== 'play') return false;
    if (!force && readDone()) return false;
    STEPS = document.body.classList.contains('simple') ? SIMPLE : FULL;
    S.active = true;
    S.prevSpeed = w.speed > 0 ? w.speed : 1;
    hud.api.setSpeed(0);
    w.onboarding = true;
    document.body.classList.add('tuto-on');
    box.hidden = false;
    hud.closePop();
    if (hud.k.help) hud.k.help.hidden = true;
    enter(0);
    return true;
  }

  function finish(skipped, mark = true) {
    if (!S.active) return;
    S.active = false;
    if (mark) writeDone();
    box.hidden = true;
    document.body.classList.remove('tuto-on');
    const w = W();
    if (w) { w.onboarding = false; hud.api.setSpeed(S.prevSpeed || 1); }
    if (!skipped) bus.emit('tuto:done');
  }

  function next() {
    if (!S.active) return;
    if (S.i >= STEPS.length - 1) finish(false);
    else enter(S.i + 1);
  }

  /** Called every HUD frame while a match is on screen. */
  function update(dt) {
    if (S.delay > 0) {
      S.delay -= dt;
      if (S.delay <= 0) start(false);
      return;
    }
    if (!S.active) return;
    const w = W();
    if (!w || hud.screen !== 'play') { finish(true); return; }
    if (w.speed !== 0) hud.api.setSpeed(0);   // keep the match paused even if a speed button was pressed
    const st = STEPS[S.i];
    if (st.done && st.done()) { next(); return; }
    paint();
    place(st.target ? st.target() : null);
  }

  /** Spotlight + card placement that never covers the spotlight. */
  function place(tg) {
    let R = null, round = false;
    if (tg && tg.el) {
      // bring the target into view inside its scrolling panel (e.g. the shipyard buttons below the slots)
      if (tg.el !== S.lastEl) { S.lastEl = tg.el; try { tg.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) { /* ignore */ } }
      const r = tg.el.getBoundingClientRect();
      if (r.width > 0) R = { l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 };
    } else if (tg && tg.planet) {
      const cam = window.NV3 && window.NV3.ctx && window.NV3.ctx.camera;
      const p = tg.planet;
      if (cam && p) {
        const V = cam.position.constructor;
        const c = new V(p.pos.x, p.pos.y, p.pos.z).project(cam);
        if (c.z < 1) {
          const Wd = window.innerWidth, H = window.innerHeight;
          const x = (c.x * 0.5 + 0.5) * Wd, y = (-c.y * 0.5 + 0.5) * H;
          // projected radius: offset along the camera's right vector
          const right = new V().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(p.radius * 1.35);
          const e = new V(p.pos.x + right.x, p.pos.y + right.y, p.pos.z + right.z).project(cam);
          const rad = Math.max(34, Math.min(Math.min(Wd, H) * 0.42, Math.abs((e.x - c.x) * 0.5 * Wd)));
          R = { l: x - rad, t: y - rad, r: x + rad, b: y + rad };
          round = true;
        }
      }
    }
    if (R) {
      ring.hidden = false;
      ring.classList.toggle('round', round);
      ring.style.left = `${R.l}px`; ring.style.top = `${R.t}px`;
      ring.style.width = `${R.r - R.l}px`; ring.style.height = `${R.b - R.t}px`;
    } else ring.hidden = true;

    const Wd = window.innerWidth, H = window.innerHeight;
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const topY = 54, m = 8;
    const cands = [
      [m, topY],                               // top-left (the left column is hidden during the tutorial)
      [(Wd - cw) / 2, H - ch - 84],            // bottom-centre, above the powers dock
      [(Wd - cw) / 2, topY],                   // top-centre
      [Wd - cw - m, topY],                     // top-right
      [m, H - ch - m],                         // bottom-left
      [Wd - cw - m, H - ch - m],               // bottom-right
    ];
    // never cover the spotlight; also try to keep clear of the panel the player is working in (tg.avoid)
    const rects = [];
    if (R) rects.push(R);
    for (const sel of (tg && tg.avoid) || []) {
      const e = visible(q(sel));
      if (e) { const r = e.getBoundingClientRect(); rects.push({ l: r.left, t: r.top, r: r.right, b: r.bottom }); }
    }
    const hits = (c, A) => !(c[0] + cw < A.l - 8 || c[0] > A.r + 8 || c[1] + ch < A.t - 8 || c[1] > A.b + 8);
    let pick = cands[0];
    if (rects.length) pick = cands.find((c) => rects.every((A) => !hits(c, A))) || (R && cands.find((c) => !hits(c, R))) || cands[2];
    card.style.left = `${Math.max(m, Math.min(Wd - cw - m, pick[0])).toFixed(0)}px`;
    card.style.top = `${Math.max(topY, Math.min(H - ch - m, pick[1])).toFixed(0)}px`;
  }

  return {
    get active() { return S.active; },
    /** a match just started: show the tutorial after the intro camera dive (first time only) */
    queue(delay = 3.6) { if (!readDone()) S.delay = delay; },
    start: () => start(true),
    next,
    update,
    skip: () => finish(true),
    reset() { S.delay = 0; if (S.active) finish(true, false); },
  };
}
