import {
  RoomChannel,
  generateRoomCode,
  normalizeRoomCode,
  makeMsgId,
} from '../../js/net.js';
import { roles, colors, step, drive } from './engine.mjs';
import { draw } from './render.mjs';
import { controls } from './controls.mjs';
import {
  idle,
  sanitize,
  lobby,
  join,
  begin,
  advance,
  pack,
  restore,
  canStart,
  validState,
} from './room.mjs';
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas'),
  now = () => performance.now();
const query = new URLSearchParams(location.search);
let id = makeMsgId(),
  code = '',
  channel,
  r,
  g,
  solo = false,
  seq = 0,
  lastSeq = -1,
  lastSeen = 0,
  lastSent = 0,
  ack = false,
  prior = [],
  received = 0;
const peers = new Map();
let localInput = idle;
let fireSeq = 0;
// A new document restoring a seat must outrank packets sent before reload.
seq = Date.now() * 100;
const hosting = () => r?.host === id;
const slot = () => r?.seats.findIndex((p) => p.id === id) ?? -1;
const team = (i) => (i % 2 ? '蓝队' : '红队');
const name = (i) => (r.seats[i] ? 'P' + (i + 1) : roles[i]);
const side = (i) => (r.teams ? team(i) : name(i));
const status = (text) => ($('status').textContent = text);
const input = controls(
  canvas,
  () => menu(false),
  () => menu(true),
);
function menu(scores) {
  $('title').textContent = scores ? '本场战绩' : '对战菜单';
  $('board').replaceChildren();
  if (scores && g)
    for (const t of g.tanks) {
      const line = document.createElement('div');
      line.textContent =
        name(t.id) +
        (r.teams ? ' · ' + team(t.id) : '') +
        '　' +
        t.kills +
        ' 击毁　' +
        r.wins[t.team ?? t.id] +
        ' 胜';
      $('board').append(line);
    }
  else
    $('board').textContent = solo
      ? '已暂停'
      : '在线对战仍在继续。房主主动退出时由下一位在线玩家接任。';
  $('modal').showModal();
}
$('scores').onclick = () => menu(true);
$('exit').onclick = () => {
  if (!$('start').hidden) location.href = './';
  else menu(false);
};
$('leave').onclick = () => {
  if (hosting()) {
    const next = r.seats.find((p) => p.id !== id && !p.away);
    if (next) {
      const old = r.seats[slot()];
      old.away = true;
      r.host = next.id;
      next.ready = true;
      if (r.phase === 'lobby') r.seats = r.seats.filter((p) => p !== old);
      broadcast('pass');
    }
  } else channel?.send('quit', {});
  channel?.close();
  location.replace('./pvp.html');
};
function openRoom(host, room) {
  code = room;
  $('start').hidden = true;
  $('lobby').hidden = false;
  $('number').textContent = '房间 ' + code;
  $('ready').disabled = true;
  $('exit').textContent = '退出';
  if (!host) {
    history.replaceState(null, '', '?room=' + code);
    try {
      const key = 'tank-seat-' + code;
      id = sessionStorage.getItem(key) || id;
      sessionStorage.setItem(key, id);
    } catch {}
    status('正在等待房主响应…');
  }
  if (host) r = lobby(id);
  lastSeen = now();
  channel = new RoomChannel({
    roomCode: code,
    gameId: 'gpt-tanks',
    playerId: id,
    onMessage: receive,
  });
  channel.connect();
  if (host) display();
  else sendInput();
}
$('create').onclick = () => openRoom(true, generateRoomCode(6));
$('join').onsubmit = (e) => {
  e.preventDefault();
  openRoom(false, normalizeRoomCode($('code').value));
};
$('invite').onclick = async () => {
  const url = new URL('./pvp.html?room=' + code, location.href).href;
  const text = ['127.0.0.1', 'localhost'].includes(location.hostname)
    ? '坦克对战 · 房间号 ' + code
    : url;
  try {
    await navigator.clipboard.writeText(text);
    $('invite').textContent = text === url ? '链接已复制' : '房号已复制';
  } catch {
    prompt('复制邀请', text);
  }
};
function practice() {
  solo = true;
  r = lobby(id);
  r.goal = 1;
  start();
}
$('solo').onclick = practice;
function start() {
  g = begin(r);
  display();
  broadcast();
}
for (const el of ['fill', 'format', 'goal'])
  $(el).onchange = () => {
    if (!hosting() || r.phase !== 'lobby') return;
    r.fill = $('fill').checked;
    r.goal = +$('goal').value;
    r.teams = $('format').value.endsWith('t');
    r.size = parseInt($('format').value);
    display();
    broadcast();
  };
$('ready').onclick = () => {
  if (hosting()) {
    if (canStart(r)) start();
  } else {
    ack = !ack;
    sendInput();
  }
};
$('again').onclick = () => {
  if (solo) return practice();
  if (!hosting()) return;
  r = {
    ...r,
    phase: 'lobby',
    wins: Array(6).fill(0),
    seats: r.seats
      .filter((p) => !p.away)
      .map((p) => ({ id: p.id, ready: p.id === id })),
  };
  g = null;
  display();
  broadcast();
};
function display() {
  const waiting = r.phase === 'lobby';
  $('start').hidden = true;
  $('lobby').hidden = !waiting;
  $('arena').hidden = waiting;
  $('scores').hidden = waiting;
  $('exit').textContent = solo ? '菜单' : '退出';
  document.body.classList.toggle('battle', !waiting);
  if (!waiting) {
    $('again').hidden = r.phase !== 'end' || !hosting();
    $('again').textContent = solo ? '再来一场' : '返回房间';
    return;
  }
  $('fill').checked = r.fill;
  $('goal').value = r.goal;
  $('format').value = r.teams ? r.size + 't' : '6';
  for (const el of ['fill', 'goal', 'format']) $(el).disabled = !hosting();
  $('format').options[1].disabled = r.seats.length > 4;
  $('slots').replaceChildren();
  for (let i = 0; i < r.size; i++) {
    const p = r.seats[i],
      row = document.createElement('div'),
      dot = document.createElement('i'),
      label = document.createElement('span');
    dot.style.background = colors[i];
    label.textContent =
      (r.teams ? team(i) + ' · ' : '') +
      (p
        ? name(i) +
          (i === slot() ? '（你）' : '') +
          (p.id === r.host ? ' 房主' : '')
        : r.fill
          ? roles[i]
          : '空位');
    row.append(
      dot,
      label,
      p
        ? p.away
          ? '离线'
          : p.ready
            ? '已准备'
            : '未准备'
        : r.fill
          ? 'AI 补位'
          : '等待加入',
    );
    $('slots').append(row);
  }
  $('ready').disabled = hosting() ? !canStart(r) : slot() < 0;
  $('ready').textContent = hosting() ? '开始比赛' : ack ? '取消准备' : '准备';
  $('hint').textContent = hosting()
    ? canStart(r)
      ? '所有玩家已准备'
      : '等待玩家加入并准备'
    : '由房主选择玩法并开始比赛';
}
function broadcast(type = 'state') {
  if (!channel) return;
  lastSent = now();
  channel.send(type, { seq: ++seq, r, d: pack(g) });
}
function sendInput() {
  lastSent = now();
  const t = g?.tanks[slot()];
  localInput =
    r?.phase === 'fight' && t?.alive && !$('modal').open
      ? sanitize(input(t))
      : idle;
  // Repeat the last trigger edge so a short click survives packet loss.
  if (localInput.fire) fireSeq = seq + 1;
  channel.send('input', {
    fireSeq,
    seq: ++seq,
    ready: ack,
    round: r?.round ?? 0,
    input: localInput,
  });
}
function receive({ senderId: from, type, payload: p }) {
  if (!p || typeof from !== 'string' || from.length > 64) return;
  if (hosting()) {
    if (type === 'quit') {
      const i = r.seats.findIndex((s) => s.id === from);
      if (i >= 0) {
        if (r.phase === 'lobby') r.seats.splice(i, 1);
        else r.seats[i].away = true;
        peers.delete(from);
        display();
        broadcast();
      }
      return;
    }
    if (type !== 'input' || !Number.isSafeInteger(p.seq)) return;
    const old = peers.get(from);
    if (old && old.seq >= p.seq) return;
    const i = join(r, from);
    if (i < 0) {
      channel.send('reject', { to: from });
      return;
    }
    const s = r.seats[i],
      changed = s.away || !old || s.ready !== p.ready;
    s.away = false;
    s.ready = p.ready === true;
    peers.set(from, {
      seq: p.seq,
      at: now(),
      fireSeq: p.fireSeq,
      pending:
        r.phase === 'fight' &&
        p.round === r.round &&
        (old?.pending ||
          (Number.isSafeInteger(p.fireSeq) &&
            p.fireSeq > 0 &&
            p.fireSeq !== old?.fireSeq)),
      input: p.round === r.round ? sanitize(p.input) : idle,
    });
    if (changed && r.phase === 'lobby') {
      display();
      broadcast();
    }
    return;
  }
  if (type === 'reject' && !r && p.to === id) {
    status('房间已满或比赛已开始，请退出后换房。');
    return;
  }
  if (
    !['state', 'pass'].includes(type) ||
    !Number.isSafeInteger(p.seq) ||
    p.seq <= lastSeq ||
    (r && from !== r.host) ||
    !validState(p.r, p.d) ||
    !p.r.seats.some((s) => s.id === id) ||
    (type === 'state' && p.r.host !== from) ||
    (type === 'pass' && !r)
  )
    return;
  const changed = r?.phase !== p.r.phase;
  if (changed) fireSeq = 0;
  if (changed && p.r.phase === 'lobby' && r) ack = false;
  prior =
    g?.seed === p.r.seed && g ? g.tanks.map((t) => ({ x: t.x, y: t.y })) : [];
  r = p.r;
  lastSeen = received = now();
  lastSeq = p.seq;
  g = restore(r, p.d, g);
  if (type === 'pass') {
    lastSeq = -1;
    if (hosting()) {
      for (const s of r.seats)
        if (s.id !== id && !s.away)
          peers.set(s.id, { at: now(), seq: -1, input: idle });
      broadcast();
    }
  }
  if (changed || type === 'pass' || r.phase === 'lobby') display();
}
let prev = now(),
  acc = 0;
function simulate() {
  const time = now(),
    dt = Math.min(0.15, (time - prev) / 1000);
  prev = time;
  if (hosting() && g && !(solo && $('modal').open)) {
    acc += dt;
    while (acc >= step) {
      const inputs = r.seats.map((p, i) => {
        if (p.id === id)
          return $('modal').open ? idle : sanitize(input(g.tanks[i]));
        if (p.away) return null;
        const peer = peers.get(p.id);
        if (!peer || time - peer.at >= 350) return idle;
        if (peer.pending) {
          peer.pending = false;
          return { ...peer.input, fire: true };
        }
        return peer.input;
      });
      const phase = r.phase;
      g = advance(r, g, inputs);
      if (phase !== r.phase) {
        display();
        broadcast();
      }
      acc -= step;
    }
  }
  if (!channel) return;
  if (hosting()) {
    for (const s of [...r.seats]) {
      const peer = peers.get(s.id);
      if (!peer) continue;
      if (time - peer.at > 2500 && !s.away) {
        s.away = true;
        display();
      }
      if (time - peer.at > 12000 && r.phase === 'lobby') {
        r.seats.splice(r.seats.indexOf(s), 1);
        peers.delete(s.id);
        display();
      }
    }
    if (
      time - lastSent >
      (r.phase === 'fight'
        ? 80
        : r.phase === 'count' || r.phase === 'break'
          ? 200
          : 600)
    )
      broadcast();
  } else if (time - lastSent > (r?.phase === 'fight' ? 50 : 500)) sendInput();
}
function render() {
  requestAnimationFrame(render);
  if (!g) return;
  const i = slot(),
    t = g.tanks[i],
    mySide = t.team ?? i;
  const k = hosting() ? 1 : Math.min(1, (now() - received) / 80);
  const tanks = g.tanks.map((v, j) => {
    const prev = prior[j];
    const label =
      (j === i ? '你' : name(j)) + (r.teams ? (j % 2 ? '·蓝' : '·红') : '');
    return {
      ...v,
      label,
      x: prev ? prev.x + (v.x - prev.x) * k : v.x,
      y: prev ? prev.y + (v.y - prev.y) * k : v.y,
    };
  });
  if (!hosting() && t.alive && r.phase === 'fight') {
    // Short visual prediction only. Damage and weapons remain host-authoritative.
    const mine = (tanks[i] = { ...t, label: tanks[i].label });
    const others = g.tanks.filter((v) => v !== t && v.alive);
    const ticks = Math.min(
      9,
      Math.floor((now() - received + 55) / 1000 / step),
    );
    for (let n = 0; n < ticks; n++) drive(mine, localInput, g.walls, others);
  }
  draw(canvas, { ...g, tanks, viewer: i });
  $('round').textContent = 'R' + r.round;
  $('live').textContent =
    '存活 ' + tanks.filter((v) => v.alive).length + '/' + tanks.length;
  const e = g.events[0];
  $('feed').textContent = e
    ? name(e.owner) + (e.id === e.owner ? ' 自毁' : ' 击毁 ' + name(e.id))
    : g.time < 1.5
      ? '出生保护'
      : '';
  $('clock').textContent = Math.ceil(90 - g.time) + 's';
  $('me').textContent =
    name(i) +
    (r.teams ? ' · ' + team(i) : '') +
    '　' +
    r.wins[mySide] +
    '/' +
    r.goal +
    ' 胜' +
    (t.alive ? '' : ' · 观战中');
  $('ammo').textContent =
    '弹位 ' + (5 - g.shots.filter((b) => b.owner === i).length) + '/5';
  const over = r.phase === 'end';
  $('result').hidden = r.phase === 'fight';
  if (r.phase !== 'fight') {
    const msg =
      r.phase === 'count'
        ? '准备 · ' + Math.ceil(r.left / 60)
        : (r.winner === null
            ? '平局'
            : side(r.winner) + (over ? ' 夺冠' : ' 获胜')) +
          (over ? '' : ' · ' + Math.ceil(r.left / 60));
    $('result').textContent = msg;
  }
}
setInterval(() => {
  if (!channel) return;
  if (!hosting() && now() - lastSeen > 3500) {
    status('未收到房主状态，正在重连。请确认房号及房主页面仍在运行。');
    return;
  }
  const net = channel.getStatus().readyCount
    ? '公网中继已连接'
    : '公网连接中 · 可同浏览器多标签试玩';
  const away = r?.seats
    .map((p, i) => (p.away ? name(i) : ''))
    .filter(Boolean)
    .join('、');
  if (r)
    status(
      '房间 ' +
        code +
        ' · ' +
        net +
        (away && g ? ' · ' + away + ' 由 AI 接管' : ''),
    );
}, 800);
setInterval(simulate, 1000 / 60);
requestAnimationFrame(render);
if (query.has('solo')) practice();
else if (normalizeRoomCode(query.get('room')).length === 6)
  openRoom(false, normalizeRoomCode(query.get('room')));
