import { authManager } from '../../../js/auth.js';
import { sfx } from '../../../js/sfx.js';
import { normalizeRoomCode } from '../../../js/net.js';
import { escapeHtml } from '../../shared/feedback.js';
import {
  app, initRoom, startSolo, createRoom, joinRoom, copyInvite, deal, leave, setFast, setPaused,
} from './room.js';
import { renderTable } from './table.js';
import { setupTutorial } from './tutorial.js';

const $ = id => document.getElementById(id);
const openTutorial = setupTutorial(startSolo);
const dialogs = Array.from(document.querySelectorAll('dialog'));
let current;

function screen(name) {
  if (current === name) return;
  current = name;
  document.body.dataset.screen = name;
  for (const scene of document.querySelectorAll('.scene')) scene.hidden = scene.id !== name;
  $('back').querySelector('span').textContent = name === 'home' ? '游戏大厅' : name === 'table' ? '退出' : '返回';
  $('score').hidden = name !== 'table';
  $('pace').hidden = name !== 'table' || !app.isHost;
  $('pace').textContent = app.fast ? '快速' : '标准';
  window.scrollTo(0, 0);
}

function identity() {
  const stats = authManager.getGameStats('guandan');
  $('profile').innerHTML = `<span class="avatar">${escapeHtml(app.myAvatar)}</span>
    <div><b>${escapeHtml(app.myName)}</b><small>${app.loggedIn ? '已登录' : '游客'}　${stats.roundsWon} 胜 / ${stats.roundsPlayed} 副</small></div>
    <a href="../../?login=1&from=guandan">${app.loggedIn ? '个人中心' : '登录'}</a>`;
}

function home() {
  for (const dialog of dialogs) dialog.close();
  history.replaceState(null, '', location.pathname);
  screen('home');
  identity();
}

function render(state) {
  if (state && state.phase !== 'LOBBY') {
    screen('table');
    renderTable(state);
    return;
  }
  screen('lobby');
  $('lobbyRoomCode').textContent = app.roomCode;
  $('guestLobbyNotice').classList.toggle('hidden', app.isHost);
  $('hostLobbyControls').classList.toggle('hidden', !app.isHost);
  if (!state) return;
  $('guestLobbyNotice').textContent = '已入座，等待房主发牌';
  $('seatGrid').innerHTML = Array.from({ length: 4 }, (_, index) => {
    const p = state.players[index];
    const name = p ? escapeHtml(p.name) + (p.id === app.myId ? '（我）' : '') : '等待入座';
    return `<div><span>${escapeHtml(p?.avatar || '♧')}</span>
      <b>${name}</b><small>${index % 2 ? '乙队' : '甲队'}${index ? '' : ' · 房主'}</small></div>`;
  }).join('');
}

function modal(id) {
  setPaused(true);
  $(id).showModal();
}
for (const dialog of dialogs) {
  dialog.addEventListener('close', () => {
    if (dialog.id === 'exit' && dialog.returnValue === 'leave') leave();
    if (!dialogs.some(d => d.open)) setPaused(false);
  });
}

function tutorial() {
  screen('tutorial');
  openTutorial();
}
$('back').onclick = e => {
  if (current === 'home') return;
  e.preventDefault();
  if (current === 'tutorial') return home();
  if (current === 'lobby' && !app.isHost) return leave();
  $('exit').returnValue = '';
  $('exitNote').textContent = app.isSolo ? '本场进度不会保留。'
    : app.isHost ? '你是房主，退出后会解散好友房。' : '你的座位会交给电脑。';
  modal('exit');
};
$('rulesBtn').onclick = () => modal('rules');
$('tribute').onclick = () => modal('gift');
$('result').oncancel = e => e.preventDefault();
$('nextDeal').onclick = () => deal();
$('leaveResult').onclick = () => leave();
$('solo').onclick = () => startSolo();
$('create').onclick = () => createRoom();
$('learn').onclick = tutorial;
$('code').oninput = e => { e.target.value = normalizeRoomCode(e.target.value); };
$('join').onsubmit = e => { e.preventDefault(); joinRoom($('code').value); };
$('invite').onclick = copyInvite;
$('deal').onclick = () => deal();
$('pace').onclick = () => {
  setFast(!app.fast);
  $('pace').textContent = app.fast ? '快速' : '标准';
};
function syncSound() {
  $('mute').setAttribute('aria-pressed', String(!sfx.isMuted()));
  $('mute').querySelector('use').setAttribute('href', sfx.isMuted() ? '#soundOff' : '#soundOn');
}
$('mute').onclick = () => { sfx.toggleMute(); syncSound(); };

syncSound();
initRoom({ render, home, network: text => { $('network').textContent = text; }, identity });
screen('home');
const params = new URLSearchParams(location.search);
const code = params.get('room') || app.pendingRoom;
if (code) joinRoom(code);
else if (params.get('mode') === 'solo') startSolo();
else if (params.get('mode') === 'tutorial') tutorial();
