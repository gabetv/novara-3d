// NOVARA 3D — performance monitor, adaptive quality and benchmark (lead).
// User request (2026-12-02): « contrôler la fluidité du jeu et les fps ».
//  - createPerf(ctx) → { frameStart(), markSim(ms), markRender(ms), frameEnd(dt, world), stats(), toggleOverlay(), dispose() }
//  - F3 overlay: FPS, frame-time sparkline (last 300 frames), sim/render ms, draw calls, triangles, ships, pixel ratio.
//  - Adaptive quality: average frame > 20 ms for 3 s → lower QUALITY.pixelRatioMax one step (2 → 1.5 → 1.25 → 1 → 0.85);
//    average < 12 ms for 8 s → raise one step (never above the device ratio or 2). FEATURES.adaptiveQuality toggles it.
//  - Benchmark (?bench=1): see runBenchmark().
import { QUALITY, FEATURES } from './config.js';
import { t, addStrings } from './core/i18n.js';

addStrings({
  fr: {
    'perf.ov.fps': '{fps} FPS   1% bas {low}',
    'perf.ov.frame': 'image {avg} ms  p95 {p95}  max {max}',
    'perf.ov.sim': 'sim {sim} ms  rendu(CPU) {ren} ms',
    'perf.ov.calls': 'draw calls {calls}  tris {tris}k',
    'perf.ov.ships': 'vaisseaux {ships}  pixel ratio {pr}{auto}',
    'perf.v.fluid': 'FLUIDE (60 FPS)',
    'perf.v.ok': 'CORRECT',
    'perf.v.low': 'INSUFFISANT',
    'perf.bench.fpsAvg': 'FPS moyen',
    'perf.bench.low1': '1 % bas',
    'perf.bench.frame': 'Image : {avg} ms (p95 {p95} ms, pire {max} ms)',
    'perf.bench.sim': 'Simulation : {sim} ms · rendu CPU : {ren} ms',
    'perf.bench.counts': '{ships} vaisseaux · {calls} draw calls · {tris}k triangles',
    'perf.bench.gpu': 'GPU : {gpu} · écran {screen} · pixel ratio {pr}',
    'perf.bench.goal': 'Objectif : 60 FPS, p95 ≤ 20 ms. Rapport aussi dans la console (F12).',
  },
  en: {
    'perf.ov.fps': '{fps} FPS   1% low {low}',
    'perf.ov.frame': 'frame {avg} ms  p95 {p95}  max {max}',
    'perf.ov.sim': 'sim {sim} ms  render(CPU) {ren} ms',
    'perf.ov.calls': 'draw calls {calls}  tris {tris}k',
    'perf.ov.ships': 'ships {ships}  pixel ratio {pr}{auto}',
    'perf.v.fluid': 'SMOOTH (60 FPS)',
    'perf.v.ok': 'OK',
    'perf.v.low': 'INSUFFICIENT',
    'perf.bench.fpsAvg': 'Average FPS',
    'perf.bench.low1': '1% low',
    'perf.bench.frame': 'Frame: {avg} ms (p95 {p95} ms, worst {max} ms)',
    'perf.bench.sim': 'Simulation: {sim} ms · CPU render: {ren} ms',
    'perf.bench.counts': '{ships} ships · {calls} draw calls · {tris}k triangles',
    'perf.bench.gpu': 'GPU: {gpu} · screen {screen} · pixel ratio {pr}',
    'perf.bench.goal': 'Target: 60 FPS, p95 ≤ 20 ms. Report also in the console (F12).',
  },
});

const N = 300;
const STEPS = [2, 1.5, 1.25, 1, 0.85];

export function createPerf(ctx) {
  const ft = new Float32Array(N);      // frame times (ms) from rAF deltas
  const sim = new Float32Array(N), ren = new Float32Array(N);
  let i = 0, filled = 0, simMs = 0, renMs = 0;
  let slowT = 0, fastT = 0, lastChange = 0, tNow = 0;
  if (FEATURES.adaptiveQuality === undefined) FEATURES.adaptiveQuality = true;

  // ---- overlay ----
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;width:260px;padding:8px 10px;border-radius:8px;' +
    'background:rgba(6,10,22,.82);border:1px solid rgba(94,242,232,.35);font:12px/1.35 monospace;color:#cfe;' +
    'pointer-events:none;display:none;white-space:pre';
  const txt = document.createElement('div');
  const cv = document.createElement('canvas'); cv.width = 240; cv.height = 50; cv.style.cssText = 'display:block;margin-top:6px';
  box.append(txt, cv);
  document.body.appendChild(box);
  const g = cv.getContext('2d');
  let shown = false, overlayT = 0;

  function pct(arr, p) {
    const n = Math.min(filled, N); if (!n) return 0;
    const a = Array.from(arr.subarray(0, n)).sort((x, y) => x - y);
    return a[Math.min(n - 1, Math.floor(p * (n - 1)))];
  }
  function avg(arr) { const n = Math.min(filled, N); let s = 0; for (let k = 0; k < n; k++) s += arr[k]; return n ? s / n : 0; }

  function stats() {
    const a = avg(ft);
    return {
      fps: a > 0 ? 1000 / a : 0, avgMs: a, p95Ms: pct(ft, 0.95), p99Ms: pct(ft, 0.99), maxMs: pct(ft, 1),
      low1Fps: pct(ft, 0.99) > 0 ? 1000 / pct(ft, 0.99) : 0,
      simMs: avg(sim), renderMs: avg(ren),
      calls: ctx.renderer.info.render.calls, tris: ctx.renderer.info.render.triangles,
      pixelRatio: ctx.renderer.getPixelRatio(),
    };
  }

  function drawOverlay(world) {
    const s = stats();
    txt.textContent =
      `${t('perf.ov.fps', { fps: s.fps.toFixed(0), low: s.low1Fps.toFixed(0) })}\n` +
      `${t('perf.ov.frame', { avg: s.avgMs.toFixed(1), p95: s.p95Ms.toFixed(1), max: s.maxMs.toFixed(0) })}\n` +
      `${t('perf.ov.sim', { sim: s.simMs.toFixed(2), ren: s.renderMs.toFixed(2) })}\n` +
      `${t('perf.ov.calls', { calls: s.calls, tris: (s.tris / 1000).toFixed(0) })}\n` +
      `${t('perf.ov.ships', { ships: world ? world.ships.length : 0, pr: s.pixelRatio.toFixed(2), auto: FEATURES.adaptiveQuality ? ' (auto)' : '' })}`;
    g.clearRect(0, 0, 240, 50);
    // budget lines: 16.7 ms (60 fps) and 33 ms (30 fps)
    const y = (ms) => 50 - Math.min(50, ms * 1.2);
    g.strokeStyle = 'rgba(95,227,154,.5)'; g.beginPath(); g.moveTo(0, y(16.7)); g.lineTo(240, y(16.7)); g.stroke();
    g.strokeStyle = 'rgba(255,77,109,.5)'; g.beginPath(); g.moveTo(0, y(33.3)); g.lineTo(240, y(33.3)); g.stroke();
    const n = Math.min(filled, N);
    for (let k = 0; k < n; k++) {
      const v = ft[(i - n + k + N) % N];
      g.fillStyle = v > 33.3 ? '#ff4d6d' : v > 16.9 ? '#ffd84a' : '#5ef2e8';
      const x = (k / N) * 240;
      g.fillRect(x, y(v), 240 / N + 0.5, 50 - y(v));
    }
  }

  function setRatio(pr) {
    const dev = Math.min(2, (globalThis.devicePixelRatio || 1));
    QUALITY.pixelRatioMax = Math.min(pr, Math.max(dev, 1));
    try { ctx.resize(); } catch (e) { console.warn('[perf] resize', e); }
  }

  function adapt(dt) {
    if (!FEATURES.adaptiveQuality || filled < 60) return;
    const recent = (() => { let s = 0; const m = 30; for (let k = 1; k <= m; k++) s += ft[(i - k + N) % N]; return s / m; })();
    if (recent > 20) { slowT += dt; fastT = 0; } else if (recent < 12) { fastT += dt; slowT = 0; } else { slowT = 0; fastT = 0; }
    const cur = QUALITY.pixelRatioMax;
    let idx = STEPS.findIndex((v) => v <= cur + 1e-3); if (idx < 0) idx = STEPS.length - 1;
    if (slowT > 3 && tNow - lastChange > 4 && idx < STEPS.length - 1) { setRatio(STEPS[idx + 1]); slowT = 0; lastChange = tNow; console.info('[perf] qualité ↓ pixel ratio', STEPS[idx + 1]); }
    else if (fastT > 8 && tNow - lastChange > 8 && idx > 0) {
      const up = STEPS[idx - 1];
      if (up <= Math.min(2, globalThis.devicePixelRatio || 1) + 1e-3) { setRatio(up); console.info('[perf] qualité ↑ pixel ratio', up); }
      fastT = 0; lastChange = tNow;
    }
  }

  const onKey = (e) => { if (e.key === 'F3') { e.preventDefault(); toggleOverlay(); } };
  window.addEventListener('keydown', onKey);
  function toggleOverlay(on) { shown = on == null ? !shown : !!on; box.style.display = shown ? 'block' : 'none'; }

  return {
    markSim(ms) { simMs = ms; },
    markRender(ms) { renMs = ms; },
    /** call once per displayed frame with the real rAF delta (seconds) */
    frameEnd(dt, world) {
      tNow += dt;
      ft[i] = dt * 1000; sim[i] = simMs; ren[i] = renMs;
      i = (i + 1) % N; filled++;
      adapt(dt);
      overlayT += dt;
      if (shown && overlayT > 0.25) { overlayT = 0; drawOverlay(world); }
    },
    stats, toggleOverlay,
    reset() { filled = 0; i = 0; },
    dispose() { window.removeEventListener('keydown', onKey); box.remove(); },
  };
}

/** ?bench=1 — scripted 25 s battle (~400 ships, all effects), camera moving; shows and logs a report. */
export async function runBenchmark(api, perf) {
  const units = await import('./sim/units.js');
  api.start({ difficulty: 'normal', seed: 4242 });
  const w = api.world;
  const p = w.planets.filter((q) => q.owner === -1).sort((a, b) => b.orbit.r - a.orbit.r)[0];
  const P = p.pos, ang = Math.atan2(P.z, P.x), ox = Math.cos(ang), oz = Math.sin(ang), tx = -oz, tz = ox;
  const base = { x: P.x + ox * 140, y: 0, z: P.z + oz * 140 };
  const types = ['fighter', 'fighter', 'interceptor', 'interceptor', 'cruiser', 'fighter', 'interceptor', 'cruiser', 'fighter', 'destroyer'];
  const side = (owner, sgn) => {
    const ids = [];
    for (let k = 0; k < 200; k++) {
      const s = units.spawnShip(w, types[k % types.length], owner, { x: base.x + tx * sgn * 160 + (Math.random() - 0.5) * 120, y: 0, z: base.z + tz * sgn * 160 + (Math.random() - 0.5) * 160 });
      s.bornT = -10; ids.push(s.id);
    }
    return ids;
  };
  const a = side(0, -1), b = side(1, 1);
  units.issueOrder(w, a, { type: 'move', point: { x: base.x + tx * 40, y: 0, z: base.z + tz * 40 } });
  units.issueOrder(w, b, { type: 'move', point: { x: base.x - tx * 40, y: 0, z: base.z - tz * 40 } });
  const ctl = window.NV3 && window.NV3.controls;
  if (ctl) ctl.focus(base, 420, true, ang + 1.2);
  await new Promise((r) => setTimeout(r, 2500));   // warm-up (shader compile, pools)
  perf.reset();
  const t0 = performance.now(); let peakShips = 0;
  await new Promise((resolve) => {
    const tick = () => {
      const el = (performance.now() - t0) / 1000;
      peakShips = Math.max(peakShips, w.ships.length);
      if (ctl && ctl.focus) ctl.focus(base, 420 - el * 9, false, ang + 1.2 + el * 0.06);   // slow dolly-in + orbit
      if (el < 25) requestAnimationFrame(tick); else resolve();
    };
    requestAnimationFrame(tick);
  });
  const s = perf.stats();
  let gpu = '?';
  try { const gl = api && window.NV3.ctx.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (_) { /* ignore */ }
  const verdict = s.fps >= 58 && s.p95Ms <= 20 ? t('perf.v.fluid') : s.fps >= 45 ? t('perf.v.ok') : t('perf.v.low');
  const report = {
    verdict, fpsMoyen: +s.fps.toFixed(1), fps1PctBas: +s.low1Fps.toFixed(1), imageMoyenneMs: +s.avgMs.toFixed(2),
    p95Ms: +s.p95Ms.toFixed(2), pireImageMs: +s.maxMs.toFixed(1), simMs: +s.simMs.toFixed(2), renduCpuMs: +s.renderMs.toFixed(2),
    drawCalls: s.calls, triangles: s.tris, vaisseauxMax: peakShips, pixelRatio: s.pixelRatio, gpu,
    ecran: `${innerWidth}×${innerHeight}`, date: new Date().toISOString(),
  };
  console.table(report);
  try { localStorage.setItem('novara3d_bench', JSON.stringify(report)); } catch (_) { /* ignore */ }
  window.NV3.benchReport = report;
  const div = document.createElement('div');
  div.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;background:rgba(3,6,14,.72);font:15px/1.6 Rajdhani,sans-serif;color:#e6f0ff';
  div.innerHTML = `<div style="min-width:420px;padding:22px 28px;border-radius:14px;background:rgba(10,18,36,.95);border:1px solid rgba(94,242,232,.45)">
    <div style="font-size:22px;letter-spacing:.2em;color:#5ef2e8;margin-bottom:8px">BENCHMARK — ${verdict}</div>
    <div>${t('perf.bench.fpsAvg')} : <b>${report.fpsMoyen}</b> · ${t('perf.bench.low1')} : <b>${report.fps1PctBas}</b></div>
    <div>${t('perf.bench.frame', { avg: report.imageMoyenneMs, p95: report.p95Ms, max: report.pireImageMs })}</div>
    <div>${t('perf.bench.sim', { sim: report.simMs, ren: report.renduCpuMs })}</div>
    <div>${t('perf.bench.counts', { ships: report.vaisseauxMax, calls: report.drawCalls, tris: (report.triangles / 1000).toFixed(0) })}</div>
    <div style="opacity:.7">${t('perf.bench.gpu', { gpu, screen: report.ecran, pr: report.pixelRatio })}</div>
    <div style="opacity:.7;margin-top:8px">${t('perf.bench.goal')}</div></div>`;
  div.addEventListener('click', () => div.remove());
  document.body.appendChild(div);
  return report;
}
