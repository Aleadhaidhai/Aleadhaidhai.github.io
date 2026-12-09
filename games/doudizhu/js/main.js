import {
  SEAT_COUNT,
  classifyCombo,
  canBeat,
  getPlayableHints,
  formatComboSummary,
  cardDisplayText,
  createMatchState,
  startRound,
  bidScore,
  playCards,
  passTurn,
  computeBotMove,
  sanitizeStateForBroadcast,
} from './engine.js';
import { RoomChannel, generateRoomCode, normalizeRoomCode, makeMsgId } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import {
  authManager,
  getProviderLabel,
  CUSTOM_BROKER_KEY,
} from '../../../js/auth.js';

const BOT_PROFILES = [
  { name: '电脑阿福', avatar: '🤖' },
  { name: '电脑小橘', avatar: '🐱' },
];

const BOT_PACE_ORDER = ['normal', 'slow', 'fast'];
const BOT_PACES = {
  normal: { label: '节奏:标准', name: '标准', bidMs: 1100, playMs: 1350, passMs: 900 },
  slow: { label: '节奏:舒缓', name: '舒缓', bidMs: 1550, playMs: 1850, passMs: 1250 },
  fast: { label: '节奏:偏快', name: '偏快', bidMs: 650, playMs: 800, passMs: 550 },
};

const $ = (id) => document.getElementById(id);

const dom = {
  toastLayer: $('toastLayer'),
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  tableScreen: $('tableScreen'),

  backToHubLink: $('backToHubLink'),
  ddzPassCard: $('ddzPassCard'),
  ddzPassAvatar: $('ddzPassAvatar'),
  ddzPassName: $('ddzPassName'),
  ddzPassBadge: $('ddzPassBadge'),
  ddzPassSub: $('ddzPassSub'),
  ddzPassActionLink: $('ddzPassActionLink'),
  ddzPassStats: $('ddzPassStats'),
  statRoundsText: $('statRoundsText'),
  statWinsText: $('statWinsText'),
  statPointsText: $('statPointsText'),

  homeModeToggle: $('homeModeToggle'),
  createRoomBtn: $('createRoomBtn'),
  roomCodeInput: $('roomCodeInput'),
  joinRoomBtn: $('joinRoomBtn'),
  soloPlayBtn: $('soloPlayBtn'),
  openRulesHomeBtn: $('openRulesHomeBtn'),
  openNetHomeBtn: $('openNetHomeBtn'),
  muteHomeBtn: $('muteHomeBtn'),

  leaveLobbyBtn: $('leaveLobbyBtn'),
  lobbyNetBadge: $('lobbyNetBadge'),
  lobbyNetText: $('lobbyNetText'),
  lobbyRulesBtn: $('lobbyRulesBtn'),
  lobbyRoomCode: $('lobbyRoomCode'),
  copyInviteBtn: $('copyInviteBtn'),
  copyCodeBtn: $('copyCodeBtn'),
  seatCountText: $('seatCountText'),
  lobbyModeSwitch: $('lobbyModeSwitch'),
  seatGrid: $('seatGrid'),
  hostLobbyControls: $('hostLobbyControls'),
  addBotBtn: $('addBotBtn'),
  startMatchBtn: $('startMatchBtn'),
  guestLobbyNotice: $('guestLobbyNotice'),

  exitTableBtn: $('exitTableBtn'),
  tableRoomBtn: $('tableRoomBtn'),
  tableNetDot: $('tableNetDot'),
  tableRoomLabel: $('tableRoomLabel'),
  bottomCardsTray: $('bottomCardsTray'),
  hudBaseBid: $('hudBaseBid'),
  hudMultiplier: $('hudMultiplier'),
  botSpeedBtn: $('botSpeedBtn'),
  tableSoundBtn: $('tableSoundBtn'),
  tableRulesBtn: $('tableRulesBtn'),
  tableArena: $('tableArena'),

  leftSeatPanel: $('leftSeatPanel'),
  leftAvatar: $('leftAvatar'),
  leftName: $('leftName'),
  leftRoleBadge: $('leftRoleBadge'),
  leftScore: $('leftScore'),
  leftCardCount: $('leftCardCount'),
  leftAlarmBadge: $('leftAlarmBadge'),
  leftEmojiBubble: $('leftEmojiBubble'),
  leftPlayZone: $('leftPlayZone'),

  rightSeatPanel: $('rightSeatPanel'),
  rightAvatar: $('rightAvatar'),
  rightName: $('rightName'),
  rightRoleBadge: $('rightRoleBadge'),
  rightScore: $('rightScore'),
  rightCardCount: $('rightCardCount'),
  rightAlarmBadge: $('rightAlarmBadge'),
  rightEmojiBubble: $('rightEmojiBubble'),
  rightPlayZone: $('rightPlayZone'),

  impactBanner: $('impactBanner'),
  impactBannerHead: $('impactBannerHead'),
  impactBannerSub: $('impactBannerSub'),
  selfPlayZone: $('selfPlayZone'),
  turnPrompt: $('turnPrompt'),

  biddingControls: $('biddingControls'),
  playingControls: $('playingControls'),
  passBtn: $('passBtn'),
  clearSelectBtn: $('clearSelectBtn'),
  hintBtn: $('hintBtn'),
  playSelectedBtn: $('playSelectedBtn'),
  tableEmojiToggleBtn: $('tableEmojiToggleBtn'),
  tableEmojiBar: $('tableEmojiBar'),

  playerDock: $('playerDock'),
  selfBar: $('selfBar'),
  selfRoleBadge: $('selfRoleBadge'),
  selfAvatar: $('selfAvatar'),
  selfName: $('selfName'),
  selfEmojiBubble: $('selfEmojiBubble'),
  selfScoreText: $('selfScoreText'),
  selectionPreview: $('selectionPreview'),
  selfCountText: $('selfCountText'),
  handContainer: $('handContainer'),

  resultModal: $('resultModal'),
  resultTitle: $('resultTitle'),
  resultSubtitle: $('resultSubtitle'),
  resultMetaRow: $('resultMetaRow'),
  resultList: $('resultList'),
  resultActions: $('resultActions'),
  nextRoundBtn: $('nextRoundBtn'),
  backLobbyResultBtn: $('backLobbyResultBtn'),
  guestResultWait: $('guestResultWait'),

  rulesModal: $('rulesModal'),
  closeRulesBtn: $('closeRulesBtn'),

  netModal: $('netModal'),
  closeNetBtn: $('closeNetBtn'),
  customBrokerInput: $('customBrokerInput'),
  clearBrokerBtn: $('clearBrokerBtn'),
  saveBrokerBtn: $('saveBrokerBtn'),
};

function loadSavedBroker() {
  try {
    return localStorage.getItem(CUSTOM_BROKER_KEY) || '';
  } catch {
    return '';
  }
}

function saveBroker(val) {
  try {
    if (!val) localStorage.removeItem(CUSTOM_BROKER_KEY);
    else localStorage.setItem(CUSTOM_BROKER_KEY, val);
  } catch {
    // ignore
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function prefersReducedMotion() {
  try {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const initialSnap = authManager.getSnapshot();
const app = {
  myId: initialSnap.player.id,
  myName: initialSnap.player.nickname,
  myAvatar: initialSnap.player.avatar,
  homeMode: 'classic',
  customBroker: loadSavedBroker(),
  botPace: BOT_PACES[initialSnap.player.botPace] ? initialSnap.player.botPace : 'normal',
  isSolo: false,
  isHost: false,
  roomCode: '',
  channel: null,
  hostState: null,
  viewState: null,
  selectedCardIds: new Set(),
  hintSeq: -1,
  hintCandidates: [],
  hintCursor: 0,
  lastEventSeqSeen: 0,
  lastRecordedRoundSeq: 0,
  lastMultiplierSeen: 1,
  impactBannerTimer: null,
  botTimer: null,
  heartbeatTimer: null,
  joinTimeout: null,
  pendingActions: new Map(),
  emojiBubbles: new Map(),
  dragActive: false,
  dragSelectMode: true,
  dragVisited: new Set(),
  shakeTrauma: 0,
  shakeRaf: null,
  shakeTime: 0,
  lastShakeTs: 0,
};

function showToast(text, variant = '') {
  const el = document.createElement('div');
  el.className = `toast${variant ? ` toast-${variant}` : ''}`;
  el.textContent = text;
  dom.toastLayer.appendChild(el);
  while (dom.toastLayer.children.length > 3) {
    dom.toastLayer.firstChild.remove();
  }
  setTimeout(() => el.remove(), 2500);
}

function getBotPace() {
  return BOT_PACES[app.botPace] || BOT_PACES.normal;
}

function syncBotSpeedButton() {
  dom.botSpeedBtn.textContent = getBotPace().label;
}

function cycleBotPace() {
  const idx = BOT_PACE_ORDER.indexOf(app.botPace);
  app.botPace = BOT_PACE_ORDER[(idx + 1) % BOT_PACE_ORDER.length];
  authManager.updateLocalProfile({ botPace: app.botPace });
  syncBotSpeedButton();
  sfx.play('tap');
  showToast(`人机出牌节奏已切为${getBotPace().name}`);
  if (app.isHost && app.hostState) {
    scheduleBotAutomation();
  }
}

function syncSoundButtons() {
  const muted = sfx.isMuted();
  dom.muteHomeBtn.textContent = muted ? '音效已关' : '音效已开';
  dom.tableSoundBtn.textContent = muted ? '🔇' : '🔊';
}

function switchScreen(name) {
  dom.homeScreen.classList.toggle('active', name === 'home');
  dom.lobbyScreen.classList.toggle('active', name === 'lobby');
  dom.tableScreen.classList.toggle('active', name === 'table');
}

function updateUrlRoom(code) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

function getInviteUrl(code) {
  try {
    const url = new URL(window.location.href);
    url.search = '';
    url.hash = '';
    url.searchParams.set('room', code);
    return url.toString();
  } catch {
    return `https://aleadhaidhai.github.io/games/doudizhu/?room=${code}`;
  }
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg, 'success');
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(okMsg, 'success');
    } catch {
      showToast(`请手动复制：${text}`);
    }
    ta.remove();
  }
}

/* Trauma-based decaying table shake (game-feel skill) */
function triggerTableShake(amount) {
  if (prefersReducedMotion()) return;
  app.shakeTrauma = Math.min(1, app.shakeTrauma + amount);
  if (app.shakeRaf) return;
  app.lastShakeTs = performance.now();
  const step = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - app.lastShakeTs) / 1000));
    app.lastShakeTs = now;
    app.shakeTrauma = Math.max(0, app.shakeTrauma - 2.1 * dt);
    if (app.shakeTrauma <= 0.001) {
      app.shakeTrauma = 0;
      dom.tableArena.style.setProperty('--shake-x', '0px');
      dom.tableArena.style.setProperty('--shake-y', '0px');
      app.shakeRaf = null;
      return;
    }
    app.shakeTime += dt * 36;
    const mag = app.shakeTrauma * app.shakeTrauma;
    const sx = (10 * mag * Math.sin(app.shakeTime * 1.7)).toFixed(2);
    const sy = (7 * mag * Math.sin(app.shakeTime * 2.3)).toFixed(2);
    dom.tableArena.style.setProperty('--shake-x', `${sx}px`);
    dom.tableArena.style.setProperty('--shake-y', `${sy}px`);
    app.shakeRaf = requestAnimationFrame(step);
  };
  app.shakeRaf = requestAnimationFrame(step);
}

function showImpactBanner(head, sub, tone = '') {
  dom.impactBannerHead.textContent = head;
  dom.impactBannerSub.textContent = sub;
  dom.impactBanner.className = `impact-banner${tone ? ` tone-${tone}` : ''}`;
  void dom.impactBanner.offsetWidth;
  if (app.impactBannerTimer) clearTimeout(app.impactBannerTimer);
  app.impactBannerTimer = setTimeout(() => {
    app.impactBannerTimer = null;
    dom.impactBanner.classList.add('hidden');
  }, 1900);
}

/* Shared Game Center Player Pass UI */
function updatePassActionHref(loggedIn = authManager.getSnapshot().loggedIn) {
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

function applyAuthState(snap) {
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

/* Timers & Cleanup */
function clearTimers() {
  if (app.joinTimeout) {
    clearTimeout(app.joinTimeout);
    app.joinTimeout = null;
  }
  if (app.heartbeatTimer) {
    clearInterval(app.heartbeatTimer);
    app.heartbeatTimer = null;
  }
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.impactBannerTimer) {
    clearTimeout(app.impactBannerTimer);
    app.impactBannerTimer = null;
  }
  for (const entry of app.pendingActions.values()) {
    clearTimeout(entry.timer);
  }
  app.pendingActions.clear();
  for (const entry of app.emojiBubbles.values()) {
    clearTimeout(entry.timer);
  }
  app.emojiBubbles.clear();
}

function leaveCurrentRoom(silent = false) {
  clearTimers();
  if (app.channel) {
    if (!app.isHost && !app.isSolo) {
      app.channel.send('LEAVE_ROOM', { playerId: app.myId });
    }
    app.channel.close();
    app.channel = null;
  }
  app.hostState = null;
  app.viewState = null;
  app.roomCode = '';
  app.isHost = false;
  app.isSolo = false;
  app.selectedCardIds.clear();
  app.hintSeq = -1;
  app.hintCandidates = [];
  app.hintCursor = 0;
  app.lastEventSeqSeen = 0;
  app.lastRecordedRoundSeq = 0;
  app.lastMultiplierSeen = 1;

  dom.impactBanner.classList.add('hidden');
  dom.resultModal.classList.add('hidden');
  dom.tableEmojiBar.classList.add('hidden');

  updateUrlRoom('');
  switchScreen('home');
  updatePassActionHref();
  if (!silent) showToast('已返回斗地主大厅');
}

function renderNetStatus(status) {
  if (app.isSolo) {
    dom.tableNetDot.className = 'net-dot offline';
    dom.tableRoomLabel.textContent = '单人练习';
    return;
  }
  const online = Boolean(status && (status.readyCount > 0 || status.hasBroadcast));
  dom.lobbyNetBadge.className = `net-pill ${online ? 'online' : 'connecting'}`;
  dom.lobbyNetText.textContent = online
    ? status.readyCount > 0
      ? `云端已连通 (${status.readyCount}路)`
      : '本地标签页直连'
    : '正在连接云端';
  dom.tableNetDot.className = `net-dot ${online ? 'online' : ''}`;
  dom.tableRoomLabel.textContent = app.roomCode ? `房号 ${app.roomCode}` : '联机局';
}

/* Emoji Bubbles */
function showEmojiBubble(playerId, emoji) {
  const prev = app.emojiBubbles.get(playerId);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    app.emojiBubbles.delete(playerId);
    renderEmojiBubbles();
  }, 2400);
  app.emojiBubbles.set(playerId, { emoji, timer });
  renderEmojiBubbles();
}

function renderEmojiBubbles() {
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

function sendEmoji(emoji) {
  if (!emoji) return;
  sfx.play('tap');
  showEmojiBubble(app.myId, emoji);
  dom.tableEmojiBar.classList.add('hidden');
  if (app.channel && !app.isSolo) {
    app.channel.send('EMOJI_PING', { playerId: app.myId, emoji });
  }
}

/* Host Authoritative Execution & Broadcast */
function broadcastHostState(meta = {}) {
  if (!app.isHost || !app.hostState) return;
  const sanitized = sanitizeStateForBroadcast(app.hostState);
  applyViewState(sanitized);
  if (app.channel && !app.isSolo) {
    app.channel.send('ROOM_STATE', { state: sanitized, ...meta });
  }
  scheduleBotAutomation();
}

function executeActionOnHost(playerId, kind, args = {}, ackActionId = null) {
  if (!app.isHost || !app.hostState) return;
  const st = app.hostState;
  let res = { ok: false, error: '未知操作' };

  if (kind === 'BID') {
    res = bidScore(st, playerId, args.score);
  } else if (kind === 'PLAY') {
    res = playCards(st, playerId, args.cardIds);
  } else if (kind === 'PASS') {
    res = passTurn(st, playerId);
  }

  if (!res.ok) {
    if (playerId === app.myId) {
      showToast(res.error || '操作无效', 'error');
    } else if (app.channel) {
      app.channel.send('ACTION_ERROR', {
        targetId: playerId,
        ackActionId,
        error: res.error || '操作无效',
      });
    }
    return;
  }

  broadcastHostState(ackActionId ? { ackActionId } : {});
}

function ackPendingAction(actionId) {
  const entry = app.pendingActions.get(actionId);
  if (entry) {
    clearTimeout(entry.timer);
    app.pendingActions.delete(actionId);
  }
}

function dispatchPlayerAction(kind, args = {}) {
  if (app.isHost) {
    executeActionOnHost(app.myId, kind, args);
    return;
  }
  if (!app.channel) return;
  const actionId = makeMsgId();
  const payload = { actionId, kind, args };
  const attemptSend = (retriesLeft) => {
    if (!app.channel) return;
    app.channel.send('PLAYER_ACTION', payload);
    if (retriesLeft <= 0) return;
    const timer = setTimeout(() => {
      if (app.pendingActions.has(actionId)) {
        attemptSend(retriesLeft - 1);
      }
    }, 1500);
    app.pendingActions.set(actionId, { timer, payload });
  };
  attemptSend(3);
}

function scheduleBotAutomation() {
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (!app.isHost || !app.hostState) return;
  const st = app.hostState;
  if (st.phase !== 'BIDDING' && st.phase !== 'PLAYING') return;

  const active = st.players[st.currentPlayerIndex];
  if (!active || !active.isBot) return;

  const pace = getBotPace();
  const move = computeBotMove(st, active.id);
  if (!move) return;

  let delay = pace.playMs;
  if (move.kind === 'BID') delay = pace.bidMs;
  else if (move.kind === 'PASS') delay = pace.passMs;

  const expectedSeq = st.seq;
  app.botTimer = setTimeout(() => {
    app.botTimer = null;
    if (!app.isHost || !app.hostState || app.hostState.seq !== expectedSeq) return;
    if (move.kind === 'BID') {
      executeActionOnHost(active.id, 'BID', { score: move.score });
    } else if (move.kind === 'PLAY') {
      executeActionOnHost(active.id, 'PLAY', { cardIds: move.cardIds });
    } else if (move.kind === 'PASS') {
      executeActionOnHost(active.id, 'PASS');
    }
  }, delay);
}

/* Room Lifecycle */
function createOnlineRoom() {
  leaveCurrentRoom(true);
  authManager.markGamePlayed('doudizhu');

  const code = generateRoomCode(4);
  app.roomCode = code;
  app.isHost = true;
  app.isSolo = false;

  app.hostState = createMatchState({
    roomCode: code,
    hostId: app.myId,
    mode: app.homeMode,
    players: [{ id: app.myId, name: app.myName, avatar: app.myAvatar, isBot: false }],
  });

  app.channel = new RoomChannel({
    gameId: 'doudizhu',
    roomCode: code,
    playerId: app.myId,
    customBrokerUrl: app.customBroker,
    enableCloud: true,
    enableBroadcast: true,
    onMessage: handleHostMessage,
    onStatusChange: renderNetStatus,
  });
  app.channel.connect();

  app.heartbeatTimer = setInterval(() => {
    if (app.isHost && app.hostState && app.channel) {
      app.channel.send('ROOM_STATE', {
        state: sanitizeStateForBroadcast(app.hostState),
        heartbeat: true,
      });
    }
  }, 4000);

  updateUrlRoom(code);
  broadcastHostState();
  sfx.play('tap');
  showToast(`斗地主房间 ${code} 已创建`, 'success');
}

function joinOnlineRoom(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) {
    showToast('请输入 4 位房间号', 'error');
    return;
  }

  leaveCurrentRoom(true);
  authManager.markGamePlayed('doudizhu');
  app.roomCode = code;
  app.isHost = false;
  app.isSolo = false;

  dom.lobbyRoomCode.textContent = code;
  dom.seatGrid.innerHTML = `<div class="lobby-seat-tile is-empty" style="grid-column:1/-1;">正在连接房间 ${escapeHtml(code)}...</div>`;
  dom.hostLobbyControls.classList.add('hidden');
  dom.guestLobbyNotice.classList.remove('hidden');
  dom.guestLobbyNotice.textContent = '正在寻找房主，请稍候...';
  switchScreen('lobby');
  updateUrlRoom(code);

  let sentInitial = false;
  const sendJoin = () => {
    if (!app.channel || app.viewState) return;
    app.channel.send('JOIN_REQ', {
      player: { id: app.myId, name: app.myName, avatar: app.myAvatar },
    });
  };

  app.channel = new RoomChannel({
    gameId: 'doudizhu',
    roomCode: code,
    playerId: app.myId,
    customBrokerUrl: app.customBroker,
    enableCloud: true,
    enableBroadcast: true,
    onMessage: handleGuestMessage,
    onStatusChange: (status) => {
      renderNetStatus(status);
      if ((status.readyCount > 0 || status.hasBroadcast) && !app.viewState) {
        sendJoin();
        sentInitial = true;
      }
    },
  });
  app.channel.connect();

  setTimeout(() => {
    if (!app.viewState && !sentInitial) sendJoin();
  }, 600);
  setTimeout(() => {
    if (!app.viewState) sendJoin();
  }, 1800);
  setTimeout(() => {
    if (!app.viewState) sendJoin();
  }, 3400);

  app.joinTimeout = setTimeout(() => {
    if (!app.viewState && app.roomCode === code && !app.isHost) {
      dom.guestLobbyNotice.textContent = `暂未收到房间 ${code} 的回应，请确认房号正确且房主在线`;
      showToast(`未找到房间 ${code}`, 'error');
    }
  }, 6500);
}

function startSoloGame() {
  leaveCurrentRoom(true);
  authManager.markGamePlayed('doudizhu');

  app.roomCode = 'SOLO';
  app.isHost = true;
  app.isSolo = true;

  const bots = BOT_PROFILES.map((b, i) => ({
    id: `bot_${i + 1}`,
    name: b.name,
    avatar: b.avatar,
    isBot: true,
  }));

  app.hostState = createMatchState({
    roomCode: 'SOLO',
    hostId: app.myId,
    mode: app.homeMode,
    players: [{ id: app.myId, name: app.myName, avatar: app.myAvatar, isBot: false }, ...bots],
  });

  startRound(app.hostState, Math.random, { resetScores: true });
  renderNetStatus(null);
  broadcastHostState();
}

function handleHostMessage(msg) {
  if (!app.isHost || !app.hostState) return;
  const st = app.hostState;

  if (msg.type === 'JOIN_REQ') {
    const incoming = msg.payload?.player;
    if (!incoming || !incoming.id) return;

    const existing = st.players.find((p) => p.id === incoming.id);
    if (existing) {
      existing.name = String(incoming.name || existing.name).slice(0, 12);
      existing.avatar = incoming.avatar || existing.avatar;
      existing.connected = true;
      broadcastHostState({ ackMsgId: msg.msgId });
      return;
    }

    if (st.phase !== 'LOBBY') {
      app.channel?.send('JOIN_REJECT', {
        targetId: incoming.id,
        reason: '该房间对局已开始，请等待本局结束',
      });
      return;
    }

    if (st.players.length >= SEAT_COUNT) {
      app.channel?.send('JOIN_REJECT', {
        targetId: incoming.id,
        reason: '房间已满，斗地主最多 3 名玩家',
      });
      return;
    }

    st.players.push({
      id: incoming.id,
      name: String(incoming.name || '新玩家').slice(0, 12),
      avatar: incoming.avatar || '🃏',
      isBot: false,
      isHost: false,
      connected: true,
      score: 0,
      roundsWon: 0,
      role: 'none',
      bid: null,
      hand: [],
      playCount: 0,
    });
    st.seq += 1;
    sfx.play('tap');
    showToast(`${incoming.name || '新玩家'} 加入了房间`, 'success');
    broadcastHostState({ ackMsgId: msg.msgId });
  } else if (msg.type === 'LEAVE_ROOM') {
    const pid = msg.payload?.playerId;
    const idx = st.players.findIndex((p) => p.id === pid);
    if (idx === -1 || pid === app.myId) return;
    const leaving = st.players[idx];
    if (st.phase === 'LOBBY') {
      st.players.splice(idx, 1);
      st.seq += 1;
      showToast(`${leaving.name} 离开了房间`);
    } else {
      leaving.isBot = true;
      leaving.connected = false;
      leaving.name = `${leaving.name}托管`;
      st.seq += 1;
      showToast(`${leaving.name} 已转为电脑托管`);
    }
    broadcastHostState();
  } else if (msg.type === 'SYNC_REQ') {
    broadcastHostState();
  } else if (msg.type === 'PLAYER_ACTION') {
    const { actionId, kind, args } = msg.payload || {};
    executeActionOnHost(msg.senderId, kind, args, actionId);
  } else if (msg.type === 'EMOJI_PING') {
    if (msg.payload?.playerId && msg.payload?.emoji) {
      showEmojiBubble(msg.payload.playerId, msg.payload.emoji);
    }
  }
}

function handleGuestMessage(msg) {
  if (app.isHost) return;

  if (msg.type === 'JOIN_REJECT' && msg.payload?.targetId === app.myId) {
    showToast(msg.payload.reason || '无法加入房间', 'error');
    leaveCurrentRoom(true);
    return;
  }

  if (msg.type === 'ACTION_ERROR' && msg.payload?.targetId === app.myId) {
    ackPendingAction(msg.payload.ackActionId);
    showToast(msg.payload.error || '操作无效', 'error');
    return;
  }

  if (msg.type === 'EMOJI_PING') {
    if (msg.payload?.playerId && msg.payload?.emoji) {
      showEmojiBubble(msg.payload.playerId, msg.payload.emoji);
    }
    return;
  }

  if (msg.type === 'ROOM_STATE' && msg.payload?.state) {
    const next = msg.payload.state;
    if (msg.payload.ackActionId) ackPendingAction(msg.payload.ackActionId);
    if (!next.players.some((p) => p.id === app.myId)) return;

    if (app.joinTimeout) {
      clearTimeout(app.joinTimeout);
      app.joinTimeout = null;
    }

    if (app.viewState && next.seq < app.viewState.seq) return;

    const wasEmpty = !app.viewState;
    applyViewState(next);
    if (wasEmpty) {
      sfx.play('tap');
      showToast(`已进入房间 ${next.roomCode}`, 'success');
    }
  }
}

/* Host Lobby Controls */
function hostAddBot() {
  if (!app.isHost || !app.hostState || app.hostState.phase !== 'LOBBY') return;
  if (app.hostState.players.length >= SEAT_COUNT) {
    showToast('3 人座位已满');
    return;
  }
  const usedNames = new Set(app.hostState.players.map((p) => p.name));
  const profile = BOT_PROFILES.find((b) => !usedNames.has(b.name)) || BOT_PROFILES[0];
  app.hostState.players.push({
    id: `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: profile.name,
    avatar: profile.avatar,
    isBot: true,
    isHost: false,
    connected: true,
    score: 0,
    roundsWon: 0,
    role: 'none',
    bid: null,
    hand: [],
    playCount: 0,
  });
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

function hostRemoveSeat(playerId) {
  if (!app.isHost || !app.hostState || app.hostState.phase !== 'LOBBY') return;
  if (playerId === app.myId) return;
  const idx = app.hostState.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return;
  app.hostState.players.splice(idx, 1);
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

function hostSetMode(mode) {
  if (!app.isHost || !app.hostState || app.hostState.phase !== 'LOBBY') return;
  app.hostState.mode = mode === 'single' ? 'single' : 'classic';
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

function hostStartRound(resetScores = false) {
  if (!app.isHost || !app.hostState) return;
  let autoAdded = 0;
  while (app.hostState.players.length < SEAT_COUNT) {
    hostAddBotSilent();
    autoAdded += 1;
  }
  if (autoAdded > 0) {
    showToast(`已自动补齐 ${autoAdded} 位电脑玩家，开始发牌`);
  }
  const res = startRound(app.hostState, Math.random, { resetScores });
  if (!res.ok) {
    showToast(res.error || '无法开始发牌', 'error');
    return;
  }
  broadcastHostState();
}

function hostAddBotSilent() {
  const usedNames = new Set(app.hostState.players.map((p) => p.name));
  const profile = BOT_PROFILES.find((b) => !usedNames.has(b.name)) || BOT_PROFILES[0];
  app.hostState.players.push({
    id: `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: profile.name,
    avatar: profile.avatar,
    isBot: true,
    isHost: false,
    connected: true,
    score: 0,
    roundsWon: 0,
    role: 'none',
    bid: null,
    hand: [],
    playCount: 0,
  });
}

function hostReturnToLobby() {
  if (!app.isHost || !app.hostState) return;
  if (app.isSolo) {
    leaveCurrentRoom();
    return;
  }
  app.hostState.phase = 'LOBBY';
  app.hostState.roundSummary = null;
  app.hostState.lastPlay = null;
  app.hostState.bottomCards = [];
  app.hostState.bottomCardsView = [null, null, null];
  app.hostState.bottomRevealed = false;
  app.hostState.seq += 1;
  dom.resultModal.classList.add('hidden');
  broadcastHostState();
}

/* Rendering Helpers */
function cardColorClass(card) {
  if (card.suit === 'joker') {
    return card.value === 17 ? 'is-joker-red' : 'is-joker-black';
  }
  return card.color === 'red' ? 'suit-red' : 'suit-black';
}

function createPlayedCardEl(card) {
  const el = document.createElement('div');
  el.className = `played-card ${cardColorClass(card)}`;
  if (card.suit === 'joker') {
    const ch = card.value === 17 ? '大' : '小';
    el.innerHTML = `<span class="pc-joker"><span>${ch}</span><span>王</span></span><span class="pc-big-suit">${card.value === 17 ? '👑' : '🃏'}</span>`;
  } else {
    el.innerHTML = `<span class="pc-rank">${escapeHtml(card.rankLabel)}</span><span class="pc-suit">${escapeHtml(card.suitSymbol)}</span><span class="pc-big-suit">${escapeHtml(card.suitSymbol)}</span>`;
  }
  return el;
}

function renderPlayZone(container, display) {
  container.innerHTML = '';
  if (!display || display.kind === 'none') return;

  if (display.kind === 'pass') {
    const pill = document.createElement('span');
    pill.className = 'zone-speech-pill';
    pill.textContent = '不出';
    container.appendChild(pill);
    return;
  }

  if (display.kind === 'bid') {
    const pill = document.createElement('span');
    pill.className = `zone-speech-pill${display.bidScore > 0 ? ' is-bid' : ''}`;
    pill.textContent = display.bidScore > 0 ? `叫 ${display.bidScore} 分` : '不叫';
    container.appendChild(pill);
    return;
  }

  if (display.kind === 'play' && Array.isArray(display.cards)) {
    const fan = document.createElement('div');
    fan.className = 'played-fan';
    display.cards.forEach((card) => fan.appendChild(createPlayedCardEl(card)));
    container.appendChild(fan);
  }
}

function renderBottomCards(state) {
  dom.bottomCardsTray.innerHTML = '';
  const list = Array.isArray(state.bottomCardsView) && state.bottomCardsView.length === 3
    ? state.bottomCardsView
    : [null, null, null];

  list.forEach((card) => {
    const el = document.createElement('div');
    if (!card || !state.bottomRevealed) {
      el.className = 'bottom-mini-card is-back';
      el.textContent = '?';
    } else {
      el.className = `bottom-mini-card ${card.color === 'red' ? 'suit-red' : 'suit-black'}`;
      if (card.suit === 'joker') {
        el.innerHTML = `<span>${card.value === 17 ? '大' : '小'}</span><span>王</span>`;
      } else {
        el.innerHTML = `<span>${escapeHtml(card.rankLabel)}</span><span>${escapeHtml(card.suitSymbol)}</span>`;
      }
    }
    dom.bottomCardsTray.appendChild(el);
  });
}

function renderRoleBadge(el, role) {
  if (role === 'landlord') {
    el.className = 'role-badge role-landlord';
    el.textContent = '👑 地主';
  } else if (role === 'peasant') {
    el.className = 'role-badge role-peasant';
    el.textContent = '🌾 农民';
  } else {
    el.className = 'role-badge hidden';
    el.textContent = '';
  }
}

function renderOpponentPanel(prefix, player, isActive, display) {
  if (!player) return;
  const panel = dom[`${prefix}SeatPanel`];
  const avatarEl = dom[`${prefix}Avatar`];
  const nameEl = dom[`${prefix}Name`];
  const roleEl = dom[`${prefix}RoleBadge`];
  const scoreEl = dom[`${prefix}Score`];
  const countEl = dom[`${prefix}CardCount`];
  const alarmEl = dom[`${prefix}AlarmBadge`];
  const zoneEl = dom[`${prefix}PlayZone`];

  const count = Number(player.handCount ?? player.hand?.length ?? 0);
  const isAlarm = count > 0 && count <= 2;

  panel.classList.toggle('is-active', isActive);
  panel.classList.toggle('is-landlord', player.role === 'landlord');
  panel.classList.toggle('is-alarm', isAlarm);

  avatarEl.textContent = player.avatar || '🃏';
  nameEl.textContent = player.name;
  renderRoleBadge(roleEl, player.role);
  scoreEl.textContent = `${player.score >= 0 ? '+' : ''}${player.score} 分`.replace('+0 分', '0 分');
  countEl.textContent = String(count);

  alarmEl.classList.toggle('hidden', !isAlarm);
  if (isAlarm) {
    alarmEl.textContent = `剩 ${count} 张!`;
  }

  renderPlayZone(zoneEl, display);
}

function getSelectedCardsFromHand(hand) {
  return (hand || []).filter((c) => app.selectedCardIds.has(c.id));
}

function updateSelectionControls(state, me) {
  const isMyTurn =
    state.phase === 'PLAYING' && state.players[state.currentPlayerIndex]?.id === app.myId;
  const isFreeLead = !state.lastPlay || state.lastPlay.playerId === app.myId;
  const targetCombo = isFreeLead ? null : state.lastPlay.combo;
  const selected = getSelectedCardsFromHand(me.hand);

  dom.clearSelectBtn.disabled = selected.length === 0;
  dom.passBtn.disabled = !isMyTurn || isFreeLead;

  const hints = isMyTurn ? getPlayableHints(me.hand, targetCombo) : [];
  dom.hintBtn.disabled = !isMyTurn || hints.length === 0;

  if (selected.length === 0) {
    dom.selectionPreview.classList.add('hidden');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  const combo = classifyCombo(selected, targetCombo?.type || null);
  dom.selectionPreview.classList.remove('hidden');

  if (!combo) {
    dom.selectionPreview.textContent = '牌型不合法';
    dom.selectionPreview.classList.add('is-invalid');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  if (targetCombo && !canBeat(combo, targetCombo)) {
    dom.selectionPreview.textContent = `${formatComboSummary(combo)} · 管不住`;
    dom.selectionPreview.classList.add('is-invalid');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  dom.selectionPreview.textContent = combo.isBomb
    ? `${formatComboSummary(combo)} (翻倍)`
    : formatComboSummary(combo);
  dom.selectionPreview.classList.remove('is-invalid');
  dom.playSelectedBtn.disabled = !isMyTurn;
}

function renderHand(state, me) {
  const hand = me?.hand || [];
  // Prune any selected IDs no longer in hand
  const handIdSet = new Set(hand.map((c) => c.id));
  for (const id of Array.from(app.selectedCardIds)) {
    if (!handIdSet.has(id)) app.selectedCardIds.delete(id);
  }

  dom.handContainer.innerHTML = '';
  const containerWidth = dom.handContainer.clientWidth || window.innerWidth;
  const isNarrow = window.innerWidth < 640 || containerWidth < 600;
  const rows = [];
  if (isNarrow && hand.length > 10) {
    const splitAt = Math.ceil(hand.length / 2);
    rows.push(hand.slice(0, splitAt), hand.slice(splitAt));
  } else {
    rows.push(hand);
  }

  rows.forEach((rowCards) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'hand-row';
    const len = rowCards.length;
    let overlapPx = -24;
    if (isNarrow) {
      overlapPx = len >= 10 ? -21 : len >= 8 ? -18 : -14;
    } else {
      overlapPx = len >= 18 ? -34 : len >= 14 ? -30 : len >= 10 ? -26 : -20;
    }
    rowEl.style.setProperty('--card-overlap', `${overlapPx}px`);

    rowCards.forEach((card) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hand-card ${cardColorClass(card)}${app.selectedCardIds.has(card.id) ? ' is-selected' : ''}`;
      btn.dataset.cardId = card.id;
      btn.setAttribute('aria-label', cardDisplayText(card));
      btn.setAttribute('aria-pressed', app.selectedCardIds.has(card.id) ? 'true' : 'false');

      if (card.suit === 'joker') {
        const ch = card.value === 17 ? '大' : '小';
        btn.innerHTML = `
          <span class="hc-joker-col"><span>${ch}</span><span>王</span></span>
          <span class="hc-center" aria-hidden="true">${card.value === 17 ? '👑' : '🃏'}</span>
        `;
      } else {
        btn.innerHTML = `
          <span class="hc-top">
            <span class="hc-rank">${escapeHtml(card.rankLabel)}</span>
            <span class="hc-suit">${escapeHtml(card.suitSymbol)}</span>
          </span>
          <span class="hc-center" aria-hidden="true">${escapeHtml(card.suitSymbol)}</span>
        `;
      }
      rowEl.appendChild(btn);
    });
    dom.handContainer.appendChild(rowEl);
  });

  updateSelectionControls(state, me);
}

function toggleCardSelection(cardId, forceState = null) {
  if (!cardId || !app.viewState) return;
  const shouldSelect = forceState !== null ? forceState : !app.selectedCardIds.has(cardId);
  const changed = shouldSelect !== app.selectedCardIds.has(cardId);
  if (!changed) return;

  if (shouldSelect) app.selectedCardIds.add(cardId);
  else app.selectedCardIds.delete(cardId);

  const el = dom.handContainer.querySelector(`[data-card-id="${CSS.escape(cardId)}"]`);
  if (el) {
    el.classList.toggle('is-selected', shouldSelect);
    el.setAttribute('aria-pressed', shouldSelect ? 'true' : 'false');
  }
  sfx.play('select');
  const me = app.viewState.players.find((p) => p.id === app.myId);
  if (me) updateSelectionControls(app.viewState, me);
}

function renderLobby(state) {
  switchScreen('lobby');
  dom.lobbyRoomCode.textContent = state.roomCode || '----';
  dom.seatCountText.textContent = `${state.players.length} / ${SEAT_COUNT}`;

  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.disabled = !app.isHost;
  });

  dom.seatGrid.innerHTML = '';
  for (let i = 0; i < SEAT_COUNT; i += 1) {
    const p = state.players[i];
    const tile = document.createElement('div');
    if (!p) {
      tile.className = 'lobby-seat-tile is-empty';
      tile.innerHTML = `
        <span class="lobby-seat-avatar">🪑</span>
        <span class="lobby-seat-name">空位 ${i + 1}</span>
        <span class="lobby-seat-tag">等待加入</span>
      `;
    } else {
      tile.className = `lobby-seat-tile${p.id === app.myId ? ' is-me' : ''}`;
      const tagText = p.isHost ? '房主' : p.isBot ? '电脑' : '玩家';
      tile.innerHTML = `
        <span class="lobby-seat-avatar">${escapeHtml(p.avatar)}</span>
        <span class="lobby-seat-name">${escapeHtml(p.name)}</span>
        <span class="lobby-seat-tag">${tagText}</span>
      `;
      if (app.isHost && p.id !== app.myId) {
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.className = 'lobby-remove-btn';
        rm.textContent = '✕';
        rm.setAttribute('aria-label', `移除 ${p.name}`);
        rm.addEventListener('click', () => hostRemoveSeat(p.id));
        tile.appendChild(rm);
      }
    }
    dom.seatGrid.appendChild(tile);
  }

  dom.hostLobbyControls.classList.toggle('hidden', !app.isHost);
  dom.guestLobbyNotice.classList.toggle('hidden', app.isHost);
  dom.addBotBtn.disabled = state.players.length >= SEAT_COUNT;
}

function renderResultModal(state) {
  const s = state.roundSummary;
  if (!s) return;

  const me = state.players.find((p) => p.id === app.myId);
  const myDelta = me ? s.deltas[me.id] || 0 : 0;
  const iWon = me && ((s.winnerSide === 'landlord' && me.role === 'landlord') || (s.winnerSide === 'peasant' && me.role === 'peasant'));

  // Record to shared Game Center cloud + local stats (deduped)
  if (app.lastRecordedRoundSeq !== state.seq) {
    app.lastRecordedRoundSeq = state.seq;
    authManager.recordGameResult({
      gameId: 'doudizhu',
      matchKey: app.isSolo ? 'solo' : state.roomCode || 'online',
      roundNumber: s.roundNumber,
      seq: state.seq,
      wonRound: Boolean(iWon),
      wonMatch: false,
      pointsEarned: Math.max(0, myDelta),
    });
  }

  dom.resultTitle.textContent = s.winnerSide === 'landlord' ? '👑 地主获胜' : '🌾 农民获胜';
  dom.resultSubtitle.textContent = iWon
    ? `恭喜你赢得第 ${s.roundNumber} 局！本局得分 +${myDelta}`
    : `第 ${s.roundNumber} 局结束，本局得分 ${myDelta}`;

  const chips = [
    `<span class="result-chip">底分 ${s.baseBid}</span>`,
    `<span class="result-chip is-gold">总倍数 x${s.multiplier}</span>`,
  ];
  if (s.springType === 'spring') {
    chips.push('<span class="result-chip is-gold">🌸 春天翻倍</span>');
  } else if (s.springType === 'anti_spring') {
    chips.push('<span class="result-chip is-gold">⚡ 反春翻倍</span>');
  }
  dom.resultMetaRow.innerHTML = chips.join('');

  dom.resultList.innerHTML = '';
  s.revealedHands.forEach((row) => {
    const isWinRow =
      (s.winnerSide === 'landlord' && row.role === 'landlord') ||
      (s.winnerSide === 'peasant' && row.role === 'peasant');
    const div = document.createElement('div');
    div.className = `result-row${isWinRow ? ' is-winner' : ''}`;
    const roleText = row.role === 'landlord' ? '👑 地主' : '🌾 农民';
    const deltaSign = row.delta >= 0 ? `+${row.delta}` : String(row.delta);
    const remHtml =
      row.remainingCards.length === 0
        ? '<span>已出完</span>'
        : row.remainingCards
            .map((c) => `<span class="rem-card-tag ${c.color === 'red' ? 'suit-red' : ''}">${escapeHtml(cardDisplayText(c))}</span>`)
            .join('');

    div.innerHTML = `
      <div class="result-row-top">
        <span class="result-player-id">${escapeHtml(row.avatar)} ${escapeHtml(row.name)} <span class="role-badge ${row.role === 'landlord' ? 'role-landlord' : 'role-peasant'}">${roleText}</span></span>
        <span class="result-delta ${row.delta >= 0 ? 'is-pos' : 'is-neg'}">${deltaSign} 分 (总 ${row.score})</span>
      </div>
      <div class="result-rem-cards">${remHtml}</div>
    `;
    dom.resultList.appendChild(div);
  });

  const canNext = app.isHost;
  dom.resultActions.classList.toggle('hidden', !canNext);
  dom.guestResultWait.classList.toggle('hidden', canNext);
  dom.nextRoundBtn.textContent = state.mode === 'single' ? '重新开局' : '再来一局';
  dom.backLobbyResultBtn.textContent = app.isSolo ? '返回斗地主大厅' : '返回房间大厅';
  dom.resultModal.classList.remove('hidden');
}

function renderTable(state) {
  switchScreen('table');
  const myIdx = Math.max(0, state.players.findIndex((p) => p.id === app.myId));
  const me = state.players[myIdx];
  const rightIdx = (myIdx + 1) % SEAT_COUNT;
  const leftIdx = (myIdx + 2) % SEAT_COUNT;

  const hasBots = state.players.some((p) => p.isBot);
  dom.botSpeedBtn.classList.toggle('hidden', !(app.isHost && hasBots));
  syncBotSpeedButton();

  renderBottomCards(state);
  dom.hudBaseBid.textContent = state.baseBid > 0 ? String(state.baseBid) : state.highestBid > 0 ? `${state.highestBid}?` : '-';
  dom.hudMultiplier.textContent = `x${state.multiplier}`;

  if (state.multiplier > app.lastMultiplierSeen) {
    dom.hudMultiplier.parentElement.classList.remove('is-pop');
    void dom.hudMultiplier.parentElement.offsetWidth;
    dom.hudMultiplier.parentElement.classList.add('is-pop');
  }
  app.lastMultiplierSeen = state.multiplier;

  const activeIdx = state.phase === 'BIDDING' || state.phase === 'PLAYING' ? state.currentPlayerIndex : -1;
  renderOpponentPanel('left', state.players[leftIdx], activeIdx === leftIdx, state.tableDisplays?.[leftIdx]);
  renderOpponentPanel('right', state.players[rightIdx], activeIdx === rightIdx, state.tableDisplays?.[rightIdx]);

  // Self identity & play zone
  const isMyTurn = activeIdx === myIdx;
  dom.selfBar.classList.toggle('is-active', isMyTurn);
  renderRoleBadge(dom.selfRoleBadge, me.role);
  dom.selfAvatar.textContent = me.avatar || app.myAvatar;
  dom.selfName.textContent = me.name || app.myName;
  dom.selfScoreText.textContent = `${me.score >= 0 ? '+' : ''}${me.score} 分`.replace('+0 分', '0 分');
  dom.selfCountText.textContent = `余 ${me.hand.length} 张`;
  renderPlayZone(dom.selfPlayZone, state.tableDisplays?.[myIdx]);

  // Action controls
  const showBid = state.phase === 'BIDDING' && isMyTurn;
  const showPlay = state.phase === 'PLAYING' && isMyTurn;
  dom.biddingControls.classList.toggle('hidden', !showBid);
  dom.playingControls.classList.toggle('hidden', !showPlay);

  if (showBid) {
    dom.biddingControls.querySelectorAll('.bid-btn').forEach((btn) => {
      const val = Number(btn.dataset.bid);
      btn.disabled = val > 0 && val <= state.highestBid;
    });
  }

  // Turn prompt clarity
  dom.turnPrompt.classList.remove('is-my-turn', 'is-cant-beat');
  if (showBid) {
    dom.turnPrompt.textContent = state.highestBid > 0
      ? `轮到你叫分（当前最高 ${state.highestBid} 分）`
      : '轮到你叫分抢地主';
    dom.turnPrompt.classList.add('is-my-turn');
  } else if (showPlay) {
    const isFreeLead = !state.lastPlay || state.lastPlay.playerId === app.myId;
    if (isFreeLead) {
      dom.turnPrompt.textContent = '轮到你自由出牌，可单选或滑动连选';
      dom.turnPrompt.classList.add('is-my-turn');
    } else {
      const hints = getPlayableHints(me.hand, state.lastPlay.combo);
      if (hints.length === 0) {
        dom.turnPrompt.textContent = '没有能管住上家的牌，请点不出';
        dom.turnPrompt.classList.add('is-cant-beat');
      } else {
        dom.turnPrompt.textContent = `轮到你压制 ${state.lastPlay.playerName} 的 ${formatComboSummary(state.lastPlay.combo)}`;
        dom.turnPrompt.classList.add('is-my-turn');
      }
    }
  } else {
    dom.turnPrompt.textContent = state.statusText || '对局进行中';
  }

  renderHand(state, me);
  renderEmojiBubbles();

  if (state.phase === 'ROUND_OVER') {
    renderResultModal(state);
  } else {
    dom.resultModal.classList.add('hidden');
  }
}

function applyViewState(state) {
  app.viewState = state;
  const ev = state.lastEvent;
  const isNewEvent = Boolean(ev && ev.seq > app.lastEventSeqSeen);

  if (isNewEvent) {
    app.lastEventSeqSeen = ev.seq;
    // Reset hint cycle on every new state change
    app.hintSeq = -1;
    app.hintCandidates = [];
    app.hintCursor = 0;

    if (ev.kind === 'round_start') {
      app.selectedCardIds.clear();
      app.lastMultiplierSeen = 1;
      sfx.play('round_start');
    } else if (ev.kind === 'redeal') {
      app.selectedCardIds.clear();
      sfx.play('round_start');
      showToast('三家不叫，已重新发牌');
    } else if (ev.kind === 'landlord') {
      sfx.play('bid');
      showImpactBanner('👑 地主驾到', ev.text, '');
    } else if (ev.kind === 'bid') {
      sfx.play('bid');
    } else if (ev.kind === 'pass') {
      sfx.play('pass');
    } else if (ev.kind === 'rocket') {
      sfx.play('rocket');
      triggerTableShake(0.95);
      showImpactBanner('🚀 王炸！', `倍数翻倍至 x${state.multiplier}`, 'rocket');
    } else if (ev.kind === 'bomb') {
      sfx.play('bomb');
      triggerTableShake(0.72);
      showImpactBanner(`💥 炸弹！`, `倍数翻倍至 x${state.multiplier}`, 'bomb');
    } else if (ev.kind === 'combo') {
      sfx.play('combo');
      if (ev.combo) {
        showImpactBanner(formatComboSummary(ev.combo), ev.text, '');
      }
    } else if (ev.kind === 'play') {
      sfx.play('play');
    } else if (ev.kind === 'win') {
      if (ev.playKind === 'rocket') triggerTableShake(0.95);
      else if (ev.playKind === 'bomb') triggerTableShake(0.72);
      sfx.play('win');
      if (ev.springType === 'spring') {
        showImpactBanner('🌸 春天！', `地主完胜，倍数翻倍至 x${state.multiplier}`, 'rocket');
      } else if (ev.springType === 'anti_spring') {
        showImpactBanner('⚡ 反春！', `农民反杀，倍数翻倍至 x${state.multiplier}`, 'bomb');
      }
    }

    if (ev.alarmCount === 1 || ev.alarmCount === 2) {
      setTimeout(() => sfx.play('alarm'), 180);
    }
  }

  if (state.phase === 'LOBBY') {
    renderLobby(state);
  } else {
    renderTable(state);
  }
}

/* Player Actions */
function handleHintClick() {
  const st = app.viewState;
  if (!st || st.phase !== 'PLAYING') return;
  const me = st.players.find((p) => p.id === app.myId);
  if (!me || st.players[st.currentPlayerIndex]?.id !== app.myId) return;

  const isFreeLead = !st.lastPlay || st.lastPlay.playerId === app.myId;
  const targetCombo = isFreeLead ? null : st.lastPlay.combo;

  if (app.hintSeq !== st.seq) {
    app.hintCandidates = getPlayableHints(me.hand, targetCombo);
    app.hintSeq = st.seq;
    app.hintCursor = 0;
  }

  if (app.hintCandidates.length === 0) {
    showToast('没有能管住上家的牌', 'error');
    return;
  }

  const pick = app.hintCandidates[app.hintCursor % app.hintCandidates.length];
  app.hintCursor = (app.hintCursor + 1) % app.hintCandidates.length;
  app.selectedCardIds = new Set(pick.map((c) => c.id));
  sfx.play('select');
  renderHand(st, me);
}

function handlePlaySelectedClick() {
  const st = app.viewState;
  if (!st || st.phase !== 'PLAYING') return;
  const me = st.players.find((p) => p.id === app.myId);
  if (!me || st.players[st.currentPlayerIndex]?.id !== app.myId) return;
  const selectedIds = Array.from(app.selectedCardIds);
  if (selectedIds.length === 0) return;
  app.selectedCardIds.clear();
  dispatchPlayerAction('PLAY', { cardIds: selectedIds });
}

/* Pointer Drag-Selection on Hand */
function bindHandPointerEvents() {
  const getCardBtnAt = (clientX, clientY) => {
    const target = document.elementFromPoint(clientX, clientY);
    return target ? target.closest('.hand-card') : null;
  };

  dom.handContainer.addEventListener('pointerdown', (e) => {
    const cardBtn = e.target.closest('.hand-card');
    if (!cardBtn) return;
    const cardId = cardBtn.dataset.cardId;
    if (!cardId) return;
    app.dragActive = true;
    app.dragSelectMode = !app.selectedCardIds.has(cardId);
    app.dragVisited = new Set([cardId]);
    toggleCardSelection(cardId, app.dragSelectMode);
  });

  window.addEventListener('pointermove', (e) => {
    if (!app.dragActive) return;
    const cardBtn = getCardBtnAt(e.clientX, e.clientY);
    if (!cardBtn) return;
    const cardId = cardBtn.dataset.cardId;
    if (!cardId || app.dragVisited.has(cardId)) return;
    app.dragVisited.add(cardId);
    toggleCardSelection(cardId, app.dragSelectMode);
  });

  const endDrag = () => {
    app.dragActive = false;
    app.dragVisited.clear();
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
}

/* Init */
function init() {
  dom.customBrokerInput.value = app.customBroker;
  syncSoundButtons();
  syncBotSpeedButton();
  bindHandPointerEvents();

  // Recompute hand row split immediately on viewport or container resize
  let lastNarrowMode = window.innerWidth < 640;
  const refreshHandLayout = () => {
    const cw = dom.handContainer.clientWidth || window.innerWidth;
    const nowNarrow = window.innerWidth < 640 || cw < 600;
    if (nowNarrow !== lastNarrowMode && app.viewState && app.viewState.phase !== 'LOBBY') {
      lastNarrowMode = nowNarrow;
      const me = app.viewState.players.find((p) => p.id === app.myId);
      if (me) renderHand(app.viewState, me);
    } else {
      lastNarrowMode = nowNarrow;
    }
  };
  window.addEventListener('resize', () => requestAnimationFrame(refreshHandLayout));
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => requestAnimationFrame(refreshHandLayout));
    ro.observe(dom.handContainer);
  }

  // Home controls
  dom.homeModeToggle.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.homeMode = btn.dataset.mode;
      dom.homeModeToggle.querySelectorAll('.mode-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      sfx.play('tap');
    });
  });

  dom.createRoomBtn.addEventListener('click', createOnlineRoom);
  dom.joinRoomBtn.addEventListener('click', () => joinOnlineRoom(dom.roomCodeInput.value));
  dom.roomCodeInput.addEventListener('input', () => {
    dom.roomCodeInput.value = normalizeRoomCode(dom.roomCodeInput.value);
    updatePassActionHref();
  });
  dom.roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinOnlineRoom(dom.roomCodeInput.value);
  });
  dom.ddzPassActionLink.addEventListener('click', () => updatePassActionHref());
  dom.soloPlayBtn.addEventListener('click', startSoloGame);

  // Lobby controls
  dom.leaveLobbyBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.copyInviteBtn.addEventListener('click', () =>
    copyText(getInviteUrl(app.roomCode), '斗地主邀请链接已复制')
  );
  dom.copyCodeBtn.addEventListener('click', () =>
    copyText(app.roomCode, `房号 ${app.roomCode} 已复制`)
  );
  dom.addBotBtn.addEventListener('click', hostAddBot);
  dom.startMatchBtn.addEventListener('click', () => hostStartRound(true));
  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => hostSetMode(btn.dataset.mode));
  });

  // Table controls
  dom.exitTableBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.tableRoomBtn.addEventListener('click', () => {
    if (!app.isSolo && app.roomCode) {
      copyText(getInviteUrl(app.roomCode), `邀请链接已复制，房号 ${app.roomCode}`);
    }
  });
  dom.botSpeedBtn.addEventListener('click', cycleBotPace);

  dom.biddingControls.querySelectorAll('.bid-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const score = Number(btn.dataset.bid);
      dispatchPlayerAction('BID', { score });
    });
  });

  dom.passBtn.addEventListener('click', () => {
    app.selectedCardIds.clear();
    dispatchPlayerAction('PASS');
  });
  dom.clearSelectBtn.addEventListener('click', () => {
    app.selectedCardIds.clear();
    sfx.play('tap');
    if (app.viewState) {
      const me = app.viewState.players.find((p) => p.id === app.myId);
      if (me) renderHand(app.viewState, me);
    }
  });
  dom.hintBtn.addEventListener('click', handleHintClick);
  dom.playSelectedBtn.addEventListener('click', handlePlaySelectedClick);

  dom.tableEmojiToggleBtn.addEventListener('click', () => {
    dom.tableEmojiBar.classList.toggle('hidden');
  });
  document.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendEmoji(btn.dataset.emoji));
  });
  document.addEventListener('click', (e) => {
    if (
      !dom.tableEmojiBar.classList.contains('hidden') &&
      !dom.tableEmojiBar.contains(e.target) &&
      e.target !== dom.tableEmojiToggleBtn
    ) {
      dom.tableEmojiBar.classList.add('hidden');
    }
  });

  // Settlement modal controls
  dom.nextRoundBtn.addEventListener('click', () => {
    if (!app.isHost || !app.hostState) return;
    dom.resultModal.classList.add('hidden');
    hostStartRound(app.hostState.mode === 'single');
  });
  dom.backLobbyResultBtn.addEventListener('click', hostReturnToLobby);

  // Rules, Sound, Network modals
  const openRules = () => dom.rulesModal.classList.remove('hidden');
  const closeRules = () => dom.rulesModal.classList.add('hidden');
  dom.openRulesHomeBtn.addEventListener('click', openRules);
  dom.lobbyRulesBtn.addEventListener('click', openRules);
  dom.tableRulesBtn.addEventListener('click', openRules);
  dom.closeRulesBtn.addEventListener('click', closeRules);
  dom.rulesModal.addEventListener('click', (e) => {
    if (e.target === dom.rulesModal) closeRules();
  });

  const toggleMute = () => {
    sfx.toggleMute();
    syncSoundButtons();
  };
  dom.muteHomeBtn.addEventListener('click', toggleMute);
  dom.tableSoundBtn.addEventListener('click', toggleMute);

  dom.openNetHomeBtn.addEventListener('click', () => {
    dom.customBrokerInput.value = app.customBroker;
    dom.netModal.classList.remove('hidden');
  });
  dom.closeNetBtn.addEventListener('click', () => dom.netModal.classList.add('hidden'));
  dom.netModal.addEventListener('click', (e) => {
    if (e.target === dom.netModal) dom.netModal.classList.add('hidden');
  });
  dom.clearBrokerBtn.addEventListener('click', () => {
    app.customBroker = '';
    dom.customBrokerInput.value = '';
    saveBroker('');
    showToast('已恢复默认云端通道');
  });
  dom.saveBrokerBtn.addEventListener('click', () => {
    const val = dom.customBrokerInput.value.trim();
    if (val && !/^wss?:\/\//i.test(val)) {
      showToast('请输入以 wss:// 开头的有效地址', 'error');
      return;
    }
    app.customBroker = val;
    saveBroker(val);
    dom.netModal.classList.add('hidden');
    showToast('联机通道设置已保存', 'success');
  });

  // Mobile background wake-up & state resync
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.channel && !app.isSolo) {
      app.channel.wakeUp();
      if (app.isHost && app.hostState) {
        broadcastHostState();
      } else {
        app.channel.send('SYNC_REQ', { playerId: app.myId });
      }
    }
  });

  // Shared Game Center auth hydration + deep-link launch
  let urlRoomCode = '';
  let autoStartSolo = false;
  try {
    const url = new URL(window.location.href);
    const paramCode =
      url.searchParams.get('room') ||
      (url.hash.startsWith('#room=') ? url.hash.slice(6) : '');
    urlRoomCode = normalizeRoomCode(paramCode);
    if (url.searchParams.get('mode') === 'solo') {
      autoStartSolo = true;
      url.searchParams.delete('mode');
      window.history.replaceState({}, '', url.toString());
    }
  } catch {
    // ignore
  }

  authManager.subscribe(applyAuthState);
  applyAuthState(authManager.getSnapshot());
  const authReady = authManager.init({
    getLocalFallback: () => ({
      nickname: app.myName,
      avatar: app.myAvatar,
      botPace: app.botPace,
    }),
    onNotice: (text, variant) => showToast(text, variant),
  });

  const tryAutoJoin = (code) => {
    const normalized = normalizeRoomCode(code);
    if (normalized.length >= 4 && !app.channel && !app.viewState) {
      dom.roomCodeInput.value = normalized;
      joinOnlineRoom(normalized);
      return true;
    }
    return false;
  };

  if (tryAutoJoin(urlRoomCode)) {
    // joining directly
  } else if (autoStartSolo) {
    startSoloGame();
  } else {
    authReady.finally(() => {
      const target = authManager.consumePendingReturnTarget();
      if (target?.roomCode && target.gameId === 'doudizhu') {
        tryAutoJoin(target.roomCode);
      }
    });
  }
}

init();
