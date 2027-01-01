// Animaciones y sonidos. Cada evento del servidor (fx) tiene su propia escena.
const Escenas = (() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const layer = document.getElementById('fx'), cv = document.getElementById('chispas'), cx = cv.getContext('2d');
  const R = (a, b) => a + Math.random() * (b - a);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const safe = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  // ---------- partículas ----------
  let parts = [], last = 0;
  function frame(t) {
    const dt = Math.min(.04, (t - last) / 1000); last = t;
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => (p.t += dt) < p.life);
    for (const p of parts) {
      p.vy += p.g * dt; p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
      const k = p.t / p.life;
      cx.globalAlpha = (1 - k) * p.alpha; cx.fillStyle = p.color;
      const s = p.size * (1 + p.grow * k);
      if (p.sq) { cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a); cx.fillRect(-s / 2, -s / 4, s, s / 2); cx.restore(); }
      else { cx.beginPath(); cx.arc(p.x, p.y, s / 2, 0, 7); cx.fill(); }
    }
    cx.globalAlpha = 1;
    if (parts.length) requestAnimationFrame(frame); else cx.clearRect(0, 0, innerWidth, innerHeight);
  }
  function burst(x, y, o) {
    if (calm.matches) return;
    const d = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(innerWidth * d) || cv.height !== Math.round(innerHeight * d)) { cv.width = Math.round(innerWidth * d); cv.height = Math.round(innerHeight * d); cx.setTransform(d, 0, 0, d, 0, 0); }
    const idle = !parts.length;
    for (let i = 0; i < o.n && parts.length < 700; i++) {
      const a = o.dir === undefined ? R(0, 6.28) : o.dir + R(-1, 1) * (o.cone ?? .4), v = R(.25, 1) * o.v;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: R(.5, 1) * o.life, g: o.g ?? 0, drag: o.drag ?? 1, size: R(.5, 1) * o.size, grow: o.grow ?? 0, alpha: o.alpha ?? 1, sq: o.sq, a: R(0, 6), spin: R(-9, 9), color: o.c[Math.floor(Math.random() * o.c.length)] });
    }
    if (idle && parts.length) { last = performance.now(); requestAnimationFrame(frame); }
  }
  const smoke = (x, y, n = 18) => burst(x, y, { n, v: 150, life: 1.3, size: 26, grow: 2, alpha: .45, drag: 2.5, g: -50, c: ['#e9dcc6', '#b9a78f', '#8f7d68'] });
  const sparks = (x, y, n = 30, o = {}) => burst(x, y, { n, v: 480, life: .7, size: 6, g: 500, c: ['#fff3b0', '#ffc13d', '#ff7a1f'], ...o });
  const dust = (x, y, n = 14) => burst(x, y, { n, v: 170, life: .9, size: 18, grow: 1.5, alpha: .5, drag: 3, dir: -1.57, cone: 1.5, c: ['#d9a566', '#b98245', '#eccb94'] });
  const firework = (x, y) => { const h = R(0, 360); burst(x, y, { n: 46, v: 330, life: 1.3, size: 7, g: 130, drag: 1.6, c: [`hsl(${h} 95% 62%)`, `hsl(${h + 40} 95% 70%)`, '#fff'] }); };

  // ---------- sonido ----------
  let ac;
  addEventListener('pointerdown', () => { try { ac = ac || new AudioContext(); ac.resume(); } catch {} }, true);
  function noise(len, freq, vol = 1, at = 0, type = 'lowpass') {
    if (!ac || ac.state !== 'running') return;
    const n = ac.sampleRate * len, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 7);
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = b; f.type = type; f.frequency.value = freq; g.gain.value = vol;
    s.connect(f).connect(g).connect(ac.destination); s.start(ac.currentTime + at);
  }
  function tone(f0, f1, len, vol = .15, at = 0, type = 'triangle') {
    if (!ac || ac.state !== 'running') return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len);
  }
  const shot = () => { noise(.5, 1500, 1); noise(.9, 260, .9); };
  const knock = (v = .5, at = 0) => noise(.06, R(900, 1900), v, at, 'bandpass');
  const buzz = p => { try { navigator.vibrate?.(p); } catch {} };
  // El silbido de duelo del oeste, en versión propia de tres notas
  const whistle = () => { tone(880, 890, .16, .09, 0, 'sine'); tone(1175, 1180, .16, .09, .17, 'sine'); tone(988, 780, .6, .09, .34, 'sine'); };

  // ---------- piezas ----------
  const who = id => id && document.querySelector(`[data-pid="${id}"]`);
  function at(id) {
    const r = who(id)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height } : { x: innerWidth / 2, y: innerHeight * .4, w: 150, h: 150 };
  }
  const mid = () => ({ x: innerWidth / 2, y: innerHeight * .4 });
  function put(cls, html = '', p) {
    const e = document.createElement('div');
    e.className = cls; e.innerHTML = html;
    if (p) { e.classList.add('at'); e.style.left = p.x + 'px'; e.style.top = p.y + 'px'; }
    layer.append(e);
    return e;
  }
  // Anima y quita la pieza. Con movimiento reducido solo se muestra un momento.
  async function go(e, frames, ms, o = {}) {
    if (calm.matches) { await wait(Math.min(ms, 1200)); return e.remove(); }
    await e.animate(frames, { duration: ms, easing: 'ease-out', fill: 'both', ...o }).finished.catch(() => {});
    e.remove();
  }
  const hold = (ms, e, from = 'scale(.3)', to = 'none') => go(e, [{ transform: from, opacity: 0 }, { transform: to, opacity: 1, offset: .2, easing: 'linear' }, { transform: to, opacity: 1, offset: .8 }, { transform: to, opacity: 0 }], ms);
  function shake(el, px = 10, ms = 420) {
    if (!el || calm.matches) return;
    const f = Array.from({ length: 9 }, (_, i) => ({ transform: i % 8 ? `translate(${R(-px, px) * (1 - i / 9)}px, ${R(-px, px) * (1 - i / 9)}px)` : 'none' }));
    el.animate(f, { duration: ms });
  }
  const quake = (px = 14, ms) => shake(document.getElementById('app'), px, ms);
  const flash = (color, ms = 400) => calm.matches || go(Object.assign(put('veil'), { style: `background:${color}` }), [{ opacity: .85 }, { opacity: 0 }], ms);
  const plank = (h, sub, ms = 1500) => hold(ms, put('plank', `<h2>${safe(h)}</h2>${sub ? `<p>${safe(sub)}</p>` : ''}`), 'translateY(-60vh) rotate(-7deg)');
  function plus(p, text, bad) {
    const e = put('plus' + (bad ? ' bad' : ''), safe(text), p), half = e.offsetWidth / 2 + 8;
    e.style.left = Math.max(half, Math.min(innerWidth - half, p.x)) + 'px'; // que no se salga de la pantalla
    return go(e, [{ transform: 'translateY(10px) scale(.4)', opacity: 0 }, { transform: 'translateY(-10px) scale(1.25)', opacity: 1, offset: .25 }, { transform: 'translateY(-70px)', opacity: 0 }], 1200);
  }
  const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const toss = (html, a, b, ms, arc = 90) => go(put('mid', html, a), [{ transform: 'scale(.4)' }, { transform: `translate(${(b.x - a.x) / 2}px, ${(b.y - a.y) / 2 - arc}px) scale(1.2) rotate(180deg)` }, { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) scale(.7) rotate(360deg)` }], ms, { easing: 'ease-in-out' });
  const everyone = () => [...document.querySelectorAll('[data-pid]')].map(e => at(e.dataset.pid));

  // ---------- escenas ----------
  const S = {
    turn(f, me) {
      if (f.player !== me) { const p = at(f.player); dust(p.x, p.y + p.h / 2, 10); return; }
      whistle(); buzz(120); plank('¡Te toca!', '', 1300);
    },
    async bang(f, me) {
      const a = at(f.from), b = at(f.player), g = angle(a, b), deg = g * 180 / Math.PI;
      shot(); shake(who(f.from), 8, 250);
      sparks(a.x, a.y, 24, { dir: g, cone: .5, v: 620 }); smoke(a.x, a.y, 10);
      await go(put('slug', '', a), [{ transform: `rotate(${deg}deg)` }, { transform: `translate(${b.x - a.x}px, ${b.y - a.y}px) rotate(${deg}deg)` }], 260, { easing: 'linear' });
      sparks(b.x, b.y, 40); smoke(b.x, b.y); shake(who(f.player), 14);
      if (f.player === me) { buzz([80, 40, 200]); flash('#c81e10', 500); quake(); }
      const c = mid(); if (!f.sub) return;
      hold(950, put('pow', f.text, { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 }), 'scale(.1) rotate(-25deg)', 'rotate(-6deg)');
    },
    miss(f) {
      const p = at(f.player); noise(.35, 2600, .35, 0, 'bandpass'); tone(1900, 500, .3, .07);
      if (!calm.matches) who(f.player)?.animate([{ transform: 'none' }, { transform: 'translateX(38px) skewX(-12deg)' }, { transform: 'translateX(-9px)' }, { transform: 'none' }], 520);
      go(put('slug', '', { x: p.x, y: p.y - 12 }), [{ transform: 'translateX(-40vw)' }, { transform: 'translateX(80vw)' }], 420, { easing: 'linear' });
      dust(p.x, p.y + p.h / 2, 18); plus(p, f.text);
    },
    hit(f, me) {
      for (const h of f.hits || [{ id: f.player, n: f.text.split('−')[1] || 1 }]) {
        const p = at(h.id); plus(p, '−' + h.n, true); shake(who(h.id), 12);
        burst(p.x, p.y, { n: 9 * h.n, v: 330, life: 1, size: 13, g: 900, sq: 1, c: ['#e5ab3c', '#c4703a', '#8a5a14'] });
        if (h.id === me) { flash('#c81e10', 600); buzz(250); }
      }
      noise(.15, 420, .7); tone(1500, 900, .12, .05, .1);
    },
    heal(f) {
      const p = at(f.player); tone(520, 780, .14, .12); tone(780, 1040, .2, .12, .13);
      go(put('mid', '🍵', p), [{ transform: 'translateY(40px) scale(.3)', opacity: 0 }, { transform: 'scale(1.1) rotate(0)', opacity: 1, offset: .3 }, { transform: 'scale(1.1) rotate(-50deg)', opacity: 1, offset: .75 }, { transform: 'scale(.8) rotate(-50deg)', opacity: 0 }], 1000);
      burst(p.x, p.y, { n: 22, v: 130, life: 1.2, size: 9, g: -170, c: ['#ffe28a', '#fff6d0', '#d99a2b'] }); plus(p, f.text);
    },
    track(f) {
      const p = at(f.player); knock(.5); knock(.5, .13);
      [0, 1].forEach(i => setTimeout(() => go(put('mid', '👣', { x: p.x - 20 + i * 40, y: p.y + 20 - i * 30 }), [{ transform: 'scale(2)', opacity: 0 }, { transform: 'scale(.7)', opacity: 1, offset: .3 }, { transform: 'scale(.6)', opacity: 0 }], 650), i * 120));
    },
    async patasola(f) {
      const v = Object.assign(put('veil'), { style: 'background:#07140cdd' });
      go(v, [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 2100);
      plank(f.text, f.sub, 2000);
      for (let i = 0; i < 6; i++) {
        const x = innerWidth * (.08 + i * .165), y = innerHeight * (.68 + (i % 2) * .09);
        go(put('mid', '👣', { x, y }), [{ transform: 'scale(3.4) rotate(90deg)', opacity: 0 }, { transform: 'scale(1) rotate(90deg)', opacity: 1, offset: .2 }, { transform: 'scale(1) rotate(90deg)', opacity: 0 }], 900);
        noise(.3, 110, 1.4); quake(8 + i * 2, 200); dust(x, y, 10); await wait(calm.matches ? 60 : 230);
      }
    },
    async polvora(f) {
      plank(f.text, f.sub, 1900);
      const c = at(f.from), ps = everyone().filter(p => p.x !== c.x || p.y !== c.y);
      for (let i = 0; i < 9; i++) {
        const p = ps[i % ps.length] || mid();
        tone(500, 1900, .18, .05); setTimeout(() => { firework(p.x + R(-30, 30), p.y + R(-40, 20)); noise(.35, R(700, 1800), .5); }, 180);
        if (i % 3 === 2) quake(9, 220); await wait(165);
      }
    },
    async boom(f, me) {
      const p = at(f.player); noise(.7, 3800, .14, 0, 'highpass');
      const t = setInterval(() => sparks(p.x + 26, p.y - 34, 5, { v: 160, life: .4, size: 4 }), 45);
      await go(put('big', '🧨', p), [{ transform: 'scale(.3)' }, { transform: 'scale(.85) rotate(-9deg)', offset: .4 }, { transform: 'scale(.9) rotate(9deg)', offset: .7 }, { transform: 'scale(1.5)' }], 700);
      clearInterval(t); shot(); noise(1.6, 120, 2); flash('#fff4cf', 550); quake(28, 750); buzz(f.player === me ? [300, 60, 300] : 150);
      sparks(p.x, p.y, 110, { v: 900, life: 1.2, size: 10 }); smoke(p.x, p.y, 46);
      burst(p.x, p.y, { n: 30, v: 800, life: 1.4, size: 24, g: 1100, sq: 1, c: ['#6a3a1a', '#30180b', '#8b5228'] });
      hold(1100, put('pow', f.text, mid()), 'scale(.1)'); const sub = put('plank', `<p>${safe(f.sub)}</p>`); sub.style.top = '62%'; hold(1200, sub);
    },
    dead(f) {
      for (const id of f.dead || [f.player]) {
        const p = at(id);
        go(put('mid', '🤠', p), [{ transform: 'none' }, { transform: 'translate(70px, -190px) rotate(260deg)', offset: .5 }, { transform: 'translate(120px, 60vh) rotate(620deg)' }], 1500, { easing: 'ease-in-out' });
        smoke(p.x, p.y, 20);
      }
      [0, .35, .7].forEach((t, i) => tone(196 - i * 24, 180 - i * 24, .5, .2, t));
      const c = mid();
      hold(2100, put('grave', '💀', { x: c.x, y: c.y - 105 }), 'translateY(200px)');
      setTimeout(() => plank(f.text, f.sub, 1800), 150); setTimeout(() => { dust(c.x, c.y - 25, 26); noise(.3, 160, 1); }, 380);
    },
    async flip(f) {
      const ok = f.ok, c = mid();
      const e = put('face3', f.cards.map(x => window.cardHtml(x)).join(''), c);
      knock(.4); go(e, [{ transform: 'perspective(600px) rotateY(180deg) scale(.5)', opacity: 0 }, { transform: 'perspective(600px) rotateY(0) scale(1.35)', opacity: 1, offset: .25 }, { transform: 'scale(1.35)', opacity: 1, offset: .88 }, { transform: 'scale(1.35)', opacity: 0 }], 1700);
      await wait(520); knock(.9); ok ? tone(660, 990, .25, .14) : tone(300, 120, .4, .2);
      const s = put('stamp', safe(f.text), { x: c.x, y: c.y + 128 }); s.style.color = ok ? '#35552a' : '#a8231a';
      go(s, [{ transform: 'scale(2.6) rotate(-16deg)', opacity: 0 }, { transform: 'scale(1) rotate(-5deg)', opacity: 1, offset: .15 }, { transform: 'rotate(-5deg)', opacity: 1, offset: .85 }, { transform: 'rotate(-5deg)', opacity: 0 }], 1150);
    },
    win(text, mine) {
      const c = mid();
      go(put('rays'), [{ transform: 'rotate(0)', opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .8 }, { transform: 'rotate(70deg)', opacity: 0 }], 4200, { easing: 'linear' });
      go(put('big', mine ? '🏆' : '⭐', { x: c.x, y: c.y - 130 }), [{ transform: 'scale(0) rotate(-540deg)' }, { transform: 'scale(1.1)', offset: .25 }, { transform: 'none', opacity: 1, offset: .88 }, { opacity: 0 }], 3600);
      plank(text, '', 3600);
      [523, 659, 784, 1047].forEach((n, i) => tone(n, n, .35, .14, i * .15));
      for (let i = 0; i < 7; i++) setTimeout(() => { firework(R(.1, .9) * innerWidth, R(.1, .5) * innerHeight); burst(R(0, 1) * innerWidth, -10, { n: 24, v: 160, life: 3, size: 15, g: 210, sq: 1, drag: .6, c: ['#e5ab3c', '#a8231a', '#47693a', '#fff3d8'] }); }, i * 380);
    },
    card(f, me) {
      const k = f.cards[0].k, d = CARTAS.CARDS[k], a = at(f.from), b = at(f.player), c = mid();
      const label = (ms = 1200) => plank(f.text, f.sub, ms);
      const own = {
        beer: () => S.heal({ player: f.from, text: '+1' }),
        saloon() { label(1300); go(put('big', '🍲', { x: c.x, y: c.y + 130 }), [{ transform: 'translateY(60vh)' }, { transform: 'none', offset: .35 }, { transform: 'none', opacity: 1, offset: .8 }, { opacity: 0 }], 1500); smoke(c.x, c.y + 90, 30); setTimeout(() => everyone().forEach(p => plus(p, '+1')), 500); },
        chiva() {
          const y = innerHeight * .55; noise(1.2, 160, .7); tone(420, 420, .18, .12, .1, 'square'); tone(520, 520, .28, .12, .32, 'square');
          const t = setInterval(() => dust(bus.getBoundingClientRect().right, y + 50, 7), 60);
          const bus = put('big', '🚌', { x: 0, y });
          go(bus, Array.from({ length: 13 }, (_, i) => ({ transform: `translate(${innerWidth + 150 - i * (innerWidth + 320) / 12}px, ${i % 2 ? -14 : 0}px) rotate(${i % 2 ? 3 : -3}deg)` })), 1300, { easing: 'linear' }).then(() => clearInterval(t)); label();
        },
        chance() { label(); for (let i = 0; i < 12; i++) go(put('mid', i % 3 ? '🪙' : '🎟️', { x: R(.05, .95) * innerWidth, y: -60 }), [{ transform: 'rotate(0)' }, { transform: `translateY(${innerHeight + 140}px) rotate(${R(-700, 700)}deg)` }], R(800, 1300), { easing: 'ease-in', delay: i * 45 }); [988, 1319, 1568].forEach((n, i) => tone(n, n, .2, .1, i * .09)); },
        panic() {
          const dx = b.x - a.x, dy = b.y - a.y; noise(.3, 1900, .3, 0, 'bandpass'); setTimeout(() => shake(who(f.player), 12), 420);
          go(put('big', '🫳', a), [{ transform: 'scale(.5)' }, { transform: `translate(${dx}px, ${dy}px) scale(1)`, offset: .42 }, { transform: `translate(${dx}px, ${dy}px) scale(.8)`, offset: .55 }, { transform: 'scale(.5)' }], 1150, { easing: 'ease-in-out' });
          setTimeout(() => toss('🃏', b, a, 520, 40), 620);
        },
        cat() { shake(who(f.player), 14); noise(.3, 900, .5); go(put('mid', '🃏', b), [{ transform: 'none' }, { transform: `translate(${b.x < c.x ? 110 : -110}px, -150px) rotate(300deg)`, offset: .4 }, { transform: `translate(${b.x < c.x ? 260 : -260}px, 80vh) rotate(900deg)` }], 1150); label(); },
        duel() {
          whistle();
          for (const s of [-1, 1]) go(Object.assign(put('band'), { style: s < 0 ? 'top:0' : 'bottom:0' }), [{ transform: `translateY(${s * 100}%)` }, { transform: 'none', offset: .15 }, { transform: 'none', offset: .85 }, { transform: `translateY(${s * 100}%)` }], 1800);
          [[f.from, -1], [f.player, 1]].forEach(([id, s]) => go(put('big', who(id)?.querySelector('.face')?.textContent || '🤠', { x: c.x + s * Math.min(innerWidth * .28, 260), y: innerHeight / 2 }), [{ transform: `translateX(${s * 70}vw)` }, { transform: 'none', offset: .25 }, { transform: `translateX(${s * -14}px)`, offset: .85 }, { transform: `translateX(${s * 70}vw)` }], 1800));
          const t = put('plank', `<h2>${safe(f.text)}</h2>`); t.style.top = '25%'; hold(1700, t);
        },
        store() { go(put('awning'), [{ transform: 'translateY(-100%)' }, { transform: 'none', offset: .25 }, { transform: 'none', offset: .8 }, { transform: 'translateY(-100%)' }], 1500); label(); tone(1568, 1568, .4, .1); tone(1319, 1319, .5, .1, .16); },
        indians: () => S.patasola(f),
        gatling: () => S.polvora(f),
        jail() {
          const e = put('bars', '', b); e.style.width = b.w + 'px'; e.style.height = b.h + 'px';
          go(e, [{ transform: 'translateY(-90vh)' }, { transform: 'none', offset: .28 }, { transform: 'translateY(-16px)', offset: .36 }, { transform: 'none', offset: .44 }, { transform: 'none', opacity: 1, offset: .85 }, { opacity: 0 }], 1400, { easing: 'ease-in' });
          setTimeout(() => { noise(.4, 2400, .5, 0, 'bandpass'); tone(190, 90, .5, .3, 0, 'square'); shake(who(f.player), 12); dust(b.x, b.y + b.h / 2); }, 390);
        }
      }[k];
      if (own) return own();
      knock(.5); toss(d.i, c, b, 700).then(() => { dust(b.x, b.y, 12); knock(.9); shake(who(f.player), 5, 200); }); // lo que se queda en la mesa
    }
  };
  function play(f, me) { try { S[f.type]?.(f, me); } catch (e) { console.error(e); } }
  return { play, win: S.win, burst, dust, knock, shake, buzz, calm, noise };
})();
