import { escapeHtml, showToast } from '../../shared/feedback.js';
import { sfx } from '../../../js/sfx.js';
import { beats, hints, patterns, rankText } from './cards.js';
import { cardRow, orderedPlay } from './card-view.js';
import { computeBotMove } from './ai.js';
import { app, dispatch } from './room.js';

const $ = id => document.getElementById(id);
const hand = $('hand');
const selected = new Set();
const ranks = ['头游', '二游', '三游', '末游'];
const seatNames = ['我', '下家', '搭档', '上家'];
let game, mine, me, bySuit = false, signature, choices, choice, suggestions, cursor;
const position = index => seatNames[(index - mine + 4) % 4];
const ownTurn = () => game.phase === 'PLAYING' && game.turn === mine;
const same = (a, b) => a.type === b.type && a.rank === b.rank;

function paintHand() {
  const cards = [...me.hand];
  if (bySuit) cards.sort((a, b) => a.suit.localeCompare(b.suit) || b.rank - a.rank);
  const split = window.innerWidth < 815 && cards.length > 14;
  const key = [split, game.level, ...cards.map(c => c.id)].join('/');
  if (key === signature) return;
  signature = key;
  const rows = split ? [cards.slice(0, Math.ceil(cards.length / 2)), cards.slice(Math.ceil(cards.length / 2))] : [cards];
  hand.innerHTML = rows.map(row => cardRow(row, game.level, true)).join('');
}

function review(preferred) {
  for (const button of hand.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(selected.has(Number(button.dataset.id))));
  }
  const cards = me.hand.filter(c => selected.has(c.id));
  const options = patterns(cards, game.level);
  choices = options.filter(p => beats(p, game.top?.pattern, game.level));
  choice = preferred ? choices.find(p => same(preferred, p)) : choices[0];
  $('preview').replaceChildren();
  if (choices.length > 1) {
    const switcher = document.createElement('button');
    switcher.textContent = choice.label + ' ⇄';
    switcher.title = '切换牌型';
    switcher.onclick = () => {
      choice = choices[(choices.indexOf(choice) + 1) % choices.length];
      switcher.textContent = choice.label + ' ⇄';
    };
    $('preview').append(switcher);
  } else {
    $('preview').textContent = choice?.label || (selected.size
      ? options.length ? '压不过桌面牌' : '选了 ' + selected.size + ' 张，未成牌型'
      : me.count ? '点牌或滑动选牌' : ranks[game.order.indexOf(mine)]);
  }
  $('clear').disabled = !selected.size;
  $('play').disabled = !ownTurn() || !choice;
  $('pass').disabled = !ownTurn() || !game.top;
  $('hint').disabled = !ownTurn();
}

function select(id, enabled) {
  if (enabled) selected.add(id);
  else selected.delete(id);
  sfx.play('select');
  review();
}

// 按下第一张决定整次滑动是添加还是取消。跨过行间空隙时不误选另一行。
let drag;
hand.addEventListener('pointerdown', event => {
  const button = event.target.closest('.card');
  if (!button || !event.isPrimary || event.button !== 0) return;
  const id = Number(button.dataset.id);
  drag = { pointer: event.pointerId, row: button.parentElement, start: button, enabled: !selected.has(id) };
  hand.setPointerCapture(event.pointerId);
  select(id, drag.enabled);
});
hand.addEventListener('pointermove', event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const button = document.elementFromPoint(event.clientX, event.clientY)?.closest('.card');
  if (!button || button.parentElement !== drag.row || button === drag.start) return;
  const row = Array.from(drag.row.children);
  const a = row.indexOf(drag.start), b = row.indexOf(button);
  for (const item of row.slice(Math.min(a, b), Math.max(a, b) + 1)) {
    const id = Number(item.dataset.id);
    if (drag.enabled) selected.add(id);
    else selected.delete(id);
  }
  drag.start = button;
  review();
});
hand.addEventListener('lostpointercapture', () => { drag = null; });
hand.addEventListener('click', e => {
  const button = e.target.closest('.card');
  if (e.detail || !button) return;
  const id = Number(button.dataset.id);
  select(id, !selected.has(id));
});

$('clear').onclick = () => { selected.clear(); review(); };
$('play').onclick = () => {
  if (choice && ownTurn()) dispatch('PLAY', { cardIds: [...selected], pattern: choice });
};
$('pass').onclick = () => { if (ownTurn() && game.top) dispatch('PASS'); };
$('sort').onclick = () => {
  bySuit = !bySuit;
  $('sort').lastChild.textContent = bySuit ? '按点数' : '按花色';
  paintHand();
  review(choice);
};
window.addEventListener('resize', () => {
  if (game && !$('table').hidden) { paintHand(); review(choice); }
});

$('hint').onclick = () => {
  if (!ownTurn()) return;
  if (!suggestions) {
    suggestions = hints(me.hand, game.level, game.top?.pattern);
    // 第一条采用与电脑相同的整手策略，继续点击可查看其他合法出法。
    const move = computeBotMove(game);
    if (move.kind === 'PLAY') {
      const first = suggestions.findIndex(s => same(s.pattern, move.args.pattern) && s.cards.length === move.args.cardIds.length);
      if (first > 0) suggestions.unshift(...suggestions.splice(first, 1));
    }
    cursor = 0;
  }
  if (!suggestions.length) return showToast('没有能压过的牌，点「过牌」即可');
  const next = suggestions[cursor++ % suggestions.length];
  selected.clear();
  next.cards.forEach(c => selected.add(c.id));
  review(next.pattern);
  sfx.play('tap');
};

function seat(id, index) {
  const node = $(id);
  const player = game.players[index];
  const last = game.last[index];
  const rank = ranks[game.order.indexOf(index)];
  const active = game.phase === 'PLAYING' && index === game.turn;
  const action = rank || (active ? '出牌中…' : last?.pass ? '过牌' : last?.pattern.label || '等待');
  node.classList.toggle('active', active);
  node.innerHTML = `<span class="avatar">${escapeHtml(player.avatar)}</span>
    <div><strong>${escapeHtml(player.name)}</strong>
    <small>${position(index)} · ${player.count} 张</small></div><b>${escapeHtml(action)}</b>`;
}

function result() {
  const { winner, upgrade, over } = game.result;
  const win = winner === mine % 2;
  $('resultTitle').textContent = (win ? '我方' : '对手') + (over ? '成功过 A！' : '获胜');
  $('summary').innerHTML = `<p>${upgrade === 3 ? '双下，' : ''}头游方本副获 ${upgrade} 分。
    ${over ? '整场结束' : '下副打 ' + rankText(game.levels[winner])}</p>` +
    [...game.order, ...game.players.map((_, i) => i).filter(i => !game.order.includes(i))]
      .map(index => `<div class="placing"><b>${ranks[game.order.indexOf(index)] || '双下'}</b>
        <span>${escapeHtml(game.players[index].name)}（${position(index)}）</span>
        <small>${index % 2 === mine % 2 ? '我方' : '对手'}</small></div>`).join('');
  $('nextDeal').disabled = !app.isHost;
  $('nextDeal').textContent = app.isHost ? over ? '再开一场' : '下一副' : '等待房主发牌';
  if (!$('result').open) $('result').showModal();
}

export function renderTable(state) {
  const newRound = game?.matchId !== state.matchId || game?.round !== state.round;
  const previous = game;
  game = state;
  mine = game.players.findIndex(p => p.id === app.myId);
  me = game.players[mine];
  if (newRound || previous.turn === mine || me.count !== previous.players[mine].count) selected.clear();
  suggestions = null;
  const myTeam = mine % 2;
  $('score').innerHTML = `<span>我方 <b>${rankText(game.levels[myTeam])}</b></span>
    <strong>打 ${rankText(game.level)}</strong><span>对方 <b>${rankText(game.levels[1 - myTeam])}</b></span>`;
  $('round').textContent = `第 ${game.round} 副`;
  $('roomTag').textContent = app.isSolo ? '单人练习' : '房间 ' + game.roomCode;
  $('tribute').hidden = !game.tribute;
  $('giftNote').textContent = game.tribute;
  seat('left', (mine + 3) % 4);
  seat('right', (mine + 1) % 4);
  seat('partner', (mine + 2) % 4);
  const play = game.top;
  $('pile').innerHTML = play
    ? `<b>${position(play.seat)} · ${escapeHtml(play.pattern.label)}</b>${cardRow(orderedPlay(play, game.level), game.level)}`
    : `<div class="lead">♥${rankText(game.level)}</div><small>红桃 ${rankText(game.level)} 可配牌</small>`;
  $('myCount').textContent = '我 · ' + me.count + ' 张';
  $('prompt').textContent = !me.count ? '你已出完，等队友完成本副'
    : !ownTurn() ? '轮到' + position(game.turn) + '出牌'
    : !play ? '你先出，任选一种牌型'
    : play.seat === (mine + 2) % 4 ? '搭档的牌，可过牌保留牌力' : '轮到你了，压牌或过牌';
  $('prompt').classList.toggle('active', ownTurn());
  paintHand();
  review();
  if (state.phase === 'ROUND_END') result();
  else if (newRound) {
    $('result').close();
    if (game.tribute) showToast(game.tribute);
  }
}
