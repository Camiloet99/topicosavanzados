// Bandeja con cinco dados 3D y botón para tirar con fuerza.
// La bandeja es un solo elemento que sobrevive a los repintados de la página.
const Dados = (() => {
  const F = CARTAS.FACES;
  const TURN = { one: [0, 0], two: [0, -90], gatling: [0, 180], tnt: [0, 90], beer: [-90, 0], track: [90, 0] };
  const PLACE = { one: '', two: 'rotateY(90deg)', gatling: 'rotateY(180deg)', tnt: 'rotateY(-90deg)', beer: 'rotateX(90deg)', track: 'rotateX(-90deg)' };
  const X = [12, 31, 50, 69, 88];
  const art = k => k === 'one' || k === 'two' ? `<span class="target">${k === 'one' ? 1 : 2}</span>` : F[k].i;
  const tray = document.createElement('div');
  tray.id = 'bandeja';
  tray.innerHTML = '<p class="hint"></p>' + X.map((x, i) => `<button class="die hide" data-die="${i}" style="--x:${x}%"><span class="cube">${Object.keys(F).map(k => `<span class="side" style="transform:${PLACE[k]} translateZ(calc(var(--s) / 2))">${art(k)}</span>`).join('')}</span><span class="lbl"></span></button>`).join('') + '<p class="pile"></p>';
  const dice = [...tray.querySelectorAll('.die')];
  const pose = ([x, y], tx = 0, ty = 0, tz = 0) => `translateZ(calc(var(--s) / -2)) rotateX(${x + tx * 360}deg) rotateY(${y + ty * 360}deg) rotateZ(${tz * 360}deg)`;
  let busyUntil = 0;

  function sync(g, kept, canTap) {
    const d = g.dice, rolling = performance.now() < busyUntil;
    dice.forEach((e, i) => {
      const f = d?.faces[i], k = !!f && kept.includes(i);
      e.className = `die ${f ? '' : 'hide'} ${k ? 'kept' : ''} ${d?.active === i ? 'active' : ''} ${d?.done.includes(i) ? 'done' : ''}`;
      e.disabled = !canTap;
      if (!f) return;
      e.firstChild.style.transform = pose(TURN[f]);
      e.lastChild.textContent = rolling ? '' : k && canTap ? 'Guardado' : F[f].n;
      e.setAttribute('aria-label', `Dado ${i + 1}: ${F[f].n}`);
      e.setAttribute('aria-pressed', k);
    });
    const c = g.players.find(p => p.id === g.current);
    tray.querySelector('.hint').textContent = d ? '' : g.result ? '' : g.prompt?.kind === 'roll' ? 'Hunde el botón, coge fuerza y suelta' : `${c.name} va a tirar`;
    tray.querySelector('.pile').textContent = `👣 Quedan ${g.pile} huellas para que llegue la Patasola`;
  }

  // La fuerza decide cuánto ruedan, rebotan y giran; todos en la mesa ven la misma tirada.
  function roll(f) {
    const force = f.force, W = tray.clientWidth, H = tray.clientHeight, R = (a, b) => a + Math.random() * (b - a);
    const base = 650 + 1300 * force;
    if (Escenas.calm.matches) return;
    busyUntil = performance.now() + base + 250;
    f.rolled.forEach((i, n) => {
      const e = dice[i], ms = base + n * 50, hops = 2 + Math.round(force * 4), home = X[i] / 100 * W;
      const frames = [{ transform: `translate(${W / 2 - home + R(-40, 40)}px, ${H + 130}px) scale(1.9)`, easing: 'ease-out' }];
      let t = .0;
      for (let h = 0; h < hops; h++) {
        const left = 1 - h / hops, wide = force * left;
        const x = h === hops - 1 ? 0 : (R(.08, .92) * W - home) * wide, y = h === hops - 1 ? 0 : R(-.3, .35) * H * wide;
        const up = (30 + 150 * force) * left * left;
        const land = (h + 1) / hops, peak = (t + land) / 2;
        const prev = frames[frames.length - 1].xy || [W / 2 - home, H * .5];
        frames.push({ transform: `translate(${(prev[0] + x) / 2}px, ${(prev[1] + y) / 2 - up}px) scale(${1 + up / 260})`, offset: peak, easing: 'ease-in' });
        const k = { transform: `translate(${x}px, ${y}px) scale(1)`, offset: land, easing: 'ease-out' };
        Object.defineProperty(k, 'xy', { value: [x, y], enumerable: false });
        frames.push(k); t = land;
        Escenas.knock((.25 + .6 * force) * left, ms * land / 1000);
        if (force > .55 && h < 2) setTimeout(() => { const r = e.getBoundingClientRect(); Escenas.dust(r.left + r.width / 2, r.bottom, 5); }, ms * land);
      }
      e.animate(frames, { duration: ms });
      const s = () => (Math.random() < .5 ? -1 : 1), turns = 1 + Math.round(force * 5);
      e.firstChild.animate([{ transform: pose(TURN[f.faces[i]], s() * turns, s() * (turns - 1 || 1), s() * Math.ceil(turns / 2)) }, { transform: pose(TURN[f.faces[i]]) }], { duration: ms, easing: 'cubic-bezier(.16, .7, .35, 1)' });
    });
    if (force > .8) setTimeout(() => { Escenas.shake(document.getElementById('app'), 9, 320); Escenas.noise(.3, 180, 1); }, base / 5);
    setTimeout(() => dispatchEvent(new Event('dados-quietos')), base + 260);
  }

  // ---------- botón de fuerza ----------
  const FULL = 1300; // ms para llegar a toda la fuerza
  const say = p => p < .3 ? 'Suavecito' : p < .65 ? 'Con ganas' : p < 1 ? '¡Duro!' : '¡A toda máquina!';
  let charge = null, launch = () => {}, released = () => {};
  const power = () => Math.min(1, (performance.now() - charge.t) / FULL);
  function tick() {
    if (!charge) return;
    const p = power(), b = charge.btn;
    b.querySelector('.fill').style.transform = `scaleX(${p})`;
    b.querySelector('span:last-child').textContent = say(p);
    // los dados que se van a tirar tiemblan en la mano
    charge.dice.forEach(e => { e.style.translate = `${(Math.random() - .5) * 16 * p}px ${(Math.random() - .5) * 16 * p}px`; });
    const step = Math.floor(p * 6);
    if (step !== charge.step) { charge.step = step; Escenas.buzz(15 + step * 9); Escenas.knock(.1 + p * .25); }
    charge.raf = requestAnimationFrame(tick);
  }
  function start(btn, id) {
    if (charge || btn.disabled) return;
    charge = { btn, id, t: performance.now(), step: -1, dice: dice.filter(e => !e.classList.contains('kept')) };
    btn.classList.add('hold'); tick();
  }
  function end(throwIt) {
    if (!charge) return;
    const p = power();
    cancelAnimationFrame(charge.raf); charge.dice.forEach(e => { e.style.translate = ''; });
    charge = null;
    if (throwIt) launch(Math.round(p * 100) / 100);
    released();
  }
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('.throw');
    if (!b || e.button) return;
    e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {}
    start(b, e.pointerId);
  });
  document.addEventListener('pointerup', e => { if (charge?.id === e.pointerId) end(true); });
  document.addEventListener('pointercancel', e => { if (charge?.id === e.pointerId) end(false); });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.throw')) e.preventDefault(); });
  const key = e => (e.key === ' ' || e.key === 'Enter') && e.target.closest?.('.throw');
  document.addEventListener('keydown', e => { const b = key(e); if (b) { e.preventDefault(); if (!e.repeat) start(b, 'key'); } });
  document.addEventListener('keyup', e => { if (charge?.id === 'key' && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); end(true); } });
  addEventListener('blur', () => end(false));

  return { tray, sync, roll, art, charging: () => !!charge, rolling: () => performance.now() < busyUntil, on: (l, r) => { launch = l; released = r; } };
})();
