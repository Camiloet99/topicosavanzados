// Servidor sin dependencias: páginas estáticas, eventos SSE hacia los celulares y POST para las jugadas.
const http = require('http');
const fs = require('fs');
const os = require('os');
const dgram = require('dgram');
const path = require('path');
const crypto = require('crypto');
const { Game } = require('./game.js');
const { DiceGame } = require('./dados.js');

const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const BOTS = ['Don Chepe', 'Doña Gloria', 'El Mono', 'Doña Flor', 'Tío Pacho', 'Yurani', 'Wilson'];
const MAX = 7;
const DELAY = process.env.RITMO ? +process.env.RITMO : 1100;
let port = +process.env.PORT || 3000;

let seats = [];            // { id, token, name, bot, gone }
let game = null;
let mode = 'dados';        // o 'cartas'
const clients = new Set(); // { res, token }
const rid = n => crypto.randomBytes(n).toString('hex');

const playing = s => !!(game && game.byId(s.id));
const online = s => s.bot || [...clients].some(c => c.token === s.token);
const host = () => seats.find(s => !s.bot && online(s)) || seats.find(s => !s.bot);
let fallbackIp = null;
// "Conectar" un socket UDP no envía nada, pero revela qué IP local usa el equipo para salir a la red.
function detectIp() {
  return new Promise(done => {
    const s = dgram.createSocket('udp4');
    const end = ip => { try { s.close(); } catch {} done(ip); };
    s.on('error', () => end(null));
    s.connect(53, '192.0.2.1', () => { try { end(s.address().address); } catch { end(null); } });
  });
}
function urls() {
  let ips = [];
  // En Android (Termux) el sistema no deja listar las interfaces; ahí usamos la IP detectada al arrancar.
  try { ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address); } catch {}
  if (!ips.length && fallbackIp) ips = [fallbackIp];
  const rank = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
  return ips.sort((a, b) => rank(a) - rank(b)).map(ip => `http://${ip}:${port}`);
}
function stateFor(token) {
  const me = seats.find(s => s.token === token);
  const h = host();
  return {
    you: me ? me.id : null, host: h ? h.id : null, urls: urls(), max: MAX, mode,
    seats: seats.map(s => ({ id: s.id, name: s.name, bot: !!s.bot, online: online(s) })),
    game: game ? game.view(me && me.id) : null
  };
}
function broadcast() { for (const c of clients) c.res.write(`data: ${JSON.stringify(stateFor(c.token))}\n\n`); }

const actions = {
  join(b) {
    const name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 14);
    if (!name) return 'Escribe tu nombre.';
    if (!/^[\w-]{16,64}$/.test(b.token || '')) return 'Recarga la página e intenta otra vez.';
    const mine = seats.find(s => s.token === b.token);
    if (seats.some(s => s !== mine && s.name.toLowerCase() === name.toLowerCase())) return 'Ese nombre ya está en la mesa.';
    if (mine) { mine.name = name; return; }
    if (seats.length >= MAX) return 'La mesa está llena.';
    seats.push({ id: rid(4), token: b.token, name });
  },
  leave(b, me) { if (me && !playing(me)) seats = seats.filter(s => s !== me); },
  // Entrar a una partida ya iniciada: se toma el puesto de un bot o de alguien que quedó en automático.
  take(b, me) {
    const s = seats.find(x => x.id === b.id);
    const p = game && s && game.byId(s.id);
    if (!p || !(s.bot || (p.auto && !online(s)))) return 'Ese puesto ya no está libre.';
    if (me && playing(me)) return 'Ya estás jugando.';
    if (!me) {
      const before = seats.length;
      const full = before >= MAX;
      if (full) seats = seats.filter(x => x !== s); // el puesto se reemplaza, no se suma
      const error = actions.join(b);
      if (full) seats = [...seats, s];
      if (error) return error;
      me = seats.find(x => x.token === b.token);
    }
    seats = seats.filter(x => x !== me);
    game.say(`${me.name} entra en lugar de ${s.name}.`);
    s.token = me.token; s.name = p.name = me.name; s.bot = p.bot = false;
    game.setAuto(p.id, false);
  },
  answer(b, me) { return me && game ? game.answer(me.id, b.prompt, b.value) : 'No estás en la partida.'; },
  // Cualquiera puede poner en automático a alguien desconectado; cada quien controla lo suyo.
  auto(b, me) {
    const s = seats.find(x => x.id === b.id);
    if (!me || !game || !s) return 'No se puede.';
    if (s !== me && online(s)) return `${s.name} sigue en línea.`;
    game.setAuto(s.id, !!b.on);
  }
};
const hostActions = {
  bot() {
    if (game) return 'Espera a que termine la partida.';
    if (seats.length >= MAX) return 'La mesa está llena.';
    const name = BOTS.find(n => !seats.some(s => s.name.toLowerCase() === n.toLowerCase()));
    seats.push({ id: rid(4), token: null, name, bot: true });
  },
  mode(b) {
    if (game) return 'Espera a que termine la partida.';
    if (b.id !== 'dados' && b.id !== 'cartas') return 'Ese modo no existe.';
    mode = b.id;
  },
  kick(b) { if (!game) seats = seats.filter(s => s.id !== b.id); },
  start() {
    if (game) return 'Ya hay una partida en curso.';
    if (seats.length < 3) return 'Faltan jugadores: mínimo 3.';
    const g = game = new (mode === 'dados' ? DiceGame : Game)(seats, { delay: DELAY, onChange: () => { if (game === g) broadcast(); } });
    g.run().catch(e => { console.error('Error en la partida:', e); if (game === g) { game = null; broadcast(); } });
  },
  lobby() { if (game) { const g = game; game = null; g.stop(); } }
};

function handleAction(b) {
  const me = seats.find(s => s.token && s.token === b.token);
  if (Object.hasOwn(actions, b.do)) return actions[b.do](b, me);
  if (Object.hasOwn(hostActions, b.do)) return me && me === host() ? hostActions[b.do](b) : 'Eso lo hace quien organiza la mesa.';
  return 'Acción desconocida.';
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/eventos') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    const c = { res, token: url.searchParams.get('t') };
    clients.add(c);
    req.on('close', () => { clients.delete(c); broadcast(); });
    return broadcast();
  }
  if (url.pathname === '/accion' && req.method === 'POST') {
    let raw = '';
    req.on('data', d => { raw += d; if (raw.length > 10000) req.destroy(); });
    req.on('end', () => {
      let error;
      try { const b = JSON.parse(raw); error = b && typeof b === 'object' ? handleAction(b) : 'Solicitud inválida.'; }
      catch (e) { error = 'Solicitud inválida.'; if (!(e instanceof SyntaxError)) console.error(e); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error || null }));
      if (!error) broadcast();
    });
    return;
  }
  let file;
  try { file = path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); } catch { file = ''; }
  if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('No existe'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});

setInterval(() => { for (const c of clients) c.res.write(': hola\n\n'); }, 15000).unref();
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && !process.env.PORT && port < 3010) return server.listen(++port, '0.0.0.0');
  console.error(e.message); process.exit(1);
});
server.on('listening', async () => {
  fallbackIp = await detectIp();
  console.log('\n  ¡PUM! Duelo en el pueblo\n\n  En este computador:  http://localhost:' + port);
  for (const u of urls()) console.log('  En los celulares:    ' + u);
  console.log('\n  Todos deben estar en el mismo wifi. Ctrl+C para cerrar.\n');
});
server.listen(port, '0.0.0.0');
