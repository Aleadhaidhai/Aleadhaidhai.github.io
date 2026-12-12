import { authManager, CUSTOM_BROKER_KEY } from '../../../js/auth.js';

export const BOT_PROFILES = [
  { name: '电脑阿福', avatar: '🤖' },
  { name: '电脑小橘', avatar: '🐱' },
];

export const BOT_PACE_ORDER = ['normal', 'slow', 'fast'];
export const BOT_PACES = {
  normal: { label: '节奏:标准', name: '标准', bidMs: 1100, playMs: 1350, passMs: 900 },
  slow: { label: '节奏:舒缓', name: '舒缓', bidMs: 1550, playMs: 1850, passMs: 1250 },
  fast: { label: '节奏:偏快', name: '偏快', bidMs: 650, playMs: 800, passMs: 550 },
};

const $ = (id) => document.getElementById(id);

export const dom = {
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

export function saveBroker(val) {
  try {
    if (!val) localStorage.removeItem(CUSTOM_BROKER_KEY);
    else localStorage.setItem(CUSTOM_BROKER_KEY, val);
  } catch {
    // ignore
  }
}

const initialSnap = authManager.getSnapshot();
export const app = {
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
  joinTimeout: null,
  emojiBubbles: new Map(),
  shakeTrauma: 0,
  shakeRaf: null,
  shakeTime: 0,
  lastShakeTs: 0,
};
