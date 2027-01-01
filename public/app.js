const { CARDS, CHARS, ROLES, TRIO, FACES } = CARTAS;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
// crypto.randomUUID no existe en páginas http, getRandomValues sí.
let token = store.get('pum-token');
if (!token) { token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store.set('pum-token', token); }

let S = null;          // último estado del servidor
let sel = [];          // cartas u opciones escogidas
let healing = false;   // La Abuela escogiendo cartas
let lastPrompt = null, lastFx = null, draft = store.get('pum-name') || '';

// ---------- conexión ----------
const es = new EventSource('/eventos?t=' + token);
es.onmessage = e => { S = JSON.parse(e.data); if ($('#toast').dataset.net) toast(''); render(); };
es.onerror = () => toast('Sin conexión con la mesa. Reconectando…', true);
async function send(d, extra = {}) {
  try {
    const r = await (await fetch('/accion', { method: 'POST', body: JSON.stringify({ do: d, token, ...extra }) })).json();
    if (r.error) toast(r.error);
    return !r.error;
  } catch { toast('No se pudo enviar. Revisa el wifi.'); }
}
let toastT;
function toast(t, net) {
  clearTimeout(toastT); $('#toast').textContent = t;
  if (net) $('#toast').dataset.net = 1; else { delete $('#toast').dataset.net; toastT = setTimeout(() => { $('#toast').textContent = ''; }, 3500); }
}

// ---------- piezas ----------
const dot = t => /[!?]$/.test(t) ? t : t + '.';
const SUIT = { S: '♠︎', H: '♥︎', D: '♦︎', C: '♣︎' };
const SUITN = { S: 'picas', H: 'corazones', D: 'diamantes', C: 'tréboles' };
function card(c, cls = '', act = '') {
  const d = CARDS[c.k];
  const tag = act ? 'button' : 'div';
  return `<${tag} class="card ${d.t ? 't' : ''} ${cls}" ${act} ${act ? `aria-label="${d.n}, ${c.v} de ${SUITN[c.s]}"` : ''}><span class="n">${d.n}</span><span class="i">${d.i}</span><span class="f ${'HD'.includes(c.s) ? 'red' : ''}">${c.v}${SUIT[c.s]}</span></${tag}>`;
}
const life = p => `<span class="ammo" role="img" aria-label="${p.life} de ${p.max} vidas">${'<i></i>'.repeat(p.life)}${'<i class="x"></i>'.repeat(p.max - p.life)}</span>`;
const power = ch => S.game.mode === 'dados' ? ch.dd : ch.d;
window.cardHtml = c => card(c);
const mini = p => p.table.length ? `<div class="mini">${p.table.map(c => `<span title="${CARDS[c.k].n}">${CARDS[c.k].i}</span>`).join('')}</div>` : '';
const roleTag = p => p.role ? `${ROLES[p.role].i} ${ROLES[p.role].n}` : '';
const mission = (g, p) => g.trio ? `Tu misión: tumba tú mismo al ${ROLES[TRIO[p.role]].n}. Si otro se te adelanta, gana el último en pie.` : ROLES[p.role].d;

// ---------- pantallas ----------
function render() {
  if (!S || Dados.charging()) return; // no repintar mientras se hunde el botón
  const handX = $('.hand')?.scrollLeft || 0, askY = $('.ask')?.scrollTop || 0;
  const focus = document.activeElement?.id === 'name';
  const pid = S.game?.prompt?.id || null;
  if (pid !== lastPrompt) {
    lastPrompt = pid; healing = false;
    sel = S.game?.prompt?.kind === 'roll' && S.game.dice ? startKeep() : [];
    if (pid && navigator.vibrate) try { navigator.vibrate(120); } catch {}
  }
  const focusKey = document.activeElement?.closest?.('.throw,[data-die]');
  $('#app').innerHTML = S.game ? table() : lobby();
  if ($('#hueco')) {
    const rolling = S.game.prompt?.kind === 'roll';
    Dados.sync(S.game, rolling ? sel : S.game.dice?.keep || [], rolling && !S.game.prompt.first);
    $('#hueco').replaceWith(Dados.tray);
  }
  if (focusKey) (focusKey.isConnected ? focusKey : $('.throw'))?.focus({ preventScroll: true });
  const left = S.game ? S.game.players.filter(p => p.alive).length : 0;
  document.body.dataset.hora = !S.game ? 'tarde' : left <= 2 ? 'noche' : left < S.game.players.length ? 'tarde' : 'dia';
  if ($('.hand')) $('.hand').scrollLeft = handX;
  if ($('.ask')) $('.ask').scrollTop = askY;
  if (focus && $('#name')) { $('#name').focus(); $('#name').setSelectionRange(99, 99); }
  document.title = pid ? 'Te toca | ¡Pum!' : '¡Pum! Duelo en el pueblo';
  effects();
}
// Al decidir la siguiente tirada se conservan los dados ya guardados y las dinamitas.
function startKeep() {
  const me = S.game.players.find(p => p.id === S.you);
  return S.game.dice.faces.map((f, i) => S.game.dice.keep.includes(i) || (f === 'tnt' && me.char !== 'suerte') ? i : -1).filter(i => i >= 0);
}
function joinForm(label) {
  return `<form class="join" data-form><input id="name" maxlength="14" autocomplete="off" placeholder="Tu nombre" aria-label="Tu nombre" value="${esc(draft)}"><button class="btn">${label}</button></form>`;
}
function address() {
  const h = location.hostname;
  const url = ['localhost', '127.0.0.1', '[::1]'].includes(h) ? S.urls[0] : location.origin;
  if (!url) return '<p>Este equipo no está conectado a ninguna red. Conéctalo al wifi de la casa y vuelve a abrir el juego.</p>';
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  return `<div class="qr">${q.createSvgTag({ scalable: true, margin: 1 })}</div><p class="url">${esc(url)}</p><p class="soft">Conéctense al mismo wifi y escaneen el código o escriban la dirección en el navegador.</p>`;
}
function lobby() {
  const boss = S.you && S.you === S.host;
  const n = S.seats.length;
  return `<main class="lobby">
  <header class="sign"><h1>¡Pum!</h1><p>Duelo en el pueblo: un Sheriff, unos Forajidos y un Renegado que se hace el bobo.</p></header>
  <div class="cols"><section class="board">
    ${S.you ? '' : joinForm('Entrar a la mesa')}
    <h2>¿Con qué juegan?</h2>
    <div class="modes">${[['dados', '🎲 Dados', 'Rápido: tiras hasta tres veces y disparas.'], ['cartas', '🃏 Cartas', 'El clásico, con armas, duelos y calabozo.']].map(([id, t, d]) => `<button class="mode" data-do="mode" data-id="${id}" aria-pressed="${S.mode === id}" ${boss ? '' : 'disabled'}><b>${t}</b>${d}</button>`).join('')}</div>
    <h2>En la mesa: ${n} de ${S.max}</h2>
    ${n ? '' : '<p class="soft">Todavía no hay nadie. El primero que entre organiza la partida.</p>'}
    <ul class="seats">${S.seats.map(s => `<li class="${s.online ? '' : 'off'}"><span>${s.bot ? '🤖 ' : ''}${esc(s.name)}${s.id === S.you ? ' (tú)' : ''}${s.id === S.host ? ', organiza' : ''}${s.online ? '' : ', desconectado'}</span>${boss && s.id !== S.you ? `<button class="link" data-do="kick" data-id="${s.id}">Sacar</button>` : ''}</li>`).join('')}</ul>
    ${boss ? `<div class="row"><button class="btn" data-do="start" ${n < 3 ? 'disabled' : ''}>Empezar partida</button><button class="btn alt" data-do="bot" ${n >= S.max ? 'disabled' : ''}>Agregar bot</button></div>${n < 3 ? '<p class="soft" style="margin-top:10px">Se necesitan al menos 3. Pueden completar con bots.</p>' : ''}`
      : S.you ? `<p>Esperando a que ${esc(S.seats.find(s => s.id === S.host)?.name || 'alguien')} empiece la partida.</p>` : ''}
    <div class="row">${S.you ? '<button class="link" data-do="leave">Salir de la mesa</button>' : ''}<button class="link" data-ui="rules">Cómo se juega</button></div>
  </section><section class="paper invite"><h2>Se buscan jugadores</h2>${address()}</section></div></main>`;
}
function rival(p, g, aims) {
  const aim = aims && aims.includes(p.id);
  const seat = S.seats.find(s => s.id === p.id);
  const off = seat && !seat.online && !p.bot;
  const ch = CHARS[p.char];
  const dice = g.mode === 'dados';
  const cls = [p.alive ? '' : 'dead', aim ? 'aim' : aims ? 'dim' : '', g.current === p.id && !g.result ? 'now' : ''].join(' ');
  const facts = [dice ? p.tracks && `👣 ${p.tracks}` : `🃏 ${p.cards}`, p.dist && `a ${p.dist} ${p.dist === 1 ? 'puesto' : 'puestos'}`].filter(Boolean).join(', ');
  return `<div class="slotp ${cls}"><button class="rival paper" data-pid="${p.id}" ${aim ? `data-aim="${p.id}"` : `data-ui="player" data-id="${p.id}"`}>
    <span class="tag ${p.role === 'sheriff' ? 'star' : ''}">${p.role ? roleTag(p) : 'Se busca'}</span>
    <span class="face">${ch.i}</span><span class="nm">${p.bot || p.auto ? '🤖 ' : ''}${esc(p.name)}</span>
    ${p.alive ? `${life(p)}<span class="sub">${facts}</span>${mini(p)}` : ''}
    ${off ? '<span class="sub">📵 desconectado</span>' : ''}${g.waiting === p.id ? '<span class="sub">⏳ pensando…</span>' : ''}</button></div>`;
}
function table() {
  const g = S.game;
  const mi = g.players.findIndex(p => p.id === S.you), me = g.players[mi];
  const others = me ? [...g.players.slice(mi + 1), ...g.players.slice(0, mi)] : g.players;
  const q = g.prompt, myTurn = q?.kind === 'turn';
  const chosen = myTurn && !healing && sel.length ? g.hand.find(c => c.id === sel[0]) : null;
  const dice = g.mode === 'dados';
  const aims = chosen?.use?.ok ? chosen.use.targets : q?.quick && q.choices.some(c => c.player) ? q.choices.map(c => c.player) : null;
  const log = `<ul class="log">${g.log.slice(-(innerWidth > 760 ? 7 : dice ? 2 : 3)).reverse().map(l => `<li>${esc(l)}</li>`).join('')}</ul>`;
  const stage = g.shelf && !(q?.kind === 'take') ? `<div class="opts" style="padding:0 12px">${g.shelf.map(c => card(c)).join('')}</div>` : '';
  return `<div class="mesa">
  <div class="bar"><b>¡Pum!</b><span><button class="link" data-ui="rules">Reglas</button><button class="link" data-ui="menu">Menú</button></span></div>
  <div>${g.result ? final(g) : ''}<div class="rivals ${others.length > 4 ? 'many' : ''}">${others.map(p => rival(p, g, aims)).join('')}</div></div>
  ${dice ? `<div class="centro d"><div id="hueco"></div>${log}</div>` : `<div>${stage}<div class="centro"><div class="piles"><div class="card back" aria-label="Mazo: ${g.deck} cartas"><span>${g.deck}</span></div>${g.top ? card(g.top, '', `data-ui="card" data-k="${g.top.k}"`) : ''}</div>${log}</div></div>`}
  ${me ? mine(g, me, q, myTurn, chosen) : watcher(g)}</div>`;
}
function final(g) {
  const names = g.players.filter(p => g.result.winners.includes(p.id)).map(p => esc(p.name)).join(', ');
  return `<div class="final paper"><h2>${esc(g.result.text)}</h2><p style="margin-bottom:12px">${names ? '🎉 ' + names : 'El pueblo quedó vacío.'}</p><div class="row">${S.you && S.you === S.host ? '<button class="btn" data-do="lobby">Volver a la mesa</button>' : '<p>Quien organiza puede abrir otra partida.</p>'}</div></div>`;
}
function watcher(g) {
  const free = g.result ? [] : g.players.filter(p => p.alive && (p.bot || (p.auto && !S.seats.find(s => s.id === p.id)?.online)));
  return `<div class="me">${S.you ? '<p>Ya estás en la mesa: entras en la próxima partida.</p>' : `<p style="margin-bottom:8px">Hay una partida en curso.</p>${joinForm('Entrar a la próxima')}`}
  ${free.length ? `<p>O juega ya mismo en el puesto de:</p><div class="opts">${free.map(p => `<button class="btn alt" data-do="take" data-id="${p.id}">🤖 ${esc(p.name)}</button>`).join('')}</div>` : ''}</div>`;
}
function mine(g, me, q, myTurn, chosen) {
  const ch = CHARS[me.char];
  const hurt = me.life < me.max;
  let act, sheet = '';
  const dice = g.mode === 'dados';
  if (q?.kind === 'roll') {
    const n = 5 - sel.length;
    sheet = `<div class="ask"><p style="margin:6px 0 8px">${q.first ? 'Hunde el botón para coger fuerza y suéltalo para tirar.' : `Toca los dados que quieras guardar. Te ${q.left === 1 ? 'queda 1 tirada' : `quedan ${q.left} tiradas`}.`}</p>
      <div class="row" style="flex-wrap:nowrap;padding-bottom:6px"><button class="throw" ${n ? '' : 'disabled'}><i class="fill"></i><span>${q.first ? 'Tirar los dados' : n ? `Tirar ${n} ${n === 1 ? 'dado' : 'dados'}` : 'Todos guardados'}</span></button>${q.first ? '' : '<button class="btn" data-ui="stop">Me planto</button>'}</div></div>`;
  } else if (q?.quick) {
    sheet = `<div class="ask"><h3>${esc(q.text)}</h3><div class="opts">${q.choices.map(c => `<button class="btn" data-quick="${c.id}">${esc(c.label)}</button>`).join('')}${q.pass ? `<button class="btn alt" data-ui="pass">${q.pass}</button>` : ''}</div></div>`;
  } else if (q && !myTurn) {
    const done = sel.length >= q.min && sel.length <= q.max;
    sheet = `<div class="ask"><h3>${esc(q.text)}</h3><div class="opts">${q.choices.map(c => c.card
      ? card(c.card, sel.includes(c.id) ? 'sel' : '', `data-opt="${c.id}" aria-pressed="${sel.includes(c.id)}"`)
      : `<button class="btn alt ${sel.includes(c.id) ? 'sel' : ''}" data-opt="${c.id}" aria-pressed="${sel.includes(c.id)}">${esc(c.label)}</button>`).join('')}</div>
      ${sel.length === 1 ? hint(q) : ''}
      <div class="row"><button class="btn" data-ui="confirm" ${done ? '' : 'disabled'}>${{ discard: 'Botar', heal: 'Botar y salvarme', dodge: 'Esquivar', bang: 'Botar ¡Pum!', save: 'Tomármela', keep: 'Quedarme con estas' }[q.kind] || 'Escoger'}${q.max > 1 ? ` (${sel.length} de ${q.max})` : ''}</button>${q.pass ? `<button class="btn alt" data-ui="pass">${q.pass}</button>` : ''}</div></div>`;
  }
  if (me.auto) act = `<p>🤖 Un bot está jugando por ti.</p><button class="btn" data-do="auto" data-id="${me.id}" data-on="">Volver a jugar</button>`;
  else if (!me.alive) act = '<p>Caíste, pero puedes seguir mirando.</p>';
  else if (g.result) act = '';
  else if (myTurn && healing) act = `<p>Escoge 2 cartas para botar.</p><button class="btn" data-ui="heal-ok" ${sel.length === 2 ? '' : 'disabled'}>Curarme</button><button class="btn alt" data-ui="heal">No</button>`;
  else if (chosen) {
    const u = chosen.use;
    act = `<p><b>${dot(CARDS[chosen.k].n)}</b> ${!u.ok ? u.why : u.targets ? 'Toca arriba a quién.' : CARDS[chosen.k].d}</p>${u.ok && !u.targets ? '<button class="btn" data-ui="play">Jugar</button>' : `<button class="btn alt" data-ui="card" data-k="${chosen.k}">¿Qué hace?</button>`}`;
  } else if (myTurn) act = `<p><b>Es tu turno.</b> Toca una carta para jugarla.</p>${me.char === 'abuela' && hurt && g.hand.length > 1 ? '<button class="btn alt" data-ui="heal">Curarme</button>' : ''}<button class="btn" data-ui="end">Terminar</button>`;
  else {
    const w = g.players.find(p => p.id === g.waiting), t = g.players.find(p => p.id === g.current);
    act = `<p class="soft">${w && w.id !== t.id ? `Esperando a ${esc(w.name)}.` : `Turno de ${esc(t.name)}.`}</p>`;
  }
  return `<div class="me ${q ? 'now' : ''}" data-pid="${me.id}"><div class="top"><button style="text-align:left;padding:0" data-ui="player" data-id="${me.id}"><b>${esc(me.name)}</b>, <span class="face" style="font-size:1.2rem">${ch.i}</span> ${ch.n}<br><span class="soft">${roleTag(me)}${dice ? '' : `, alcance ${me.range}`}</span></button><div>${life(me)}${dice ? `<div>👣 ${me.tracks}</div>` : ''}${mini(me)}</div></div>
  ${sheet || `${dice ? '' : `<div class="hand">${g.hand.map(c => card(c, [sel.includes(c.id) ? 'sel' : '', myTurn && !healing ? (c.use.ok ? 'ok' : 'no') : ''].join(' '), `data-hand="${c.id}"`)).join('') || '<p class="soft">No tienes cartas.</p>'}</div>`}<div class="act">${act}</div>`}</div>`;
}
function hint(q) { const c = q.choices.find(x => x.id === sel[0])?.card; return c && ['take', 'keep', 'source', 'discard'].includes(q.kind) ? `<p style="margin-bottom:10px"><b>${dot(CARDS[c.k].n)}</b> ${CARDS[c.k].d}</p>` : ''; }

let lastWin = null;
function effects() {
  const g = S.game;
  if (!g) { lastFx = lastWin = null; return; }
  const f = g.fx, won = g.result?.text || '';
  const fresh = lastFx !== null; // al (re)conectar no se repiten escenas viejas
  const isNew = fresh && f.n !== lastFx, winNow = fresh && won && won !== lastWin;
  lastFx = f.n; lastWin = won;
  if (isNew) f.type === 'roll' ? (Dados.roll(f), Dados.sync(g, g.dice.keep, false)) : Escenas.play(f, S.you);
  if (winNow) setTimeout(() => Escenas.win(won, g.result.winners.includes(S.you)), isNew && f.type === 'dead' ? 1800 : 300);
}
addEventListener('dados-quietos', () => render());
Dados.on(force => reply({ type: 'roll', keep: S.game?.prompt?.first ? [] : sel, force }), () => render());

// ---------- ventanas ----------
function dialog(html) { const d = $('#dlg'); d.innerHTML = html + '<button class="btn close" data-ui="close">Cerrar</button>'; if (!d.open) d.showModal(); d.scrollTop = 0; }
const ui = {
  close: () => $('#dlg').close(),
  card: d => dialog(`<h2>${CARDS[d.k].i} ${CARDS[d.k].n}</h2><p>${CARDS[d.k].d}</p>`),
  player(d) {
    const g = S.game, p = g.players.find(x => x.id === d.id), ch = CHARS[p.char];
    const seat = S.seats.find(s => s.id === p.id);
    dialog(`<h2>${esc(p.name)}</h2><p>${ch.i} <b>${ch.n}.</b> ${power(ch)}</p>${p.role ? `<p>${ROLES[p.role].i} <b>${ROLES[p.role].n}.</b> ${p.id === S.you ? mission(g, p) : ''}</p>` : '<p>Su rol es secreto.</p>'}${g.mode === 'dados' ? `<p>Huellas: ${p.tracks}</p>` : `<p>Alcance de su arma: ${p.range}</p>`}
    ${p.table.length ? `<h3>En su mesa</h3><ul>${p.table.map(c => `<li>${CARDS[c.k].i} <b>${dot(CARDS[c.k].n)}</b> ${CARDS[c.k].d}</li>`).join('')}</ul>` : ''}
    ${S.you && !p.bot && !p.auto && p.id !== S.you && seat && !seat.online ? `<p>Está desconectado.</p><button class="btn" data-do="auto" data-id="${p.id}" data-on="1">Que un bot juegue por ${esc(p.name)}</button>` : ''}`);
  },
  menu() {
    const me = S.game?.players.find(p => p.id === S.you);
    dialog(`<h2>Menú</h2>${me && !S.game.result ? `<p><button class="btn" data-do="auto" data-id="${me.id}" data-on="${me.auto ? '' : 1}">${me.auto ? 'Volver a jugar yo' : 'Que un bot juegue por mí'}</button></p>` : ''}
    ${S.you && S.you === S.host ? '<p><button class="btn" data-ui="abort">Terminar la partida para todos</button></p>' : ''}<h3>Para que alguien más entre</h3>${address().replace('class="soft"', '')}`);
  },
  abort: () => dialog('<h2>¿Terminar la partida?</h2><p>Se pierde la partida actual y todos vuelven a la mesa.</p><button class="btn" data-do="lobby">Sí, terminar</button>'),
  rules() {
    const dice = S.mode === 'dados';
    dialog(`<h2>Cómo se juega con ${S.mode}</h2>
    <p>Cada quien recibe un rol secreto y un personaje con un poder. Solo se sabe quién es el Sheriff. Las balas son las vidas.</p>
    <ul>${Object.values(ROLES).map(r => `<li>${r.i} <b>${r.n}.</b> ${r.d}</li>`).join('')}</ul>
    ${dice ? `<h3>Tu turno</h3><p>Hunde el botón, coge fuerza y suelta para tirar los cinco dados. Puedes guardar los que te gusten y volver a tirar los demás hasta dos veces. Después usas lo que quedó en la mesa.</p><p>La fuerza cambia cómo ruedan los dados, no el resultado: la suerte es igual para todos.</p>
    <h3>Los dados</h3><ul>${Object.keys(FACES).map(k => `<li><b>${FACES[k].i || '🎯'} ${dot(FACES[k].n)}</b> ${FACES[k].d}</li>`).join('')}</ul>`
    : `<h3>Tu turno</h3><p>Robas 2 cartas, juegas las que quieras (máximo un ¡Pum!) y al final solo guardas tantas cartas como vidas tengas.</p>
    <h3>Distancia</h3><p>Es cuántos puestos hay hasta la otra persona por el lado más corto, sin contar a los caídos. Sin arma, tu ¡Pum! llega a distancia 1. Las armas aumentan el alcance.</p>
    <h3>Cuando alguien cae</h3><p>Muestra su rol. Quien tumbe a un Forajido roba 3 cartas. Si el Sheriff tumba a un Alguacil, pierde todas las suyas.</p>`}
    <h3>Con tres jugadores</h3><p>Los roles están a la vista: el Alguacil persigue al Renegado, el Renegado al Forajido y el Forajido al Alguacil. Gana quien tumbe a su objetivo; si otro lo hace, gana el último en pie.</p>
    ${dice ? '' : `<h3>Cartas</h3><p>Las azules se quedan en la mesa; las de papel se usan y se botan.</p><ul>${Object.values(CARDS).map(c => `<li>${c.i} <b>${dot(c.n)}</b> ${c.d}</li>`).join('')}</ul>`}
    <h3>Personajes</h3><ul>${Object.values(CHARS).map(c => `<li>${c.i} <b>${c.n}</b> (${dice ? c.dl : c.l} vidas). ${dice ? c.dd : c.d}</li>`).join('')}</ul>`);
  },
  confirm: () => reply(sel), pass: () => reply([]),
  play: () => reply({ type: 'play', card: sel[0] }),
  end: () => reply({ type: 'end' }),
  stop: () => reply({ type: 'stop' }),
  heal: () => { healing = !healing; sel = []; render(); },
  'heal-ok': () => reply({ type: 'heal', cards: sel })
};
const reply = value => S.game?.prompt && send('answer', { prompt: S.game.prompt.id, value });
function toggle(id, max) {
  sel = sel.includes(id) ? sel.filter(x => x !== id) : max === 1 ? [id] : sel.length < max ? [...sel, id] : sel;
  render();
}

document.addEventListener('input', e => { if (e.target.id === 'name') draft = e.target.value; });
document.addEventListener('submit', async e => { e.preventDefault(); if (await send('join', { name: draft })) store.set('pum-name', draft.trim()); });
document.addEventListener('click', e => {
  const el = e.target.closest('[data-do],[data-ui],[data-aim],[data-opt],[data-hand],[data-quick],[data-die]');
  if (!el || el.disabled) return;
  const d = el.dataset;
  if (d.do) { if ($('#dlg').open) $('#dlg').close(); return send(d.do, { id: d.id, on: !!d.on, name: draft }); }
  if (d.ui) return ui[d.ui](d);
  if (d.quick) return reply([d.quick]);
  if (d.die) {
    const i = +d.die, me = S.game.players.find(p => p.id === S.you);
    if (S.game.dice.faces[i] === 'tnt' && me.char !== 'suerte') return toast('La dinamita no se puede volver a tirar.');
    Escenas.knock(.4);
    return toggle(i, 5);
  }
  if (d.aim) return reply(S.game.prompt.quick ? [S.game.prompt.choices.find(c => c.player === d.aim).id] : { type: 'play', card: sel[0], target: d.aim });
  if (d.opt) return toggle(d.opt, S.game.prompt.max);
  if (S.game.prompt?.kind === 'turn') return toggle(d.hand, healing ? 2 : 1);
  ui.card({ k: S.game.hand.find(c => c.id === d.hand).k });
});
