import { authManager, CUSTOM_BROKER_KEY } from '../../../js/auth.js';

export const BOT_PROFILES = [
  { name: '电脑阿福', avatar: '🤖' },
  { name: '电脑小橘', avatar: '🐱' },
  { name: '电脑灰狼', avatar: '🐺' },
  { name: '电脑企鹅', avatar: '🐧' },
  { name: '电脑柴犬', avatar: '🐶' },
];
export const SUIT_PIPS = {
  red: '●',
  yellow: '▲',
  green: '■',
  blue: '◆',
};
export const CARD_SHOWCASE_GLOW = {
  red: 'rgba(255, 72, 72, 0.8)',
  yellow: 'rgba(255, 212, 59, 0.84)',
  green: 'rgba(44, 224, 112, 0.78)',
  blue: 'rgba(77, 156, 255, 0.82)',
};
export const COLOR_ORDER = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
export const TYPE_ORDER = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };

export const STORAGE_BROKER = CUSTOM_BROKER_KEY;

export const BOT_PACE_ORDER = ['normal', 'slow', 'fast'];
export const BOT_PACES = {
  normal: {
    label: '节奏:标准',
    name: '标准',
    roundStartMs: 3400,
    playMs: 3300,
    jitterMs: 550,
    drawnDecisionMs: 2600,
    impactExtraMs: 2200,
    unoWindowMs: 4800,
    handoffMs: 1250,
    skillHandoffMs: 2400,
    skipHoldMs: 1650,
    verdictMs: 3200,
  },
  slow: {
    label: '节奏:舒缓',
    name: '舒缓',
    roundStartMs: 4500,
    playMs: 4500,
    jitterMs: 650,
    drawnDecisionMs: 3400,
    impactExtraMs: 2900,
    unoWindowMs: 6000,
    handoffMs: 1600,
    skillHandoffMs: 3100,
    skipHoldMs: 2100,
    verdictMs: 4200,
  },
  fast: {
    label: '节奏:偏快',
    name: '偏快',
    roundStartMs: 2200,
    playMs: 2100,
    jitterMs: 300,
    drawnDecisionMs: 1850,
    impactExtraMs: 1500,
    unoWindowMs: 3600,
    handoffMs: 900,
    skillHandoffMs: 1650,
    skipHoldMs: 1150,
    verdictMs: 2400,
  },
};

export const IMPACT_EVENT_KINDS = new Set([
  'skip',
  'reverse',
  'draw2',
  'wild',
  'wild4',
  'draw4',
  'challenge_win',
  'challenge_fail',
  'catch',
]);

export const CARD_PLAY_EVENT_KINDS = new Set([
  'play',
  'skip',
  'reverse',
  'draw2',
  'wild',
  'wild4',
  'round_start',
]);

export const SELF_PENALTY_KINDS = new Set([
  'skip',
  'reverse',
  'draw2',
  'draw4',
  'challenge_fail',
]);

export const ACTIVE_TURN_PHASES = new Set([
  'PLAYING',
  'DRAWN_DECISION',
  'OPENING_WILD_COLOR',
  'WILD4_CHALLENGE',
]);

export const TURN_END_ACTION_KINDS = new Set([
  'PLAY_CARD',
  'PASS_DRAWN',
  'WILD4_DECISION',
]);

export const SKIP_TURN_EVENT_KINDS = new Set([
  'skip',
  'reverse',
  'draw2',
  'draw4',
  'challenge_fail',
]);

export const POINTER_SWEEP_HIDE_MS = 580;
export const CARD_PLAY_SHOWCASE_MS = 920;
export const PENALTY_DRAW_DELAY_MS = 780;
export const DRAW_DEAL_FLIGHT_MS = 740;
export const DRAW_DEAL_HOLD_MS = 880;
export const REVERSE_ZOOM_DELAY_MS = 860;
export const REVERSE_FLIP_DELAY_MS = 1280;
export const REVERSE_HOLD_END_MS = 1940;

function loadSaved(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

export function saveValue(key, value) {
  try {
    if (value === null || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

const initialSnapshot = authManager.getSnapshot();
export const app = {
  myId: initialSnapshot.player.id,
  myName: initialSnapshot.player.nickname,
  myAvatar: initialSnapshot.player.avatar,
  homeMode: 'points500',
  customBroker: loadSaved(STORAGE_BROKER, ''),
  botPace: BOT_PACES[initialSnapshot.player.botPace] ? initialSnapshot.player.botPace : 'normal',
  isSolo: false,
  isHost: false,
  roomCode: '',
  channel: null,
  hostState: null, // Authoritative state when isHost === true
  viewState: null, // Rendered state (sanitized shape)
  sortHand: true,
  pendingWildCard: null, // Card awaiting color selection
  pendingOpeningWild: false,
  lastEventSeqSeen: 0,
  lastRecordedRoundSeq: null,
  justAnimatedEventSeq: 0,
  lastVerdictIdSeen: 0,
  activeVerdictId: 0,
  verdictFadeTimer: null,
  verdictModalTimer: null,
  verdictAutoHideAt: 0,
  handoffSettling: false,
  handoffTimer: null,
  autoDrawTimer: null,
  autoDrawScheduledSeq: -1,
  autoDrawTriggeredSeq: -1,
  lastDrawWasAuto: false,
  lastSelfDrawnCardId: null,
  justScrolledDrawnId: null,
  tablePointerDeg: 180,
  pointerTargetId: null,
  pointerVisible: false,
  pointerHideTimer: null,
  lastDirectionSeen: 1,
  compassDisplayDirection: 1,
  reverseStage: '',
  reverseHoldSeq: -1,
  reverseTimers: [],
  lobbyPointerTimer: null,
  lobbyPointerStep: 0,
  lobbyPointerDeg: 180,
  lobbySlotCount: 3,
  skillBannerTimer: null,
  wild4ModalTimer: null,
  wild4DelayPendingSeq: -1,
  resultModalTimer: null,
  resultDelayPendingSeq: -1,
  lastPlayedOrigin: null,
  activeFlightCleanups: new Set(),
  justFlashedActionSeq: 0,
  optimisticTurnEndedSeq: -1,
  turnReboundPlayerId: null,
  turnReboundTimer: null,
  skipHoldTimer: null,
  skipHoldTargetId: null,
  skipHoldSeq: -1,
  drawHoldTimer: null,
  drawHoldDrawerId: null,
  drawHoldSeq: -1,
  justLandedDrawnCardId: null,
  penaltyDrawAnimTimer: null,
  joinTimeout: null,
  botTimer: null,
  botCatchTimer: null,
  emojiBubbles: new Map(), // playerId -> { emoji, timer }
};

// DOM References
const $ = (id) => document.getElementById(id);

export const dom = {
  toastLayer: $('toastLayer'),
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  tableScreen: $('tableScreen'),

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
  lobbyPointerGroup: $('lobbyPointerGroup'),
  seatGrid: $('seatGrid'),
  hostLobbyControls: $('hostLobbyControls'),
  addBotBtn: $('addBotBtn'),
  startMatchBtn: $('startMatchBtn'),
  guestLobbyNotice: $('guestLobbyNotice'),

  exitTableBtn: $('exitTableBtn'),
  tableRoomBtn: $('tableRoomBtn'),
  tableNetDot: $('tableNetDot'),
  tableRoomLabel: $('tableRoomLabel'),
  tableModeLabel: $('tableModeLabel'),
  botSpeedBtn: $('botSpeedBtn'),
  tableSoundBtn: $('tableSoundBtn'),
  tableRulesBtn: $('tableRulesBtn'),
  tableArena: $('tableArena'),
  opponentsArea: $('opponentsArea'),
  orbitRing: $('orbitRing'),
  skillBanner: $('skillBanner'),
  skillBannerHead: $('skillBannerHead'),
  skillBannerSub: $('skillBannerSub'),
  turnCompass: $('turnCompass'),
  compassReverseLabel: $('compassReverseLabel'),
  turnPointerGroup: $('turnPointerGroup'),
  directionBadge: $('directionBadge'),
  activeColorBadge: $('activeColorBadge'),
  activeColorName: $('activeColorName'),
  drawPileBtn: $('drawPileBtn'),
  drawCountTag: $('drawCountTag'),
  discardStack: $('discardStack'),
  cardFlightLayer: $('cardFlightLayer'),
  lastActionBar: $('lastActionBar'),
  lastActionText: $('lastActionText'),
  historyPopover: $('historyPopover'),
  turnBanner: $('turnBanner'),
  passDrawnBtn: $('passDrawnBtn'),
  unoCallBtn: $('unoCallBtn'),
  catchUnoBtn: $('catchUnoBtn'),
  tableEmojiToggleBtn: $('tableEmojiToggleBtn'),
  tableEmojiBar: $('tableEmojiBar'),
  selfBar: $('selfBar'),
  selfSkipTag: $('selfSkipTag'),
  selfRecentRail: $('selfRecentRail'),
  selfAvatar: $('selfAvatar'),
  selfName: $('selfName'),
  selfUnoTag: $('selfUnoTag'),
  selfEmojiBubble: $('selfEmojiBubble'),
  selfScoreText: $('selfScoreText'),
  selfCountText: $('selfCountText'),
  sortHandBtn: $('sortHandBtn'),
  handScroll: $('handScroll'),
  handTray: $('handTray'),

  colorModal: $('colorModal'),
  colorModalTitle: $('colorModalTitle'),
  wildBluffWarning: $('wildBluffWarning'),
  cancelColorBtn: $('cancelColorBtn'),

  wild4Modal: $('wild4Modal'),
  wild4Desc: $('wild4Desc'),
  challengeWild4Btn: $('challengeWild4Btn'),
  acceptWild4Btn: $('acceptWild4Btn'),

  verdictModal: $('verdictModal'),
  verdictSheet: $('verdictSheet'),
  verdictTitle: $('verdictTitle'),
  verdictDesc: $('verdictDesc'),
  verdictCards: $('verdictCards'),
  verdictTimerBar: $('verdictTimerBar'),

  resultModal: $('resultModal'),
  resultTitle: $('resultTitle'),
  resultSubtitle: $('resultSubtitle'),
  leaderboardList: $('leaderboardList'),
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

  unoPassAvatar: $('unoPassAvatar'),
  unoPassName: $('unoPassName'),
  unoPassBadge: $('unoPassBadge'),
  unoPassSub: $('unoPassSub'),
  unoPassActionLink: $('unoPassActionLink'),
  unoPassStats: $('unoPassStats'),
  statRoundsText: $('statRoundsText'),
  statWinsText: $('statWinsText'),
  statPointsText: $('statPointsText'),
};
