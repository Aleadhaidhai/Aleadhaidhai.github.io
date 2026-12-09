import {
  MIN_PLAYERS,
  MAX_PLAYERS,
  HAND_LIMIT,
  TOTAL_DEAL_TILES,
  PENDING_STOP_MS,
  CLOSING_COUNTDOWN_MS,
  CLANS,
  BOARD_SPACES,
  BOT_STYLES,
  formatCash,
  formatEndRollHint,
  cardLabel,
  getActiveDealTile,
  getSpaceClans,
  createMatchState,
  startMatch,
  getAvailableRepsForDeal,
  getValidTravelTargets,
  getValidRecruitTargets,
  validateDealRoster,
  buildDefaultPayouts,
  transferBossPayout,
  resolvePendingAction,
  finalizeDealClose,
  computeBotAction,
  applyPlayerAction,
  sanitizeStateForBroadcast,
} from './engine.js';
import { RoomChannel, generateRoomCode, normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { authManager, CUSTOM_BROKER_KEY, getAccountPlayerId } from '../../../js/auth.js';

const BOT_POOL = [
  { name: '电脑老钱', avatar: '🎩', botStyle: 'steady' },
  { name: '电脑鲨鱼', avatar: '🦈', botStyle: 'shark' },
  { name: '电脑狐狸', avatar: '🦊', botStyle: 'fox' },
  { name: '电脑大鳄', avatar: '🐊', botStyle: 'gator' },
  { name: '电脑金手', avatar: '💼', botStyle: 'midas' },
];

const BOT_PACE_ORDER = ['normal', 'slow', 'fast'];
const BOT_PACES = {
  normal: { label: '节奏:标准', name: '标准', stepMs: 950, reactMs: 700, endRollMs: 1100 },
  slow: { label: '节奏:舒缓', name: '舒缓', stepMs: 1450, reactMs: 1050, endRollMs: 1500 },
  fast: { label: '节奏:偏快', name: '偏快', stepMs: 520, reactMs: 420, endRollMs: 650 },
};

const HEARTBEAT_MS = 4000;
const OFFLINE_TIMEOUT_MS = 14000;

const $ = (id) => document.getElementById(id);

const dom = {
  toastLayer: $('toastLayer'),
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  tableScreen: $('tableScreen'),

  backToHubLink: $('backToHubLink'),
  bossPassCard: $('bossPassCard'),
  bossPassAvatar: $('bossPassAvatar'),
  bossPassName: $('bossPassName'),
  bossPassBadge: $('bossPassBadge'),
  bossPassSub: $('bossPassSub'),
  bossPassActionLink: $('bossPassActionLink'),
  bossPassStats: $('bossPassStats'),
  statRoundsText: $('statRoundsText'),
  statWinsText: $('statWinsText'),
  statPointsText: $('statPointsText'),

  soloSeatToggle: $('soloSeatToggle'),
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
  seatGrid: $('seatGrid'),
  hostLobbyControls: $('hostLobbyControls'),
  addBotBtn: $('addBotBtn'),
  removeBotBtn: $('removeBotBtn'),
  startMatchBtn: $('startMatchBtn'),
  guestLobbyNotice: $('guestLobbyNotice'),

  exitTableBtn: $('exitTableBtn'),
  tableRoomBtn: $('tableRoomBtn'),
  tableNetDot: $('tableNetDot'),
  tableRoomLabel: $('tableRoomLabel'),
  hudDealBadge: $('hudDealBadge'),
  hudEndRollBadge: $('hudEndRollBadge'),
  botSpeedBtn: $('botSpeedBtn'),
  tableSoundBtn: $('tableSoundBtn'),
  tableRulesBtn: $('tableRulesBtn'),

  tycoonStrip: $('tycoonStrip'),
  mobileViewSwitch: $('mobileViewSwitch'),
  tableArena: $('tableArena'),
  impactBanner: $('impactBanner'),
  impactBannerHead: $('impactBannerHead'),
  impactBannerSub: $('impactBannerSub'),
  boardPane: $('boardPane'),
  boardGrid: $('boardGrid'),
  centerDealNumber: $('centerDealNumber'),
  centerSharePrice: $('centerSharePrice'),
  centerEndRoll: $('centerEndRoll'),
  centerDieBox: $('centerDieBox'),
  centerDeckMeta: $('centerDeckMeta'),
  centerSideboard: $('centerSideboard'),
  centerTurnHint: $('centerTurnHint'),

  deskPane: $('deskPane'),
  statusBanner: $('statusBanner'),
  interruptSlot: $('interruptSlot'),
  deskBody: $('deskBody'),
  cardTargetDrawer: $('cardTargetDrawer'),
  deskLogDetails: $('deskLogDetails'),
  recentLogList: $('recentLogList'),

  playerDock: $('playerDock'),
  selfBar: $('selfBar'),
  selfAvatar: $('selfAvatar'),
  selfName: $('selfName'),
  selfBossBadge: $('selfBossBadge'),
  selfClansRow: $('selfClansRow'),
  selfCashText: $('selfCashText'),
  selfHandCount: $('selfHandCount'),
  tableEmojiToggleBtn: $('tableEmojiToggleBtn'),
  tableEmojiBar: $('tableEmojiBar'),
  handActionHint: $('handActionHint'),
  handContainer: $('handContainer'),

  resultModal: $('resultModal'),
  resultTitle: $('resultTitle'),
  resultSubtitle: $('resultSubtitle'),
  resultMetaRow: $('resultMetaRow'),
  resultList: $('resultList'),
  resultActions: $('resultActions'),
  nextMatchBtn: $('nextMatchBtn'),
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

const app = {
  soloSeatCount: 4,
  botPace: 'normal',
  customBroker: '',
  isSolo: false,
  isHost: false,
  roomCode: '',
  playerId: '',
  playerName: '玩家',
  playerAvatar: '🦁',
  channel: null,
  lobbySeats: [],
  hostState: null,
  viewState: null,
  lastSeenByPeer: new Map(),
  peerTimer: null,
  heartbeatTimer: null,
  botTimer: null,
  phaseTimer: null,
  timerRaf: null,
  impactTimer: null,
  lastHandledEventSeq: 0,
  recordedMatchKey: '',
  mobilePane: 'board',
  lastPhaseForPane: '',
  inspectedSpaceIndex: null,
  selectedCardIds: [],
  activeBarks: new Map(), // seatIndex -> { text, expiresAt }
  barkTimers: new Map(),
  joinRetryTimer: null,
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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

function showToast(text, variant = '') {
  const el = document.createElement('div');
  el.className = `toast${variant ? ` toast-${variant}` : ''}`;
  el.textContent = text;
  dom.toastLayer.appendChild(el);
  while (dom.toastLayer.children.length > 3) {
    dom.toastLayer.firstChild.remove();
  }
  setTimeout(() => el.remove(), 2600);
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

function showScreen(name) {
  dom.homeScreen.classList.toggle('active', name === 'home');
  dom.lobbyScreen.classList.toggle('active', name === 'lobby');
  dom.tableScreen.classList.toggle('active', name === 'table');
}

function setMobilePane(pane) {
  app.mobilePane = pane === 'desk' ? 'desk' : 'board';
  dom.tableArena.dataset.mobilePane = app.mobilePane;
  dom.mobileViewSwitch.querySelectorAll('.mview-btn').forEach((btn) => {
    const active = btn.dataset.pane === app.mobilePane;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', active ? 'true' : 'false');
  });
}

function syncSoundButtons() {
  const muted = sfx.isMuted();
  dom.muteHomeBtn.textContent = muted ? '音效已关' : '音效已开';
  dom.tableSoundBtn.textContent = muted ? '静音' : '音效';
}

function syncPaceButton() {
  const cfg = BOT_PACES[app.botPace] || BOT_PACES.normal;
  dom.botSpeedBtn.textContent = cfg.label;
}

function triggerShake(heavy = false) {
  dom.tableScreen.classList.remove('shake-light', 'shake-heavy');
  void dom.tableScreen.offsetWidth;
  dom.tableScreen.classList.add(heavy ? 'shake-heavy' : 'shake-light');
  setTimeout(() => {
    dom.tableScreen.classList.remove('shake-light', 'shake-heavy');
  }, 460);
}

function showImpactBanner(head, sub = '', variant = '') {
  if (app.impactTimer) clearTimeout(app.impactTimer);
  dom.impactBannerHead.textContent = head;
  dom.impactBannerSub.textContent = sub;
  dom.impactBanner.className = `impact-banner${variant ? ` variant-${variant}` : ''}`;
  app.impactTimer = setTimeout(() => {
    dom.impactBanner.classList.add('hidden');
  }, 1900);
}

function showSeatBark(seatIndex, text) {
  if (!Number.isInteger(seatIndex)) return;
  app.activeBarks.set(seatIndex, { text, expiresAt: Date.now() + 2800 });
  if (app.barkTimers.has(seatIndex)) clearTimeout(app.barkTimers.get(seatIndex));
  app.barkTimers.set(
    seatIndex,
    setTimeout(() => {
      app.activeBarks.delete(seatIndex);
      if (app.viewState) renderTycoonStrip(app.viewState);
    }, 2850)
  );
  if (app.viewState) renderTycoonStrip(app.viewState);
}

function buildLoginReturnUrl() {
  const params = new URLSearchParams();
  params.set('from', 'imtheboss');
  const snap = authManager.getSnapshot();
  params.set(snap?.loggedIn ? 'account' : 'login', '1');
  if (app.roomCode && !app.isSolo) {
    params.set('room', app.roomCode);
  }
  return `../../?${params.toString()}`;
}

function syncProfileFromAuth(snap) {
  const loggedIn = Boolean(snap?.loggedIn);
  const local = snap?.player || authManager.getLocalProfile();
  app.playerName = (local.nickname || '玩家').trim() || '玩家';
  app.playerAvatar = local.avatar || '🦁';
  app.playerId = getAccountPlayerId(snap?.user?.id);
  if (local.botPace && BOT_PACES[local.botPace]) {
    app.botPace = local.botPace;
    syncPaceButton();
  }

  dom.bossPassAvatar.textContent = app.playerAvatar;
  dom.bossPassName.textContent = app.playerName;
  dom.bossPassBadge.textContent = loggedIn ? '云端账号' : '游客模式';
  dom.bossPassBadge.className = `account-badge ${loggedIn ? 'signed' : 'guest'}`;
  dom.bossPassSub.textContent = loggedIn
    ? '已同步全站身份，本游戏战绩自动计入云端'
    : '去主页登录或改形象，全站所有游戏共享';
  dom.bossPassActionLink.textContent = loggedIn ? '账号设置' : '去主页登录';
  dom.bossPassActionLink.href = buildLoginReturnUrl();

  const stats = authManager.getGameStats('imtheboss');
  if (stats.roundsPlayed > 0 || loggedIn) {
    dom.bossPassStats.classList.remove('hidden');
    dom.statRoundsText.textContent = String(stats.roundsPlayed || 0);
    dom.statWinsText.textContent = String(stats.roundsWon || 0);
    dom.statPointsText.textContent = String(stats.totalPoints || 0);
  } else {
    dom.bossPassStats.classList.add('hidden');
  }
}

function buildInviteUrl() {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (app.roomCode && !app.isSolo) {
    url.searchParams.set('room', app.roomCode);
  }
  return url.toString();
}

function updateUrlRoomParam(code) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

function clearTimers() {
  if (app.botTimer) { clearTimeout(app.botTimer); app.botTimer = null; }
  if (app.phaseTimer) { clearTimeout(app.phaseTimer); app.phaseTimer = null; }
  if (app.peerTimer) { clearInterval(app.peerTimer); app.peerTimer = null; }
  if (app.heartbeatTimer) { clearInterval(app.heartbeatTimer); app.heartbeatTimer = null; }
  if (app.joinRetryTimer) { clearInterval(app.joinRetryTimer); app.joinRetryTimer = null; }
  if (app.timerRaf) { cancelAnimationFrame(app.timerRaf); app.timerRaf = null; }
}

function teardownRoom() {
  clearTimers();
  if (app.channel) {
    try {
      app.channel.send('leave', { playerId: app.playerId });
    } catch {
      // ignore
    }
    app.channel.close();
    app.channel = null;
  }
  app.isSolo = false;
  app.isHost = false;
  app.roomCode = '';
  app.lobbySeats = [];
  app.hostState = null;
  app.viewState = null;
  app.selectedCardIds = [];
  app.inspectedSpaceIndex = null;
  app.lastHandledEventSeq = 0;
  app.lastPhaseForPane = '';
  app.lastSeenByPeer.clear();
  dom.resultModal.classList.add('hidden');
  dom.impactBanner.classList.add('hidden');
  updateUrlRoomParam('');
  dom.bossPassActionLink.href = buildLoginReturnUrl();
}

function updateNetBadge(status) {
  if (app.isSolo) {
    dom.tableNetDot.className = 'mini-dot ready';
    dom.tableRoomLabel.textContent = '单人局';
    return;
  }
  const ready = status && (status.readyCount > 0 || status.hasBroadcast);
  const cloud = status && status.readyCount > 0;
  dom.lobbyNetBadge.className = `net-pill ${cloud ? 'ready' : ready ? 'connecting' : 'offline'}`;
  dom.lobbyNetText.textContent = cloud
    ? `云端已连通 (${status.readyCount})`
    : ready
      ? '同设备通道就绪，连接云端中…'
      : '连接中继节点中…';
  dom.tableNetDot.className = `mini-dot ${cloud ? 'ready' : ready ? '' : 'offline'}`;
  dom.tableRoomLabel.textContent = `房 ${app.roomCode}`;
}

function getMySeatIndex(state) {
  if (!state || !Array.isArray(state.players)) return -1;
  return state.players.findIndex((p) => p.id === app.playerId);
}

/* ============================================================================
 * LOBBY & ROOM MANAGEMENT
 * ========================================================================== */

function makeBotSeat(existingSeats) {
  const usedNames = new Set(existingSeats.map((s) => s.name));
  const pick = BOT_POOL.find((b) => !usedNames.has(b.name)) || BOT_POOL[existingSeats.length % BOT_POOL.length];
  return {
    id: `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: pick.name,
    avatar: pick.avatar,
    botStyle: pick.botStyle,
    isBot: true,
    isHost: false,
    connected: true,
  };
}

function startSoloMatch(seatCount = app.soloSeatCount) {
  teardownRoom();
  const total = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Number(seatCount) || 4));
  app.isSolo = true;
  app.isHost = true;
  app.roomCode = 'SOLO';

  const seats = [
    {
      id: app.playerId,
      name: app.playerName,
      avatar: app.playerAvatar,
      isBot: false,
      isHost: true,
      connected: true,
    },
  ];
  for (let i = 1; i < total; i += 1) {
    seats.push(makeBotSeat(seats));
  }

  app.lobbySeats = seats;
  app.hostState = createMatchState({ roomCode: 'SOLO', hostId: app.playerId, seats, mode: 'solo' });
  startMatch(app.hostState);
  authManager.markGamePlayed('imtheboss');
  updateNetBadge(null);
  showScreen('table');
  applySyncedState(sanitizeStateForBroadcast(app.hostState));
  scheduleHostAutomation();
}

function connectRoomChannel(roomCode) {
  app.channel = new RoomChannel({
    gameId: 'imtheboss',
    roomCode,
    playerId: app.playerId,
    customBrokerUrl: app.customBroker,
    onMessage: handleNetMessage,
    onStatusChange: (status) => updateNetBadge(status),
  });
  app.channel.connect();
}

function createOnlineRoom() {
  teardownRoom();
  const code = generateRoomCode(4);
  app.isSolo = false;
  app.isHost = true;
  app.roomCode = code;
  app.lobbySeats = [
    {
      id: app.playerId,
      name: app.playerName,
      avatar: app.playerAvatar,
      isBot: false,
      isHost: true,
      connected: true,
    },
  ];
  updateUrlRoomParam(code);
  dom.bossPassActionLink.href = buildLoginReturnUrl();
  authManager.markGamePlayed('imtheboss');

  connectRoomChannel(code);
  renderLobby();
  showScreen('lobby');

  app.heartbeatTimer = setInterval(() => {
    if (!app.channel) return;
    if (app.hostState && app.hostState.phase !== 'lobby') {
      app.channel.send('host_ping', { seq: app.hostState.seq });
    } else {
      broadcastLobby();
    }
  }, HEARTBEAT_MS);

  app.peerTimer = setInterval(checkDisconnectedPeers, 3000);
  showToast(`房间 ${code} 已创建，邀请好友或添加电脑即可开盘`, 'success');
}

function joinOnlineRoom(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 3) {
    showToast('请输入有效的房间号', 'warn');
    return;
  }
  teardownRoom();
  app.isSolo = false;
  app.isHost = false;
  app.roomCode = code;
  updateUrlRoomParam(code);
  dom.bossPassActionLink.href = buildLoginReturnUrl();
  authManager.markGamePlayed('imtheboss');

  dom.lobbyRoomCode.textContent = code;
  dom.seatGrid.innerHTML = '';
  dom.hostLobbyControls.classList.add('hidden');
  dom.guestLobbyNotice.classList.remove('hidden');
  dom.guestLobbyNotice.textContent = `正在加入房间 ${code}，等待房主同步席位…`;
  showScreen('lobby');

  connectRoomChannel(code);
  const sendHello = () => {
    if (!app.channel) return;
    app.channel.send('hello', {
      playerId: app.playerId,
      name: app.playerName,
      avatar: app.playerAvatar,
    });
  };
  sendHello();
  setTimeout(sendHello, 900);
  app.joinRetryTimer = setInterval(() => {
    if (!app.viewState && app.lobbySeats.length === 0) sendHello();
  }, 2400);

  app.heartbeatTimer = setInterval(() => {
    if (app.channel) {
      app.channel.send('peer_ping', {
        playerId: app.playerId,
        name: app.playerName,
        avatar: app.playerAvatar,
      });
    }
  }, HEARTBEAT_MS);
}

function broadcastLobby() {
  if (!app.isHost || !app.channel) return;
  app.channel.send('lobby_sync', {
    roomCode: app.roomCode,
    hostId: app.playerId,
    seats: app.lobbySeats,
  });
}

function broadcastHostState() {
  if (!app.hostState) return;
  const snap = sanitizeStateForBroadcast(app.hostState);
  if (app.channel && !app.isSolo) {
    app.channel.send('state_sync', { state: snap });
  }
  applySyncedState(snap);
}

function checkDisconnectedPeers() {
  if (!app.isHost || app.isSolo) return;
  const now = Date.now();
  let changed = false;

  if (app.hostState && app.hostState.phase !== 'lobby') {
    for (const p of app.hostState.players) {
      if (p.isBot || p.id === app.playerId) continue;
      const last = app.lastSeenByPeer.get(p.id) || now;
      if (p.connected && now - last > OFFLINE_TIMEOUT_MS) {
        p.connected = false;
        changed = true;
        showToast(`${p.name} 暂时掉线，已自动托管`, 'warn');
      }
    }
    if (changed) {
      broadcastHostState();
      scheduleHostAutomation();
    }
  }
}

function handleNetMessage(envelope) {
  const { type, payload = {}, senderId } = envelope;
  if (!type) return;

  if (app.isHost) {
    if (senderId && senderId !== app.playerId) {
      app.lastSeenByPeer.set(senderId, Date.now());
    }

    if (type === 'hello') {
      const pid = payload.playerId || senderId;
      const pname = String(payload.name || '好友大亨').slice(0, 14);
      const pavatar = payload.avatar || '🦊';
      app.lastSeenByPeer.set(pid, Date.now());

      if (app.hostState && app.hostState.phase !== 'lobby') {
        // 断线重连认领原席位
        const seat = app.hostState.players.find((p) => p.id === pid);
        if (seat) {
          seat.connected = true;
          seat.name = pname;
          seat.avatar = pavatar;
          showToast(`${pname} 已重新连回牌桌`, 'success');
          broadcastHostState();
        } else {
          app.channel?.send('room_rejected', { targetId: pid, reason: '该房间商战已经开始且席位已满' });
        }
        return;
      }

      const existing = app.lobbySeats.find((s) => s.id === pid);
      if (existing) {
        existing.name = pname;
        existing.avatar = pavatar;
        existing.connected = true;
      } else if (app.lobbySeats.length < MAX_PLAYERS) {
        app.lobbySeats.push({
          id: pid,
          name: pname,
          avatar: pavatar,
          isBot: false,
          isHost: false,
          connected: true,
        });
        showToast(`${pname} 加入了董事会`, 'success');
      } else {
        const botIdx = app.lobbySeats.findIndex((s) => s.isBot);
        if (botIdx >= 0) {
          app.lobbySeats.splice(botIdx, 1, {
            id: pid,
            name: pname,
            avatar: pavatar,
            isBot: false,
            isHost: false,
            connected: true,
          });
          showToast(`${pname} 替换了一位电脑大亨入座`, 'success');
        } else {
          app.channel?.send('room_rejected', { targetId: pid, reason: '董事会 6 席已满' });
          return;
        }
      }
      renderLobby();
      broadcastLobby();
      return;
    }

    if (type === 'peer_ping') {
      const pid = payload.playerId || senderId;
      app.lastSeenByPeer.set(pid, Date.now());
      if (app.hostState && app.hostState.phase !== 'lobby') {
        const seat = app.hostState.players.find((p) => p.id === pid);
        if (seat && !seat.connected) {
          seat.connected = true;
          broadcastHostState();
        }
      }
      return;
    }

    if (type === 'leave') {
      const pid = payload.playerId || senderId;
      if (app.hostState && app.hostState.phase !== 'lobby') {
        const seat = app.hostState.players.find((p) => p.id === pid);
        if (seat) {
          seat.connected = false;
          showToast(`${seat.name} 已离开，转为电脑托管`, 'warn');
          broadcastHostState();
          scheduleHostAutomation();
        }
      } else {
        const before = app.lobbySeats.length;
        app.lobbySeats = app.lobbySeats.filter((s) => s.id !== pid);
        if (app.lobbySeats.length !== before) {
          renderLobby();
          broadcastLobby();
        }
      }
      return;
    }

    if (type === 'player_action') {
      if (!app.hostState) return;
      const seatIdx = app.hostState.players.findIndex((p) => p.id === (payload.playerId || senderId));
      if (seatIdx < 0) return;
      app.hostState.players[seatIdx].connected = true;
      executeHostAction(seatIdx, payload.cmd, payload.playerId || senderId);
      return;
    }

    if (type === 'quick_bark') {
      if (!app.hostState) return;
      const seatIdx = app.hostState.players.findIndex((p) => p.id === (payload.playerId || senderId));
      if (seatIdx >= 0 && payload.text) {
        const clean = String(payload.text).slice(0, 28);
        showSeatBark(seatIdx, clean);
        app.channel?.send('bark_broadcast', { seatIndex: seatIdx, text: clean });
      }
    }
    return;
  }

  // Guest handling
  if (type === 'room_rejected' && payload.targetId === app.playerId) {
    showToast(payload.reason || '无法加入该房间', 'warn');
    teardownRoom();
    showScreen('home');
    return;
  }

  if (type === 'action_error' && payload.targetId === app.playerId) {
    showToast(payload.error || '操作无效', 'warn');
    return;
  }

  if (type === 'lobby_sync') {
    app.lobbySeats = Array.isArray(payload.seats) ? payload.seats : [];
    app.viewState = null;
    dom.resultModal.classList.add('hidden');
    showScreen('lobby');
    renderLobby();
    return;
  }

  if (type === 'state_sync' && payload.state) {
    if (app.viewState && payload.state.seq < app.viewState.seq && payload.state.matchNumber === app.viewState.matchNumber) {
      return;
    }
    showScreen('table');
    applySyncedState(payload.state);
    return;
  }

  if (type === 'bark_broadcast' && Number.isInteger(payload.seatIndex) && payload.text) {
    showSeatBark(payload.seatIndex, String(payload.text));
  }
}

function renderLobby() {
  dom.lobbyRoomCode.textContent = app.roomCode || '----';
  dom.seatCountText.textContent = `${app.lobbySeats.length} / ${MAX_PLAYERS}`;
  dom.seatGrid.innerHTML = '';

  for (let i = 0; i < MAX_PLAYERS; i += 1) {
    const seat = app.lobbySeats[i];
    const div = document.createElement('div');
    div.className = `seat-slot${seat ? '' : ' is-empty'}`;
    if (seat) {
      const styleTag = seat.isBot && BOT_STYLES[seat.botStyle]
        ? `电脑 · ${BOT_STYLES[seat.botStyle].label}`
        : seat.isHost
          ? '房主'
          : '已入座好友';
      div.innerHTML = `
        <span class="seat-slot-avatar">${escapeHtml(seat.avatar || '🦁')}</span>
        <div class="seat-slot-meta">
          <div class="seat-slot-name">${escapeHtml(seat.name)}</div>
          <div class="seat-slot-sub">${escapeHtml(styleTag)}</div>
        </div>
      `;
    } else {
      div.innerHTML = `
        <span class="seat-slot-avatar">🪑</span>
        <div class="seat-slot-meta">
          <div class="seat-slot-name">空余席位 #${i + 1}</div>
          <div class="seat-slot-sub">${i < MIN_PLAYERS ? '开局必需席位' : '可选扩展席位'}</div>
        </div>
      `;
    }
    dom.seatGrid.appendChild(div);
  }

  if (app.isHost) {
    dom.hostLobbyControls.classList.remove('hidden');
    dom.guestLobbyNotice.classList.add('hidden');
    const hasBot = app.lobbySeats.some((s) => s.isBot);
    dom.addBotBtn.disabled = app.lobbySeats.length >= MAX_PLAYERS;
    dom.removeBotBtn.disabled = !hasBot;
    const ready = app.lobbySeats.length >= MIN_PLAYERS;
    dom.startMatchBtn.disabled = !ready;
    dom.startMatchBtn.textContent = ready
      ? `开始 ${app.lobbySeats.length} 人商战`
      : `开始商战（还差 ${MIN_PLAYERS - app.lobbySeats.length} 人）`;
  } else {
    dom.hostLobbyControls.classList.add('hidden');
    dom.guestLobbyNotice.classList.remove('hidden');
    dom.guestLobbyNotice.textContent =
      app.lobbySeats.length > 0
        ? `当前已有 ${app.lobbySeats.length} 位大亨入座，等待房主宣布开盘…`
        : `正在连接房间 ${app.roomCode}…`;
  }
}

/* ============================================================================
 * HOST ACTION EXECUTION & AUTOMATION TIMERS
 * ========================================================================== */

function dispatchLocalAction(cmd) {
  if (!app.viewState) return;
  if (app.isHost) {
    const mySeat = getMySeatIndex(app.hostState);
    if (mySeat < 0) return;
    executeHostAction(mySeat, cmd, app.playerId);
  } else if (app.channel) {
    app.channel.send('player_action', { playerId: app.playerId, cmd });
  }
}

function sendQuickBark(text) {
  const clean = String(text || '').trim().slice(0, 28);
  if (!clean || !app.viewState) return;
  sfx.play('tap');
  if (app.isHost) {
    const mySeat = getMySeatIndex(app.hostState);
    if (mySeat >= 0) {
      showSeatBark(mySeat, clean);
      if (app.channel && !app.isSolo) {
        app.channel.send('bark_broadcast', { seatIndex: mySeat, text: clean });
      }
    }
  } else if (app.channel) {
    app.channel.send('quick_bark', { playerId: app.playerId, text: clean });
  }
  dom.tableEmojiBar.classList.add('hidden');
  dom.tableEmojiToggleBtn.setAttribute('aria-expanded', 'false');
}

function executeHostAction(seatIndex, cmd, requesterId = null) {
  if (!app.hostState) return false;
  const res = applyPlayerAction(app.hostState, seatIndex, cmd, { nowMs: Date.now() });
  if (!res.ok) {
    if (requesterId === app.playerId) {
      showToast(res.error || '操作无效', 'warn');
    } else if (requesterId && app.channel && !app.isSolo) {
      app.channel.send('action_error', { targetId: requesterId, error: res.error });
    }
    return false;
  }

  if (requesterId === app.playerId) {
    if (
      cmd.action === 'play_clan' ||
      cmd.action === 'play_travel' ||
      cmd.action === 'play_recruit' ||
      cmd.action === 'play_boss' ||
      cmd.action === 'play_stop' ||
      cmd.action === 'discard_excess'
    ) {
      app.selectedCardIds = [];
    }
  }

  broadcastHostState();
  scheduleHostAutomation();
  return true;
}

function isAutoControlledSeat(player) {
  return Boolean(player.isBot || !player.connected);
}

function scheduleHostAutomation() {
  if (!app.isHost || !app.hostState) return;
  if (app.botTimer) { clearTimeout(app.botTimer); app.botTimer = null; }
  if (app.phaseTimer) { clearTimeout(app.phaseTimer); app.phaseTimer = null; }

  const state = app.hostState;
  if (state.phase === 'finished' || state.phase === 'lobby') return;

  const pace = BOT_PACES[app.botPace] || BOT_PACES.normal;

  // 定时结算 pending_stop (4.5s)
  if (state.phase === 'pending_stop' && state.pendingAction) {
    const left = Math.max(120, state.pendingAction.expiresAt - Date.now());
    app.phaseTimer = setTimeout(() => {
      if (!app.hostState || app.hostState.phase !== 'pending_stop') return;
      resolvePendingAction(app.hostState);
      broadcastHostState();
      scheduleHostAutomation();
    }, left);

    // 托管/电脑玩家依次响应
    const pendingBot = state.players.findIndex(
      (p, idx) => isAutoControlledSeat(p) && !state.pendingAction.passedSeats.includes(idx)
    );
    if (pendingBot >= 0) {
      app.botTimer = setTimeout(() => {
        if (!app.hostState || app.hostState.phase !== 'pending_stop') return;
        const cmd = computeBotAction(app.hostState, pendingBot);
        if (cmd) executeHostAction(pendingBot, cmd);
      }, pace.reactMs);
    }
    return;
  }

  // 定时结算 closing_countdown (5.0s)
  if (state.phase === 'closing_countdown' && state.deal) {
    const left = Math.max(120, state.deal.countdownEndsAt - Date.now());
    app.phaseTimer = setTimeout(() => {
      if (!app.hostState || app.hostState.phase !== 'closing_countdown') return;
      finalizeDealClose(app.hostState);
      broadcastHostState();
      scheduleHostAutomation();
    }, left);

    const nextBot = state.players.findIndex(
      (p, idx) => isAutoControlledSeat(p) && !state.deal.countdownPassedSeats.includes(idx)
    );
    if (nextBot >= 0) {
      app.botTimer = setTimeout(() => {
        if (!app.hostState || app.hostState.phase !== 'closing_countdown') return;
        const cmd = computeBotAction(app.hostState, nextBot);
        if (cmd) executeHostAction(nextBot, cmd);
      }, pace.reactMs);
    }
    return;
  }

  // 终局骰子判定
  if (state.phase === 'endgame_roll' && state.endgameAudit) {
    const roller = state.players[state.endgameAudit.rollerSeat];
    if (roller && isAutoControlledSeat(roller)) {
      app.botTimer = setTimeout(() => {
        if (!app.hostState || app.hostState.phase !== 'endgame_roll') return;
        executeHostAction(app.hostState.endgameAudit.rollerSeat, { action: 'roll_endgame' });
      }, pace.endRollMs);
    }
    return;
  }

  // 回合移动/摸牌/弃牌
  if (state.phase === 'turn_start' || state.phase === 'post_roll' || state.phase === 'discard_excess') {
    const active = state.players[state.turnSeat];
    if (active && isAutoControlledSeat(active)) {
      app.botTimer = setTimeout(() => {
        if (!app.hostState) return;
        const cmd = computeBotAction(app.hostState, app.hostState.turnSeat);
        if (cmd && cmd.action !== 'wait') {
          executeHostAction(app.hostState.turnSeat, cmd);
        }
      }, pace.stepMs);
    }
    return;
  }

  // 谈判阶段：优先让未表态 AI 合伙人回应，其次场外 AI 派家族卡，最后 AI 大老板决策
  if (state.phase === 'negotiating' && state.deal) {
    const deal = state.deal;
    const check = validateDealRoster(state);
    const orderedSeats = [];

    for (const s of check.partnerSeats) {
      if (isAutoControlledSeat(state.players[s])) orderedSeats.push(s);
    }
    for (let s = 0; s < state.players.length; s += 1) {
      if (s !== deal.bossSeat && !check.partnerSeats.includes(s) && isAutoControlledSeat(state.players[s])) {
        orderedSeats.push(s);
      }
    }
    if (isAutoControlledSeat(state.players[deal.bossSeat])) {
      orderedSeats.push(deal.bossSeat);
    }

    for (const s of orderedSeats) {
      // 探测但不消耗 botAttempts
      const savedAttempts = deal.botAttempts;
      const probe = computeBotAction(state, s);
      deal.botAttempts = savedAttempts;
      if (probe) {
        app.botTimer = setTimeout(() => {
          if (!app.hostState || app.hostState.phase !== 'negotiating') return;
          const cmd = computeBotAction(app.hostState, s);
          if (!cmd) return;
          if (cmd.action === 'wait') {
            scheduleHostAutomation();
            return;
          }
          executeHostAction(s, cmd);
        }, pace.stepMs);
        break;
      }
    }
  }
}

/* ============================================================================
 * STATE SYNC, SFX & RENDERING
 * ========================================================================== */

function handleEventFeedback(state) {
  const ev = state.lastEvent;
  if (!ev || ev.seq <= app.lastHandledEventSeq) return;
  app.lastHandledEventSeq = ev.seq;

  switch (ev.kind) {
    case 'match_start':
      sfx.play('round_start');
      break;
    case 'roll_move':
      sfx.play('dice');
      break;
    case 'draw_three':
    case 'draw_three_excess':
      sfx.play('draw');
      break;
    case 'open_deal':
      sfx.play('bid');
      break;
    case 'approve_deal':
      if (ev.approved) sfx.play('select');
      break;
    case 'counter_offer': {
      sfx.play('tap');
      showSeatBark(ev.seat, `至少分 ${formatCash(ev.ask)}！`);
      break;
    }
    case 'countdown_start':
      sfx.play('gavel');
      break;
    case 'deal_closed':
    case 'deal_closed_need_roll': {
      sfx.play('cash');
      const sp = BOARD_SPACES[ev.spaceIndex];
      showImpactBanner(`第 ${ev.dealNumber} 笔成交！`, `${sp ? sp.name : ''} 分红已入账`, 'cash');
      break;
    }
    case 'deal_failed':
      sfx.play('pass');
      break;
    case 'play_clan':
      sfx.play('play');
      break;
    case 'pending_boss': {
      sfx.play('boss_slam');
      triggerShake(true);
      const who = state.players[ev.seat]?.name || '玩家';
      showImpactBanner('我是大老板！', `${who} 拍卡夺取主持权！`);
      break;
    }
    case 'boss_resolved': {
      sfx.play('gavel');
      const who = state.players[ev.newBossSeat]?.name || '玩家';
      showSeatBark(ev.newBossSeat, '现在我是大老板！');
      showToast(`${who} 成为新任大老板`, 'success');
      break;
    }
    case 'pending_travel':
      sfx.play('travel');
      triggerShake(false);
      break;
    case 'travel_resolved':
      sfx.play('skip');
      break;
    case 'pending_recruit':
      sfx.play('combo');
      break;
    case 'recruit_resolved': {
      sfx.play('recruit');
      const who = state.players[ev.seat]?.name || '玩家';
      showImpactBanner('猎头招募成功', `${who} 签下 ${CLANS[ev.targetClan]?.fullName || ''}`, 'recruit');
      break;
    }
    case 'action_stopped': {
      sfx.play('stop_slam');
      triggerShake(true);
      const blocker = state.players[ev.blockerSeat]?.name || '玩家';
      showImpactBanner('✋ 停止！', `${blocker} 成功反制拦截！`, 'stop');
      break;
    }
    case 'endgame_roll_continue':
      sfx.play('dice');
      showToast(`掷出 ${ev.die} 点，安全继续下一笔！`, 'success');
      break;
    case 'match_finished':
      sfx.play('win');
      recordFinishedMatch(state);
      break;
    default:
      break;
  }
}

function recordFinishedMatch(state) {
  if (!state.matchSummary) return;
  const mySeat = getMySeatIndex(state);
  if (mySeat < 0) return;
  const me = state.players[mySeat];
  const key = `${state.roomCode}_${state.matchNumber}_${state.seq}`;
  if (app.recordedMatchKey === key) return;
  app.recordedMatchKey = key;

  const won = state.matchSummary.winnerSeats.includes(mySeat);
  authManager.recordGameResult({
    gameId: 'imtheboss',
    matchKey: `${state.roomCode}_${state.matchNumber}`,
    roundNumber: state.matchNumber,
    seq: state.seq,
    wonRound: won,
    wonMatch: won,
    pointsEarned: Math.max(0, me.cash),
  });
}

function applySyncedState(state) {
  app.viewState = state;
  handleEventFeedback(state);

  // 清理已不存在手牌中的选中态
  const mySeat = getMySeatIndex(state);
  const myHandIds = new Set((state.players[mySeat]?.hand || []).map((c) => c.id));
  app.selectedCardIds = app.selectedCardIds.filter((id) => myHandIds.has(id));

  // 移动端智能自动切换视图（仅在阶段变化时触发，允许玩家随时手动切换偷看）
  if (state.phase !== app.lastPhaseForPane) {
    app.lastPhaseForPane = state.phase;
    if (
      state.phase === 'negotiating' ||
      state.phase === 'pending_stop' ||
      state.phase === 'closing_countdown' ||
      state.phase === 'endgame_roll' ||
      state.phase === 'discard_excess'
    ) {
      setMobilePane('desk');
    } else if (state.phase === 'turn_start' || state.phase === 'post_roll') {
      // 轮到自己掷骰/移动时，让玩家先看清 16 格版图与中心操作提示；同时在版图中心提供直达按钮
      setMobilePane('board');
    }
  }

  renderAll();
}

function renderAll() {
  const state = app.viewState;
  if (!state) return;

  renderTopHud(state);
  renderTycoonStrip(state);
  renderBoard(state);
  renderDesk(state);
  renderSelfDock(state);
  renderResultModal(state);
  ensureTimerLoop();
}

function renderTopHud(state) {
  const tile = getActiveDealTile(state);
  const shownDeal = state.deal ? state.deal.dealNumber : Math.min(TOTAL_DEAL_TILES, state.dealsCompleted + 1);
  const shownPrice = state.deal ? state.deal.sharePrice : tile.sharePrice;
  const endMax = state.deal ? state.deal.endRollMax : tile.endRollMax;

  dom.hudDealBadge.textContent = `第 ${shownDeal}/${TOTAL_DEAL_TILES} 笔 · ${formatCash(shownPrice)}/股`;
  if (endMax > 0) {
    dom.hudEndRollBadge.textContent = `🎲 ${formatEndRollHint(endMax)}`;
    dom.hudEndRollBadge.classList.add('is-danger');
  } else {
    dom.hudEndRollBadge.textContent = '第10笔起掷骰终局';
    dom.hudEndRollBadge.classList.remove('is-danger');
  }
}

function renderClanChip(clanId, { optional = false, traveling = false, large = false } = {}) {
  const clan = CLANS[clanId];
  if (!clan) return '';
  const cls = [
    'clan-chip',
    `is-${clanId}`,
    optional ? 'is-optional' : '',
    traveling ? 'is-traveling' : '',
    large ? 'is-lg' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const label = traveling ? `✈️${clan.shortName}` : optional ? `${clan.shortName}?` : clan.shortName;
  return `<span class="${cls}" title="${escapeHtml(clan.fullName)}${traveling ? '（本轮度假中）' : ''}">${label}</span>`;
}

function renderTycoonStrip(state) {
  const mySeat = getMySeatIndex(state);
  const traveling = new Set(state.deal?.travelingClans || []);
  const rosterCheck = state.deal ? validateDealRoster(state) : null;
  dom.tycoonStrip.classList.toggle('is-many', state.players.length >= 5);

  const html = state.players
    .map((p, idx) => {
      const isBoss = state.deal && state.deal.bossSeat === idx;
      const isTurn = !state.deal && state.turnSeat === idx && state.phase !== 'finished';
      const isMe = idx === mySeat;
      const isPartner = rosterCheck && rosterCheck.partnerSeats.includes(idx);
      const cls = [
        'tycoon-pill',
        isBoss ? 'is-boss' : '',
        isTurn ? 'is-turn' : '',
        isMe ? 'is-me' : '',
        !p.connected && !p.isBot ? 'is-offline' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const clansHtml =
        p.ownedClans.length > 0
          ? p.ownedClans.map((c) => renderClanChip(c, { traveling: traveling.has(c) })).join('')
          : '<span class="tp-badge tp-badge-hand">无总裁</span>';

      const tags = [];
      if (isBoss) tags.push('<span class="tp-badge tp-badge-boss">👔大老板</span>');
      else if (isTurn) tags.push('<span class="tp-badge tp-badge-turn">行动中</span>');
      if (isPartner && state.deal) {
        if (state.deal.approvals[idx]) {
          tags.push('<span class="tp-badge tp-badge-ok">✅已签</span>');
        } else if (state.deal.counterOffers[idx]) {
          tags.push(`<span class="tp-badge tp-badge-ask">要${formatCash(state.deal.counterOffers[idx])}</span>`);
        }
      }
      if (!p.connected && !p.isBot) tags.push('<span class="tp-badge tp-badge-auto">托管</span>');
      tags.push(`<span class="tp-badge tp-badge-hand">${p.handCount}张</span>`);

      const bark = app.activeBarks.get(idx);
      const barkHtml =
        bark && bark.expiresAt > Date.now()
          ? `<div class="tp-bark-bubble">${escapeHtml(bark.text)}</div>`
          : '';

      return `
        <div class="${cls}">
          <div class="tp-row-top">
            <span class="tp-who">
              <span class="tp-avatar">${escapeHtml(p.avatar)}</span>
              <span class="tp-name">${escapeHtml(p.name)}${isMe ? '(我)' : ''}</span>
            </span>
            <span class="tp-cash">${formatCash(p.cash)}</span>
          </div>
          <div class="tp-row-sub">
            <div class="tp-clans">${clansHtml}</div>
            <div class="tp-status-tags">${tags.join('')}</div>
          </div>
          ${barkHtml}
        </div>
      `;
    })
    .join('');

  dom.tycoonStrip.innerHTML = html;
}

function renderBoard(state) {
  // 仅移除旧的 .board-space，保留 .board-center DOM 节点
  dom.boardGrid.querySelectorAll('.board-space').forEach((n) => n.remove());

  const corners = new Set([0, 4, 8, 12]);
  for (const sp of BOARD_SPACES) {
    const btn = document.createElement('button');
    btn.type = 'button';
    const closedNum = state.closedSpaces[sp.index];
    const isCurrent = state.markerIndex === sp.index;
    btn.className = [
      'board-space',
      corners.has(sp.index) ? 'is-corner' : '',
      isCurrent ? 'is-current' : '',
      closedNum !== null ? 'is-closed' : '',
    ]
      .filter(Boolean)
      .join(' ');
    btn.style.gridRow = String(sp.row);
    btn.style.gridColumn = String(sp.col);
    btn.title = `#${sp.number} ${sp.name}（${sp.dividends}股，需${sp.requiredCount}个财团）`;

    const mandHtml = sp.mandatoryClans
      .map((c) => `<span class="bs-mini-chip is-${c}">${c}</span>`)
      .join('');
    const optHtml =
      sp.optionalClans.length === 6
        ? `<span class="bs-req-tag">任选${sp.requiredCount}家</span>`
        : sp.optionalClans
            .map((c) => `<span class="bs-mini-chip is-opt is-${c}">${c}</span>`)
            .join('');
    const needTag =
      sp.optionalClans.length > 0 && sp.optionalClans.length < 6
        ? `<span class="bs-req-tag">共${sp.requiredCount}</span>`
        : '';

    btn.innerHTML = `
      <div class="bs-head">
        <span class="bs-num">#${sp.number}</span>
        <span class="bs-div">${sp.dividends}股</span>
      </div>
      <div class="bs-name">${escapeHtml(sp.name)}</div>
      <div class="bs-clans">${mandHtml}${optHtml}${needTag}</div>
      ${isCurrent ? '<span class="bs-marker" aria-label="金钱指示物">$</span>' : ''}
      ${closedNum !== null ? `<div class="bs-closed-stamp"><span>已成交 #${closedNum}</span></div>` : ''}
    `;

    btn.addEventListener('click', () => {
      app.inspectedSpaceIndex = sp.index === app.inspectedSpaceIndex ? null : sp.index;
      sfx.play('tap');
      if (window.innerWidth < 980) setMobilePane('desk');
      renderDesk(app.viewState);
    });
    dom.boardGrid.appendChild(btn);
  }

  // 更新 3x3 中央区
  const tile = getActiveDealTile(state);
  const activeNum = state.deal ? state.deal.dealNumber : Math.min(TOTAL_DEAL_TILES, state.dealsCompleted + 1);
  const activePrice = state.deal ? state.deal.sharePrice : tile.sharePrice;
  const endMax = state.deal ? state.deal.endRollMax : tile.endRollMax;

  dom.centerDealNumber.textContent = `#${activeNum} / ${TOTAL_DEAL_TILES}`;
  dom.centerSharePrice.textContent = `每股 ${formatCash(activePrice)}`;
  dom.centerEndRoll.textContent = endMax > 0 ? `🎲 ${formatEndRollHint(endMax)}` : '前 9 笔安全继续';

  dom.centerDieBox.innerHTML = `<span class="die-icon">🎲</span><span class="die-val">${state.lastDie ?? '-'}</span>`;
  dom.centerDeckMeta.innerHTML = `<span>牌堆 ${state.deckCount}</span><span>弃牌 ${state.discardCount}</span>`;

  if (state.sideboardClans.length > 0) {
    dom.centerSideboard.innerHTML =
      '<span>待招揽:</span>' +
      state.sideboardClans.map((c) => renderClanChip(c)).join('');
  } else {
    dom.centerSideboard.innerHTML = '<span>6 大财团已全部归属玩家</span>';
  }

  const mySeat = getMySeatIndex(state);
  const activePlayer = state.players[state.turnSeat];
  if (state.phase === 'turn_start' && state.turnSeat === mySeat) {
    const canOpenHere = state.closedSpaces[state.markerIndex] === null;
    dom.centerTurnHint.innerHTML = `
      轮到你！
      <button type="button" class="btn btn-brass btn-sm" id="inlineRollBtn" style="margin-top:4px;min-height:28px;padding:3px 10px;">🎲 掷骰移动</button>
      ${canOpenHere ? '<button type="button" class="btn btn-crimson btn-sm" id="inlineOpenBtn" style="margin-top:4px;min-height:28px;padding:3px 10px;">直接开谈</button>' : ''}
    `;
    dom.centerTurnHint.querySelector('#inlineRollBtn')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'roll_move' });
    });
    dom.centerTurnHint.querySelector('#inlineOpenBtn')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'open_deal' });
    });
  } else if (state.phase === 'post_roll' && state.turnSeat === mySeat) {
    dom.centerTurnHint.innerHTML = `
      已落至 #${BOARD_SPACES[state.markerIndex].number} ${escapeHtml(BOARD_SPACES[state.markerIndex].name)}
      <div style="display:flex;gap:5px;justify-content:center;flex-wrap:wrap;margin-top:4px;">
        <button type="button" class="btn btn-crimson btn-sm" id="inlineOpenPostBtn" style="min-height:28px;padding:3px 9px;">开启谈判</button>
        <button type="button" class="btn btn-navy btn-sm" id="inlineDrawBtn" style="min-height:28px;padding:3px 9px;">摸3张牌</button>
      </div>
    `;
    dom.centerTurnHint.querySelector('#inlineOpenPostBtn')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'open_deal' });
    });
    dom.centerTurnHint.querySelector('#inlineDrawBtn')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'draw_three' });
    });
  } else if (state.deal) {
    const boss = state.players[state.deal.bossSeat];
    dom.centerTurnHint.textContent = `谈判中：${boss?.name || ''} 主持 ${formatCash(state.deal.totalPot)} 大单`;
  } else if (state.phase === 'finished') {
    dom.centerTurnHint.textContent = '本局已收官';
  } else {
    dom.centerTurnHint.textContent = `等待 ${activePlayer?.name || ''} 行动…`;
  }
}

function renderInterruptSlot(state) {
  const mySeat = getMySeatIndex(state);
  const me = state.players[mySeat];

  if (state.phase === 'pending_stop' && state.pendingAction) {
    const pa = state.pendingAction;
    const actor = state.players[pa.actorSeat]?.name || '玩家';
    const hasPassed = pa.passedSeats.includes(mySeat);
    const stopCard = me?.hand.find((c) => c.type === 'stop') || null;
    const canStop = stopCard && mySeat >= 0 && mySeat !== pa.actorSeat;

    let headline = '⚡ 反制响应窗口';
    let desc = '';
    if (pa.type === 'boss') {
      headline = '👔 「我是大老板！」夺权';
      desc = `${actor} 试图夺取当前交易的大老板主持权。任意其他玩家可立刻拍出停止卡取消！`;
    } else if (pa.type === 'travel') {
      headline = '✈️ 旅行卡出差警告';
      const targetName = state.players[pa.targetOwnerSeat]?.name || '';
      desc = `${actor} 试图将 ${targetName} 的 ${CLANS[pa.targetClan]?.shortName || ''}${pa.targetSource === 'clan_card' ? '家族卡弃置' : '总裁送去度假'}。`;
    } else if (pa.type === 'recruit') {
      headline = '🤝 猎头招募挖角';
      const src = pa.fromSideboard ? '待招揽区' : `${state.players[pa.fromOwnerSeat]?.name || ''} 手中`;
      desc = `${actor} 打出 3 张招募卡，试图从 ${src} 永久签下 ${CLANS[pa.targetClan]?.fullName || ''}。`;
    }

    const remainSec = Math.max(0, (pa.expiresAt - Date.now()) / 1000).toFixed(1);
    const pct = Math.max(0, Math.min(100, ((pa.expiresAt - Date.now()) / PENDING_STOP_MS) * 100));

    dom.interruptSlot.className = 'interrupt-slot';
    dom.interruptSlot.innerHTML = `
      <div class="int-head">
        <span>${headline}</span>
        <span data-timer-label="pending">${remainSec}s</span>
      </div>
      <div class="int-timer-bar"><div class="int-timer-fill" data-timer-bar="pending" style="width:${pct}%"></div></div>
      <p class="int-desc">${escapeHtml(desc)}</p>
      <div class="int-actions">
        ${canStop ? '<button type="button" class="btn btn-crimson btn-sm" id="btnPlayStopNow">✋ 打出停止卡拦截！</button>' : ''}
        ${mySeat >= 0 && !hasPassed ? '<button type="button" class="btn btn-ink-outline btn-sm" id="btnPassPending">放行（不反制）</button>' : '<span class="neg-sec-sub">已表态，等待其他人…</span>'}
      </div>
    `;
    dom.interruptSlot.querySelector('#btnPlayStopNow')?.addEventListener('click', () => {
      if (stopCard) dispatchLocalAction({ action: 'play_stop', cardId: stopCard.id });
    });
    dom.interruptSlot.querySelector('#btnPassPending')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'pass_pending' });
    });
    return;
  }

  if (state.phase === 'closing_countdown' && state.deal) {
    const deal = state.deal;
    const hasPassed = deal.countdownPassedSeats.includes(mySeat);
    const remainSec = Math.max(0, (deal.countdownEndsAt - Date.now()) / 1000).toFixed(1);
    const pct = Math.max(0, Math.min(100, ((deal.countdownEndsAt - Date.now()) / CLOSING_COUNTDOWN_MS) * 100));

    dom.interruptSlot.className = 'interrupt-slot is-countdown';
    dom.interruptSlot.innerHTML = `
      <div class="int-head">
        <span>🔨 5 秒落槌倒计时</span>
        <span data-timer-label="closing">${remainSec}s</span>
      </div>
      <div class="int-timer-bar"><div class="int-timer-fill" data-timer-bar="closing" style="width:${pct}%"></div></div>
      <p class="int-desc">总盘 ${formatCash(deal.totalPot)} 即将成交分钱！现在仍可点选手牌打出「我是大老板!」、旅行卡或 3 张招募卡搅局。</p>
      <div class="int-actions">
        ${mySeat >= 0 && !hasPassed ? '<button type="button" class="btn btn-emerald btn-sm" id="btnPassCountdown">放行成交</button>' : '<span class="neg-sec-sub is-ok">已同意放行，等待落槌…</span>'}
      </div>
    `;
    dom.interruptSlot.querySelector('#btnPassCountdown')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'pass_countdown' });
    });
    return;
  }

  if (state.phase === 'endgame_roll' && state.endgameAudit) {
    const ea = state.endgameAudit;
    const roller = state.players[ea.rollerSeat];
    const isMe = ea.rollerSeat === mySeat;
    dom.interruptSlot.className = 'interrupt-slot is-endgame';
    dom.interruptSlot.innerHTML = `
      <div class="int-head">
        <span>🎲 第 ${ea.dealNumber} 笔终局判定骰</span>
        <span>${formatEndRollHint(ea.endRollMax)}</span>
      </div>
      <p class="int-desc">掷出 1 至 ${ea.endRollMax} 点将立刻结束商战并结算冠军；掷出更高点数则继续下一笔高额生意。</p>
      <div class="int-actions">
        ${isMe ? '<button type="button" class="btn btn-brass btn-lg btn-block" id="btnRollEndgame">🎲 掷出终局判定骰</button>' : `<span class="neg-sec-sub">等待 ${escapeHtml(roller?.name || '')} 掷骰…</span>`}
      </div>
    `;
    dom.interruptSlot.querySelector('#btnRollEndgame')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'roll_endgame' });
    });
    return;
  }

  if (state.phase === 'discard_excess') {
    const isMe = state.turnSeat === mySeat;
    const active = state.players[state.turnSeat];
    const excess = Math.max(0, (active?.handCount || 0) - HAND_LIMIT);
    dom.interruptSlot.className = 'interrupt-slot is-discard';
    dom.interruptSlot.innerHTML = `
      <div class="int-head">
        <span>🃏 手牌超出 ${HAND_LIMIT} 张上限</span>
        <span>需弃 ${excess} 张</span>
      </div>
      <p class="int-desc">${isMe ? `请在下方点选恰好 ${excess} 张手牌弃置（或先打出 3 张猎头招募卡）。` : `等待 ${escapeHtml(active?.name || '')} 弃置多余手牌…`}</p>
      ${isMe ? `<div class="int-actions"><button type="button" class="btn btn-navy btn-sm" id="btnConfirmDiscard" ${app.selectedCardIds.length === excess ? '' : 'disabled'}>确认弃置 (${app.selectedCardIds.length}/${excess})</button></div>` : ''}
    `;
    dom.interruptSlot.querySelector('#btnConfirmDiscard')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'discard_excess', cardIds: [...app.selectedCardIds] });
    });
    return;
  }

  dom.interruptSlot.className = 'interrupt-slot hidden';
  dom.interruptSlot.innerHTML = '';
}

function renderDesk(state) {
  dom.statusBanner.textContent = state.statusText || '商战进行中';
  renderInterruptSlot(state);

  const mySeat = getMySeatIndex(state);

  if (state.deal && (state.phase === 'negotiating' || state.phase === 'closing_countdown' || state.phase === 'pending_stop')) {
    renderNegotiationDesk(state, mySeat);
  } else {
    renderTurnDesk(state, mySeat);
  }

  renderCardTargetDrawer(state, mySeat);
  renderRecentLogs(state);
}

function renderTurnDesk(state, mySeat) {
  const showIdx = app.inspectedSpaceIndex !== null ? app.inspectedSpaceIndex : state.markerIndex;
  const sp = BOARD_SPACES[showIdx];
  const isMarker = showIdx === state.markerIndex;
  const closedNum = state.closedSpaces[sp.index];
  const tile = getActiveDealTile(state);
  const pot = sp.dividends * tile.sharePrice;
  const isMyTurn = state.turnSeat === mySeat && (state.phase === 'turn_start' || state.phase === 'post_roll');

  const mandHtml =
    sp.mandatoryClans.length > 0
      ? sp.mandatoryClans.map((c) => renderClanChip(c, { large: true })).join('')
      : '<span class="neg-sec-sub">无强制必选</span>';
  const optHtml =
    sp.optionalClans.length > 0
      ? sp.optionalClans.map((c) => renderClanChip(c, { optional: true, large: true })).join('')
      : '<span class="neg-sec-sub">无</span>';

  let actionsHtml = '';
  if (state.phase === 'turn_start' && isMyTurn) {
    const canOpenHere = state.closedSpaces[state.markerIndex] === null;
    actionsHtml = `
      <div class="turn-cta-grid">
        <div class="turn-cta-row">
          <button type="button" class="btn btn-crimson btn-lg" id="deskOpenDealBtn" ${canOpenHere ? '' : 'disabled'}>
            🔨 在此开启谈判
          </button>
          <button type="button" class="btn btn-brass btn-lg" id="deskRollMoveBtn">
            🎲 掷骰移动指示物
          </button>
        </div>
        <div class="neg-sec-sub">${canOpenHere ? '提示：直接开谈可立即担任大老板；掷骰移动后可改选摸 3 张影响力卡。' : '当前格子已成交，请先掷骰顺时针移动至未成交格子。'}</div>
      </div>
    `;
  } else if (state.phase === 'post_roll' && isMyTurn) {
    actionsHtml = `
      <div class="turn-cta-grid">
        <div class="turn-cta-row">
          <button type="button" class="btn btn-crimson btn-lg" id="deskOpenDealBtn">
            🔨 开启这笔生意
          </button>
          <button type="button" class="btn btn-navy btn-lg" id="deskDrawThreeBtn">
            🃏 摸 3 张卡结束回合
          </button>
        </div>
        <div class="neg-sec-sub">手牌上限 12 张，若集齐 3 张猎头招募卡可直接点选手牌发动挖角。</div>
      </div>
    `;
  } else if (state.phase === 'finished') {
    actionsHtml = '<button type="button" class="btn btn-brass btn-lg btn-block" id="deskOpenResultBtn">查看最终资产排行</button>';
  } else {
    const actorName = state.players[state.turnSeat]?.name || '玩家';
    actionsHtml = `<div class="guest-notice">当前由 <strong>${escapeHtml(actorName)}</strong> 决定移动或开谈…</div>`;
  }

  dom.deskBody.innerHTML = `
    <div class="space-brief-card">
      <div class="sb-top">
        <div>
          <h3 class="sb-title">#${sp.number} ${escapeHtml(sp.name)} ${isMarker ? '（当前 $）' : '（预览）'}</h3>
          <div class="sb-meta">${closedNum !== null ? `已于第 ${closedNum} 笔成交封盘` : `${sp.dividends} 股 × ${formatCash(tile.sharePrice)}/股 · 需凑齐 ${sp.requiredCount} 个财团`}</div>
        </div>
        <span class="sb-pot">${closedNum !== null ? '已封盘' : `总盘 ${formatCash(pot)}`}</span>
      </div>
      <div class="sb-clan-line"><span>必选财团：</span>${mandHtml}</div>
      <div class="sb-clan-line"><span>可选财团池：</span>${optHtml}</div>
      ${!isMarker ? '<button type="button" class="link-btn" id="btnResetInspect" style="align-self:flex-start;">回到当前金钱指示物格子</button>' : ''}
    </div>
    ${actionsHtml}
  `;

  dom.deskBody.querySelector('#deskOpenDealBtn')?.addEventListener('click', () => {
    app.inspectedSpaceIndex = null;
    dispatchLocalAction({ action: 'open_deal' });
  });
  dom.deskBody.querySelector('#deskRollMoveBtn')?.addEventListener('click', () => {
    app.inspectedSpaceIndex = null;
    dispatchLocalAction({ action: 'roll_move' });
  });
  dom.deskBody.querySelector('#deskDrawThreeBtn')?.addEventListener('click', () => {
    app.inspectedSpaceIndex = null;
    dispatchLocalAction({ action: 'draw_three' });
  });
  dom.deskBody.querySelector('#btnResetInspect')?.addEventListener('click', () => {
    app.inspectedSpaceIndex = null;
    renderDesk(app.viewState);
  });
  dom.deskBody.querySelector('#deskOpenResultBtn')?.addEventListener('click', () => {
    dom.resultModal.classList.remove('hidden');
  });
}

function renderNegotiationDesk(state, mySeat) {
  const deal = state.deal;
  const sp = BOARD_SPACES[deal.spaceIndex];
  const isBoss = mySeat === deal.bossSeat;
  const canEdit = isBoss && state.phase === 'negotiating';
  const available = getAvailableRepsForDeal(state);
  const check = validateDealRoster(state);
  const selectedSet = new Set(deal.selectedRepIds);
  const bossName = state.players[deal.bossSeat]?.name || '';

  // 1. 代表席位选择器
  const repButtonsHtml = available
    .map((rep) => {
      const isSel = selectedSet.has(rep.repId);
      const owner = state.players[rep.ownerSeat]?.name || '';
      const badge = rep.source === 'clan_card' ? '家族卡' : '总裁';
      return `
        <button
          type="button"
          class="rep-btn${isSel ? ' is-selected' : ''}"
          data-rep-id="${escapeHtml(rep.repId)}"
          data-rep-clan="${rep.clan}"
          ${canEdit ? '' : 'disabled'}
        >
          ${renderClanChip(rep.clan, { optional: !rep.isMandatory })}
          <span>${escapeHtml(owner)}</span>
          <span class="neg-sec-sub">${badge}</span>
          ${isSel ? '<span>✓</span>' : ''}
        </button>
      `;
    })
    .join('');

  const missingHtml = check.missingMandatory
    .map((c) => {
      const isTravel = deal.travelingClans.includes(c);
      const isSide = state.sideboardClans.includes(c);
      const hint = isTravel ? '度假中' : isSide ? '待招揽' : '缺代表';
      return `<span class="rep-missing-tag">缺 ${CLANS[c].shortName} (${hint})</span>`;
    })
    .join('');

  // 2. 分红协议表（大老板份额自动配平）
  const payoutRowsHtml = state.players
    .map((p, idx) => {
      const amt = deal.payouts[idx] || 0;
      const rowIsBoss = idx === deal.bossSeat;
      const rowIsPartner = check.partnerSeats.includes(idx);

      let roleBadge = '<span class="pr-role outsider">场外</span>';
      if (rowIsBoss) {
        roleBadge = '<span class="pr-role boss">大老板</span>';
      } else if (rowIsPartner) {
        if (deal.approvals[idx]) roleBadge = '<span class="pr-role partner-ok">✅已同意</span>';
        else if (deal.counterOffers[idx]) roleBadge = `<span class="pr-role partner-ask">要 ${formatCash(deal.counterOffers[idx])}</span>`;
        else roleBadge = '<span class="pr-role partner-wait">待表态</span>';
      }

      const controls =
        canEdit && !rowIsBoss
          ? `
            <button type="button" class="step-btn" data-step-seat="${idx}" data-step-delta="-1" ${amt <= 0 ? 'disabled' : ''} aria-label="减少 ${escapeHtml(p.name)} 100万">−</button>
            <span class="pr-amount">${formatCash(amt)}</span>
            <button type="button" class="step-btn" data-step-seat="${idx}" data-step-delta="1" ${(deal.payouts[deal.bossSeat] || 0) <= 0 ? 'disabled' : ''} aria-label="增加 ${escapeHtml(p.name)} 100万">+</button>
          `
          : `<span class="pr-amount">${formatCash(amt)}</span>`;

      return `
        <div class="payout-row${rowIsBoss ? ' is-boss-row' : rowIsPartner ? ' is-partner-row' : ''}">
          <div class="pr-info">
            <span>${escapeHtml(p.avatar)}</span>
            <span class="pr-name">${escapeHtml(p.name)}${idx === mySeat ? '(我)' : ''}</span>
            ${roleBadge}
          </div>
          <div class="pr-controls">${controls}</div>
        </div>
      `;
    })
    .join('');

  // 3. 底部核心操作按钮
  let actionBarHtml = '';
  if (state.phase === 'negotiating') {
    if (isBoss) {
      const allApproved = check.complete && check.partnerSeats.every((s) => Boolean(deal.approvals[s]));
      const closeLabel = !check.complete
        ? check.reason
        : allApproved
          ? '🔨 拍板成交（5秒倒计时）'
          : `等待 ${check.partnerSeats.filter((s) => !deal.approvals[s]).length} 位合伙人同意`;
      actionBarHtml = `
        <div class="neg-actions">
          <button type="button" class="btn btn-emerald btn-lg" id="btnBossClose" style="flex:1;" ${allApproved ? '' : 'disabled'}>
            ${escapeHtml(closeLabel)}
          </button>
          <button type="button" class="btn btn-ink-outline btn-sm" id="btnEvenSplit">均分</button>
          <button type="button" class="btn btn-ink-outline btn-sm" id="btnFailDeal">放弃流局</button>
        </div>
      `;
    } else if (check.partnerSeats.includes(mySeat)) {
      const myOffer = deal.payouts[mySeat] || 0;
      const myApproved = Boolean(deal.approvals[mySeat]);
      const suggestAsks = [...new Set([
        Math.min(deal.totalPot, Math.max(1, myOffer + 1)),
        Math.min(deal.totalPot, Math.max(2, myOffer + 2)),
        Math.min(deal.totalPot, Math.ceil(deal.totalPot / Math.max(2, check.partnerSeats.length + 1))),
      ])].filter((v) => v > myOffer && v <= deal.totalPot).sort((a, b) => a - b);

      actionBarHtml = `
        <div class="neg-actions">
          <button type="button" class="btn ${myApproved ? 'btn-ink-outline' : 'btn-emerald'} btn-lg" id="btnToggleApprove" style="flex:1;">
            ${myApproved ? '撤回同意' : `✅ 同意分红 (${formatCash(myOffer)})`}
          </button>
        </div>
        ${suggestAsks.length > 0 ? `
          <div class="counter-chips">
            <span class="neg-sec-sub">喊价加钱：</span>
            ${suggestAsks.map((v) => `<button type="button" class="chip-action-btn" data-counter-ask="${v}">要 ${formatCash(v)}</button>`).join('')}
          </div>
        ` : ''}
      `;
    } else {
      actionBarHtml = `
        <div class="neg-sec-sub">你目前在场外：可点选手牌打出家族卡入局、旅行卡踢人、3 张招募卡挖角，或直接拍出「我是大老板!」夺权。</div>
      `;
    }
  }

  dom.deskBody.innerHTML = `
    <div class="space-brief-card" style="padding:8px 10px;gap:4px;">
      <div class="sb-top">
        <div>
          <h3 class="sb-title" style="font-size:14.5px;">#${sp.number} ${escapeHtml(sp.name)} · 👔 ${escapeHtml(bossName)}</h3>
          <div class="sb-meta">第 ${deal.dealNumber} 笔 · ${deal.dividends} 股 × ${formatCash(deal.sharePrice)}/股 · 需 ${sp.requiredCount} 个财团</div>
        </div>
        <span class="sb-pot" style="font-size:14px;">总盘 ${formatCash(deal.totalPot)}</span>
      </div>
    </div>

    <div class="neg-section">
      <div class="neg-sec-head">
        <span>合作财团名单（${deal.selectedRepIds.length}/${sp.requiredCount}）</span>
        <span class="neg-sec-sub ${check.complete ? 'is-ok' : 'is-warn'}">${check.complete ? '名单已齐' : escapeHtml(check.reason)}</span>
      </div>
      <div class="rep-chip-grid">
        ${repButtonsHtml || '<span class="neg-sec-sub">暂无可用代表</span>'}
        ${missingHtml}
      </div>
    </div>

    <div class="neg-section">
      <div class="neg-sec-head">
        <span>分红分配协议</span>
        <span class="neg-sec-sub">每次 ±100万，自动与大老板配平</span>
      </div>
      <div class="payout-list">${payoutRowsHtml}</div>
    </div>

    <div class="neg-sticky-actions">${actionBarHtml}</div>
  `;

  if (canEdit) {
    dom.deskBody.querySelectorAll('.rep-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const repId = btn.dataset.repId;
        const repClan = btn.dataset.repClan;
        const availMap = new Map(getAvailableRepsForDeal(state).map((r) => [r.repId, r]));
        let next = [...deal.selectedRepIds];
        if (next.includes(repId)) {
          next = next.filter((id) => id !== repId);
        } else {
          // 替换同一家族的旧代表
          next = next.filter((id) => availMap.get(id)?.clan !== repClan);
          if (next.length >= sp.requiredCount) {
            // 若已满额，尝试先移出最后一个可选财团
            const dropIdx = next.findIndex((id) => {
              const r = availMap.get(id);
              return r && !r.isMandatory;
            });
            if (dropIdx >= 0) next.splice(dropIdx, 1);
            else {
              showToast(`最多选择 ${sp.requiredCount} 个财团，请先取消一个`, 'warn');
              return;
            }
          }
          next.push(repId);
        }
        sfx.play('select');
        dispatchLocalAction({ action: 'update_proposal', selectedRepIds: next });
      });
    });

    dom.deskBody.querySelectorAll('.step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const seat = Number.parseInt(btn.dataset.stepSeat, 10);
        const delta = Number.parseInt(btn.dataset.stepDelta, 10);
        const nextPayouts = transferBossPayout(deal.payouts, deal.bossSeat, seat, delta);
        sfx.play('tap');
        dispatchLocalAction({ action: 'update_proposal', payouts: nextPayouts });
      });
    });

    dom.deskBody.querySelector('#btnEvenSplit')?.addEventListener('click', () => {
      const even = buildDefaultPayouts(state, deal.bossSeat, deal.selectedRepIds, deal.totalPot, 'even');
      sfx.play('select');
      dispatchLocalAction({ action: 'update_proposal', payouts: even });
    });

    dom.deskBody.querySelector('#btnBossClose')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'boss_confirm_close' });
    });

    dom.deskBody.querySelector('#btnFailDeal')?.addEventListener('click', () => {
      dispatchLocalAction({ action: 'fail_deal' });
    });
  }

  dom.deskBody.querySelector('#btnToggleApprove')?.addEventListener('click', () => {
    const cur = Boolean(deal.approvals[mySeat]);
    dispatchLocalAction({ action: 'approve_deal', approved: !cur });
  });

  dom.deskBody.querySelectorAll('[data-counter-ask]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ask = Number.parseInt(btn.dataset.counterAsk, 10);
      dispatchLocalAction({ action: 'counter_offer', askAmount: ask });
    });
  });
}

function renderCardTargetDrawer(state, mySeat) {
  if (mySeat < 0 || state.phase === 'discard_excess' || app.selectedCardIds.length === 0) {
    dom.cardTargetDrawer.classList.add('hidden');
    dom.cardTargetDrawer.innerHTML = '';
    return;
  }

  const me = state.players[mySeat];
  const cards = app.selectedCardIds
    .map((id) => me.hand.find((c) => c.id === id))
    .filter(Boolean);
  if (cards.length === 0) {
    dom.cardTargetDrawer.classList.add('hidden');
    dom.cardTargetDrawer.innerHTML = '';
    return;
  }

  const primary = cards[0];
  let title = cardLabel(primary);
  let desc = '';
  let targetsHtml = '';

  const inDeal = state.phase === 'negotiating' || state.phase === 'closing_countdown';

  if (primary.type === 'boss') {
    if (inDeal && state.deal && mySeat !== state.deal.bossSeat) {
      desc = '立即拍桌夺取当前交易的大老板主持权并重新拟定分红方案（可被停止卡反制）。';
      targetsHtml = '<button type="button" class="btn btn-crimson btn-sm" id="ctdConfirmBoss">👔 拍出「我是大老板！」</button>';
    } else {
      desc = state.deal?.bossSeat === mySeat ? '你已经是当前大老板了。' : '需在他人主持交易谈判或倒计时期间打出。';
    }
  } else if (primary.type === 'stop') {
    if (state.phase === 'pending_stop' && state.pendingAction && state.pendingAction.actorSeat !== mySeat) {
      desc = '立即拦截当前待结算的旅行卡、招募卡或夺权卡！';
      targetsHtml = '<button type="button" class="btn btn-crimson btn-sm" id="ctdConfirmStop">✋ 确认打出停止卡</button>';
    } else {
      desc = '停止卡仅在他人打出旅行、招募或夺权卡的反制窗口内触发。';
    }
  } else if (primary.type === 'clan') {
    if (state.phase === 'negotiating' && state.deal) {
      const sp = BOARD_SPACES[state.deal.spaceIndex];
      if (getSpaceClans(sp).includes(primary.clan)) {
        desc = `将 ${CLANS[primary.clan].shortName} 家族代表派到桌面参与本轮交易竞争。若未入选或流局会退回手牌。`;
        targetsHtml = `<button type="button" class="btn btn-emerald btn-sm" id="ctdConfirmClan">🏛️ 派出 ${CLANS[primary.clan].shortName} 家族入局</button>`;
      } else {
        desc = `当前生意 #${sp.number} ${sp.name} 不需要 ${CLANS[primary.clan].shortName} 财团。`;
      }
    } else {
      desc = '家族卡只能在交易谈判阶段打出。';
    }
  } else if (primary.type === 'travel') {
    if (inDeal && state.deal) {
      const valid = getValidTravelTargets(state, primary.clan);
      if (valid.length > 0) {
        desc = '选择 1 位要送去本轮度假的总裁，或直接打掉桌面家族卡：';
        targetsHtml = valid
          .map((t) => {
            const ownerName = state.players[t.ownerSeat]?.name || '';
            const kind = t.source === 'clan_card' ? '家族卡(弃置)' : '总裁(本轮离席)';
            return `<button type="button" class="ctd-target-btn" data-travel-target="${escapeHtml(t.repId)}">✈️ ${CLANS[t.clan].shortName} · ${escapeHtml(ownerName)} ${kind}</button>`;
          })
          .join('');
      } else {
        desc = '当前没有可被这张旅行卡送走的目标。';
      }
    } else {
      desc = '旅行卡需在交易谈判或落槌倒计时期间打出。';
    }
  } else if (primary.type === 'recruit') {
    const recruitCount = cards.filter((c) => c.type === 'recruit').length;
    const totalRecruits = me.hand.filter((c) => c.type === 'recruit').length;
    title = `猎头招募卡（已选 ${recruitCount}/3）`;
    const canRecruitNow =
      inDeal ||
      ((state.phase === 'turn_start' || state.phase === 'post_roll') && state.turnSeat === mySeat);
    if (totalRecruits < 3) {
      desc = `你当前只有 ${totalRecruits} 张招募卡，必须凑齐 3 张才能永久招募 1 位财团总裁。`;
    } else if (!canRecruitNow) {
      desc = '非谈判期间仅轮到自己回合时可以发动猎头招募。';
    } else {
      const targets = getValidRecruitTargets(state, mySeat);
      desc =
        state.sideboardClans.length > 0
          ? '规则：待招揽区有牌时必须优先招募无主财团总裁。请选择：'
          : '选择 1 位要从其他玩家手中永久签下的财团总裁：';
      targetsHtml = targets
        .map((t) => {
          const fromText = t.fromSideboard ? '待招揽区' : state.players[t.ownerSeat]?.name || '';
          return `<button type="button" class="ctd-target-btn" data-recruit-clan="${t.clan}">🤝 ${CLANS[t.clan].fullName} (${escapeHtml(fromText)})</button>`;
        })
        .join('');
    }
  }

  dom.cardTargetDrawer.classList.remove('hidden');
  dom.cardTargetDrawer.innerHTML = `
    <div class="ctd-head">
      <span>${escapeHtml(title)}</span>
      <button type="button" class="hud-btn hud-btn-compact" id="ctdCloseBtn">取消</button>
    </div>
    <p class="ctd-desc">${escapeHtml(desc)}</p>
    ${targetsHtml ? `<div class="ctd-targets">${targetsHtml}</div>` : ''}
  `;

  dom.cardTargetDrawer.querySelector('#ctdCloseBtn')?.addEventListener('click', () => {
    app.selectedCardIds = [];
    renderCardTargetDrawer(app.viewState, mySeat);
    renderSelfDock(app.viewState);
  });
  dom.cardTargetDrawer.querySelector('#ctdConfirmBoss')?.addEventListener('click', () => {
    dispatchLocalAction({ action: 'play_boss', cardId: primary.id });
  });
  dom.cardTargetDrawer.querySelector('#ctdConfirmStop')?.addEventListener('click', () => {
    dispatchLocalAction({ action: 'play_stop', cardId: primary.id });
  });
  dom.cardTargetDrawer.querySelector('#ctdConfirmClan')?.addEventListener('click', () => {
    dispatchLocalAction({ action: 'play_clan', cardId: primary.id });
  });
  dom.cardTargetDrawer.querySelectorAll('[data-travel-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      dispatchLocalAction({
        action: 'play_travel',
        cardId: primary.id,
        targetRepId: btn.dataset.travelTarget,
      });
    });
  });
  dom.cardTargetDrawer.querySelectorAll('[data-recruit-clan]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const triple = cards.filter((c) => c.type === 'recruit').slice(0, 3).map((c) => c.id);
      if (triple.length < 3) {
        const auto = me.hand.filter((c) => c.type === 'recruit').slice(0, 3).map((c) => c.id);
        dispatchLocalAction({ action: 'play_recruit', cardIds: auto, targetClan: btn.dataset.recruitClan });
      } else {
        dispatchLocalAction({ action: 'play_recruit', cardIds: triple, targetClan: btn.dataset.recruitClan });
      }
    });
  });
}

function renderRecentLogs(state) {
  const logs = [...(state.recentLogs || [])].reverse();
  dom.recentLogList.innerHTML = logs
    .map((item) => `<li class="log-${escapeHtml(item.kind || 'info')}">${escapeHtml(item.text)}</li>`)
    .join('');
}

function isCardPlayableNow(state, mySeat, card) {
  if (!state || mySeat < 0) return false;
  const me = state.players[mySeat];
  const inDeal = state.phase === 'negotiating' || state.phase === 'closing_countdown';
  if (state.phase === 'discard_excess') return state.turnSeat === mySeat;
  if (card.type === 'stop') {
    return state.phase === 'pending_stop' && state.pendingAction && state.pendingAction.actorSeat !== mySeat;
  }
  if (card.type === 'boss') {
    return inDeal && state.deal && state.deal.bossSeat !== mySeat;
  }
  if (card.type === 'travel') {
    return inDeal && state.deal && getValidTravelTargets(state, card.clan).length > 0;
  }
  if (card.type === 'clan') {
    if (state.phase !== 'negotiating' || !state.deal) return false;
    return getSpaceClans(BOARD_SPACES[state.deal.spaceIndex]).includes(card.clan);
  }
  if (card.type === 'recruit') {
    const count = me.hand.filter((c) => c.type === 'recruit').length;
    if (count < 3) return false;
    return inDeal || ((state.phase === 'turn_start' || state.phase === 'post_roll') && state.turnSeat === mySeat);
  }
  return false;
}

function renderSelfDock(state) {
  const mySeat = getMySeatIndex(state);
  const me = state.players[mySeat];
  if (!me) return;

  const traveling = new Set(state.deal?.travelingClans || []);
  dom.selfAvatar.textContent = me.avatar;
  dom.selfName.textContent = me.name;
  dom.selfBossBadge.classList.toggle('hidden', !(state.deal && state.deal.bossSeat === mySeat));
  dom.selfCashText.textContent = `💰 ${formatCash(me.cash)}`;
  dom.selfHandCount.textContent = `${me.hand.length} / ${HAND_LIMIT} 张`;

  dom.selfClansRow.innerHTML =
    '<span>我的财团:</span>' +
    (me.ownedClans.length > 0
      ? me.ownedClans.map((c) => renderClanChip(c, { traveling: traveling.has(c), large: true })).join('')
      : '<span style="opacity:0.7;">暂无（可集 3 张招募卡签下）</span>');

  const recruitTotal = me.hand.filter((c) => c.type === 'recruit').length;
  if (state.phase === 'discard_excess' && state.turnSeat === mySeat) {
    const need = me.hand.length - HAND_LIMIT;
    dom.handActionHint.innerHTML = `<span>请点选 ${need} 张手牌弃置（已选 ${app.selectedCardIds.length}/${need}）</span>`;
  } else if (recruitTotal >= 3) {
    dom.handActionHint.innerHTML = `<span>✨ 你已集齐 ${recruitTotal} 张猎头招募卡，点击任意招募卡即可挖角！</span>`;
  } else {
    dom.handActionHint.innerHTML = '<span>点选手牌打出行动卡（高亮卡牌当前可用）</span>';
  }

  dom.handContainer.innerHTML = '';
  if (me.hand.length === 0) {
    dom.handContainer.innerHTML = '<div class="hand-empty">暂无影响力手牌，下回合掷骰移动后可摸 3 张</div>';
    return;
  }

  const selSet = new Set(app.selectedCardIds);
  for (const card of me.hand) {
    const playable = isCardPlayableNow(state, mySeat, card);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = [
      'inf-card',
      `type-${card.type}`,
      card.clan ? `is-${card.clan} has-clan` : 'is-wild',
      selSet.has(card.id) ? 'is-selected' : '',
      playable ? 'is-playable' : 'is-dim',
    ]
      .filter(Boolean)
      .join(' ');

    let top = '';
    let glyph = '🃏';
    let name = '';
    let sub = '';
    if (card.type === 'boss') {
      top = 'I\'M THE';
      glyph = '👔';
      name = '我是大老板';
      sub = '夺取主持权';
    } else if (card.type === 'stop') {
      top = 'STOP!';
      glyph = '✋';
      name = '停止卡';
      sub = '反制拦截';
    } else if (card.type === 'recruit') {
      top = '3张一组';
      glyph = '🤝';
      name = '猎头招募';
      sub = '永久签总裁';
    } else if (card.type === 'travel') {
      top = card.clan ? `${CLANS[card.clan].shortName} 专属` : '任意财团';
      glyph = '✈️';
      name = card.clan ? '旅行出差' : '通用旅行';
      sub = '送离本轮';
    } else if (card.type === 'clan') {
      top = `${CLANS[card.clan].shortName} 家族`;
      glyph = '🏛️';
      name = CLANS[card.clan].shortName;
      sub = '临时入局';
    }

    btn.innerHTML = `
      <span class="ic-top">${escapeHtml(top)}</span>
      <span class="ic-glyph" aria-hidden="true">${glyph}</span>
      <span class="ic-name">${escapeHtml(name)}</span>
      <span class="ic-sub">${escapeHtml(sub)}</span>
    `;

    btn.addEventListener('click', () => handleHandCardClick(card));
    dom.handContainer.appendChild(btn);
  }
}

function handleHandCardClick(card) {
  const state = app.viewState;
  if (!state) return;
  const mySeat = getMySeatIndex(state);
  if (mySeat < 0) return;
  const me = state.players[mySeat];

  sfx.play('select');

  // 超限弃牌模式：多选切换
  if (state.phase === 'discard_excess' && state.turnSeat === mySeat) {
    const need = me.hand.length - HAND_LIMIT;
    if (app.selectedCardIds.includes(card.id)) {
      app.selectedCardIds = app.selectedCardIds.filter((id) => id !== card.id);
    } else {
      if (app.selectedCardIds.length >= need) {
        app.selectedCardIds.shift();
      }
      app.selectedCardIds.push(card.id);
    }
    renderInterruptSlot(state);
    renderSelfDock(state);
    return;
  }

  // 点选招募卡自动凑满 3 张
  if (card.type === 'recruit') {
    if (app.selectedCardIds.includes(card.id)) {
      app.selectedCardIds = [];
    } else {
      const recruits = me.hand.filter((c) => c.type === 'recruit');
      app.selectedCardIds = recruits.slice(0, 3).map((c) => c.id);
      if (window.innerWidth < 980) setMobilePane('desk');
    }
    renderCardTargetDrawer(state, mySeat);
    renderSelfDock(state);
    return;
  }

  // 其他卡牌单选切换
  if (app.selectedCardIds.length === 1 && app.selectedCardIds[0] === card.id) {
    app.selectedCardIds = [];
  } else {
    app.selectedCardIds = [card.id];
    if (window.innerWidth < 980) setMobilePane('desk');
  }
  renderCardTargetDrawer(state, mySeat);
  renderSelfDock(state);
}

function renderResultModal(state) {
  if (state.phase !== 'finished' || !state.matchSummary) {
    dom.resultModal.classList.add('hidden');
    return;
  }

  const sum = state.matchSummary;
  const mySeat = getMySeatIndex(state);
  const iWon = sum.winnerSeats.includes(mySeat);
  dom.resultTitle.textContent = iWon ? '🏆 恭喜！你是真正的大老板' : '商战正式收官';
  dom.resultSubtitle.textContent = sum.reason;

  const meta = [
    `<span class="account-stat-chip">成交笔数 <strong>${sum.dealsCompleted}/${TOTAL_DEAL_TILES}</strong></span>`,
    `<span class="account-stat-chip">冠军资产 <strong>${formatCash(sum.topCash)}</strong></span>`,
  ];
  if (sum.endDie) {
    meta.push(`<span class="account-stat-chip">终局骰子 <strong>🎲 ${sum.endDie} 点</strong></span>`);
  }
  dom.resultMetaRow.innerHTML = meta.join('');

  const medals = ['🥇', '🥈', '🥉'];
  dom.resultList.innerHTML = sum.rankings
    .map((r, i) => {
      const isWin = sum.winnerSeats.includes(r.seatIndex);
      const clanStr = r.ownedClans.map((c) => CLANS[c].shortName).join(' ') || '无总裁';
      return `
        <li class="result-row${isWin ? ' is-winner' : ''}">
          <div class="rr-left">
            <span class="rr-rank">${medals[i] || `#${i + 1}`}</span>
            <span style="font-size:20px;">${escapeHtml(r.avatar)}</span>
            <div>
              <div class="rr-name">${escapeHtml(r.name)}${r.seatIndex === mySeat ? ' (我)' : ''}</div>
              <div class="rr-sub">成交 ${r.dealsWon} 笔 · 主持 ${r.dealsBossCount} 笔 · ${escapeHtml(clanStr)}</div>
            </div>
          </div>
          <span class="rr-cash">${formatCash(r.cash)}</span>
        </li>
      `;
    })
    .join('');

  if (app.isHost) {
    dom.resultActions.classList.remove('hidden');
    dom.guestResultWait.classList.add('hidden');
  } else {
    dom.resultActions.classList.add('hidden');
    dom.guestResultWait.classList.remove('hidden');
  }

  dom.resultModal.classList.remove('hidden');
}

function ensureTimerLoop() {
  if (app.timerRaf) {
    cancelAnimationFrame(app.timerRaf);
    app.timerRaf = null;
  }
  const state = app.viewState;
  if (!state) return;
  if (state.phase !== 'pending_stop' && state.phase !== 'closing_countdown') return;

  const tick = () => {
    const s = app.viewState;
    if (!s) return;
    if (s.phase === 'pending_stop' && s.pendingAction) {
      const leftMs = Math.max(0, s.pendingAction.expiresAt - Date.now());
      const lbl = dom.interruptSlot.querySelector('[data-timer-label="pending"]');
      const bar = dom.interruptSlot.querySelector('[data-timer-bar="pending"]');
      if (lbl) lbl.textContent = `${(leftMs / 1000).toFixed(1)}s`;
      if (bar) bar.style.width = `${Math.min(100, (leftMs / PENDING_STOP_MS) * 100)}%`;
      if (leftMs > 0) app.timerRaf = requestAnimationFrame(tick);
    } else if (s.phase === 'closing_countdown' && s.deal) {
      const leftMs = Math.max(0, s.deal.countdownEndsAt - Date.now());
      const lbl = dom.interruptSlot.querySelector('[data-timer-label="closing"]');
      const bar = dom.interruptSlot.querySelector('[data-timer-bar="closing"]');
      if (lbl) lbl.textContent = `${(leftMs / 1000).toFixed(1)}s`;
      if (bar) bar.style.width = `${Math.min(100, (leftMs / CLOSING_COUNTDOWN_MS) * 100)}%`;
      if (leftMs > 0) app.timerRaf = requestAnimationFrame(tick);
    }
  };
  app.timerRaf = requestAnimationFrame(tick);
}

/* ============================================================================
 * EVENT WIRING & BOOTSTRAP
 * ========================================================================== */

function bindEvents() {
  dom.soloSeatToggle.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      app.soloSeatCount = Number.parseInt(btn.dataset.seats, 10) || 4;
      dom.soloSeatToggle.querySelectorAll('.mode-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      sfx.play('tap');
    });
  });

  dom.createRoomBtn.addEventListener('click', () => {
    sfx.play('tap');
    createOnlineRoom();
  });

  dom.joinRoomBtn.addEventListener('click', () => {
    sfx.play('tap');
    joinOnlineRoom(dom.roomCodeInput.value);
  });

  dom.roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      joinOnlineRoom(dom.roomCodeInput.value);
    }
  });

  dom.roomCodeInput.addEventListener('input', () => {
    dom.roomCodeInput.value = normalizeRoomCode(dom.roomCodeInput.value);
  });

  dom.soloPlayBtn.addEventListener('click', () => {
    sfx.play('tap');
    startSoloMatch(app.soloSeatCount);
  });

  const openRules = () => {
    sfx.play('tap');
    dom.rulesModal.classList.remove('hidden');
  };
  dom.openRulesHomeBtn.addEventListener('click', openRules);
  dom.lobbyRulesBtn.addEventListener('click', openRules);
  dom.tableRulesBtn.addEventListener('click', openRules);
  dom.closeRulesBtn.addEventListener('click', () => {
    sfx.play('tap');
    dom.rulesModal.classList.add('hidden');
  });
  dom.rulesModal.addEventListener('click', (e) => {
    if (e.target === dom.rulesModal) dom.rulesModal.classList.add('hidden');
  });

  dom.openNetHomeBtn.addEventListener('click', () => {
    sfx.play('tap');
    dom.customBrokerInput.value = app.customBroker;
    dom.netModal.classList.remove('hidden');
  });
  dom.closeNetBtn.addEventListener('click', () => {
    dom.netModal.classList.add('hidden');
  });
  dom.netModal.addEventListener('click', (e) => {
    if (e.target === dom.netModal) dom.netModal.classList.add('hidden');
  });
  dom.clearBrokerBtn.addEventListener('click', () => {
    app.customBroker = '';
    dom.customBrokerInput.value = '';
    saveBroker('');
    showToast('已恢复默认联机中继', 'success');
  });
  dom.saveBrokerBtn.addEventListener('click', () => {
    const val = dom.customBrokerInput.value.trim();
    if (val && !/^wss?:\/\//i.test(val)) {
      showToast('请输入以 wss:// 或 ws:// 开头的地址', 'warn');
      return;
    }
    app.customBroker = val;
    saveBroker(val);
    dom.netModal.classList.add('hidden');
    showToast('联机通道设置已保存', 'success');
  });

  const toggleSound = () => {
    sfx.toggleMute();
    syncSoundButtons();
  };
  dom.muteHomeBtn.addEventListener('click', toggleSound);
  dom.tableSoundBtn.addEventListener('click', toggleSound);

  dom.botSpeedBtn.addEventListener('click', () => {
    const idx = BOT_PACE_ORDER.indexOf(app.botPace);
    app.botPace = BOT_PACE_ORDER[(idx + 1) % BOT_PACE_ORDER.length];
    syncPaceButton();
    authManager.updateLocalProfile({ botPace: app.botPace });
    sfx.play('tap');
    showToast(`电脑节奏已切换为：${BOT_PACES[app.botPace].name}`);
  });

  // Lobby buttons
  dom.leaveLobbyBtn.addEventListener('click', () => {
    sfx.play('tap');
    teardownRoom();
    showScreen('home');
  });
  dom.copyInviteBtn.addEventListener('click', () => {
    copyText(buildInviteUrl(), '邀请链接已复制，发给好友即可直连');
  });
  dom.copyCodeBtn.addEventListener('click', () => {
    copyText(app.roomCode, `房号 ${app.roomCode} 已复制`);
  });
  dom.addBotBtn.addEventListener('click', () => {
    if (!app.isHost || app.lobbySeats.length >= MAX_PLAYERS) return;
    sfx.play('tap');
    app.lobbySeats.push(makeBotSeat(app.lobbySeats));
    renderLobby();
    broadcastLobby();
  });
  dom.removeBotBtn.addEventListener('click', () => {
    if (!app.isHost) return;
    for (let i = app.lobbySeats.length - 1; i >= 0; i -= 1) {
      if (app.lobbySeats[i].isBot) {
        app.lobbySeats.splice(i, 1);
        sfx.play('tap');
        renderLobby();
        broadcastLobby();
        break;
      }
    }
  });
  dom.startMatchBtn.addEventListener('click', () => {
    if (!app.isHost || app.lobbySeats.length < MIN_PLAYERS) return;
    sfx.play('round_start');
    app.hostState = createMatchState({
      roomCode: app.roomCode,
      hostId: app.playerId,
      seats: app.lobbySeats,
      mode: 'online',
    });
    startMatch(app.hostState);
    showScreen('table');
    broadcastHostState();
    scheduleHostAutomation();
  });

  // Table buttons
  dom.exitTableBtn.addEventListener('click', () => {
    sfx.play('tap');
    teardownRoom();
    showScreen('home');
  });
  dom.tableRoomBtn.addEventListener('click', () => {
    if (app.isSolo) {
      showToast('当前为单人离线局');
      return;
    }
    copyText(buildInviteUrl(), `房号 ${app.roomCode} 邀请链接已复制`);
  });

  dom.mobileViewSwitch.querySelectorAll('.mview-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.play('tap');
      setMobilePane(btn.dataset.pane);
    });
  });

  dom.tableEmojiToggleBtn.addEventListener('click', () => {
    const open = dom.tableEmojiBar.classList.toggle('hidden');
    dom.tableEmojiToggleBtn.setAttribute('aria-expanded', open ? 'false' : 'true');
    sfx.play('tap');
  });

  dom.tableEmojiBar.querySelectorAll('.bark-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendQuickBark(btn.dataset.bark));
  });

  // Result modal buttons
  dom.nextMatchBtn.addEventListener('click', () => {
    if (!app.isHost || !app.hostState) return;
    dom.resultModal.classList.add('hidden');
    app.selectedCardIds = [];
    app.inspectedSpaceIndex = null;
    app.recordedMatchKey = '';
    startMatch(app.hostState);
    broadcastHostState();
    scheduleHostAutomation();
  });

  dom.backLobbyResultBtn.addEventListener('click', () => {
    dom.resultModal.classList.add('hidden');
    if (app.isSolo) {
      teardownRoom();
      showScreen('home');
      return;
    }
    if (app.isHost) {
      app.hostState = null;
      app.viewState = null;
      clearTimers();
      app.heartbeatTimer = setInterval(() => broadcastLobby(), HEARTBEAT_MS);
      showScreen('lobby');
      renderLobby();
      broadcastLobby();
    }
  });

  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && app.channel) {
      app.channel.wakeUp();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dom.rulesModal.classList.add('hidden');
      dom.netModal.classList.add('hidden');
    }
  });
}

function init() {
  app.customBroker = loadSavedBroker();
  syncSoundButtons();
  syncPaceButton();
  bindEvents();

  authManager.subscribe((snap) => syncProfileFromAuth(snap));
  authManager.init().catch(() => {});
  syncProfileFromAuth(authManager.getSnapshot());

  const params = new URLSearchParams(window.location.search);
  const room = normalizeRoomCode(params.get('room') || '');
  const mode = (params.get('mode') || '').trim().toLowerCase();

  if (room && room.length >= 3) {
    dom.roomCodeInput.value = room;
    joinOnlineRoom(room);
  } else if (mode === 'solo') {
    startSoloMatch(app.soloSeatCount);
  } else {
    showScreen('home');
  }
}

init();
