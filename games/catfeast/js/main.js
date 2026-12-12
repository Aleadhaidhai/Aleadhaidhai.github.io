import { authManager, getOrCreateGuestPlayerId } from '../../../js/auth.js';
import { generateRoomCode, normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { DISHES, SKILLS, ROUNDS } from './engine.js';
import { Table, REACTIONS } from './room.js';

const $ = id => document.getElementById(id);
const board = $('table');
const id = getOrCreateGuestPlayerId();
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
let table, game, draft, turnKey, toastTimer, connection = '';
let reactionTime = 0;

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2600);
}

function reaction(from, face) {
  const player = game?.players.find(p => p.id === from);
  if (!player) return;
  const bubble = document.createElement('div');
  bubble.textContent = player.name + '　' + face;
  $('reactions').append(bubble);
  setTimeout(() => bubble.remove(), 1800);
}

function updateStatus(status) {
  connection = status;
  if ($('connection')) $('connection').textContent = status;
}

function home(message) {
  $('leaveDialog').close();
  table?.close();
  table = game = draft = turnKey = null;
  history.replaceState(null, '', location.pathname);
  document.body.className = '';
  $('home').hidden = false;
  board.hidden = true;
  board.innerHTML = '';
  $('back').textContent = '‹　游戏大厅';
  if (message) toast(message);
}

function leave() {
  if (!game || (table.solo && game.phase === 'finished')) return home();
  $('leaveText').textContent = table.solo ? '这局进度会丢失。' :
    table.host ? '你是房主，离开会结束所有人的房间。' : '本局剩余轮次将由电脑代选。';
  $('leaveDialog').showModal();
}

async function openTable(code = '', host = true, saved = null) {
  if (table) return;
  history.replaceState(null, '', code ? '?room=' + code : '?mode=solo');
  document.body.className = 'playing';
  $('home').hidden = true;
  $('back').textContent = '‹　返回菜单';
  board.hidden = false;
  connection = '连接中…';
  board.innerHTML = `<div class="panel entry"><h2>正在找餐桌 ${esc(code)}</h2>
    <p id="connection">连接中…</p><p>请确认房间号正确，房主仍在房间里。</p>
    <button class="big" data-action="home">返回菜单</button></div>`;
  const current = new Table({
    code, host, profile: authManager.getSnapshot().player, id,
    onView: render, onNotice: toast, onReaction: reaction, onStatus: updateStatus, onClosed: home,
  });
  table = current;
  try {
    await current.open(saved);
  } catch (error) {
    console.error(error);
    if (table === current) home('开桌失败，请重试');
  }
}

function renderLobby() {
  const seats = game.players.map((p, i) => `<div class="seat">
    <span>${esc(p.avatar)}</span><strong>${i + 1} · ${esc(p.name)}</strong>
    ${p.bot && table.host ? `<button data-action="remove" data-i="${i}">移除</button>` :
      `<small>${i === 0 ? '房主' : p.bot ? '电脑猫' : '好友'}${p.id === id ? ' · 我' : ''}</small>`}
    </div>`);
  const canAdd = table.host && seats.length < 6;
  return `<div class="panel entry lobby">
    <h2>好友夜宵局</h2>
    <div class="room-code">房间号 <b>${table.code}</b> <button data-action="copy">复制邀请</button></div>
    <p id="connection">${connection}</p>
    <div class="seats">${seats.join('')}
    ${canAdd ? '<button class="add" data-action="bot">＋ 电脑猫</button>' : ''}</div>
    ${table.host ? `<button class="big primary" data-action="start" ${seats.length < 2 ? 'disabled' : ''}>
      ${seats.length < 2 ? '再来一只猫就能开吃' : '开始抢夜宵 · ' + seats.length + ' 人'}</button>` :
      '<p>入座成功，等待房主开局…</p>'}
  </div>`;
}

function ranking() {
  return [...game.players].sort((a, b) => b.score - a.score);
}

function finish() {
  const sorted = ranking();
  const win = sorted.some(p => p.id === id && p.score === sorted[0].score);
  return `<div class="panel entry final">
    <div class="award">${win ? '🏆' : '🍽️'}</div>
    <h2>${win ? '你是夜宵大王！' : '今晚收摊啦！'}</h2>
    <ol>${sorted.map(p => `<li class="${p.id === id ? 'mine' : ''}">
      <b>${sorted.findIndex(q => q.score === p.score) + 1}</b>
      <span>${esc(p.avatar)} ${esc(p.name)}${p.id === id ? '（我）' : ''}</span>
      <strong>${p.score} 分</strong></li>`).join('')}</ol>
    ${table.host ? '<button class="big primary" data-action="start">再来一局</button>' :
      '<p>等房主再开一局…</p>'}
    <button class="text-btn" data-action="leave">返回菜单</button>
  </div>`;
}

function playerRow(index, revealed) {
  return game.players.map((p, i) => {
    const action = game.actions[i];
    let status = action.locked ? '已锁定' : '挑选中';
    if (revealed) {
      const skill = action.skill ? SKILLS[action.skill].icon : '';
      status = `${action.auto ? '代选' : ''}${skill}${DISHES[action.dish]} +${action.gain}`;
    }
    return `<div class="player ${i === index ? 'mine' : ''}">
      <span class="portrait">${esc(p.avatar)}</span>
      <span class="pname"><i class="number cat-${i}">${i + 1}</i>${i === index ? '我' : esc(p.name)}</span>
      <strong>${p.score}</strong>
      <small class="${action.locked ? 'ready' : ''}">${status}</small>
    </div>`;
  }).join('');
}

function dishes(self, revealed, frozen) {
  return game.dishes.map((dish, i) => {
    const selected = (self.locked ? self.dish : draft.dish) === i;
    const visitors = game.actions.map((_, j) => j).filter(j => revealed
      ? game.actions[j].dish === i : game.actions[j].prints?.includes(i));
    let note = visitors.map(j =>
      `<span class="track cat-${j}" aria-label="第 ${j + 1} 只猫">${j + 1}</span>`).join('');
    if (revealed) {
      if (!visitors.length) note = game.round === ROUNDS ? '无人问津' : '留到下轮';
      else note += visitors.length === 1 ? ' 独享' : ' 撞车';
    }
    return `<button class="dish ${selected ? 'picked' : ''}" data-action="dish" data-i="${i}"
      aria-pressed="${selected}" ${frozen ? 'disabled' : ''}>
      <span class="dish-top"><strong>${dish.name}</strong><b>${dish.points}<small> 分</small></b></span>
      <span class="plate plate-${i}"></span>
      ${dish.carry ? `<span class="carry">含上轮 ${dish.carry} 分</span>` : ''}
      <span class="prints">${note}</span>
    </button>`;
  }).join('');
}

function skillBar(index, self, frozen) {
  const player = game.players[index];
  const selected = self.skill || draft.skill;
  const buttons = Object.entries(SKILLS).map(([key, skill]) => {
    const used = player.used.includes(key);
    return `<button class="skill" data-action="skill" data-skill="${key}"
      aria-pressed="${key === selected}" title="${skill.tip}" ${frozen || self.skill || used ? 'disabled' : ''}>
      <span>${skill.icon}</span>${skill.name}${used ? '<small>已用</small>' : ''}</button>`;
  }).join('');
  let hint = selected ? SKILLS[selected].tip : '可选一个技能，每种限用一次';
  let options = '';
  if (self.skill === 'peek') {
    hint = `偷瞄成功！${esc(game.players[self.target].name)} 选了${DISHES[self.seen]}。`;
  } else if (!frozen && ['peek', 'steal', 'fake'].includes(selected)) {
    const fake = selected === 'fake';
    const targets = fake ? DISHES : game.players.map((p, i) => (i + 1) + ' · ' + p.name);
    options = targets.map((label, i) => {
      if (fake ? i === draft.dish : i === index || (selected === 'peek' && !game.actions[i].locked)) return '';
      return `<button data-action="target" data-i="${i}" aria-pressed="${draft.target === i}">${esc(label)}</button>`;
    }).join('');
    if (!options) hint = '等其他猫先锁定，就可以偷瞄了。';
  }
  const needTarget = ['steal', 'fake', 'peek'].includes(draft.skill) && draft.target == null;
  const label = self.locked ? '已锁定 · ' + DISHES[self.dish] :
    table.pending ? '发送中…' : draft.dish == null ? '先选一道菜' :
      needTarget ? '请选择目标' : '锁定' + DISHES[draft.dish];
  return `<div class="control">
    <div class="abilities">
      <div class="skills">${buttons}</div>
      <p class="hint">${hint}</p>
      ${options ? `<div class="targets">${options}</div>` : ''}
    </div>
    <button class="big primary" data-action="lock" ${frozen || draft.dish == null || needTarget ? 'disabled' : ''}>${label}</button>
  </div>`;
}

function outcome(self) {
  let title = self.base ? '独享' + DISHES[self.dish] + '！' : '撞车啦！';
  if (self.skill === 'flee' && !self.base) title += ' 溜走保底 4 分';
  if (self.skill === 'guard' && self.loss === 0) title += ' 护食成功';
  if (self.skill === 'steal') title += self.stolen ? ' 偷到 ' + self.stolen + ' 分' : ' 偷吃落空';
  if (self.loss) title += ' 被偷走 ' + self.loss + ' 分';
  if (self.auto) title = '超时代选 · ' + title;
  const next = game.round === ROUNDS ? '查看排名' : '下一轮';
  return `<div class="outcome">
    <div>${title}<strong> +${self.gain} 分</strong></div>
    ${table.solo ? `<button class="big primary" data-action="next">${next} ›</button>` :
      `<span>即将${next === '下一轮' ? '进入下一轮' : '公布排名'}</span>`}
  </div>`;
}

function roundView() {
  const index = game.players.findIndex(p => p.id === id);
  const self = game.actions[index];
  const revealed = game.phase === 'reveal';
  const frozen = revealed || self.locked || table.pending;
  const caption = revealed ? '本轮揭晓' : self.locked ? '等大家出爪…' : '今晚想吃什么？';
  return `<div class="round">
    <div class="round-head">
      <div>第 <b>${game.round}</b>/${ROUNDS} 轮</div>
      <h2>${caption}</h2>
      <span id="time">${table.solo ? '单人局' : ''}</span>
    </div>
    <div class="players count-${game.players.length}">${playerRow(index, revealed)}</div>
    <p class="explain">${revealed ? '每只猫的本轮得分已计入总分' : '独享拿满分，撞车得零分。看爪印编号，猜谁选了哪道菜！'}</p>
    <div class="dishes">${dishes(self, revealed, frozen)}</div>
    ${revealed ? outcome(self) : skillBar(index, self, frozen)}
    ${table.solo ? '' : `<div class="social"><span>房间 ${table.code} · <span id="connection">${connection}</span></span>
      <div>${REACTIONS.map(face => `<button data-action="react">${face}</button>`).join('')}</div></div>`}
  </div>`;
}

function render(view) {
  game = view;
  const key = [game.match, game.round, game.phase].join('/');
  if (turnKey !== key) {
    turnKey = key;
    draft = {};
    if (game.phase === 'choose') sfx.play('round_start');
    if (game.phase === 'reveal') {
      const self = game.actions[game.players.findIndex(p => p.id === id)];
      sfx.play(self.gain ? 'cash' : 'challenge_fail');
    }
    if (game.phase === 'finished') {
      const me = game.players.find(p => p.id === id);
      const won = me.score === ranking()[0].score;
      sfx.play(won ? 'win' : 'round_start');
      authManager.recordGameResult({ gameId: 'catfeast', matchKey: game.match,
        wonRound: won, wonMatch: won, pointsEarned: me.score });
    }
  }
  const focus = document.activeElement;
  const restore = board.contains(focus) && focus.dataset.action;
  if (game.phase === 'lobby') board.innerHTML = renderLobby();
  else if (game.phase === 'finished') board.innerHTML = finish();
  else board.innerHTML = roundView();
  if (restore) {
    const same = [...board.querySelectorAll('button')].find(button =>
      button.dataset.action === restore && button.dataset.i === focus.dataset.i &&
      button.dataset.skill === focus.dataset.skill && button.textContent === focus.textContent);
    same?.focus({ preventScroll: true });
  }
  updateClock();
}

function updateClock() {
  if (!game?.deadline || !$('time')) return;
  const remaining = Math.max(0, Math.ceil((game.deadline - Date.now()) / 1000));
  $('time').textContent = remaining + ' 秒';
  $('time').classList.toggle('urgent', remaining <= 5);
}

board.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { action, skill } = button.dataset;
  const i = Number(button.dataset.i);
  sfx.play('select');
  switch (action) {
    case 'home': return home();
    case 'leave': return leave();
    case 'start': return table.start();
    case 'next': return table.next();
    case 'bot': return table.addBot();
    case 'remove':
      if (table.host && game.players[i]?.bot) table.remove(game.players[i].id);
      return;
    case 'copy':
      try {
        await navigator.clipboard.writeText(location.href);
        toast('邀请链接已复制');
      } catch { toast('复制失败，请分享房间号 ' + table.code); }
      return;
    case 'react':
      if (Date.now() - reactionTime > 600) {
        reactionTime = Date.now();
        table.react(button.textContent);
      }
      return;
    case 'dish':
      draft.dish = i;
      if (draft.skill === 'fake' && draft.target === i) draft.target = null;
      break;
    case 'skill':
      draft.skill = draft.skill === skill ? '' : skill;
      draft.target = null;
      break;
    case 'target':
      if (draft.skill === 'peek') {
        draft.skill = '';
        table.play({ type: 'peek', target: i });
        if (table.host) return;
      } else draft.target = i;
      break;
    case 'lock':
      table.play({ ...draft, type: 'lock' });
      if (table.host) return;
      break;
  }
  render(game);
});

$('back').onclick = event => {
  if (!table) return;
  event.preventDefault();
  leave();
};
$('leave').onclick = () => {
  $('leaveDialog').close();
  home();
};
$('solo').onclick = () => openTable();
$('create').onclick = () => openTable(generateRoomCode(5));
$('join').onclick = () => $('joinDialog').showModal();
$('joinForm').onsubmit = event => {
  event.preventDefault();
  $('joinDialog').close();
  openTable(normalizeRoomCode($('code').value), false);
};
$('code').oninput = () => { $('code').value = normalizeRoomCode($('code').value); };
$('help').onclick = () => $('guide').showModal();
$('skillGuide').innerHTML = Object.values(SKILLS).map(skill =>
  `<p><b>${skill.icon} ${skill.name}</b>　${skill.tip}</p>`).join('');
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => b.closest('dialog').close(); });
function soundLabel() { $('sound').textContent = sfx.isMuted() ? '音效关' : '音效开'; }
$('sound').onclick = () => { sfx.toggleMute(); soundLabel(); };
soundLabel();
setInterval(updateClock, 250);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && table?.channel) {
    table.channel.wakeUp();
    table.lastPulse = 0;
  }
});

function showProfile({ player }) {
  $('name').textContent = player.avatar + ' ' + player.nickname;
}
authManager.subscribe(showProfile);
authManager.init();
showProfile(authManager.getSnapshot());
authManager.markGamePlayed('catfeast');
const params = new URLSearchParams(location.search);
const room = normalizeRoomCode(params.get('room'));
if (room.length >= 4) {
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem('catfeast-host')); } catch {}
  const resume = saved?.code === room && saved.id === id && Date.now() - saved.time < 3600000;
  openTable(room, resume, resume ? saved : null);
} else if (params.get('mode') === 'solo') {
  openTable();
}
