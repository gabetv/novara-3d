// NOVARA 3D — campaign chapter cards (2026-12-03). Reads the sim's 'campaign' events: a full-width title card
// ("CHAPITRE II — Le Syndicat" + one line) that fades in over the game for ~5 s, never blocking input.
export function createCampaignUI({ hudRoot }) {
  const el = document.createElement('div');
  el.className = 'cp-card';
  el.hidden = true;
  el.innerHTML = '<div class="cp-k"></div><div class="cp-t"></div><div class="cp-line"></div><div class="cp-s"></div>';
  hudRoot.appendChild(el);
  const k = el.querySelector('.cp-k'), tt = el.querySelector('.cp-t'), sub = el.querySelector('.cp-s');
  let left = 0;
  return {
    consume(events) {
      for (const e of events) {
        if (e.type !== 'campaign' || e.phase !== 'chapter') continue;
        k.textContent = e.kicker || ''; tt.textContent = e.title || ''; sub.textContent = e.sub || '';
        el.hidden = false; el.classList.remove('out'); void el.offsetWidth; el.classList.add('in');
        left = 5.5;
      }
    },
    update(dt) {
      if (left <= 0) return;
      left -= dt;
      if (left <= 0.8 && el.classList.contains('in')) el.classList.replace('in', 'out');
      if (left <= 0) el.hidden = true;
    },
    reset() { left = 0; el.hidden = true; },
  };
}
