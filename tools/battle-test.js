// Dev helper (battle camera): paste-free test rig. In the console: await import('/tools/battle-test.js').then(m => m.setup())
// Starts a seeded skirmish without the colony, spawns two fleets in open space, and exposes stepping helpers.
export async function setup({ seed = 42, n = 16, nearHome = false } = {}) {
  const errs = []; window.addEventListener('error', (e) => errs.push(e.message)); window._errs = errs;
  const o = NV3.api.start; NV3.api.start = (a = {}) => o({ ...a, seed, colony: false });
  document.querySelector('[data-act="skirmish"]').click();
  for (let i = 0; i < 150; i++) NV3.advance(1 / 30);
  const U = await import('/src/sim/units.js');
  const w = NV3.world, home = w.planets[w.factions[0].homeId];
  let c = null;
  if (nearHome) c = { x: home.pos.x * 0.5 + 160, y: 0, z: home.pos.z * 0.5 + 160 };
  for (let a = 0; a < 6.28 && !c; a += 0.2) for (const r of [300, 420, 540]) {
    const p = { x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r };
    if (w.planets.every((pl) => Math.hypot(pl.pos.x - p.x, pl.pos.z - p.z) > pl.radius + 170)) { c = p; break; }
  }
  window._c = c;
  const T = ['fighter', 'fighter', 'fighter', 'interceptor', 'interceptor', 'bomber', 'cruiser', 'frigate', 'destroyer'];
  window._spawn = (k = n) => {
    const mine = [], foes = [];
    for (let i = 0; i < k; i++) mine.push(U.spawnShip(w, T[i % T.length], 0, { x: c.x - 110 + Math.random() * 30, y: 0, z: c.z + Math.random() * 70 - 35 }).id);
    for (let i = 0; i < k; i++) foes.push(U.spawnShip(w, T[i % T.length], 1, { x: c.x + 110 + Math.random() * 30, y: 0, z: c.z + Math.random() * 70 - 35 }).id);
    U.issueOrder(w, mine, { type: 'move', target: { x: c.x + 60, y: 0, z: c.z } });
    U.issueOrder(w, foes, { type: 'move', target: { x: c.x - 60, y: 0, z: c.z } });
  };
  window._until = (type, max = 900) => { for (let i = 0; i < max; i++) { NV3.advance(1 / 30); if (NV3.bcam.shot === type) return i; } return -1; };
  window._adv = (s) => { for (let i = 0; i < s * 30; i++) NV3.advance(1 / 30); return NV3.bcam.shot; };
  // the canvas frame as an overlay (the test pane composites slowly; this shows exactly the frame just rendered)
  window._snap = async (label) => {
    const url = NV3.ctx.renderer.domElement.toDataURL('image/jpeg', 0.85);
    let im = document.getElementById('_snap');
    if (!im) { im = document.createElement('img'); im.id = '_snap'; im.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999;pointer-events:none'; document.body.appendChild(im); }
    im.src = url; im.style.display = 'block';
    let tg = document.getElementById('_snapl');
    if (!tg) { tg = document.createElement('div'); tg.id = '_snapl'; tg.style.cssText = 'position:fixed;left:8px;top:8px;z-index:100000;color:#ff0;font:bold 16px monospace;background:#000a;padding:2px 6px'; document.body.appendChild(tg); }
    tg.textContent = label || ''; tg.style.display = 'block';
    await new Promise((r) => setTimeout(r, 300));
    return label;
  };
  window._unsnap = () => { for (const id of ['_snap', '_snapl']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; } };
  window._spawn();
  NV3.controls.focus(c, 220, true);
  return { c, errs };
}

/** save the frame just rendered (with the letterbox bars and the title card drawn in) to tools/shots/<name>.jpg */
export async function save(name) {
  const src = NV3.ctx.renderer.domElement;
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  if (document.body.classList.contains('bcam-on')) {
    const bh = Math.round(c.height * 0.09);
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, bh); g.fillRect(0, c.height - bh, c.width, bh);
    const tt = document.querySelector('.bc-title');
    if (tt && tt.classList.contains('in')) {
      g.fillStyle = '#f4f8ff'; g.textAlign = 'center';
      g.font = `600 ${Math.round(c.height * 0.055)}px Rajdhani, sans-serif`;
      g.fillText(document.querySelector('.bc-t').textContent.toUpperCase().split('').join(' '), c.width / 2, c.height * 0.64);
      g.font = `500 ${Math.round(c.height * 0.022)}px Rajdhani, sans-serif`;
      g.fillText(document.querySelector('.bc-s').textContent.toUpperCase(), c.width / 2, c.height * 0.69);
      g.globalAlpha = 1;
    }
  }
  const r = await fetch(`/__shot/${name}.jpg`, { method: 'POST', body: c.toDataURL('image/jpeg', 0.86) });
  return r.status;
}
/** play the fight and save one frame per film shot (at 45 % of each shot) */
export async function gallery(prefix = 'bc', maxShots = 12, maxSec = 70) {
  let last = null, idx = 0, savedFor = null;
  const out = [];
  for (let f = 0; f < maxSec * 30 && idx < maxShots; f++) {
    NV3.advance(1 / 30);
    const b = NV3.bcam; const s = b.shot;
    if (!s) continue;
    if (s !== last) { last = s; savedFor = null; }
    const st = b._shotT ? b._shotT() : null;
    if (savedFor !== s && st && st.t >= st.dur * 0.45) {
      savedFor = s; idx++;
      const name = `${prefix}_${String(idx).padStart(2, '0')}_${s}`;
      await save(name); out.push(name);
    }
  }
  return out;
}
/** contact sheet of saved frames -> tools/shots/<out>.jpg */
export async function sheet(names, out, cols = 3, w = 600) {
  const ims = await Promise.all(names.map((n) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = `/tools/shots/${n}.jpg?${Date.now()}`; })));
  const h = Math.round(w * ims[0].height / ims[0].width), rows = Math.ceil(ims.length / cols);
  const c = document.createElement('canvas'); c.width = cols * w; c.height = rows * h;
  const g = c.getContext('2d');
  ims.forEach((im, i) => {
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    g.drawImage(im, x, y, w, h);
    g.fillStyle = '#000a'; g.fillRect(x, y, 170, 22); g.fillStyle = '#ff0'; g.font = 'bold 14px monospace';
    g.fillText(names[i].replace(/^[a-z0-9]+_/, ''), x + 5, y + 16);
  });
  return (await fetch(`/__shot/${out}.jpg`, { method: 'POST', body: c.toDataURL('image/jpeg', 0.82) })).status;
}

/** campaign rig: start a seeded campaign (no colony) and fast-forward to chapter `ch` (waves removed, targets handed over) */
export async function campaignTo(ch, seed = 42) {
  const errs = []; window.addEventListener('error', (e) => errs.push(e.message)); window._errs = errs;
  const adv = (s) => { for (let i = 0; i < s * 30; i++) NV3.advance(1 / 30); };
  NV3.api.start({ seed, campaign: true, colony: false });
  adv(9);
  const w = NV3.world, C = w.campaign, U = await import('/src/sim/units.js');
  const home = w.planets[w.factions[0].homeId];
  for (let i = 0; i < 8; i++) U.spawnShip(w, i < 4 ? 'fighter' : 'cruiser', 0, { x: home.pos.x + 30 + i * 6, y: 0, z: home.pos.z });
  const kill = () => { if (C.wave) for (const id of C.wave.ids) { const s = w.shipsById.get(id); if (s) { s.dead = true; s.hull = 0; } } };
  for (let i = 0; i < 600 && C.ch < ch; i++) {
    if (C.ch === 0) { const ind = w.planets.filter((p) => p.owner === -1 && !p.far); if (ind[0]) ind[0].owner = 0; }
    if (C.ch === 1 || C.ch === 3) kill();
    if (C.ch === 4) w.planets[w.factions[1].homeId].owner = 0;
    if (C.ch === 5) { const B = C.bh; for (let k = 0; k < 10; k++) U.spawnShip(w, k < 5 ? 'cruiser' : 'destroyer', 0, { x: B.x + (k % 4) * 8, y: 0, z: B.z + Math.floor(k / 4) * 8 }); }
    if (C.ch === 6) w.planets[C.flags.vaelCol].owner = 0;
    adv(1);
  }
  return { w, C, errs };
}
