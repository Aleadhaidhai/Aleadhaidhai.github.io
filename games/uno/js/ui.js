import { normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { authManager, getProviderLabel } from '../../../js/auth.js';
import { showToast } from '../../shared/feedback.js';
import { BOT_PACE_ORDER, BOT_PACES, app, dom } from './state.js';

export function getBotPace() {
  return BOT_PACES[app.botPace] || BOT_PACES.normal;
}

export function syncBotSpeedButton() {
  if (!dom.botSpeedBtn) return;
  dom.botSpeedBtn.textContent = getBotPace().label;
}

export function cycleBotPace() {
  const idx = BOT_PACE_ORDER.indexOf(app.botPace);
  app.botPace = BOT_PACE_ORDER[(idx + 1) % BOT_PACE_ORDER.length];
  authManager.updateLocalProfile({ botPace: app.botPace });
  syncBotSpeedButton();
  sfx.play('tap');
  const pace = getBotPace();
  showToast(`人机出牌节奏已切为${pace.name}`);
}

export function syncSoundButtons() {
  const muted = sfx.isMuted();
  dom.muteHomeBtn.querySelector('span').textContent = muted ? '音效已关' : '音效已开';
  dom.muteHomeBtn.setAttribute('aria-pressed', String(muted));
  dom.muteHomeBtn.setAttribute('aria-label', muted ? '打开音效' : '关闭音效');
  dom.tableSoundBtn.textContent = muted ? '🔇' : '🔊';
}

export function updateUnoPassActionHref(loggedIn = authManager.getSnapshot().loggedIn) {
  if (!dom.unoPassActionLink) return;
  const params = new URLSearchParams();
  params.set(loggedIn ? 'account' : 'login', '1');
  params.set('from', 'uno');
  const pendingRoom = normalizeRoomCode(dom.roomCodeInput?.value || (app.isSolo ? '' : app.roomCode) || '');
  if (pendingRoom.length >= 4) {
    params.set('room', pendingRoom);
  }
  dom.unoPassActionLink.href = `../../?${params.toString()}`;
}

function renderUnoPassUI(snap) {
  const loggedIn = Boolean(snap?.loggedIn);
  const player = snap?.player || { nickname: app.myName, avatar: app.myAvatar };
  const providerName = getProviderLabel(snap?.provider);
  const unoStats = authManager.getGameStats('uno');

  dom.unoPassAvatar.textContent = player.avatar || app.myAvatar;
  dom.unoPassName.textContent = player.nickname || app.myName;
  dom.unoPassBadge.className = `account-badge ${loggedIn ? 'signed' : 'guest'}`;

  if (loggedIn) {
    dom.unoPassBadge.textContent = `${providerName} 已登录`;
    dom.unoPassSub.textContent = snap.syncing
      ? '正在同步云端账号资料'
      : snap.isCachedOnly
        ? '离线持久缓存，联网自动同步'
        : snap.email || '全站通行证已同步云端';
    dom.unoPassActionLink.textContent = '账号与战绩';
  } else {
    dom.unoPassBadge.textContent = '游客模式';
    dom.unoPassSub.textContent = '去主页登录或改形象，全站通用';
    dom.unoPassActionLink.textContent = '去主页登录';
  }

  updateUnoPassActionHref(loggedIn);

  const showStats = loggedIn || unoStats.roundsPlayed > 0;
  dom.unoPassStats.classList.toggle('hidden', !showStats);
  if (showStats) {
    dom.statRoundsText.textContent = String(unoStats.roundsPlayed || 0);
    dom.statWinsText.textContent = String(unoStats.roundsWon || 0);
    dom.statPointsText.textContent = String(unoStats.totalPoints || 0);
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
  renderUnoPassUI(snap);
}

export function switchScreen(name) {
  dom.homeScreen.classList.toggle('active', name === 'home');
  dom.lobbyScreen.classList.toggle('active', name === 'lobby');
  dom.tableScreen.classList.toggle('active', name === 'table');
}

export function showEmojiBubble(playerId, emoji) {
  const prev = app.emojiBubbles.get(playerId);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    app.emojiBubbles.delete(playerId);
    renderEmojiBubblesOnly();
  }, 2200);
  app.emojiBubbles.set(playerId, { emoji, timer });
  renderEmojiBubblesOnly();
}

export function renderEmojiBubblesOnly() {
  const selfEntry = app.emojiBubbles.get(app.myId);
  if (selfEntry) {
    dom.selfEmojiBubble.textContent = selfEntry.emoji;
    dom.selfEmojiBubble.classList.remove('hidden');
  } else {
    dom.selfEmojiBubble.classList.add('hidden');
  }

  document.querySelectorAll('[data-bubble-for]').forEach((el) => {
    const pid = el.getAttribute('data-bubble-for');
    const entry = app.emojiBubbles.get(pid);
    if (entry) {
      el.textContent = entry.emoji;
      el.classList.remove('hidden');
    } else {
      el.classList.add('hidden');
    }
  });
}

export function sendEmoji(emoji) {
  sfx.play('tap');
  showEmojiBubble(app.myId, emoji);
  if (app.channel && !app.isSolo) {
    app.channel.emoji(emoji);
  }
  dom.tableEmojiBar.classList.add('hidden');
}
