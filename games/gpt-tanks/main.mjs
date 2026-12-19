import {
  create,
  update,
  step,
  roles,
  colors,
  snapshot,
  applyOrders,
} from './engine.mjs';
import { draw } from './render.mjs';
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas'),
  dialog = document.querySelector('dialog');
const gpt = () => $('mode').value === 'gpt';
let game,
  round = 0,
  paused = false,
  speed = 1,
  acc = 0,
  previous = 0,
  pending = false,
  started = false,
  due = 0,
  again = 0;
const scores = {};
for (const mode of ['local', 'gpt']) {
  scores[mode] = roles.map(() => [0, 0]);
  try {
    const data = JSON.parse(localStorage.getItem('tank-' + mode));
    if (
      data?.length === 6 &&
      data.every((row) => row.length === 2 && row.every(Number.isSafeInteger))
    )
      scores[mode] = data;
  } catch {}
}
const stats = () => scores[$('mode').value];
function pause(value) {
  paused = value;
  $('play').textContent = game.done
    ? '▶ 再来一局'
    : paused
      ? '▶ 继续'
      : 'Ⅱ 暂停';
}
function start() {
  game = create();
  round++;
  pending = false;
  started = !gpt();
  due = again = acc = 0;
  $('round').textContent = 'ROUND ' + String(round).padStart(2, '0');
  $('result').hidden = true;
  $('info').textContent = gpt()
    ? 'GPT 战术模式 · API 按量计费，连续比赛会持续调用'
    : '离线 AI 自动驾驶 · 炮弹反弹后可误伤自己 · 90 秒内最后存活者获胜';
  pause(false);
  refresh();
  draw(canvas, game);
}
function refresh() {
  const live = game.tanks.filter((t) => t.alive);
  $('live').textContent = '存活 ' + live.length + '/6';
  const e = game.events[0];
  $('feed').textContent = e
    ? roles[e.owner] + (e.owner === e.id ? ' 误伤自己' : ' 击毁 ' + roles[e.id])
    : '六车混战';
  $('drivers').innerHTML = game.tanks
    .map(
      (t) =>
        `<div class="driver ${t.alive ? '' : 'out'}"><i style="background:${colors[t.id]}"></i><div>${roles[t.id]}<small>${!t.alive ? '淘汰' : started ? t.style : '待命'} · ${t.kills} 击毁</small><small>${t.alive && game.tanks[t.focus]?.alive ? '→ ' + roles[t.focus] : '—'}</small></div></div>`,
    )
    .join('');
}
async function order(current) {
  pending = true;
  due = performance.now() + 3000;
  $('info').textContent = 'GPT 正在决策…';
  try {
    if (location.host !== '127.0.0.1:8787')
      throw Error(
        '请在项目根目录运行 node games/gpt-tanks/server.mjs，打开 http://127.0.0.1:8787/ 使用 GPT。',
      );
    const res = await fetch('/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot(current)),
    });
    if (!res.ok)
      throw Error(
        {
          503: '请配置 OPENAI_API_KEY 后重启本地代理。',
          429: '请求繁忙，请稍后继续。',
        }[res.status] || 'GPT 请求失败，请检查密钥、额度和模型后继续。',
      );
    const orders = await res.json();
    if (game !== current || game.done) return;
    applyOrders(game, orders);
    started = true;
    refresh();
    $('info').textContent =
      'GPT 战术已接收 · 本地执行走位与射击 · API 按量计费';
  } catch (err) {
    if (game !== current || game.done) return;
    pause(true);
    due = 0;
    $('info').textContent = err.message + ' 可切换到离线 AI。';
  } finally {
    if (current === game) pending = false;
  }
}
function finish() {
  for (const t of game.tanks) {
    stats()[t.id][1] += t.kills;
    if (t.id === game.winner) stats()[t.id][0]++;
  }
  try {
    localStorage.setItem('tank-' + $('mode').value, JSON.stringify(stats()));
  } catch {
    $('info').textContent = '浏览器禁止保存，本次战绩仅在当前页面有效。';
  }
  pause(true);
  again = performance.now() + 4000;
  const w = game.tanks[game.winner];
  $('result').innerHTML =
    '<b>' +
    (w ? '♛ ' + roles[w.id] + ' 获胜' : '平局') +
    '</b>' +
    game.time.toFixed(1) +
    ' 秒 · ' +
    (w ? w.kills + ' 次击毁' : game.time >= 90 ? '时间到' : '同归于尽');
  $('result').hidden = false;
}
function frame(now) {
  const elapsed = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  if (!dialog.open && !document.hidden) {
    if (game.done && $('auto').checked && now >= again) start();
    if (!paused) {
      if (gpt() && !pending && now >= due) order(game);
      if (started && !paused) {
        acc += elapsed * speed;
        const count = game.events.length,
          tick = game.tick;
        while (acc >= step && !game.done) {
          update(game);
          acc -= step;
        }
        if (
          count !== game.events.length ||
          Math.floor((tick + 6) / 7) !== Math.floor((game.tick + 6) / 7)
        )
          refresh();
        draw(canvas, game);
        if (game.done) finish();
      }
    }
  }
  const s = Math.floor(game.time);
  $('clock').textContent =
    '0' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  requestAnimationFrame(frame);
}
$('play').onclick = () => (game.done ? start() : pause(!paused));
$('next').onclick = start;
$('mode').onchange = () => {
  if (gpt() && !confirm('GPT 模式将调用本地代理，产生 API 费用。确认开始？')) {
    $('mode').value = 'local';
    return;
  }
  $('auto').checked = false;
  start();
};
$('speed').onclick = (e) => {
  if (e.target.tagName !== 'BUTTON') return;
  speed = parseInt(e.target.textContent);
  for (const b of $('speed').children)
    b.classList.toggle('active', b === e.target);
};
$('rank').onclick = () => {
  dialog.querySelector('h2').textContent = (gpt() ? 'GPT' : '离线') + ' 战绩榜';
  $('board').innerHTML = roles
    .map((name, i) => ({ name, w: stats()[i][0], k: stats()[i][1] }))
    .sort((a, b) => b.w - a.w || b.k - a.k)
    .map((p, i) => `<div>${i + 1}　${p.name}　　${p.w} 胜　${p.k} 击毁</div>`)
    .join('');
  dialog.showModal();
};
if (location.host === '127.0.0.1:8787') $('home').hidden = true;
$('mode').value = 'local';
start();
requestAnimationFrame(frame);
