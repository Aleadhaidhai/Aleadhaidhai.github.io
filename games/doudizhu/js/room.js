import {
  SEAT_COUNT, createMatchState, startRound, bidScore, playCards, passTurn,
  computeBotMove, sanitizeStateForBroadcast,
} from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { authManager } from '../../../js/auth.js';
import { showToast, updateUrlRoom } from '../../shared/feedback.js';
import { enterRoom } from '../../shared/session.js';
import { BOT_PROFILES, dom, app } from './state.js';
import { getBotPace, switchScreen, updatePassActionHref, showEmojiBubble } from './ui.js';

// The entry point wires the view once. Rendering can then dispatch actions
// without importing the room and the renderer through each other.
let applyViewState;
export function bindRoomView(render) {
  applyViewState = render;
}

function clearTimers() {
  if (app.joinTimeout) {
    clearTimeout(app.joinTimeout);
    app.joinTimeout = null;
  }
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.impactBannerTimer) {
    clearTimeout(app.impactBannerTimer);
    app.impactBannerTimer = null;
  }

  for (const entry of app.emojiBubbles.values()) {
    clearTimeout(entry.timer);
  }
  app.emojiBubbles.clear();
}

export function leaveCurrentRoom(silent = false) {
  clearTimers();
  dom.toastLayer.replaceChildren();
  if (app.channel) {
    app.channel.close();
    app.channel = null;
  }
  app.lastRecordedRoundSeq = null;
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
  app.lastMultiplierSeen = 1;

  if (app.shakeRaf) cancelAnimationFrame(app.shakeRaf);
  app.shakeRaf = null;
  app.shakeTrauma = 0;
  dom.tableArena.style.removeProperty('--shake-x');
  dom.tableArena.style.removeProperty('--shake-y');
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

function openRoom(code) {
  enterRoom(code, app, dom, {
    id: 'doudizhu', limit: SEAT_COUNT, createMatchState, sanitizeStateForBroadcast,
  }, {
    toast: showToast, exit: leaveCurrentRoom, screen: switchScreen, url: updateUrlRoom,
    status: renderNetStatus, bubble: showEmojiBubble, update: applyViewState,
    execute: executeActionOnHost, publish: broadcastHostState,
  });
}

export function createOnlineRoom() {
  openRoom(null);
}

export function joinOnlineRoom(code) {
  openRoom(code);
}

function broadcastHostState() {
  if (!app.isHost || !app.hostState) return;
  applyViewState(sanitizeStateForBroadcast(app.hostState, app.myId));
  app.channel?.publish();
  scheduleBotAutomation();
}

function executeActionOnHost(playerId, kind, args = {}) {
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

  if (res.ok) broadcastHostState();
  else if (playerId === app.myId) showToast(res.error || '操作无效', 'error');
  return res;
}

export function dispatchPlayerAction(kind, args = {}) {
  if (!app.viewState) return;
  if (app.isHost) return executeActionOnHost(app.myId, kind, args);
  if (!app.channel) return;
  app.channel.actions.submit(app.viewState.seq, kind, args);
}

export function scheduleBotAutomation() {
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

export function startSoloGame() {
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

export function hostAddBot() {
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

export function hostRemoveSeat(playerId) {
  if (!app.isHost || !app.hostState || app.hostState.phase !== 'LOBBY') return;
  if (playerId === app.myId) return;
  const idx = app.hostState.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return;
  app.hostState.players.splice(idx, 1);
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

export function hostSetMode(mode) {
  if (!app.isHost || !app.hostState || app.hostState.phase !== 'LOBBY') return;
  app.hostState.mode = mode === 'single' ? 'single' : 'classic';
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

export function hostStartRound(resetScores = false) {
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

export function hostReturnToLobby() {
  if (!app.isHost || !app.hostState) return;
  if (app.isSolo) {
    leaveCurrentRoom();
    return;
  }
  app.hostState.phase = 'LOBBY';
  for (const p of app.hostState.players) p.hand = [];
  app.hostState.roundSummary = null;
  app.hostState.lastPlay = null;
  app.hostState.bottomCards = [];
  app.hostState.bottomCardsView = [null, null, null];
  app.hostState.bottomRevealed = false;
  app.hostState.seq += 1;
  dom.resultModal.classList.add('hidden');
  broadcastHostState();
}
