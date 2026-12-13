import { authManager, CUSTOM_BROKER_KEY, getOrCreateGuestPlayerId } from '../../../js/auth.js';
import { normalizeRoomCode } from '../../../js/net.js';
import { sfx } from '../../../js/sfx.js';
import { copyText, getInviteUrl, showToast, updateUrlRoom } from '../../shared/feedback.js';
import { enterRoom } from '../../shared/session.js';
import {
  computeBotMove, createMatchState, passTurn, playCards, sanitizeStateForBroadcast, startRound,
} from './engine.js';

const game = { id: 'guandan', limit: 4, createMatchState, sanitizeStateForBroadcast };
const bots = [
  { name: '小橘', avatar: '🐱' },
  { name: '阿福', avatar: '🐼' },
  { name: '小鹿', avatar: '🦌' },
];

// 座位密钥绑定标签页身份。登录、续期或资料更新都不应改变已经入座的 ID。
export const app = {
  myId: getOrCreateGuestPlayerId(),
  myName: '', myAvatar: '', loggedIn: false,
  isHost: false, isSolo: false, fast: false,
  roomCode: '', pendingRoom: '', channel: null,
  hostState: null, viewState: null,
};

let ui;
let botTimer;
let paused = false;

export function initRoom(callbacks) {
  ui = callbacks;
  if (authManager.peekPendingReturnTarget()?.gameId === game.id) {
    app.pendingRoom = normalizeRoomCode(authManager.consumePendingReturnTarget().roomCode);
  }
  function applyIdentity({ player, loggedIn }) {
    app.myName = player.nickname;
    app.myAvatar = player.avatar;
    app.loggedIn = loggedIn;
    ui.identity();
  }
  // 本地通行证立即可用，网络请求不阻塞开局。
  authManager.init().catch(() => showToast('暂时无法同步账号，可继续游戏'));
  const snapshot = authManager.getSnapshot();
  app.fast = snapshot.player.botPace === 'fast';
  applyIdentity(snapshot);
  authManager.subscribe(applyIdentity);
  const wake = () => app.channel?.wakeUp();
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });
}

export function leave() {
  clearTimeout(botTimer);
  clearTimeout(app.joinTimeout);
  paused = false;
  app.channel?.close();
  app.channel = null;
  app.hostState = app.viewState = null;
  app.isHost = app.isSolo = false;
  app.roomCode = app.pendingRoom = '';
  updateUrlRoom('');
  ui.home();
}

function networkStatus(status) {
  if (!status) ui.network('正在重新连接房主…');
  else if (status.readyCount) ui.network('联机已连接');
  else ui.network(status.hasBroadcast ? '本机标签页直连' : '正在连接…');
}

function openRoom(code) {
  const dom = {};
  for (const id of ['lobbyRoomCode', 'seatGrid', 'hostLobbyControls', 'guestLobbyNotice']) {
    dom[id] = document.getElementById(id);
  }
  app.customBroker = authManager.storage.getItem(CUSTOM_BROKER_KEY) || '';
  enterRoom(code, app, dom, game, {
    toast: showToast, url: updateUrlRoom, status: networkStatus,
    exit: () => { if (app.roomCode) leave(); },
    screen: () => ui.render(null),
    bubble: () => {},
    update, execute, publish,
  });
}

export function createRoom() {
  openRoom(null);
}

export function joinRoom(code) {
  const normalized = normalizeRoomCode(code);
  if (normalized.length !== 4) return showToast('请输入 4 位房间号', 'error');
  openRoom(normalized);
}

export function copyInvite() {
  if (app.channel) return copyText(getInviteUrl(app.roomCode), '已复制房间邀请链接');
}

export function startSolo() {
  if (app.roomCode) leave();
  authManager.markGamePlayed(game.id);
  app.roomCode = 'SOLO';
  app.isHost = app.isSolo = true;
  app.hostState = createMatchState({
    roomCode: app.roomCode, hostId: app.myId,
    players: [{ id: app.myId, name: app.myName, avatar: app.myAvatar }],
  });
  ui.network('单人练习');
  deal();
}

export function deal() {
  const state = app.hostState;
  if (!app.isHost || !state || state.phase === 'PLAYING') return;
  while (state.players.length < game.limit) {
    const seat = state.players.length;
    state.players.push({ ...bots[seat - 1], id: 'bot_' + seat, isBot: true, hand: [], count: 0 });
  }
  const result = startRound(state);
  if (!result.ok) return showToast(result.error, 'error');
  publish();
}

function settle(state) {
  const seat = state.players.findIndex(p => p.id === app.myId);
  if (seat < 0) return;
  const won = state.result.winner === seat % 2;
  sfx.play(won ? 'win' : 'pass');
  // 结算页也可能收到离座快照，按整场 ID 和副数去重，不用易变的同步序号。
  authManager.recordGameResult({
    gameId: game.id, matchKey: state.matchId, roundNumber: state.round,
    wonRound: won, wonMatch: won && state.result.over,
    pointsEarned: won ? state.result.upgrade : 0,
  }).catch(() => showToast('战绩暂时无法同步'));
}

function update(state) {
  const prev = app.viewState;
  app.viewState = state;
  if (state.phase === 'ROUND_END') {
    if (prev?.phase !== 'ROUND_END' || prev.matchId !== state.matchId || prev.round !== state.round) {
      settle(state);
    }
  } else if (state.phase === 'PLAYING') {
    if (prev?.phase !== 'PLAYING' || prev.round !== state.round || prev.matchId !== state.matchId) {
      sfx.play('round_start');
    } else if (prev.turn !== state.turn || (prev.top && !state.top)) {
      if (state.top?.seat !== prev.turn) sfx.play('pass');
      else sfx.play(['bomb', 'flush', 'kings'].includes(state.top.pattern.type) ? 'bomb' : 'play');
    }
  }
  ui.render(state);
}

function publish() {
  update(sanitizeStateForBroadcast(app.hostState, app.myId));
  app.channel?.publish();
  scheduleBot();
}

// 来自客人的身份由 CardRoom 绑定，所有动作都经房主规则引擎再次判定。
function execute(playerId, kind, args) {
  const state = app.hostState;
  if (!app.isHost || !state || (app.isSolo && paused)) return { ok: false, error: '当前无法操作' };
  let result;
  if (kind === 'PLAY') result = playCards(state, playerId, args.cardIds, args.pattern);
  else if (kind === 'PASS') result = passTurn(state, playerId);
  else return { ok: false, error: '无效操作' };
  if (result.ok) publish();
  else if (playerId === app.myId) showToast(result.error, 'error');
  return result;
}

export function dispatch(kind, args = {}) {
  if (app.viewState?.phase !== 'PLAYING') return;
  if (app.isHost) return execute(app.myId, kind, args);
  app.channel?.actions.submit(app.viewState.seq, kind, args);
}

function scheduleBot() {
  clearTimeout(botTimer);
  const state = app.hostState;
  if (!app.isHost || (app.isSolo && paused) || state?.phase !== 'PLAYING') return;
  const player = state.players[state.turn];
  if (!player.isBot) return;
  const seq = state.seq;
  botTimer = setTimeout(() => {
    if (app.hostState !== state || state.seq !== seq) return;
    const move = computeBotMove(state);
    execute(player.id, move.kind, move.args);
  }, app.fast ? 230 : 900);
}

export function setFast(fast) {
  app.fast = fast;
  scheduleBot();
}

export function setPaused(value) {
  if (!app.isSolo || paused === value) return;
  paused = value;
  scheduleBot();
}
