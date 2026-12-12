import { SEAT_COUNT } from './engine.js';
import { normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { authManager, getProviderLabel } from '../../../js/auth.js';
import { showToast } from '../../shared/feedback.js';
import { BOT_PACE_ORDER, BOT_PACES, dom, app } from './state.js';

export function getBotPace() {
  return BOT_PACES[app.botPace] || BOT_PACES.normal;
}

export function syncBotSpeedButton() {
  dom.botSpeedBtn.textContent = getBotPace().label;
}

export function cycleBotPace() {
  const idx = BOT_PACE_ORDER.indexOf(app.botPace);
  app.botPace = BOT_PACE_ORDER[(idx + 1) % BOT_PACE_ORDER.length];
  authManager.updateLocalProfile({ botPace: app.botPace });
  syncBotSpeedButton();
  sfx.play('tap');
  showToast(`人机出牌节奏已切为${getBotPace().name}`);
}

export function syncSoundButtons() {
  const muted = sfx.isMuted();
  dom.muteHomeBtn.querySelector('span').textContent = muted ? '音效已关' : '音效已开';
  dom.muteHomeBtn.setAttribute('aria-pressed', String(muted));
  dom.muteHomeBtn.setAttribute('aria-label', muted ? '打开音效' : '关闭音效');
  dom.tableSoundBtn.textContent = muted ? '🔇' : '🔊';
}

export function switchScreen(name) {
  dom.homeScreen.classList.toggle('active', name === 'home');
  dom.lobbyScreen.classList.toggle('active', name === 'lobby');
  dom.tableScreen.classList.toggle('active', name === 'table');
}

export function updatePassActionHref(loggedIn = authManager.getSnapshot().loggedIn) {
  const params = new URLSearchParams();
  params.set(loggedIn ? 'account' : 'login', '1');
  params.set('from', 'doudizhu');
  const pendingRoom = normalizeRoomCode(dom.roomCodeInput.value || (app.isSolo ? '' : app.roomCode) || '');
  if (pendingRoom.length >= 4) {
    params.set('room', pendingRoom);
  }
  dom.ddzPassActionLink.href = `../../?${params.toString()}`;
}

function renderPassUI(snap) {
  const loggedIn = Boolean(snap?.loggedIn);
  const player = snap?.player || { nickname: app.myName, avatar: app.myAvatar };
  const providerName = getProviderLabel(snap?.provider);
  const stats = authManager.getGameStats('doudizhu');

  dom.ddzPassAvatar.textContent = player.avatar || app.myAvatar;
  dom.ddzPassName.textContent = player.nickname || app.myName;
  dom.ddzPassBadge.className = `account-badge ${loggedIn ? 'signed' : 'guest'}`;

  if (loggedIn) {
    dom.ddzPassBadge.textContent = `${providerName} 已登录`;
    dom.ddzPassSub.textContent = snap.syncing
      ? '正在同步云端账号资料'
      : snap.isCachedOnly
        ? '离线持久缓存，联网自动同步'
        : snap.email || '全站通行证已同步云端';
    dom.ddzPassActionLink.textContent = '账号与战绩';
  } else {
    dom.ddzPassBadge.textContent = '游客模式';
    dom.ddzPassSub.textContent = '去主页登录或改形象，全站通用';
    dom.ddzPassActionLink.textContent = '去主页登录';
  }

  updatePassActionHref(loggedIn);

  const showStats = loggedIn || stats.roundsPlayed > 0;
  dom.ddzPassStats.classList.toggle('hidden', !showStats);
  if (showStats) {
    dom.statRoundsText.textContent = String(stats.roundsPlayed || 0);
    dom.statWinsText.textContent = String(stats.roundsWon || 0);
    dom.statPointsText.textContent = String(stats.totalPoints || 0);
  }
}

export function applyAuthState(snap) {
  const player = snap?.player;
  if (player) {
    app.myName = player.nickname || app.myName;
    app.myAvatar = player.avatar || app.myAvatar;
    if (player.botPace && BOT_PACES[player.botPace]) {
      app.botPace = player.botPace;
      syncBotSpeedButton();
    }
    if (!app.channel && !app.viewState && player.id) {
      app.myId = player.id;
    }
  }
  renderPassUI(snap);
}

export function showEmojiBubble(playerId, emoji) {
  const prev = app.emojiBubbles.get(playerId);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    app.emojiBubbles.delete(playerId);
    renderEmojiBubbles();
  }, 2400);
  app.emojiBubbles.set(playerId, { emoji, timer });
  renderEmojiBubbles();
}

export function renderEmojiBubbles() {
  const st = app.viewState;
  const selfBubble = app.emojiBubbles.get(app.myId);
  dom.selfEmojiBubble.textContent = selfBubble ? selfBubble.emoji : '';
  dom.selfEmojiBubble.classList.toggle('hidden', !selfBubble);

  if (!st || st.players.length !== SEAT_COUNT) {
    dom.leftEmojiBubble.classList.add('hidden');
    dom.rightEmojiBubble.classList.add('hidden');
    return;
  }
  const myIdx = Math.max(0, st.players.findIndex((p) => p.id === app.myId));
  const rightP = st.players[(myIdx + 1) % SEAT_COUNT];
  const leftP = st.players[(myIdx + 2) % SEAT_COUNT];

  const lb = leftP ? app.emojiBubbles.get(leftP.id) : null;
  dom.leftEmojiBubble.textContent = lb ? lb.emoji : '';
  dom.leftEmojiBubble.classList.toggle('hidden', !lb);

  const rb = rightP ? app.emojiBubbles.get(rightP.id) : null;
  dom.rightEmojiBubble.textContent = rb ? rb.emoji : '';
  dom.rightEmojiBubble.classList.toggle('hidden', !rb);
}

export function sendEmoji(emoji) {
  if (!emoji) return;
  sfx.play('tap');
  showEmojiBubble(app.myId, emoji);
  dom.tableEmojiBar.classList.add('hidden');
  if (app.channel && !app.isSolo) {
    app.channel.emoji(emoji);
  }
}
