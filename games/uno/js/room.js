import {
  MAX_PLAYERS, createMatchState, startRound, chooseOpeningColor, playCard,
  resolveWild4Challenge, drawCardAction, passAfterDraw, callUno, catchUno,
  computeBotMove, sanitizeStateForBroadcast,
} from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { authManager } from '../../../js/auth.js';
import { showToast, updateUrlRoom } from '../../shared/feedback.js';
import { enterRoom } from '../../shared/session.js';
import { BOT_PROFILES, TURN_END_ACTION_KINDS, app, dom } from './state.js';
import { getBotPace, updateUnoPassActionHref, switchScreen, showEmojiBubble } from './ui.js';
import {
  clearActiveFlights, clearDrawHoldState, clearReverseAnimState, hideTurnPointerImmediate,
  isHighImpactEvent, hideVerdictModal,
} from './effects.js';
import { stopLobbyPointerLoop } from './lobby.js';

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
  if (app.botCatchTimer) {
    clearTimeout(app.botCatchTimer);
    app.botCatchTimer = null;
  }
  if (app.handoffTimer) {
    clearTimeout(app.handoffTimer);
    app.handoffTimer = null;
  }
  app.handoffSettling = false;
  if (app.autoDrawTimer) {
    clearTimeout(app.autoDrawTimer);
    app.autoDrawTimer = null;
  }
  app.autoDrawScheduledSeq = -1;
  app.autoDrawTriggeredSeq = -1;
  app.lastDrawWasAuto = false;
  app.lastSelfDrawnCardId = null;
  app.justScrolledDrawnId = null;
  if (app.skillBannerTimer) {
    clearTimeout(app.skillBannerTimer);
    app.skillBannerTimer = null;
  }
  hideVerdictModal();
  if (app.wild4ModalTimer) {
    clearTimeout(app.wild4ModalTimer);
    app.wild4ModalTimer = null;
  }
  app.wild4DelayPendingSeq = -1;
  if (app.resultModalTimer) {
    clearTimeout(app.resultModalTimer);
    app.resultModalTimer = null;
  }
  app.resultDelayPendingSeq = -1;
  app.optimisticTurnEndedSeq = -1;
  if (app.turnReboundTimer) {
    clearTimeout(app.turnReboundTimer);
    app.turnReboundTimer = null;
  }
  app.turnReboundPlayerId = null;
  if (app.skipHoldTimer) {
    clearTimeout(app.skipHoldTimer);
    app.skipHoldTimer = null;
  }
  app.skipHoldTargetId = null;
  app.skipHoldSeq = -1;
  if (app.penaltyDrawAnimTimer) {
    clearTimeout(app.penaltyDrawAnimTimer);
    app.penaltyDrawAnimTimer = null;
  }
  dom.selfBar?.classList.remove('is-skipped');
  dom.selfSkipTag?.classList.add('hidden');
  clearDrawHoldState();
  clearReverseAnimState(1);
  hideTurnPointerImmediate(true);
  app.lastPlayedOrigin = null;
  clearActiveFlights();
  stopLobbyPointerLoop();
  for (const item of app.emojiBubbles.values()) clearTimeout(item.timer);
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
  app.pendingWildCard = null;
  app.pendingOpeningWild = false;
  app.lastEventSeqSeen = 0;
  app.justAnimatedEventSeq = 0;
  app.justFlashedActionSeq = 0;
  app.lastVerdictIdSeen = 0;
  app.tablePointerDeg = 180;
  app.lastDirectionSeen = 1;
  app.lobbyPointerStep = 0;
  app.lobbyPointerDeg = 180;

  app.justLandedDrawnCardId = null;
  dom.selfBar.classList.remove('is-active', 'is-skipped');
  dom.selfSkipTag?.classList.add('hidden');
  clearDrawHoldState();
  clearReverseAnimState(1);
  hideTurnPointerImmediate(true);
  dom.opponentsArea.innerHTML = '';
  dom.colorModal.classList.add('hidden');
  dom.wild4Modal.classList.add('hidden');
  hideVerdictModal();
  dom.resultModal.classList.add('hidden');
  dom.tableEmojiBar.classList.add('hidden');
  dom.historyPopover.classList.add('hidden');
  dom.skillBanner.classList.add('hidden');

  updateUrlRoom('');
  switchScreen('home');
  updateUnoPassActionHref();
  if (!silent) showToast('已返回 UNO 大厅');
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
    id: 'uno', limit: MAX_PLAYERS, createMatchState, sanitizeStateForBroadcast,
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

  if (kind === 'PLAY_CARD') {
    res = playCard(st, playerId, args.cardId, args.chosenColor, Boolean(args.preCalledUno));
  } else if (kind === 'DRAW_CARD') {
    res = drawCardAction(st, playerId);
  } else if (kind === 'PASS_DRAWN') {
    res = passAfterDraw(st, playerId);
  } else if (kind === 'CHOOSE_OPENING_COLOR') {
    res = chooseOpeningColor(st, playerId, args.color);
  } else if (kind === 'WILD4_DECISION') {
    res = resolveWild4Challenge(st, playerId, Boolean(args.challenge));
  } else if (kind === 'CALL_UNO') {
    res = callUno(st, playerId);
  } else if (kind === 'CATCH_UNO') {
    res = catchUno(st, playerId);
  }

  if (res.ok) broadcastHostState();
  else if (playerId === app.myId) showToast(res.error || '操作无效', 'error');
  return res;
}

export function dispatchPlayerAction(kind, args = {}) {
  if (!app.viewState) return;
  if (app.isHost) return executeActionOnHost(app.myId, kind, args);
  if (!app.channel) return;
  if (TURN_END_ACTION_KINDS.has(kind)) {
    app.optimisticTurnEndedSeq = app.viewState.seq;
    dom.selfBar.classList.remove('is-active');
  }
  app.channel.actions.submit(app.viewState.seq, kind, args);
}

export function scheduleBotAutomation() {
  if (!app.isHost || !app.hostState) return;
  if (app.botTimer) {
    clearTimeout(app.botTimer);
    app.botTimer = null;
  }
  if (app.botCatchTimer) {
    clearTimeout(app.botCatchTimer);
    app.botCatchTimer = null;
  }

  const st = app.hostState;
  const activePhases = ['OPENING_WILD_COLOR', 'PLAYING', 'DRAWN_DECISION', 'WILD4_CHALLENGE'];
  if (!activePhases.includes(st.phase)) return;

  const pace = getBotPace();

  // Give human players a generous reaction window when someone forgets to call UNO
  const hasVulnerable = Boolean(st.unoVulnerablePlayerId);
  if (hasVulnerable) {
    const bots = st.players.filter((p) => p.isBot && p.id !== st.unoVulnerablePlayerId);
    if (bots.length > 0) {
      const targetId = st.unoVulnerablePlayerId;
      const catchDelay = Math.max(3400, pace.unoWindowMs - 300);
      app.botCatchTimer = setTimeout(() => {
        if (!app.hostState || app.hostState.unoVulnerablePlayerId !== targetId) return;
        const target = app.hostState.players.find((p) => p.id === targetId);
        // If target is human, bots catch ~55% of the time after generous grace window
        // If target is a bot, let other bots catch ~35% of the time
        const prob = target?.isBot ? 0.35 : 0.55;
        if (Math.random() < prob) {
          const catcher = bots[Math.floor(Math.random() * bots.length)];
          executeActionOnHost(catcher.id, 'CATCH_UNO');
        }
      }, catchDelay);
    }
  }

  const active = st.players[st.currentPlayerIndex];
  if (!active || !active.isBot) return;

  const lastKind = st.lastEvent?.kind;
  const isOpening = Boolean(st.lastEvent?.isOpening) || lastKind === 'round_start';
  let baseDelay;
  if (isOpening) {
    baseDelay =
      pace.roundStartMs +
      (isHighImpactEvent(st.lastEvent) ? Math.round(pace.impactExtraMs * 0.6) : 0);
  } else if (hasVulnerable) {
    baseDelay = pace.unoWindowMs;
  } else if (st.phase === 'DRAWN_DECISION') {
    baseDelay = pace.drawnDecisionMs;
  } else {
    const jitter = Math.floor(Math.random() * pace.jitterMs);
    const impactExtra = isHighImpactEvent(st.lastEvent) ? pace.impactExtraMs : 0;
    baseDelay = pace.playMs + jitter + impactExtra;
  }

  const expectedSeq = st.seq;
  app.botTimer = setTimeout(() => {
    if (!app.hostState || app.hostState.seq !== expectedSeq) return;
    const move = computeBotMove(app.hostState, active.id);
    if (!move) return;
    executeActionOnHost(active.id, move.kind, move);
  }, baseDelay);
}

export function startSoloGame() {
  leaveCurrentRoom(true);
  authManager.markGamePlayed('uno');

  app.roomCode = 'SOLO';
  app.isHost = true;
  app.isSolo = true;

  const bots = BOT_PROFILES.slice(0, 3).map((b, i) => ({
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
  if (app.hostState.players.length >= MAX_PLAYERS) {
    showToast('已达到 6 人上限');
    return;
  }
  const usedNames = new Set(app.hostState.players.map((p) => p.name));
  const profile = BOT_PROFILES.find((b) => !usedNames.has(b.name)) || {
    name: `电脑${app.hostState.players.length}`,
    avatar: '🤖',
  };
  app.hostState.players.push({
    id: `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: profile.name,
    avatar: profile.avatar,
    isBot: true,
    isHost: false,
    connected: true,
    score: 0,
    hand: [],
    playedHistory: [],
    unoArmed: false,
    unoSafe: false,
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
  app.hostState.mode = mode === 'single' ? 'single' : 'points500';
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

export function hostStartRound(resetScores = false) {
  if (!app.isHost || !app.hostState) return;
  const res = startRound(app.hostState, Math.random, { resetScores });
  if (!res.ok) {
    showToast(res.error, 'error');
    return;
  }
  broadcastHostState();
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
  app.hostState.pendingWild4 = null;
  app.hostState.lastChallengeResult = null;
  app.hostState.unoVulnerablePlayerId = null;
  app.hostState.seq += 1;
  broadcastHostState();
}
