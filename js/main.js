import {
  COLOR_LABELS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  TARGET_SCORE,
  cardLabel,
  createMatchState,
  startRound,
  chooseOpeningColor,
  playCard,
  resolveWild4Challenge,
  drawCardAction,
  passAfterDraw,
  callUno,
  catchUno,
  canPlayCard,
  getPlayableCards,
  hasMatchingColor,
  computeBotMove,
  sanitizeStateForBroadcast,
} from './engine.js';
import { RoomChannel, generateRoomCode, normalizeRoomCode, makeMsgId } from './net.js';
import { sfx } from './sfx.js';
import { authManager, getProviderLabel, SUPABASE_CALLBACK_URL } from './auth.js';

const AVATARS = ['🦁', '🦊', '🐼', '🐸', '🐙', '🦋', '🐯', '🐧'];
const BOT_PROFILES = [
  { name: '电脑阿福', avatar: '🤖' },
  { name: '电脑小橘', avatar: '🐱' },
  { name: '电脑灰狼', avatar: '🐺' },
  { name: '电脑企鹅', avatar: '🐧' },
  { name: '电脑柴犬', avatar: '🐶' },
];
const SUIT_PIPS = {
  red: '●',
  yellow: '▲',
  green: '■',
  blue: '◆',
};
const COLOR_ORDER = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
const TYPE_ORDER = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };

const STORAGE_NAME = 'uno_player_name';
const STORAGE_AVATAR = 'uno_player_avatar';
const STORAGE_BROKER = 'uno_custom_broker';
const STORAGE_BOT_PACE = 'uno_bot_pace';
const SESSION_PLAYER_ID = 'uno_player_id';

const BOT_PACE_ORDER = ['normal', 'slow', 'fast'];
const BOT_PACES = {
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

const IMPACT_EVENT_KINDS = new Set([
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

const CARD_PLAY_EVENT_KINDS = new Set([
  'play',
  'skip',
  'reverse',
  'draw2',
  'wild',
  'wild4',
  'round_start',
]);

const SELF_PENALTY_KINDS = new Set([
  'skip',
  'reverse',
  'draw2',
  'draw4',
  'challenge_fail',
]);

const ACTIVE_TURN_PHASES = new Set([
  'PLAYING',
  'DRAWN_DECISION',
  'OPENING_WILD_COLOR',
  'WILD4_CHALLENGE',
]);

const TURN_END_ACTION_KINDS = new Set([
  'PLAY_CARD',
  'PASS_DRAWN',
  'WILD4_DECISION',
]);

const SKIP_TURN_EVENT_KINDS = new Set([
  'skip',
  'reverse',
  'draw2',
  'draw4',
  'challenge_fail',
]);

const POINTER_SWEEP_HIDE_MS = 580;
const DRAW_DEAL_FLIGHT_MS = 740;
const DRAW_DEAL_HOLD_MS = 880;
const REVERSE_ZOOM_DELAY_MS = 520;
const REVERSE_FLIP_DELAY_MS = 940;
const REVERSE_HOLD_END_MS = 1620;

function getSkippedPlayerId(ev, state) {
  if (!ev || !state || state.phase !== 'PLAYING') return null;
  if (!SKIP_TURN_EVENT_KINDS.has(ev.kind) || !ev.targetId) return null;
  return state.players.some((p) => p.id === ev.targetId) ? ev.targetId : null;
}

function getSkipPillText(ev) {
  if (ev?.kind === 'skip' || ev?.kind === 'reverse') {
    return ev.isOpening ? '⊘ 开局跳过' : '⊘ 被跳过';
  }
  if (ev?.kind === 'draw2') {
    return ev.isOpening ? '⊘ 开局+2 跳过' : '⊘ 罚摸+2 跳过';
  }
  if (ev?.kind === 'draw4') {
    return '⊘ 罚摸+4 跳过';
  }
  if (ev?.kind === 'challenge_fail') {
    return '⊘ 罚摸+6 跳过';
  }
  return '⊘ 被跳过';
}

function getOrCreateGuestPlayerId() {
  try {
    let id = sessionStorage.getItem(SESSION_PLAYER_ID);
    if (!id) {
      id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      sessionStorage.setItem(SESSION_PLAYER_ID, id);
    }
    return id;
  } catch {
    return `p_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getAccountPlayerId(userId) {
  const compact = String(userId || '').replace(/-/g, '').slice(0, 12);
  return compact ? `u_${compact}` : getOrCreateGuestPlayerId();
}

function loadSaved(key, fallback) {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function saveValue(key, value) {
  try {
    if (value === null || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

function hashAngle(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return ((Math.abs(h) % 15) - 7); // -7deg..+7deg deterministic angle
}

// Application Runtime State
const app = {
  myId: getOrCreateGuestPlayerId(),
  myName: loadSaved(STORAGE_NAME, `玩家${Math.floor(100 + Math.random() * 900)}`),
  myAvatar: loadSaved(STORAGE_AVATAR, AVATARS[Math.floor(Math.random() * AVATARS.length)]),
  homeMode: 'points500',
  customBroker: loadSaved(STORAGE_BROKER, ''),
  botPace: BOT_PACES[loadSaved(STORAGE_BOT_PACE, 'normal')] ? loadSaved(STORAGE_BOT_PACE, 'normal') : 'normal',
  authTab: 'password',
  authOtpType: 'email',
  authBusy: false,
  lastAuthUserId: '',
  lastAuthHydratedKey: '',
  hasSeenAuthSnapshot: false,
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
  pendingActions: new Map(), // actionId -> { timer, retries, payload }
  joinTimeout: null,
  heartbeatTimer: null,
  botTimer: null,
  botCatchTimer: null,
  emojiBubbles: new Map(), // playerId -> { emoji, timer }
};

// DOM References
const $ = (id) => document.getElementById(id);

const dom = {
  toastLayer: $('toastLayer'),
  homeScreen: $('homeScreen'),
  lobbyScreen: $('lobbyScreen'),
  tableScreen: $('tableScreen'),

  nicknameInput: $('nicknameInput'),
  avatarPicker: $('avatarPicker'),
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

  accountGuestRow: $('accountGuestRow'),
  openAuthBtn: $('openAuthBtn'),
  accountUserRow: $('accountUserRow'),
  accountProviderTag: $('accountProviderTag'),
  accountSyncHint: $('accountSyncHint'),
  accountEmailText: $('accountEmailText'),
  openAccountBtn: $('openAccountBtn'),
  statRoundsText: $('statRoundsText'),
  statWinsText: $('statWinsText'),
  statPointsText: $('statPointsText'),

  authModal: $('authModal'),
  authModalTitle: $('authModalTitle'),
  closeAuthBtn: $('closeAuthBtn'),
  authGuestView: $('authGuestView'),
  oauthGithubBtn: $('oauthGithubBtn'),
  githubStatusTag: $('githubStatusTag'),
  oauthGoogleBtn: $('oauthGoogleBtn'),
  googleStatusTag: $('googleStatusTag'),
  oauthSetupHint: $('oauthSetupHint'),
  oauthSetupText: $('oauthSetupText'),
  copyCallbackUrlBtn: $('copyCallbackUrlBtn'),
  authEmailModeTabs: $('authEmailModeTabs'),
  authEmailForm: $('authEmailForm'),
  authEmailInput: $('authEmailInput'),
  authPasswordRow: $('authPasswordRow'),
  authPasswordInput: $('authPasswordInput'),
  authSubmitBtn: $('authSubmitBtn'),
  authFeedback: $('authFeedback'),
  authOtpVerifyBox: $('authOtpVerifyBox'),
  authOtpHint: $('authOtpHint'),
  authOtpCodeInput: $('authOtpCodeInput'),
  verifyOtpBtn: $('verifyOtpBtn'),
  resendConfirmBtn: $('resendConfirmBtn'),

  authUserView: $('authUserView'),
  accountModalAvatar: $('accountModalAvatar'),
  accountModalName: $('accountModalName'),
  accountModalMeta: $('accountModalMeta'),
  accountModalPersist: $('accountModalPersist'),
  modalStatRounds: $('modalStatRounds'),
  modalStatWins: $('modalStatWins'),
  modalStatMatches: $('modalStatMatches'),
  modalStatPoints: $('modalStatPoints'),
  syncAccountBtn: $('syncAccountBtn'),
  signOutAccountBtn: $('signOutAccountBtn'),
};

function showToast(text, variant = '') {
  const el = document.createElement('div');
  el.className = `toast ${variant ? 'toast-' + variant : ''}`;
  el.textContent = text;
  dom.toastLayer.appendChild(el);
  while (dom.toastLayer.children.length > 3) {
    dom.toastLayer.firstChild.remove();
  }
  setTimeout(() => {
    el.remove();
  }, 2600);
}

function getBotPace() {
  return BOT_PACES[app.botPace] || BOT_PACES.normal;
}

function syncBotSpeedButton() {
  if (!dom.botSpeedBtn) return;
  dom.botSpeedBtn.textContent = getBotPace().label;
}

function cycleBotPace() {
  const idx = BOT_PACE_ORDER.indexOf(app.botPace);
  app.botPace = BOT_PACE_ORDER[(idx + 1) % BOT_PACE_ORDER.length];
  saveValue(STORAGE_BOT_PACE, app.botPace);
  authManager.updateProfile({ bot_pace: app.botPace });
  syncBotSpeedButton();
  sfx.play('tap');
  const pace = getBotPace();
  showToast(`人机出牌节奏已切为${pace.name}`);
  if (app.isHost && app.hostState) {
    scheduleBotAutomation();
  }
}

function syncSoundButtons() {
  const muted = sfx.isMuted();
  dom.muteHomeBtn.textContent = muted ? '音效已关' : '音效已开';
  dom.tableSoundBtn.textContent = muted ? '🔇' : '🔊';
}

function syncAvatarPickerSelection() {
  if (!dom.avatarPicker) return;
  dom.avatarPicker.querySelectorAll('.avatar-opt').forEach((b) => {
    b.classList.toggle('selected', b.textContent === app.myAvatar);
  });
}

function syncProfileInputs() {
  const raw = dom.nicknameInput.value.trim();
  if (raw) {
    app.myName = raw.slice(0, 12);
    saveValue(STORAGE_NAME, app.myName);
  }
  saveValue(STORAGE_AVATAR, app.myAvatar);
  authManager.updateProfile({ nickname: app.myName, avatar: app.myAvatar });
}

function setAuthFeedback(text = '', kind = '') {
  if (!dom.authFeedback) return;
  dom.authFeedback.textContent = text;
  dom.authFeedback.classList.remove('hidden', 'is-error', 'is-success');
  if (!text) {
    dom.authFeedback.classList.add('hidden');
    return;
  }
  if (kind === 'error') dom.authFeedback.classList.add('is-error');
  if (kind === 'success') dom.authFeedback.classList.add('is-success');
}

function setAuthBusy(busy) {
  app.authBusy = Boolean(busy);
  const targets = [
    dom.oauthGithubBtn,
    dom.oauthGoogleBtn,
    dom.authSubmitBtn,
    dom.verifyOtpBtn,
    dom.resendConfirmBtn,
    dom.syncAccountBtn,
    dom.signOutAccountBtn,
  ];
  targets.forEach((btn) => {
    if (btn) btn.disabled = app.authBusy;
  });
}

function setAuthTab(tab) {
  app.authTab = tab === 'register' || tab === 'otp' ? tab : 'password';
  if (dom.authEmailModeTabs) {
    dom.authEmailModeTabs.querySelectorAll('.auth-tab').forEach((btn) => {
      const isActive = btn.dataset.authTab === app.authTab;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }
  const needPassword = app.authTab !== 'otp';
  dom.authPasswordRow.classList.toggle('hidden', !needPassword);
  dom.authPasswordInput.autocomplete = app.authTab === 'register' ? 'new-password' : 'current-password';
  if (app.authTab === 'password') {
    dom.authSubmitBtn.textContent = '立即登录';
  } else if (app.authTab === 'register') {
    dom.authSubmitBtn.textContent = '注册并保存资料';
  } else {
    dom.authSubmitBtn.textContent = '发送登录邮件';
  }
  setAuthFeedback('');
  dom.authOtpVerifyBox.classList.add('hidden');
}

function renderAuthUI(snap) {
  const loggedIn = Boolean(snap?.loggedIn);
  const p = snap?.profile;
  const providerName = getProviderLabel(snap?.provider);

  dom.accountGuestRow.classList.toggle('hidden', loggedIn);
  dom.accountUserRow.classList.toggle('hidden', !loggedIn);

  dom.authGuestView.classList.toggle('hidden', loggedIn);
  dom.authUserView.classList.toggle('hidden', !loggedIn);
  dom.authModalTitle.textContent = loggedIn ? '账号与云端战绩' : '账号登录与云端存档';

  const provLoaded = Boolean(snap?.providers?.loaded);
  dom.githubStatusTag.classList.toggle('hidden', !provLoaded || Boolean(snap?.providers?.github));
  dom.googleStatusTag.classList.toggle('hidden', !provLoaded || Boolean(snap?.providers?.google));

  if (loggedIn && p) {
    dom.accountProviderTag.textContent = `${providerName} 已登录`;
    dom.accountSyncHint.textContent = snap.syncing
      ? '同步中'
      : snap.isCachedOnly
        ? '离线缓存'
        : '长效免密';
    dom.accountSyncHint.classList.toggle('cached', Boolean(snap.isCachedOnly && !snap.syncing));
    dom.accountEmailText.textContent = snap.email || p.nickname || '已同步云端账号';
    dom.statRoundsText.textContent = String(p.rounds_played || 0);
    dom.statWinsText.textContent = String(p.rounds_won || 0);
    dom.statPointsText.textContent = String(p.total_points || 0);

    dom.accountModalAvatar.textContent = p.avatar || app.myAvatar;
    dom.accountModalName.textContent = p.nickname || app.myName;
    dom.accountModalMeta.textContent = snap.email ? `${providerName} · ${snap.email}` : providerName;
    dom.accountModalPersist.textContent = snap.isCachedOnly
      ? '当前显示本地持久缓存，联网后自动同步云端'
      : '双层本地持久化与自动续期运行中';
    dom.modalStatRounds.textContent = String(p.rounds_played || 0);
    dom.modalStatWins.textContent = String(p.rounds_won || 0);
    dom.modalStatMatches.textContent = String(p.matches_won || 0);
    dom.modalStatPoints.textContent = String(p.total_points || 0);
  }
}

function applyAuthState(snap) {
  const prevUserId = app.lastAuthUserId;
  const justSignedIn =
    app.hasSeenAuthSnapshot &&
    Boolean(snap?.loggedIn) &&
    Boolean(snap.userId) &&
    snap.userId !== prevUserId &&
    !snap.isCachedOnly;

  app.hasSeenAuthSnapshot = true;

  if (snap?.loggedIn && snap.userId) {
    if (!app.channel && !app.viewState) {
      app.myId = getAccountPlayerId(snap.userId);
    }
    const p = snap.profile;
    if (p) {
      const hydrationKey = `${snap.userId}:${p.updated_at || ''}:${snap.isCachedOnly ? 'c' : 's'}`;
      if (hydrationKey !== app.lastAuthHydratedKey) {
        app.lastAuthHydratedKey = hydrationKey;
        if (p.nickname && document.activeElement !== dom.nicknameInput) {
          app.myName = p.nickname.slice(0, 12);
          dom.nicknameInput.value = app.myName;
          saveValue(STORAGE_NAME, app.myName);
        }
        if (p.avatar) {
          app.myAvatar = p.avatar;
          saveValue(STORAGE_AVATAR, app.myAvatar);
          syncAvatarPickerSelection();
        }
        if (p.bot_pace && BOT_PACES[p.bot_pace]) {
          app.botPace = p.bot_pace;
          saveValue(STORAGE_BOT_PACE, app.botPace);
          syncBotSpeedButton();
        }
      }
    }
    app.lastAuthUserId = snap.userId;

    if (justSignedIn && !dom.authModal.classList.contains('hidden')) {
      dom.authModal.classList.add('hidden');
      setAuthFeedback('');
      dom.authOtpVerifyBox.classList.add('hidden');
      dom.oauthSetupHint.classList.add('hidden');
      showToast('登录成功，已为你保持长期免密登录', 'success');
    }
  } else {
    app.lastAuthUserId = '';
    app.lastAuthHydratedKey = '';
    if (!app.channel && !app.viewState) {
      app.myId = getOrCreateGuestPlayerId();
    }
  }

  renderAuthUI(snap);
}

function openAuthModal() {
  setAuthFeedback('');
  dom.oauthSetupHint.classList.add('hidden');
  renderAuthUI(authManager.getSnapshot());
  dom.authModal.classList.remove('hidden');
  authManager.fetchProviderSettings(false);
}

function closeAuthModal() {
  dom.authModal.classList.add('hidden');
}

async function handleOAuthClick(provider) {
  if (app.authBusy) return;
  setAuthBusy(true);
  setAuthFeedback('');
  dom.oauthSetupHint.classList.add('hidden');
  try {
    const pendingRoom = normalizeRoomCode(dom.roomCodeInput.value || app.roomCode || '');
    const res = await authManager.signInWithOAuth(provider, pendingRoom);
    if (res.notEnabled) {
      const label = getProviderLabel(provider);
      dom.oauthSetupText.textContent = `${label} 登录尚未在 Supabase 后台启用。请先使用下方免备案邮箱账号登录；管理员在后台开启开关并填入客户端密钥后将自动生效，回调地址如下：`;
      dom.oauthSetupHint.classList.remove('hidden');
      return;
    }
    if (!res.ok) {
      setAuthFeedback(res.error || '第三方登录发起失败，请重试', 'error');
      return;
    }
    setAuthFeedback('正在跳转到授权页面，请稍候...');
  } finally {
    setAuthBusy(false);
  }
}

async function handleEmailAuthSubmit(e) {
  e.preventDefault();
  if (app.authBusy) return;
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setAuthFeedback('请输入有效的邮箱地址', 'error');
    dom.authEmailInput.focus();
    return;
  }

  syncProfileInputs();
  setAuthBusy(true);
  setAuthFeedback('');

  try {
    if (app.authTab === 'password') {
      if (password.length < 6) {
        setAuthFeedback('密码长度至少需要 6 位', 'error');
        dom.authPasswordInput.focus();
        return;
      }
      const res = await authManager.signInWithPassword(email, password);
      if (!res.ok) {
        setAuthFeedback(res.error, 'error');
        if (res.unconfirmed) {
          app.authOtpType = 'signup';
          dom.authOtpHint.textContent = '请点击邮件里的确认链接，或输入 6 位验证码完成激活：';
          dom.resendConfirmBtn.classList.remove('hidden');
          dom.authOtpVerifyBox.classList.remove('hidden');
        }
        return;
      }
      dom.authPasswordInput.value = '';
      closeAuthModal();
      showToast('登录成功，已为你保持长期免密登录', 'success');
      return;
    }

    if (app.authTab === 'register') {
      if (password.length < 6) {
        setAuthFeedback('请设置至少 6 位登录密码', 'error');
        dom.authPasswordInput.focus();
        return;
      }
      const res = await authManager.signUpWithPassword(email, password, {
        nickname: app.myName,
        avatar: app.myAvatar,
      });
      if (!res.ok) {
        setAuthFeedback(res.error, 'error');
        return;
      }
      if (res.needsConfirmation) {
        app.authOtpType = 'signup';
        setAuthFeedback('注册邮件已发送，请打开邮箱点击确认链接即可自动激活并保持长期登录。', 'success');
        dom.authOtpHint.textContent = '若邮件中包含 6 位验证码，也可以直接在此输入完成验证：';
        dom.resendConfirmBtn.classList.remove('hidden');
        dom.authOtpVerifyBox.classList.remove('hidden');
      } else {
        dom.authPasswordInput.value = '';
        closeAuthModal();
        showToast('注册并登录成功，资料已同步云端', 'success');
      }
      return;
    }

    // Passwordless email OTP / magic link
    const res = await authManager.sendMagicLinkOrOtp(email, {
      nickname: app.myName,
      avatar: app.myAvatar,
    });
    if (!res.ok) {
      setAuthFeedback(res.error, 'error');
      return;
    }
    app.authOtpType = 'email';
    setAuthFeedback('登录邮件已发送，点击邮件内链接即可直接免密登录。', 'success');
    dom.authOtpHint.textContent = '若邮件中包含 6 位数字验证码，也可在此输入验证：';
    dom.resendConfirmBtn.classList.add('hidden');
    dom.authOtpVerifyBox.classList.remove('hidden');
  } finally {
    setAuthBusy(false);
  }
}

async function handleVerifyOtpClick() {
  if (app.authBusy) return;
  const email = dom.authEmailInput.value.trim();
  const code = dom.authOtpCodeInput.value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setAuthFeedback('请先填写正确的邮箱地址', 'error');
    return;
  }
  if (!code) {
    setAuthFeedback('请输入邮件中的验证码', 'error');
    dom.authOtpCodeInput.focus();
    return;
  }
  setAuthBusy(true);
  try {
    const res = await authManager.verifyOtpCode(email, code, app.authOtpType);
    if (!res.ok) {
      setAuthFeedback(res.error, 'error');
      return;
    }
    dom.authOtpCodeInput.value = '';
    dom.authPasswordInput.value = '';
    closeAuthModal();
    showToast('验证成功，已开启长期免密登录', 'success');
  } finally {
    setAuthBusy(false);
  }
}

async function handleResendConfirmClick() {
  if (app.authBusy) return;
  const email = dom.authEmailInput.value.trim();
  setAuthBusy(true);
  try {
    const res = await authManager.resendConfirmation(email);
    if (!res.ok) {
      setAuthFeedback(res.error, 'error');
      return;
    }
    setAuthFeedback('验证邮件已重新发送，请留意收件箱或垃圾邮件箱。', 'success');
  } finally {
    setAuthBusy(false);
  }
}

function switchScreen(name) {
  dom.homeScreen.classList.toggle('active', name === 'home');
  dom.lobbyScreen.classList.toggle('active', name === 'lobby');
  dom.tableScreen.classList.toggle('active', name === 'table');
}

function updateUrlRoom(code) {
  try {
    const url = new URL(window.location.href);
    if (code) {
      url.searchParams.set('room', code);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore file:// errors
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
    return `https://aleadhaidhai.github.io/?room=${code}`;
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

function clearActiveFlights() {
  for (const cleanup of Array.from(app.activeFlightCleanups)) {
    cleanup(false);
  }
  app.activeFlightCleanups.clear();
  if (dom.cardFlightLayer) {
    dom.cardFlightLayer.innerHTML = '';
  }
}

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
  for (const pending of app.pendingActions.values()) {
    clearTimeout(pending.timer);
  }
  app.pendingActions.clear();
}

function clearDrawHoldState() {
  if (app.drawHoldTimer) {
    clearTimeout(app.drawHoldTimer);
    app.drawHoldTimer = null;
  }
  app.drawHoldDrawerId = null;
  app.drawHoldSeq = -1;
}

function clearReverseAnimState(syncDir = null) {
  if (Array.isArray(app.reverseTimers)) {
    app.reverseTimers.forEach((id) => clearTimeout(id));
    app.reverseTimers = [];
  }
  app.reverseStage = '';
  app.reverseHoldSeq = -1;
  dom.turnCompass?.classList.remove('reverse-stage-zoom', 'reverse-stage-flip', 'reverse-flash');
  dom.compassReverseLabel?.classList.add('hidden');
  dom.directionBadge?.classList.remove('badge-flip-pop');
  if (syncDir === 1 || syncDir === -1) {
    app.compassDisplayDirection = syncDir;
    app.lastDirectionSeen = syncDir;
  }
}

function pulseBadgeReceiving(playerId) {
  let target = null;
  if (playerId === app.myId) {
    target = dom.selfCountText;
  } else {
    const seatEl = findOpponentSeatElement(playerId);
    target = seatEl ? seatEl.querySelector('.opp-cards-badge') : null;
  }
  if (!target) return;
  target.classList.remove('badge-receiving');
  void target.offsetWidth;
  target.classList.add('badge-receiving');
  setTimeout(() => target.classList.remove('badge-receiving'), 400);
}

function hideTurnPointerImmediate(resetTarget = true) {
  if (app.pointerHideTimer) {
    clearTimeout(app.pointerHideTimer);
    app.pointerHideTimer = null;
  }
  app.pointerVisible = false;
  if (resetTarget) {
    app.pointerTargetId = null;
  }
  dom.turnPointerGroup?.classList.remove('is-visible', 'is-skip-hold', 'no-sweep');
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
  if (!silent) showToast('已返回首页');
}

function renderNetStatus(status) {
  if (app.isSolo) {
    dom.tableNetDot.className = 'net-dot offline';
    dom.tableRoomLabel.textContent = '单人练习';
    return;
  }
  const count = status ? status.readyCount : 0;
  if (count > 0) {
    dom.lobbyNetBadge.className = 'net-pill online';
    dom.lobbyNetText.textContent = `云端已连 ${count} 条通道`;
    dom.tableNetDot.className = 'net-dot online';
  } else {
    dom.lobbyNetBadge.className = 'net-pill connecting';
    dom.lobbyNetText.textContent = '正在连接云端';
    dom.tableNetDot.className = 'net-dot';
  }
  dom.tableRoomLabel.textContent = `房号 ${app.roomCode}`;
}

function showEmojiBubble(playerId, emoji) {
  const prev = app.emojiBubbles.get(playerId);
  if (prev) clearTimeout(prev.timer);
  const timer = setTimeout(() => {
    app.emojiBubbles.delete(playerId);
    renderEmojiBubblesOnly();
  }, 2200);
  app.emojiBubbles.set(playerId, { emoji, timer });
  renderEmojiBubblesOnly();
}

function renderEmojiBubblesOnly() {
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

function sendEmoji(emoji) {
  sfx.play('tap');
  showEmojiBubble(app.myId, emoji);
  if (app.channel && !app.isSolo) {
    app.channel.send('EMOJI_PING', { playerId: app.myId, emoji });
  }
  dom.tableEmojiBar.classList.add('hidden');
}

// Build Authentic UNO Card DOM Node
function createCardElement(card, sizeClass = 'card-hand') {
  const wrap = document.createElement('div');
  const colorClass = card.color === 'wild' ? 'card-wild' : `card-${card.color}`;
  wrap.className = `uno-card ${colorClass} ${sizeClass}`;

  let cornerText = '';
  let centerHtml = '';
  const pip = SUIT_PIPS[card.color] || '';

  if (card.type === 'number') {
    cornerText = String(card.value);
    const underline = card.value === 6 || card.value === 9 ? ' underlined' : '';
    centerHtml = `<span class="card-symbol${underline}">${card.value}</span>`;
  } else if (card.type === 'skip') {
    cornerText = '⊘';
    centerHtml = `
      <svg class="card-symbol-svg" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="8"/>
        <line x1="16" y1="48" x2="48" y2="16" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
      </svg>`;
  } else if (card.type === 'reverse') {
    cornerText = '⇄';
    centerHtml = `
      <svg class="card-symbol-svg" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M18 28 L42 12 L42 21 L50 21 L50 29 L42 29 L42 36 Z" fill="currentColor"/>
        <path d="M46 36 L22 52 L22 43 L14 43 L14 35 L22 35 L22 28 Z" fill="currentColor"/>
      </svg>`;
  } else if (card.type === 'draw2') {
    cornerText = '+2';
    centerHtml = `<span class="card-symbol symbol-sm">+2</span>`;
  } else if (card.type === 'wild') {
    cornerText = 'W';
    centerHtml = `<span class="card-symbol symbol-sm">变</span>`;
  } else if (card.type === 'wild4') {
    cornerText = '+4';
    centerHtml = `<span class="card-symbol symbol-sm">+4</span>`;
  }

  const ovalClass = card.color === 'wild' ? 'card-oval oval-wild' : 'card-oval';
  const pipHtml = pip ? `<span class="suit-pip">${pip}</span>` : '';
  const rimColor =
    card.color === 'red'
      ? '#d92626'
      : card.color === 'yellow'
        ? '#c98f00'
        : card.color === 'green'
          ? '#159947'
          : card.color === 'blue'
            ? '#1463d6'
            : '#ffffff';

  wrap.innerHTML = `
    <div class="card-rim">
      <span class="card-corner tl">${cornerText}${pipHtml}</span>
      <div class="${ovalClass}" style="color:${rimColor}">
        ${centerHtml}
      </div>
      <span class="card-corner br">${cornerText}${pipHtml}</span>
    </div>
  `;
  return wrap;
}

const RECENT_HISTORY_SLOTS = 5;

function createRecentCardChip(card, isLatest = false) {
  const chip = document.createElement('span');
  const colorKey = card.color === 'wild' ? 'wild' : card.color || 'wild';
  chip.className = `recent-card-chip chip-${colorKey}${isLatest ? ' is-latest' : ''}`;

  let glyph = '';
  let glyphCls = 'chip-symbol';
  if (card.type === 'number') {
    glyph = String(card.value ?? '');
    if (card.value === 6 || card.value === 9) glyphCls += ' underlined';
  } else if (card.type === 'skip') {
    glyph = '⊘';
  } else if (card.type === 'reverse') {
    glyph = '⇄';
  } else if (card.type === 'draw2') {
    glyph = '+2';
    glyphCls += ' is-compact';
  } else if (card.type === 'wild') {
    glyph = '变';
    glyphCls += ' is-compact';
  } else if (card.type === 'wild4') {
    glyph = '+4';
    glyphCls += ' is-compact';
  }

  const label =
    card.color === 'wild' && card.chosenColor && COLOR_LABELS[card.chosenColor]
      ? `${cardLabel(card)} 改${COLOR_LABELS[card.chosenColor]}`
      : cardLabel(card);
  chip.title = label;
  chip.setAttribute('aria-label', label);

  const chosenBarHtml =
    card.color === 'wild' && card.chosenColor
      ? `<span class="chip-chosen-bar color-${escapeHtml(card.chosenColor)}" aria-hidden="true"></span>`
      : '';
  chip.innerHTML = `<span class="${glyphCls}">${glyph}</span>${chosenBarHtml}`;
  return chip;
}

function populateRecentCardsRail(container, history) {
  if (!container) return;
  container.innerHTML = '';
  const items = Array.isArray(history) ? history.slice(-RECENT_HISTORY_SLOTS) : [];
  for (let i = 0; i < RECENT_HISTORY_SLOTS; i++) {
    const card = items[i];
    if (card) {
      container.appendChild(createRecentCardChip(card, i === items.length - 1));
    } else {
      const slot = document.createElement('span');
      slot.className = 'recent-card-slot empty';
      slot.setAttribute('aria-hidden', 'true');
      container.appendChild(slot);
    }
  }
}

function prefersReducedMotion() {
  try {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch {
    return false;
  }
}

function findOpponentSeatElement(playerId) {
  if (!dom.opponentsArea || !playerId) return null;
  const seats = dom.opponentsArea.querySelectorAll('.opp-seat');
  for (const el of seats) {
    if (el.dataset.playerId === playerId) return el;
  }
  return null;
}

function triggerDiscardImpact() {
  if (!dom.discardStack) return;
  dom.discardStack.classList.remove('pile-impact');
  void dom.discardStack.offsetWidth;
  dom.discardStack.classList.add('pile-impact');
  setTimeout(() => {
    dom.discardStack?.classList.remove('pile-impact');
  }, 380);
}

function launchCardPlayAnimation(ev) {
  if (prefersReducedMotion() || !dom.cardFlightLayer || !dom.discardStack || !ev?.playedCard) {
    return;
  }
  const actorId = ev.actorId || ev.winnerId;
  const destRect = dom.discardStack.getBoundingClientRect();
  if (!destRect || destRect.width === 0 || destRect.height === 0) return;

  let originRect = null;
  let seatEl = null;
  if (actorId === app.myId) {
    const saved = app.lastPlayedOrigin;
    if (saved && saved.cardId === ev.playedCard.id && Date.now() - saved.ts < 15000) {
      originRect = saved.rect;
      app.lastPlayedOrigin = null;
    } else if (dom.handScroll) {
      originRect = dom.handScroll.getBoundingClientRect();
    }
  } else {
    seatEl = findOpponentSeatElement(actorId);
    if (seatEl) {
      const anchor = seatEl.querySelector('.opp-cards-badge') || seatEl;
      originRect = anchor.getBoundingClientRect();
      seatEl.classList.remove('is-throwing');
      void seatEl.offsetWidth;
      seatEl.classList.add('is-throwing');
      const throwingSeat = seatEl;
      setTimeout(() => throwingSeat.classList.remove('is-throwing'), 650);
    }
  }

  if (!originRect || originRect.width === 0 || originRect.height === 0) return;

  const landedEl = dom.discardStack.lastElementChild;
  if (landedEl) {
    landedEl.classList.add('flight-pending');
  }

  const flyer = createCardElement(ev.playedCard, 'card-md');
  flyer.classList.add('flying-card');
  flyer.style.left = `${destRect.left}px`;
  flyer.style.top = `${destRect.top}px`;
  flyer.style.width = `${destRect.width}px`;
  flyer.style.height = `${destRect.height}px`;
  flyer.style.setProperty('--card-w', `${destRect.width}px`);
  flyer.style.setProperty('--card-h', `${destRect.height}px`);
  dom.cardFlightLayer.appendChild(flyer);

  const dx = originRect.left + originRect.width / 2 - (destRect.left + destRect.width / 2);
  const dy = originRect.top + originRect.height / 2 - (destRect.top + destRect.height / 2);
  const startScale = actorId === app.myId ? 0.92 : 0.56;
  const startRot = dx < -20 ? -18 : dx > 20 ? 18 : -8;
  const targetRot = Math.round(hashAngle(ev.playedCard.id) * 0.5);

  let done = false;
  let anim = null;
  let fallbackTimer = null;

  const finish = (fromFinish = true) => {
    if (done) return;
    done = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (!fromFinish && anim) {
      try {
        anim.cancel();
      } catch {
        // ignore
      }
    }
    flyer.remove();
    if (landedEl && landedEl.isConnected) {
      landedEl.classList.remove('flight-pending');
    }
    app.activeFlightCleanups.delete(finish);
    if (fromFinish) {
      triggerDiscardImpact();
    }
  };

  app.activeFlightCleanups.add(finish);

  if (typeof flyer.animate !== 'function') {
    finish(true);
    return;
  }

  anim = flyer.animate(
    [
      {
        offset: 0,
        opacity: 0.92,
        transform: `translate(${dx}px, ${dy}px) scale(${startScale}) rotate(${startRot}deg)`,
        boxShadow: '0 10px 22px rgba(0, 0, 0, 0.42)',
      },
      {
        offset: 0.44,
        opacity: 1,
        transform: `translate(${dx * 0.36}px, ${dy * 0.36 - 26}px) scale(1.14) rotate(${startRot * 0.3}deg)`,
        boxShadow: '0 24px 38px rgba(0, 0, 0, 0.58)',
      },
      {
        offset: 1,
        opacity: 1,
        transform: `translate(0px, 0px) scale(1) rotate(${targetRot}deg)`,
        boxShadow: '0 8px 16px rgba(0, 0, 0, 0.38)',
      },
    ],
    {
      duration: 720,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );
  anim.onfinish = () => finish(true);
  anim.oncancel = () => finish(false);
  fallbackTimer = setTimeout(() => finish(true), 780);
}

function launchCardDrawAnimation(ev) {
  if (prefersReducedMotion() || !dom.cardFlightLayer || !dom.drawPileBtn || !ev?.drawnCount) {
    return;
  }
  dom.drawPileBtn.classList.remove('pile-dealing');
  void dom.drawPileBtn.offsetWidth;
  dom.drawPileBtn.classList.add('pile-dealing');
  setTimeout(() => dom.drawPileBtn?.classList.remove('pile-dealing'), 380);

  const sourceCard = dom.drawPileBtn.querySelector('.uno-card') || dom.drawPileBtn;
  const srcRect = sourceCard.getBoundingClientRect();
  if (!srcRect || srcRect.width === 0 || srcRect.height === 0) return;

  const isSingleDeal = ev.kind === 'draw' && Number(ev.drawnCount) === 1;
  const targetId = ev.drawerId || ev.targetId || ev.actorId;
  let dstRect = null;
  if (targetId === app.myId) {
    let slotEl = null;
    if (isSingleDeal && app.lastSelfDrawnCardId && dom.handTray) {
      slotEl = Array.from(dom.handTray.children).find(
        (el) => el.dataset?.cardId === app.lastSelfDrawnCardId
      ) || null;
    }
    const slotRect = slotEl && typeof slotEl.getBoundingClientRect === 'function'
      ? slotEl.getBoundingClientRect()
      : null;
    if (slotRect && slotRect.width > 0 && slotRect.height > 0) {
      dstRect = slotRect;
    } else {
      dstRect = dom.handScroll ? dom.handScroll.getBoundingClientRect() : null;
    }
  } else {
    const seatEl = findOpponentSeatElement(targetId);
    if (seatEl) {
      const anchor = seatEl.querySelector('.opp-cards-badge') || seatEl;
      dstRect = anchor.getBoundingClientRect();
    }
  }
  if (!dstRect || dstRect.width === 0 || dstRect.height === 0) return;

  const count = Math.max(1, Math.min(3, Number(ev.drawnCount) || 1));
  const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
  const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
  const endScale = targetId === app.myId ? (isSingleDeal ? 0.92 : 0.85) : (isSingleDeal ? 0.52 : 0.45);
  const duration = isSingleDeal ? DRAW_DEAL_FLIGHT_MS : 540;

  for (let i = 0; i < count; i++) {
    const delay = isSingleDeal ? 0 : i * 95;
    const isLastCard = i === count - 1;
    const flyer = document.createElement('div');
    flyer.className = 'uno-card card-back card-md flying-card';
    flyer.style.left = `${srcRect.left}px`;
    flyer.style.top = `${srcRect.top}px`;
    flyer.style.width = `${srcRect.width}px`;
    flyer.style.height = `${srcRect.height}px`;
    flyer.style.setProperty('--card-w', `${srcRect.width}px`);
    flyer.style.setProperty('--card-h', `${srcRect.height}px`);
    flyer.innerHTML = `
      <div class="card-rim">
        <div class="card-oval back-oval"><span class="card-logo-sm">UNO</span></div>
      </div>
    `;
    dom.cardFlightLayer.appendChild(flyer);

    let done = false;
    let anim = null;
    let fallbackTimer = null;

    const finish = (fromFinish = true) => {
      if (done) return;
      done = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (!fromFinish && anim) {
        try {
          anim.cancel();
        } catch {
          // ignore
        }
      }
      flyer.remove();
      app.activeFlightCleanups.delete(finish);
      if (fromFinish && !isSingleDeal && isLastCard) {
        pulseBadgeReceiving(targetId);
      }
    };

    app.activeFlightCleanups.add(finish);

    if (typeof flyer.animate !== 'function') {
      finish(true);
      continue;
    }

    const keyframes = isSingleDeal
      ? [
          {
            offset: 0,
            opacity: 1,
            transform: 'translate(0px, 0px) scale(1) rotate(0deg)',
            boxShadow: '0 10px 20px rgba(0, 0, 0, 0.42)',
          },
          {
            offset: 0.44,
            opacity: 1,
            transform: `translate(${dx * 0.44}px, ${dy * 0.44 - 28}px) scale(1.12) rotate(${dx < 0 ? -8 : 8}deg)`,
            boxShadow: '0 24px 36px rgba(0, 0, 0, 0.58)',
          },
          {
            offset: 1,
            opacity: 0.98,
            transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(0deg)`,
            boxShadow: '0 6px 14px rgba(0, 0, 0, 0.35)',
          },
        ]
      : [
          {
            offset: 0,
            opacity: 0.98,
            transform: 'translate(0px, 0px) scale(0.98) rotate(0deg)',
          },
          {
            offset: 0.45,
            opacity: 1,
            transform: `translate(${dx * 0.48}px, ${dy * 0.48 - 20}px) scale(0.92) rotate(${(i - (count - 1) / 2) * 10}deg)`,
          },
          {
            offset: 1,
            opacity: 0.9,
            transform: `translate(${dx}px, ${dy}px) scale(${endScale}) rotate(${(i - (count - 1) / 2) * 14}deg)`,
          },
        ];

    anim = flyer.animate(keyframes, {
      duration,
      delay,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'both',
    });
    anim.onfinish = () => finish(true);
    anim.oncancel = () => finish(false);
    fallbackTimer = setTimeout(() => finish(true), duration + delay + 80);
  }
}

// Host Authoritative Actions & Broadcasting
function broadcastHostState(meta = {}) {
  if (!app.isHost || !app.hostState) return;
  const snapshot = sanitizeStateForBroadcast(app.hostState);
  applyViewState(snapshot);
  if (app.channel && !app.isSolo) {
    app.channel.send('ROOM_STATE', { state: snapshot, ...meta });
  }
  scheduleBotAutomation();
}

function executeActionOnHost(playerId, kind, args = {}, ackActionId = null) {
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

  if (res.ok) {
    broadcastHostState(ackActionId ? { ackActionId } : {});
  } else if (playerId === app.myId) {
    showToast(res.error || '操作无效', 'error');
  } else if (app.channel && ackActionId) {
    app.channel.send('ACTION_ERROR', {
      targetId: playerId,
      ackActionId,
      error: res.error || '操作无效',
    });
  }
}

function dispatchPlayerAction(kind, args = {}) {
  if (!app.viewState) return;
  if (app.isHost) {
    executeActionOnHost(app.myId, kind, args);
    return;
  }
  if (!app.channel) return;

  const actionId = makeMsgId();
  const payload = { actionId, kind, args };
  const dispatchedSeq = app.viewState.seq;
  if (TURN_END_ACTION_KINDS.has(kind)) {
    app.optimisticTurnEndedSeq = dispatchedSeq;
    dom.selfBar.classList.remove('is-active');
  }
  app.channel.send('PLAYER_ACTION', payload);

  const clearExpiredOptimistic = () => {
    if (TURN_END_ACTION_KINDS.has(kind) && app.optimisticTurnEndedSeq === dispatchedSeq) {
      app.optimisticTurnEndedSeq = -1;
      if (app.viewState) renderTable(app.viewState);
    }
  };

  const timer = setTimeout(() => {
    const entry = app.pendingActions.get(actionId);
    if (!entry) return;
    if (entry.retries < 2 && app.channel) {
      entry.retries += 1;
      app.channel.send('PLAYER_ACTION', entry.payload);
      entry.timer = setTimeout(() => {
        app.pendingActions.delete(actionId);
        clearExpiredOptimistic();
      }, 1500);
    } else {
      app.pendingActions.delete(actionId);
      clearExpiredOptimistic();
    }
  }, 1100);

  app.pendingActions.set(actionId, { timer, retries: 0, payload });
}

function ackPendingAction(actionId) {
  if (!actionId) return;
  const entry = app.pendingActions.get(actionId);
  if (entry) {
    clearTimeout(entry.timer);
    app.pendingActions.delete(actionId);
  }
}

function scheduleBotAutomation() {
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

// Network Room Lifecycle
function createOnlineRoom() {
  syncProfileInputs();
  leaveCurrentRoom(true);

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
  showToast(`房间 ${code} 已创建`, 'success');
}

function joinOnlineRoom(rawCode) {
  syncProfileInputs();
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) {
    showToast('请输入 4 位房间号', 'error');
    return;
  }

  leaveCurrentRoom(true);
  app.roomCode = code;
  app.isHost = false;
  app.isSolo = false;

  dom.lobbyRoomCode.textContent = code;
  dom.seatGrid.innerHTML = `<div class="seat-tile empty waiting-full">正在连接房间 ${code}...</div>`;
  stopLobbyPointerLoop();
  dom.hostLobbyControls.classList.add('hidden');
  dom.guestLobbyNotice.classList.remove('hidden');
  dom.guestLobbyNotice.textContent = `正在寻找房主，请稍候...`;
  switchScreen('lobby');
  updateUrlRoom(code);

  let sentInitialJoin = false;
  const sendJoin = () => {
    if (!app.channel || app.viewState) return;
    app.channel.send('JOIN_REQ', {
      player: { id: app.myId, name: app.myName, avatar: app.myAvatar },
    });
  };

  app.channel = new RoomChannel({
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
        sentInitialJoin = true;
      }
    },
  });
  app.channel.connect();

  // Retry JOIN_REQ gently while waiting
  setTimeout(() => {
    if (!app.viewState && !sentInitialJoin) sendJoin();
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
      showToast(`未找到房间 ${code}，请确认房主在线`, 'error');
    }
  }, 6500);
}

function startSoloGame() {
  syncProfileInputs();
  leaveCurrentRoom(true);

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

    if (st.players.length >= MAX_PLAYERS) {
      app.channel?.send('JOIN_REJECT', {
        targetId: incoming.id,
        reason: '房间已满，最多支持 6 名玩家',
      });
      return;
    }

    st.players.push({
      id: incoming.id,
      name: String(incoming.name || '新玩家').slice(0, 12),
      avatar: incoming.avatar || '🎴',
      isBot: false,
      isHost: false,
      connected: true,
      score: 0,
      hand: [],
      playedHistory: [],
      unoArmed: false,
      unoSafe: false,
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
    if (app.optimisticTurnEndedSeq !== -1) {
      app.optimisticTurnEndedSeq = -1;
      if (app.viewState) renderTable(app.viewState);
    }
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

    const amSeated = next.players.some((p) => p.id === app.myId);
    if (!amSeated) {
      return;
    }

    if (app.joinTimeout) {
      clearTimeout(app.joinTimeout);
      app.joinTimeout = null;
    }

    if (app.viewState && next.seq < app.viewState.seq) {
      return;
    }

    const wasEmpty = !app.viewState;
    applyViewState(next);
    if (wasEmpty) {
      sfx.play('tap');
      showToast(`已进入房间 ${next.roomCode}`, 'success');
    }
  }
}

// Host Lobby Management
function hostAddBot() {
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
  app.hostState.mode = mode === 'single' ? 'single' : 'points500';
  app.hostState.seq += 1;
  sfx.play('tap');
  broadcastHostState();
}

function hostStartRound(resetScores = false) {
  if (!app.isHost || !app.hostState) return;
  const res = startRound(app.hostState, Math.random, { resetScores });
  if (!res.ok) {
    showToast(res.error, 'error');
    return;
  }
  broadcastHostState();
}

function hostReturnToLobby() {
  if (!app.isHost || !app.hostState) return;
  if (app.isSolo) {
    leaveCurrentRoom();
    return;
  }
  app.hostState.phase = 'LOBBY';
  app.hostState.roundSummary = null;
  app.hostState.pendingWild4 = null;
  app.hostState.lastChallengeResult = null;
  app.hostState.unoVulnerablePlayerId = null;
  app.hostState.seq += 1;
  broadcastHostState();
}

function isHighImpactEvent(ev) {
  return Boolean(ev && IMPACT_EVENT_KINDS.has(ev.kind));
}

function hideSkillBanner() {
  if (app.skillBannerTimer) {
    clearTimeout(app.skillBannerTimer);
    app.skillBannerTimer = null;
  }
  if (dom.skillBanner) {
    dom.skillBanner.classList.add('hidden');
  }
}

function hideVerdictModal() {
  if (app.verdictFadeTimer) {
    clearTimeout(app.verdictFadeTimer);
    app.verdictFadeTimer = null;
  }
  if (app.verdictModalTimer) {
    clearTimeout(app.verdictModalTimer);
    app.verdictModalTimer = null;
  }
  app.verdictAutoHideAt = 0;
  app.activeVerdictId = 0;
  if (dom.verdictModal) {
    dom.verdictModal.classList.remove('is-closing');
    dom.verdictModal.classList.add('hidden');
  }
}

function showVerdictModal(cr) {
  if (!dom.verdictModal || !cr) return;
  hideVerdictModal();
  app.activeVerdictId = cr.id;
  const durationMs = getBotPace().verdictMs || 3200;

  dom.verdictTitle.textContent = cr.success ? '质疑成功' : '质疑失败';
  const prevColorLabel = COLOR_LABELS[cr.previousColor] || '';
  dom.verdictDesc.textContent = cr.success
    ? `${cr.sourceName} 当时手牌里确实有${prevColorLabel}牌，改罚摸 ${cr.penaltyCount} 张，由 ${cr.victimName} 继续出牌。`
    : `${cr.sourceName} 手牌里没有${prevColorLabel}牌，出牌合法。${cr.victimName} 罚摸 ${cr.penaltyCount} 张并跳过回合。`;
  if (dom.verdictSheet) {
    dom.verdictSheet.classList.toggle('is-verdict-win', Boolean(cr.success));
    dom.verdictSheet.classList.toggle('is-verdict-fail', !cr.success);
    dom.verdictSheet.style.setProperty('--verdict-ms', `${durationMs}ms`);
  }
  dom.verdictCards.innerHTML = '';
  (cr.snapshotHand || []).forEach((c) => {
    dom.verdictCards.appendChild(createCardElement(c, 'card-mini'));
  });
  if (dom.verdictTimerBar) {
    dom.verdictTimerBar.classList.remove('is-running');
    void dom.verdictTimerBar.offsetWidth;
    dom.verdictTimerBar.classList.add('is-running');
  }
  dom.verdictModal.classList.remove('hidden', 'is-closing');

  app.verdictAutoHideAt = Date.now() + durationMs;
  const fadeDelay = Math.max(0, durationMs - 200);
  app.verdictFadeTimer = setTimeout(() => {
    app.verdictFadeTimer = null;
    dom.verdictModal?.classList.add('is-closing');
  }, fadeDelay);
  app.verdictModalTimer = setTimeout(() => {
    hideVerdictModal();
  }, durationMs);
}

function showSkillBanner(ev, state) {
  if (!dom.skillBanner || !ev) return;
  const colorName = COLOR_LABELS[state.currentColor] || '';
  const hitMe = ev.targetId === app.myId;
  const targetPlayer = ev.targetId ? state.players.find((p) => p.id === ev.targetId) : null;
  const targetLabel = hitMe ? '你' : targetPlayer?.name || '下家';
  const nextPlayer = state.players[state.currentPlayerIndex];
  const nextLabel = nextPlayer ? (nextPlayer.id === app.myId ? '你' : nextPlayer.name) : '';
  const actorPlayer = ev.actorId ? state.players.find((p) => p.id === ev.actorId) : null;
  const actorLabel = actorPlayer ? (actorPlayer.id === app.myId ? '你' : actorPlayer.name) : '';
  let head = '';
  let sub = ev.text || '';
  const tone = hitMe ? 'tone-danger' : `tone-${state.currentColor || 'yellow'}`;

  if (ev.kind === 'skip') {
    head = hitMe ? '⊘ 你被跳过回合!' : `⊘ ${targetLabel} 被跳过回合!`;
    sub = ev.isOpening
      ? `开局翻出跳过牌 · 接下来轮到 ${nextLabel}`
      : `${actorLabel} 打出跳过牌 · 接下来轮到 ${nextLabel}`;
  } else if (ev.kind === 'reverse') {
    if (state.players.length === 2) {
      head = hitMe ? '⇄ 你被跳过回合!' : `⇄ ${targetLabel} 被跳过回合!`;
      sub = ev.isOpening
        ? `两人局反转等同跳过 · 由 ${nextLabel} 先出`
        : `${actorLabel} 打出反转牌 · 继续由 ${nextLabel} 出牌`;
    } else {
      head = state.direction === 1 ? '⇄ 方向反转 · 顺时针 ↻' : '⇄ 方向反转 · 逆时针 ↺';
    }
  } else if (ev.kind === 'draw2') {
    head = hitMe ? '+2 你罚摸 2 张并被跳过!' : `+2 ${targetLabel} 罚摸 2 张并跳过!`;
    sub = ev.isOpening
      ? `开局翻出 +2 · 接下来轮到 ${nextLabel}`
      : `${actorLabel} 打出 +2 · 接下来轮到 ${nextLabel}`;
  } else if (ev.kind === 'wild') {
    head = colorName ? `变色 · 改为${colorName}!` : '打出变色牌';
  } else if (ev.kind === 'wild4') {
    head = hitMe
      ? `王牌 +4 · 改为${colorName}!`
      : `王牌 +4 · 改为${colorName}`;
  } else if (ev.kind === 'draw4') {
    head = hitMe ? '+4 你罚摸 4 张并被跳过!' : `+4 ${targetLabel} 罚摸 4 张并跳过!`;
    sub = nextLabel ? `${ev.text} · 接下来轮到 ${nextLabel}` : sub;
  } else if (ev.kind === 'challenge_win') {
    head = '质疑成功 · 抓到偷跑!';
  } else if (ev.kind === 'challenge_fail') {
    head = hitMe
      ? '质疑失败 · 你罚摸 6 张并跳过!'
      : `质疑失败 · ${targetLabel} 罚摸 6 张并跳过!`;
  } else if (ev.kind === 'catch') {
    head = hitMe ? '被抓漏喊 UNO · +2!' : '抓漏成功 · 罚摸 2 张!';
  } else {
    return;
  }

  dom.skillBannerHead.textContent = head;
  dom.skillBannerSub.textContent = sub;
  dom.skillBanner.className = `skill-banner ${tone}`;
  void dom.skillBanner.offsetWidth;

  if (app.skillBannerTimer) clearTimeout(app.skillBannerTimer);
  const pace = getBotPace();
  const durationMs = Math.min(3800, Math.max(2600, pace.playMs + 500));
  app.skillBannerTimer = setTimeout(() => {
    app.skillBannerTimer = null;
    dom.skillBanner.classList.add('hidden');
  }, durationMs);
}

// View Rendering
function applyViewState(state) {
  app.viewState = state;

  const ev = state.lastEvent;
  const isNewEvent = Boolean(ev && ev.seq > app.lastEventSeqSeen);
  if (app.optimisticTurnEndedSeq !== -1 && state.seq !== app.optimisticTurnEndedSeq) {
    app.optimisticTurnEndedSeq = -1;
  }

  // Trigger audio feedback, center skill banner, and key toasts for fresh game events
  if (isNewEvent) {
    app.lastEventSeqSeen = ev.seq;
    if (app.skipHoldTimer) {
      clearTimeout(app.skipHoldTimer);
      app.skipHoldTimer = null;
    }
    app.skipHoldTargetId = null;
    app.skipHoldSeq = -1;
    clearDrawHoldState();
    clearReverseAnimState(null);
    app.justLandedDrawnCardId = null;
    if (app.penaltyDrawAnimTimer) {
      clearTimeout(app.penaltyDrawAnimTimer);
      app.penaltyDrawAnimTimer = null;
    }
    if (ev.isOpening) {
      hideTurnPointerImmediate(true);
      if (state.dealerIndex !== undefined) {
        const myIdx = state.players.findIndex((p) => p.id === app.myId);
        const n = state.players.length;
        if (myIdx !== -1 && n >= 2) {
          app.tablePointerDeg = getTablePointerAngle((state.dealerIndex - myIdx + n) % n, n - 1);
        }
      }
    }
    const skippedId = getSkippedPlayerId(ev, state);
    if (app.turnReboundTimer) {
      clearTimeout(app.turnReboundTimer);
      app.turnReboundTimer = null;
    }
    app.turnReboundPlayerId = null;
    if (!skippedId && !ev.isOpening && ev.playedCard && ACTIVE_TURN_PHASES.has(state.phase)) {
      const nextActive = state.players[state.currentPlayerIndex];
      if (nextActive && ev.actorId && nextActive.id === ev.actorId) {
        const reboundId = ev.actorId;
        const targetSeq = state.seq;
        app.turnReboundPlayerId = reboundId;
        app.turnReboundTimer = setTimeout(() => {
          app.turnReboundTimer = null;
          if (app.turnReboundPlayerId !== reboundId) return;
          app.turnReboundPlayerId = null;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }, 260);
      }
    }
    sfx.play(ev.kind);
    if (ev.unoAlertPlayerId) {
      setTimeout(() => sfx.play('uno_alert'), ev.kind === 'play' ? 140 : 200);
    }
    const hasChallengeVerdict = Boolean(
      (ev.kind === 'challenge_win' || ev.kind === 'challenge_fail') &&
      state.lastChallengeResult &&
      state.lastChallengeResult.challenged
    );
    if (hasChallengeVerdict) {
      hideSkillBanner();
    } else if (isHighImpactEvent(ev)) {
      showSkillBanner(ev, state);
    }
    const isDrawDeal = ev.kind === 'draw' && Number(ev.drawnCount) > 0 && state.phase !== 'LOBBY';
    const isReversePlay = ev.kind === 'reverse' && state.phase === 'PLAYING';
    let selfDrawToast = null;

    if (ev.kind === 'catch') {
      showToast(ev.text, 'error');
    } else if (ev.targetId === app.myId && SELF_PENALTY_KINDS.has(ev.kind) && !hasChallengeVerdict) {
      showToast(ev.text, 'uno');
    } else if (ev.kind === 'draw' && ev.drawerId === app.myId) {
      const me = state.players.find((p) => p.id === app.myId);
      const drawnCard = me && me.hand && me.hand.length > 0 ? me.hand[me.hand.length - 1] : null;
      app.lastSelfDrawnCardId = drawnCard ? drawnCard.id : null;
      const prefix = app.lastDrawWasAuto ? '无牌可出，已自动摸到' : '已摸到';
      app.lastDrawWasAuto = false;
      if (drawnCard) {
        if (ev.playable) {
          selfDrawToast = { text: `${prefix}${cardLabel(drawnCard)}，可立即打出`, type: 'success' };
        } else {
          selfDrawToast = { text: `${prefix}${cardLabel(drawnCard)}，无法打出`, type: undefined };
        }
        if (!isDrawDeal) {
          showToast(selfDrawToast.text, selfDrawToast.type);
        }
      }
    }

    if (ev.kind !== 'draw' && ev.kind !== 'uno') {
      app.lastSelfDrawnCardId = null;
      app.justScrolledDrawnId = null;
    }

    if (isReversePlay) {
      const prevDir = app.lastDirectionSeen === state.direction ? -state.direction : app.lastDirectionSeen;
      app.compassDisplayDirection = prevDir;
      app.lastDirectionSeen = state.direction;
      app.reverseStage = 'pending';
      const zoomAt = ev.isOpening ? 180 : REVERSE_ZOOM_DELAY_MS;
      const flipAt = ev.isOpening ? 560 : REVERSE_FLIP_DELAY_MS;
      const endAt = ev.isOpening ? 1240 : REVERSE_HOLD_END_MS;
      const targetSeq = state.seq;
      const isStandaloneReverse = !skippedId;
      if (isStandaloneReverse) {
        app.reverseHoldSeq = targetSeq;
      }

      const tZoom = setTimeout(() => {
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        app.reverseStage = 'zoom';
        sfx.play('reverse_zoom');
        renderTable(app.viewState);
      }, zoomAt);

      const tFlip = setTimeout(() => {
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        app.reverseStage = 'flip';
        app.compassDisplayDirection = app.viewState.direction;
        sfx.play('reverse_flip');
        if (dom.compassReverseLabel) {
          dom.compassReverseLabel.textContent =
            app.viewState.direction === 1 ? '↻ 转为顺时针' : '↺ 转为逆时针';
          dom.compassReverseLabel.classList.remove('hidden');
        }
        if (dom.directionBadge) {
          dom.directionBadge.classList.remove('badge-flip-pop');
          void dom.directionBadge.offsetWidth;
          dom.directionBadge.classList.add('badge-flip-pop');
          setTimeout(() => dom.directionBadge?.classList.remove('badge-flip-pop'), 500);
        }
        renderTable(app.viewState);
      }, flipAt);

      const tEnd = setTimeout(() => {
        app.reverseTimers = [];
        app.reverseStage = '';
        app.reverseHoldSeq = -1;
        dom.compassReverseLabel?.classList.add('hidden');
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        if (isStandaloneReverse) {
          const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
          if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
            sfx.play('your_turn');
          } else if (app.viewState.phase === 'PLAYING') {
            sfx.play('turn_step');
          }
          renderTable(app.viewState);
          scheduleAutoDraw(app.viewState);
        } else {
          renderTable(app.viewState);
        }
      }, endAt);

      app.reverseTimers = [tZoom, tFlip, tEnd];
    } else {
      app.compassDisplayDirection = state.direction;
      app.lastDirectionSeen = state.direction;
    }

    // Add a brief settle beat when an opponent's move hands the turn back to you
    const myIndex = state.players.findIndex((p) => p.id === app.myId);
    const isNowMyPlay = myIndex === state.currentPlayerIndex && state.phase === 'PLAYING';
    const cameFromOpponent = Boolean(ev.actorId && ev.actorId !== app.myId);

    if (app.handoffTimer) {
      clearTimeout(app.handoffTimer);
      app.handoffTimer = null;
    }

    if (skippedId) {
      const pace = getBotPace();
      const targetSeq = state.seq;
      app.handoffSettling = false;
      app.skipHoldTargetId = skippedId;
      app.skipHoldSeq = targetSeq;
      app.skipHoldTimer = setTimeout(() => {
        app.skipHoldTimer = null;
        app.skipHoldTargetId = null;
        app.skipHoldSeq = -1;
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
        if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
          sfx.play('your_turn');
        } else if (app.viewState.phase === 'PLAYING') {
          sfx.play('turn_step');
        }
        renderTable(app.viewState);
        scheduleAutoDraw(app.viewState);
      }, pace.skipHoldMs);
    } else if (isDrawDeal) {
      const targetSeq = state.seq;
      const drawerId = ev.drawerId || ev.actorId;
      const wasPlayable = Boolean(ev.playable);
      app.handoffSettling = false;
      app.drawHoldDrawerId = drawerId;
      app.drawHoldSeq = targetSeq;
      app.drawHoldTimer = setTimeout(() => {
        app.drawHoldTimer = null;
        app.drawHoldDrawerId = null;
        app.drawHoldSeq = -1;
        if (!app.viewState || app.viewState.seq !== targetSeq) return;
        sfx.play('card_land');
        if (drawerId === app.myId) {
          app.justLandedDrawnCardId = app.lastSelfDrawnCardId;
          if (selfDrawToast) {
            showToast(selfDrawToast.text, selfDrawToast.type);
          }
        }
        if (!wasPlayable) {
          const myIdx = app.viewState.players.findIndex((p) => p.id === app.myId);
          if (myIdx !== -1 && myIdx === app.viewState.currentPlayerIndex && app.viewState.phase === 'PLAYING') {
            sfx.play('your_turn');
          } else if (app.viewState.phase === 'PLAYING') {
            sfx.play('turn_step');
          }
        }
        renderTable(app.viewState);
        pulseBadgeReceiving(drawerId);
        scheduleAutoDraw(app.viewState);
      }, DRAW_DEAL_HOLD_MS);
    } else if (app.reverseHoldSeq === state.seq) {
      app.handoffSettling = false;
    } else if (isNowMyPlay && cameFromOpponent) {
      const pace = getBotPace();
      const settleMs = isHighImpactEvent(ev) ? pace.skillHandoffMs : pace.handoffMs;
      const targetSeq = state.seq;
      app.handoffSettling = true;
      app.handoffTimer = setTimeout(() => {
        app.handoffTimer = null;
        if (!app.handoffSettling) return;
        app.handoffSettling = false;
        if (app.viewState && app.viewState.seq === targetSeq && app.viewState.phase === 'PLAYING') {
          sfx.play('your_turn');
          renderTable(app.viewState);
        }
      }, settleMs);
    } else {
      app.handoffSettling = false;
    }

    // Give victim 1.2s to see the +4 card land and read the skill banner before covering screen with modal
    if (app.wild4ModalTimer) {
      clearTimeout(app.wild4ModalTimer);
      app.wild4ModalTimer = null;
    }
    if (
      state.phase === 'WILD4_CHALLENGE' &&
      state.pendingWild4 &&
      state.pendingWild4.victimId === app.myId
    ) {
      const targetSeq = state.seq;
      app.wild4DelayPendingSeq = targetSeq;
      app.wild4ModalTimer = setTimeout(() => {
        app.wild4ModalTimer = null;
        if (app.wild4DelayPendingSeq === targetSeq) {
          app.wild4DelayPendingSeq = -1;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }
      }, 1200);
    } else {
      app.wild4DelayPendingSeq = -1;
    }

    // Let players watch the winning last card land before covering the screen with settlement modal
    if (app.resultModalTimer) {
      clearTimeout(app.resultModalTimer);
      app.resultModalTimer = null;
    }
    if (ev.kind === 'win' && (state.phase === 'ROUND_OVER' || state.phase === 'MATCH_OVER')) {
      const targetSeq = state.seq;
      app.resultDelayPendingSeq = targetSeq;
      app.resultModalTimer = setTimeout(() => {
        app.resultModalTimer = null;
        if (app.resultDelayPendingSeq === targetSeq) {
          app.resultDelayPendingSeq = -1;
          if (app.viewState && app.viewState.seq === targetSeq) {
            renderTable(app.viewState);
          }
        }
      }, 1050);
    } else {
      app.resultDelayPendingSeq = -1;
    }
  }

  if (state.phase === 'LOBBY') {
    app.handoffSettling = false;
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
    clearDrawHoldState();
    clearReverseAnimState(1);
    app.justLandedDrawnCardId = null;
    dom.selfBar.classList.remove('is-active', 'is-skipped');
    dom.selfSkipTag?.classList.add('hidden');
    hideTurnPointerImmediate(true);
    dom.opponentsArea.innerHTML = '';
    clearActiveFlights();
    cancelAutoDraw();
    hideSkillBanner();
    dom.colorModal.classList.add('hidden');
    dom.wild4Modal.classList.add('hidden');
    hideVerdictModal();
    dom.resultModal.classList.add('hidden');
    dom.historyPopover.classList.add('hidden');
    switchScreen('lobby');
    renderLobby(state);
    return;
  }

  switchScreen('table');
  renderTable(state);
  if (isNewEvent && !ev.isOpening) {
    if (ev.playedCard) {
      launchCardPlayAnimation(ev);
      if (ev.drawnCount > 0) {
        const targetSeq = state.seq;
        app.penaltyDrawAnimTimer = setTimeout(() => {
          app.penaltyDrawAnimTimer = null;
          if (app.viewState && app.viewState.seq === targetSeq) {
            launchCardDrawAnimation(ev);
          }
        }, 460);
      }
    } else if (ev.drawnCount > 0) {
      launchCardDrawAnimation(ev);
    }
  }
  scheduleAutoDraw(state);
}

function cancelAutoDraw() {
  if (app.autoDrawTimer) {
    clearTimeout(app.autoDrawTimer);
    app.autoDrawTimer = null;
  }
  app.autoDrawScheduledSeq = -1;
}

function scheduleAutoDraw(state) {
  if (!state || state.phase !== 'PLAYING') {
    cancelAutoDraw();
    return;
  }
  if (app.skipHoldTargetId && app.skipHoldSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  if ((app.drawHoldDrawerId && app.drawHoldSeq === state.seq) || app.reverseHoldSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  const myIndex = state.players.findIndex((p) => p.id === app.myId);
  if (myIndex === -1 || myIndex !== state.currentPlayerIndex) {
    cancelAutoDraw();
    return;
  }
  const checkState = { ...state, discardPile: state.discardTop || [] };
  const playable = getPlayableCards(checkState, myIndex);
  if (playable.length > 0 || app.autoDrawTriggeredSeq === state.seq) {
    cancelAutoDraw();
    return;
  }
  if (app.autoDrawTimer && app.autoDrawScheduledSeq === state.seq) {
    return;
  }

  cancelAutoDraw();
  const pace = getBotPace();
  const lastKind = state.lastEvent?.kind;
  const isOpening = Boolean(state.lastEvent?.isOpening) || lastKind === 'round_start';
  const isSkill = isHighImpactEvent(state.lastEvent);
  let delayMs;
  if (state.unoVulnerablePlayerId) {
    delayMs = Math.max(3600, pace.unoWindowMs - 600);
  } else if (isOpening) {
    delayMs = isSkill ? pace.roundStartMs + 900 : 2500;
  } else if (isSkill) {
    delayMs = (app.handoffSettling ? pace.skillHandoffMs : 0) + 1250;
  } else {
    delayMs = (app.handoffSettling ? pace.handoffMs : 0) + 1150;
  }
  if (app.verdictModalTimer) {
    const verdictRemain = Math.max(0, app.verdictAutoHideAt - Date.now());
    delayMs = Math.max(delayMs, verdictRemain + 350);
  }

  const targetSeq = state.seq;
  app.autoDrawScheduledSeq = targetSeq;
  app.autoDrawTimer = setTimeout(() => {
    app.autoDrawTimer = null;
    app.autoDrawScheduledSeq = -1;
    if (!app.viewState || app.viewState.seq !== targetSeq || app.viewState.phase !== 'PLAYING') {
      return;
    }
    const idx = app.viewState.players.findIndex((p) => p.id === app.myId);
    if (idx === -1 || idx !== app.viewState.currentPlayerIndex) return;
    const cs = { ...app.viewState, discardPile: app.viewState.discardTop || [] };
    if (getPlayableCards(cs, idx).length > 0) return;

    app.autoDrawTriggeredSeq = targetSeq;
    app.lastDrawWasAuto = true;
    dispatchPlayerAction('DRAW_CARD');
  }, delayMs);
}

function stepAngleDirectional(prevDeg, targetNormDeg, preferredDir = 1) {
  const prevNorm = ((prevDeg % 360) + 360) % 360;
  const target = ((targetNormDeg % 360) + 360) % 360;
  let delta = target - prevNorm;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  if (Math.abs(Math.abs(delta) - 180) < 2) {
    delta = preferredDir >= 0 ? 180 : -180;
  }
  return prevDeg + delta;
}

function stopLobbyPointerLoop() {
  if (app.lobbyPointerTimer) {
    clearInterval(app.lobbyPointerTimer);
    app.lobbyPointerTimer = null;
  }
}

function updateLobbyPointerVisual() {
  if (!dom.lobbyPointerGroup) return;
  const slotCount = Math.max(3, app.lobbySlotCount || 3);
  const idx = app.lobbyPointerStep % slotCount;
  const screenDeg = (90 + idx * (360 / slotCount)) % 360;
  const svgDeg = (screenDeg + 90) % 360;
  app.lobbyPointerDeg = stepAngleDirectional(app.lobbyPointerDeg, svgDeg, 1);
  dom.lobbyPointerGroup.style.transform = `rotate(${app.lobbyPointerDeg}deg)`;

  dom.seatGrid.querySelectorAll('.seat-tile[data-slot-idx]').forEach((el) => {
    el.classList.toggle('pointer-focus', Number(el.dataset.slotIdx) === idx);
  });
}

function ensureLobbyPointerLoop(slotCount, activeSeatCount) {
  app.lobbySlotCount = slotCount;
  const cycleCount = activeSeatCount >= 2 ? activeSeatCount : slotCount;
  if (app.lobbyPointerStep >= cycleCount) {
    app.lobbyPointerStep = 0;
  }
  updateLobbyPointerVisual();
  if (app.lobbyPointerTimer) return;
  app.lobbyPointerTimer = setInterval(() => {
    if (!app.viewState || app.viewState.phase !== 'LOBBY') {
      stopLobbyPointerLoop();
      return;
    }
    const sc = Math.max(3, app.viewState.players.length);
    const cc = app.viewState.players.length >= 2 ? app.viewState.players.length : sc;
    app.lobbySlotCount = sc;
    app.lobbyPointerStep = (app.lobbyPointerStep + 1) % cc;
    updateLobbyPointerVisual();
  }, 1350);
}

function renderLobby(state) {
  dom.lobbyRoomCode.textContent = state.roomCode;
  dom.seatCountText.textContent = `${state.players.length} / ${MAX_PLAYERS}`;

  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mode);
    btn.disabled = !app.isHost;
  });

  const slotCount = Math.max(3, Math.min(MAX_PLAYERS, state.players.length));
  const rx = slotCount >= 5 ? 34 : 32;
  const ry = slotCount >= 5 ? 37 : 36;

  dom.seatGrid.innerHTML = '';
  for (let i = 0; i < slotCount; i++) {
    const p = state.players[i];
    const screenDeg = 90 + i * (360 / slotCount); // 90deg = bottom (6 o'clock), increasing clockwise
    const rad = (screenDeg * Math.PI) / 180;
    const xPct = (50 + rx * Math.cos(rad)).toFixed(2);
    const yPct = (50 + ry * Math.sin(rad)).toFixed(2);

    const tile = document.createElement('div');
    tile.dataset.slotIdx = String(i);
    tile.style.setProperty('--seat-x', `${xPct}%`);
    tile.style.setProperty('--seat-y', `${yPct}%`);

    if (!p) {
      tile.className = 'seat-tile empty';
      tile.innerHTML = `<span class="seat-order-badge">${i + 1}号</span><span>空座位</span>`;
      dom.seatGrid.appendChild(tile);
      continue;
    }
    tile.className = 'seat-tile';
    const roleLabel = p.isHost ? '房主' : p.isBot ? '电脑 AI' : p.id === app.myId ? '我自己' : '好友';
    tile.innerHTML = `
      <span class="seat-order-badge">${i + 1}号</span>
      <span class="emoji-bubble hidden" data-bubble-for="${p.id}"></span>
      <div class="seat-avatar">${p.avatar}</div>
      <div class="seat-info">
        <div class="seat-name"></div>
        <div class="seat-role">${roleLabel}</div>
      </div>
    `;
    tile.querySelector('.seat-name').textContent = p.name;
    if (app.isHost && p.id !== app.myId) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'seat-remove';
      rm.setAttribute('aria-label', `移除 ${p.name}`);
      rm.textContent = '✕';
      rm.addEventListener('click', () => hostRemoveSeat(p.id));
      tile.appendChild(rm);
    }
    dom.seatGrid.appendChild(tile);
  }

  ensureLobbyPointerLoop(slotCount, state.players.length);

  if (app.isHost) {
    dom.hostLobbyControls.classList.remove('hidden');
    dom.guestLobbyNotice.classList.add('hidden');
    dom.addBotBtn.disabled = state.players.length >= MAX_PLAYERS;
    dom.startMatchBtn.disabled = state.players.length < MIN_PLAYERS;
    dom.startMatchBtn.textContent =
      state.players.length < MIN_PLAYERS ? '至少需 2 人开局' : '开始发牌';
  } else {
    dom.hostLobbyControls.classList.add('hidden');
    dom.guestLobbyNotice.classList.remove('hidden');
    dom.guestLobbyNotice.textContent = '已入座，等待房主开始发牌';
  }

  renderEmojiBubblesOnly();
}

function getSortedHand(hand) {
  if (!app.sortHand) return hand;
  return [...hand].sort((a, b) => {
    if (COLOR_ORDER[a.color] !== COLOR_ORDER[b.color]) {
      return COLOR_ORDER[a.color] - COLOR_ORDER[b.color];
    }
    if (TYPE_ORDER[a.type] !== TYPE_ORDER[b.type]) {
      return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
    }
    return (a.value ?? 0) - (b.value ?? 0);
  });
}

function getTablePointerAngle(relStep, oppCount) {
  if (relStep === 0) return 180; // straight down toward self
  const maps = {
    1: [0],
    2: [316, 44],
    3: [296, 0, 64],
    4: [282, 326, 34, 78],
    5: [280, 320, 0, 40, 80],
  };
  const arr = maps[oppCount];
  if (arr && arr[relStep - 1] !== undefined) return arr[relStep - 1];
  return (180 + (relStep * 360) / (oppCount + 1)) % 360;
}

function createOpponentSeatElement(playerId) {
  const seat = document.createElement('div');
  seat.className = 'opp-seat';
  seat.dataset.playerId = playerId;
  seat.innerHTML = `
    <span class="emoji-bubble hidden"></span>
    <span class="opp-action-pill hidden"></span>
    <div class="opp-main">
      <div class="opp-top-row">
        <span class="opp-avatar"></span>
        <div class="opp-name"></div>
      </div>
      <div class="opp-bottom-row">
        <div class="opp-sub-meta">
          <span class="opp-score"></span>
          <span class="opp-next-tag hidden">下家</span>
        </div>
        <div class="opp-cards-badge">
          <span class="opp-cards-num"></span>
          <span class="opp-cards-unit">张</span>
        </div>
      </div>
    </div>
    <div class="recent-cards-rail opp-recent-rail" aria-label="最近出牌"></div>
  `;
  seat.querySelector('.emoji-bubble').setAttribute('data-bubble-for', playerId);
  seat.addEventListener('click', () => {
    if (seat.dataset.vulnerable === '1') {
      dispatchPlayerAction('CATCH_UNO');
    }
  });
  seat.addEventListener('keydown', (e) => {
    if (seat.dataset.vulnerable === '1' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      dispatchPlayerAction('CATCH_UNO');
    }
  });
  return seat;
}

function syncOpponentSeatElement(seat, player, { isActive, isSkipped, isDealing, isOneCard, isLowCards, isVuln, isNextAfterMe, count, lastEv }) {
  seat.classList.toggle('is-active', isActive);
  seat.classList.toggle('is-skipped', Boolean(isSkipped));
  seat.classList.toggle('is-one-card', isOneCard);
  seat.classList.toggle('is-low-cards', !isOneCard && isLowCards);
  seat.classList.toggle('is-vulnerable', isVuln);

  let pillKind = '';
  let pillText = '';
  if (isSkipped) {
    pillKind = 'hit is-skip-call';
    pillText = getSkipPillText(lastEv);
  } else if (isDealing) {
    pillKind = 'dealing';
    pillText = '无牌 · 发牌中...';
  } else if (isActive) {
    pillKind = 'thinking';
    pillText = player.isBot ? '思考中...' : '出牌中...';
  } else if (lastEv && lastEv.targetId === player.id && lastEv.targetTag) {
    pillKind = 'hit';
    pillText = SKIP_TURN_EVENT_KINDS.has(lastEv.kind) ? getSkipPillText(lastEv) : lastEv.targetTag;
  } else if (
    lastEv &&
    lastEv.actorId === player.id &&
    lastEv.actorTag &&
    lastEv.kind !== 'play' &&
    lastEv.kind !== 'uno'
  ) {
    pillKind = isHighImpactEvent(lastEv) ? 'skill' : 'acted';
    pillText = lastEv.actorTag;
  }

  const pillEl = seat.querySelector('.opp-action-pill');
  const nextPillKey = pillText ? `${pillKind}|${pillText}` : '';
  if (pillEl.dataset.pillKey !== nextPillKey) {
    pillEl.dataset.pillKey = nextPillKey;
    if (pillText) {
      pillEl.textContent = pillText;
      pillEl.className = 'opp-action-pill hidden';
      void pillEl.offsetWidth;
      pillEl.className = `opp-action-pill ${pillKind}`;
    } else {
      pillEl.textContent = '';
      pillEl.className = 'opp-action-pill hidden';
    }
  }

  seat.querySelector('.opp-avatar').textContent = player.avatar;
  seat.querySelector('.opp-name').textContent = player.name;
  seat.querySelector('.opp-score').textContent = `${player.score}分`;
  seat.querySelector('.opp-next-tag').classList.toggle('hidden', !isNextAfterMe);
  const badgeEl = seat.querySelector('.opp-cards-badge');
  badgeEl.setAttribute('aria-label', `剩余 ${count} 张`);
  seat.querySelector('.opp-cards-num').textContent = String(count);
  populateRecentCardsRail(seat.querySelector('.opp-recent-rail'), player.playedHistory);

  const canCatch = isVuln && player.id !== app.myId;
  seat.dataset.vulnerable = canCatch ? '1' : '0';
  if (canCatch) {
    seat.title = '点击抓漏喊 UNO (+2)';
    seat.setAttribute('role', 'button');
    seat.setAttribute('tabindex', '0');
  } else {
    seat.removeAttribute('title');
    seat.removeAttribute('role');
    seat.removeAttribute('tabindex');
  }
}

function renderTable(state) {
  stopLobbyPointerLoop();
  const myIndex = state.players.findIndex((p) => p.id === app.myId);
  const me = state.players[myIndex];
  const isActiveTurnPhase = ACTIVE_TURN_PHASES.has(state.phase);
  const isSkipHolding = Boolean(app.skipHoldTargetId && app.skipHoldSeq === state.seq);
  const skippedIdx = isSkipHolding
    ? state.players.findIndex((p) => p.id === app.skipHoldTargetId)
    : -1;
  const isDrawHolding = Boolean(app.drawHoldDrawerId && app.drawHoldSeq === state.seq);
  const drawHoldIdx = isDrawHolding
    ? state.players.findIndex((p) => p.id === app.drawHoldDrawerId)
    : -1;
  const isReverseHolding = Boolean(app.reverseHoldSeq === state.seq);
  const isMyTurn = myIndex === state.currentPlayerIndex;
  const isMyTurnInteractive =
    isMyTurn && !app.handoffSettling && !isSkipHolding && !isDrawHolding && !isReverseHolding;
  const checkState = { ...state, discardPile: state.discardTop || [] };
  const lastEv = state.lastEvent || null;

  // HUD
  dom.tableModeLabel.textContent = `第${state.roundNumber}局`;
  const hasBots = state.players.some((p) => p.isBot);
  dom.botSpeedBtn.classList.toggle('hidden', !(app.isHost && hasBots));
  syncBotSpeedButton();

  // Opponents arranged in spatial clockwise arch after me (reuse DOM nodes so frame transitions run smoothly)
  const n = state.players.length;
  const oppCount = Math.max(0, n - 1);
  dom.opponentsArea.dataset.oppCount = String(oppCount);
  dom.tableScreen.dataset.oppRows = oppCount >= 4 ? '2' : '1';
  const nextAfterMeIdx = n > 1 && myIndex !== -1 ? (myIndex + state.direction + n) % n : -1;

  const oppEntries = [];
  for (let step = 1; step < n; step++) {
    const idx = (myIndex + step) % n;
    oppEntries.push({ idx, player: state.players[idx] });
  }

  const existingSeats = Array.from(dom.opponentsArea.children);
  const canReuseSeats =
    existingSeats.length === oppEntries.length &&
    existingSeats.every((el, i) => el.dataset.playerId === oppEntries[i].player.id);

  if (!canReuseSeats) {
    dom.opponentsArea.innerHTML = '';
  }

  oppEntries.forEach(({ idx, player: p }, i) => {
    const isSkipped = isSkipHolding && p.id === app.skipHoldTargetId;
    const isDealingThisSeat = isDrawHolding && p.id === app.drawHoldDrawerId;
    const isActive =
      isDealingThisSeat ||
      (idx === state.currentPlayerIndex &&
        isActiveTurnPhase &&
        !isSkipHolding &&
        !isDrawHolding &&
        !isReverseHolding &&
        app.turnReboundPlayerId !== p.id);
    const isVuln = state.unoVulnerablePlayerId === p.id;
    const isNextAfterMe = n > 2 && idx === nextAfterMeIdx;
    const rawCount = p.hand ? p.hand.length : p.handCount;
    const count = isDealingThisSeat ? Math.max(0, rawCount - 1) : rawCount;
    const isOneCard = count === 1;
    const isLowCards = count === 2;

    const seat = canReuseSeats ? existingSeats[i] : createOpponentSeatElement(p.id);
    syncOpponentSeatElement(seat, p, {
      isActive,
      isSkipped,
      isDealing: isDealingThisSeat,
      isOneCard,
      isLowCards,
      isVuln,
      isNextAfterMe,
      count,
      lastEv,
    });
    if (!canReuseSeats) {
      dom.opponentsArea.appendChild(seat);
    }
  });

  // Orbit Ring, Rotating Turn Compass, Direction & Current Color
  const colorKey = state.currentColor || 'neutral';
  const shownDir = app.reverseStage ? app.compassDisplayDirection : state.direction;
  const dirClass = shownDir === 1 ? 'dir-cw' : 'dir-ccw';
  const stageCls =
    app.reverseStage === 'zoom'
      ? ' reverse-stage-zoom'
      : app.reverseStage === 'flip'
        ? ' reverse-stage-flip'
        : '';
  dom.orbitRing.className = `orbit-ring color-${colorKey}`;
  if (dom.turnCompass) {
    dom.turnCompass.className = `turn-compass ${dirClass} color-${colorKey}${stageCls}`;
  }
  if (dom.turnPointerGroup) {
    if (!isActiveTurnPhase || myIndex === -1 || n < 2) {
      hideTurnPointerImmediate(true);
    } else if (isReverseHolding) {
      hideTurnPointerImmediate(false);
    } else {
      const pointerIdx =
        isSkipHolding && skippedIdx !== -1
          ? skippedIdx
          : isDrawHolding && drawHoldIdx !== -1
            ? drawHoldIdx
            : state.currentPlayerIndex;
      const nextTargetPlayer = state.players[pointerIdx];
      const nextTargetId = nextTargetPlayer ? nextTargetPlayer.id : null;

      if (nextTargetId && nextTargetId !== app.pointerTargetId) {
        let fromIdx = -1;
        if (app.pointerTargetId) {
          fromIdx = state.players.findIndex((p) => p.id === app.pointerTargetId);
        } else if (lastEv?.isOpening && state.dealerIndex !== undefined) {
          fromIdx =
            lastEv.kind === 'reverse' && n > 2 && state.dealerIndex === pointerIdx
              ? (state.dealerIndex + 1) % n
              : state.dealerIndex;
        } else if (lastEv?.actorId) {
          fromIdx = state.players.findIndex((p) => p.id === lastEv.actorId);
        }

        const hasOrigin = fromIdx !== -1 && fromIdx !== pointerIdx;
        if (!app.pointerVisible && hasOrigin) {
          const fromRel = (fromIdx - myIndex + n) % n;
          const fromNorm = getTablePointerAngle(fromRel, oppCount);
          app.tablePointerDeg = stepAngleDirectional(app.tablePointerDeg, fromNorm, state.direction);
          dom.turnPointerGroup.classList.add('no-sweep');
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          if (dom.turnCompass) void dom.turnCompass.offsetWidth;
          dom.turnPointerGroup.classList.remove('no-sweep');
        }

        const toRel = (pointerIdx - myIndex + n) % n;
        const targetDeg = getTablePointerAngle(toRel, oppCount);
        app.tablePointerDeg = stepAngleDirectional(app.tablePointerDeg, targetDeg, state.direction);
        app.pointerTargetId = nextTargetId;
        if (app.pointerHideTimer) {
          clearTimeout(app.pointerHideTimer);
          app.pointerHideTimer = null;
        }

        if (hasOrigin || isSkipHolding || app.pointerVisible) {
          app.pointerVisible = true;
          dom.turnPointerGroup.classList.add('is-visible');
          dom.turnPointerGroup.classList.toggle('is-skip-hold', isSkipHolding);
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          if (!isSkipHolding) {
            app.pointerHideTimer = setTimeout(() => {
              app.pointerHideTimer = null;
              app.pointerVisible = false;
              dom.turnPointerGroup?.classList.remove('is-visible', 'is-skip-hold');
            }, POINTER_SWEEP_HIDE_MS);
          }
        } else {
          dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
          dom.turnPointerGroup.classList.remove('is-visible', 'is-skip-hold');
        }
      } else {
        if (isSkipHolding && !app.pointerVisible) {
          if (app.pointerHideTimer) {
            clearTimeout(app.pointerHideTimer);
            app.pointerHideTimer = null;
          }
          app.pointerVisible = true;
        }
        dom.turnPointerGroup.style.transform = `rotate(${app.tablePointerDeg}deg)`;
        dom.turnPointerGroup.classList.toggle('is-visible', app.pointerVisible);
        dom.turnPointerGroup.classList.toggle('is-skip-hold', isSkipHolding && app.pointerVisible);
      }
    }
  }
  dom.directionBadge.textContent = shownDir === 1 ? '顺时针 ↻' : '逆时针 ↺';
  dom.activeColorBadge.className = `color-badge ${colorKey}`;
  dom.activeColorName.textContent = state.currentColor
    ? `当前${COLOR_LABELS[state.currentColor]}`
    : '等待选色';

  // Draw Pile
  const playableCards = me ? getPlayableCards(checkState, myIndex) : [];
  const canDraw = isMyTurnInteractive && state.phase === 'PLAYING';
  dom.drawPileBtn.disabled = !canDraw;
  dom.drawPileBtn.classList.toggle('must-draw', canDraw && playableCards.length === 0);
  dom.drawCountTag.textContent = `摸牌 ${state.drawPileCount}`;

  // Discard Pile stack
  dom.discardStack.innerHTML = '';
  const topStack = state.discardTop || [];
  const shouldAnimateTop = Boolean(
    lastEv &&
    lastEv.seq !== app.justAnimatedEventSeq &&
    CARD_PLAY_EVENT_KINDS.has(lastEv.kind) &&
    (!lastEv.playedCard || lastEv.isOpening)
  );
  if (shouldAnimateTop && lastEv) {
    app.justAnimatedEventSeq = lastEv.seq;
  }
  topStack.forEach((card, i) => {
    const el = createCardElement(card, 'card-md');
    const isLatest = i === topStack.length - 1;
    const angle = isLatest ? Math.round(hashAngle(card.id) * 0.5) : hashAngle(card.id);
    const shiftX = (i - (topStack.length - 1)) * 2;
    el.style.setProperty('--card-x', `${shiftX}px`);
    el.style.setProperty('--card-rot', `${angle}deg`);
    if (isLatest && shouldAnimateTop) {
      el.classList.add('card-landing');
    }
    dom.discardStack.appendChild(el);
  });

  // Persistent recent action feed & history popover (large text, never overwritten by your-turn prompt)
  dom.lastActionText.textContent = lastEv?.text || state.statusText || '准备发牌';
  const isSkillEvent = isHighImpactEvent(lastEv);
  const accentCls = state.currentColor ? `accent-${state.currentColor}` : '';
  const shouldFlashBar = Boolean(lastEv && lastEv.seq !== app.justFlashedActionSeq);
  dom.lastActionBar.className = `last-action-bar ${accentCls}${isSkillEvent ? ' accent-skill' : ''}`;
  if (shouldFlashBar && lastEv) {
    app.justFlashedActionSeq = lastEv.seq;
    void dom.lastActionBar.offsetWidth;
    dom.lastActionBar.classList.add('action-bar-flash');
  }
  const logs = (state.recentLogs || []).slice().reverse();
  if (logs.length === 0) {
    dom.historyPopover.innerHTML = `<div class="history-title">本局出牌记录</div><div class="history-item">暂无记录</div>`;
  } else {
    dom.historyPopover.innerHTML =
      `<div class="history-title">最近 ${logs.length} 步出牌记录</div>` +
      logs
        .map(
          (entry, idx) =>
            `<div class="history-item${idx === 0 ? ' latest' : ''}">${idx === 0 ? '最新：' : ''}${escapeHtml(entry.text)}</div>`
        )
        .join('');
  }

  // Turn Banner & Action Buttons
  const activePlayer = state.players[state.currentPlayerIndex];
  if (isSkipHolding && skippedIdx !== -1) {
    const skippedPlayer = state.players[skippedIdx];
    const skippedLabel = skippedPlayer.id === app.myId ? '你' : skippedPlayer.name;
    const nextLabel = activePlayer ? (activePlayer.id === app.myId ? '你' : activePlayer.name) : '';
    const isPenaltySkip = Boolean(
      lastEv &&
      (lastEv.kind === 'draw2' || lastEv.kind === 'draw4' || lastEv.kind === 'challenge_fail')
    );
    dom.turnBanner.textContent = isPenaltySkip
      ? `⊘ ${skippedLabel} 罚摸并跳过，即将轮到 ${nextLabel}...`
      : `⊘ ${skippedLabel} 被跳过回合，即将轮到 ${nextLabel}...`;
    dom.turnBanner.classList.remove('my-turn', 'deal-announcing');
    dom.turnBanner.classList.add('skip-announcing');
  } else if (isDrawHolding && drawHoldIdx !== -1) {
    const drawer = state.players[drawHoldIdx];
    dom.turnBanner.textContent =
      drawer.id === app.myId
        ? '无牌可出，正在从牌堆为你发牌...'
        : `${drawer.name} 无牌可出，正在从牌堆发牌...`;
    dom.turnBanner.classList.remove('my-turn', 'skip-announcing');
    dom.turnBanner.classList.add('deal-announcing');
  } else if (isReverseHolding) {
    dom.turnBanner.textContent =
      app.reverseStage === 'flip'
        ? shownDir === 1
          ? '⇄ 旋转方向已反转，改为顺时针 ↻'
          : '↺ 旋转方向已反转，改为逆时针 ↺'
        : '⇄ 打出反转牌，即将转换出牌方向...';
    dom.turnBanner.classList.remove('my-turn', 'deal-announcing');
    dom.turnBanner.classList.add('skip-announcing');
  } else {
    dom.turnBanner.classList.remove('skip-announcing', 'deal-announcing');
    if (isMyTurn && state.phase === 'PLAYING' && playableCards.length === 0) {
      if (state.unoVulnerablePlayerId && state.unoVulnerablePlayerId !== app.myId) {
        dom.turnBanner.textContent = '无牌可出，可先点抓漏，即将自动发牌...';
      } else if (app.handoffSettling) {
        dom.turnBanner.textContent = '无牌可出，即将从牌堆为你发牌...';
      } else {
        dom.turnBanner.textContent = '无牌可出，可点摸牌堆或稍候自动发牌...';
      }
      dom.turnBanner.classList.remove('my-turn');
    } else if (isMyTurn && state.phase === 'PLAYING' && app.handoffSettling) {
      dom.turnBanner.textContent = '对手已出牌，即将轮到你...';
      dom.turnBanner.classList.remove('my-turn');
    } else if (isMyTurn && state.phase === 'PLAYING') {
      dom.turnBanner.textContent = '轮到你出牌，点击高亮手牌';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'DRAWN_DECISION') {
      dom.turnBanner.textContent = '已摸到可出牌，点击高亮新牌打出或结束回合';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'OPENING_WILD_COLOR') {
      dom.turnBanner.textContent = '开局翻出变色牌，请选择起始颜色';
      dom.turnBanner.classList.add('my-turn');
    } else if (isMyTurn && state.phase === 'WILD4_CHALLENGE') {
      dom.turnBanner.textContent = '对手打出王牌 +4，请选择是否质疑';
      dom.turnBanner.classList.add('my-turn');
    } else if (activePlayer) {
      dom.turnBanner.textContent = activePlayer.isBot
        ? `轮到 ${activePlayer.name} 思考出牌...`
        : `等待 ${activePlayer.name} 行动`;
      dom.turnBanner.classList.remove('my-turn');
    } else {
      dom.turnBanner.textContent = state.statusText || '';
      dom.turnBanner.classList.remove('my-turn');
    }
  }

  dom.passDrawnBtn.classList.toggle(
    'hidden',
    !(isMyTurn && state.phase === 'DRAWN_DECISION' && !isDrawHolding)
  );

  const canPreCallUno =
    me &&
    me.hand.length === 2 &&
    isMyTurn &&
    !isSkipHolding &&
    !isDrawHolding &&
    !isReverseHolding &&
    (state.phase === 'PLAYING' || state.phase === 'DRAWN_DECISION') &&
    !me.unoArmed &&
    playableCards.length > 0;
  const isSelfVulnerable = me && me.hand.length === 1 && state.unoVulnerablePlayerId === me.id;
  dom.unoCallBtn.classList.toggle('hidden', !(canPreCallUno || isSelfVulnerable));
  dom.unoCallBtn.classList.toggle('urgent', Boolean(isSelfVulnerable));
  dom.unoCallBtn.textContent = isSelfVulnerable ? '快喊 UNO!' : '预喊 UNO';

  const canCatchOpponent =
    Boolean(state.unoVulnerablePlayerId) && state.unoVulnerablePlayerId !== app.myId;
  const culprit = canCatchOpponent
    ? state.players.find((p) => p.id === state.unoVulnerablePlayerId)
    : null;
  dom.catchUnoBtn.classList.toggle('hidden', !canCatchOpponent);
  if (canCatchOpponent) {
    dom.catchUnoBtn.textContent = `抓 ${culprit ? culprit.name : ''} 漏喊 +2`;
  }

  // Self Bar & Hand Cards
  if (me) {
    const isSelfSkipped = isSkipHolding && app.skipHoldTargetId === me.id;
    const isSelfDealing = isDrawHolding && app.drawHoldDrawerId === me.id;
    const selfShownCount = isSelfDealing ? Math.max(0, me.hand.length - 1) : me.hand.length;
    const isSelfActive =
      isSelfDealing ||
      (isMyTurn &&
        isActiveTurnPhase &&
        !isSkipHolding &&
        !isDrawHolding &&
        !isReverseHolding &&
        app.optimisticTurnEndedSeq !== state.seq &&
        app.turnReboundPlayerId !== me.id);
    dom.selfBar.classList.toggle('is-active', isSelfActive);
    dom.selfBar.classList.toggle('is-skipped', isSelfSkipped);
    dom.selfBar.classList.toggle('is-one-card', selfShownCount === 1);
    if (dom.selfSkipTag) {
      dom.selfSkipTag.classList.toggle('hidden', !isSelfSkipped);
      if (isSelfSkipped) {
        dom.selfSkipTag.textContent = getSkipPillText(lastEv);
      }
    }
    dom.selfAvatar.textContent = me.avatar;
    dom.selfName.textContent = me.name;
    populateRecentCardsRail(dom.selfRecentRail, me.playedHistory);
    dom.selfScoreText.textContent = `${me.score} 分`;
    dom.selfCountText.innerHTML = `<span class="self-count-label">余牌</span><span class="self-count-num">${selfShownCount}</span><span class="self-count-unit">张</span>`;
    dom.selfCountText.classList.toggle('is-one-card', selfShownCount === 1);
    dom.selfCountText.classList.toggle('is-low-cards', selfShownCount === 2);
    dom.selfUnoTag.classList.toggle('hidden', !(me.unoArmed || (me.hand.length === 1 && me.unoSafe)));
    dom.selfUnoTag.textContent = me.unoArmed ? '已预喊 UNO' : 'UNO';
    dom.sortHandBtn.classList.toggle('active', app.sortHand);

    const ordered = getSortedHand(me.hand);
    const overlap = ordered.length >= 11 ? -30 : ordered.length >= 8 ? -22 : ordered.length >= 6 ? -13 : -4;
    dom.handTray.innerHTML = '';
    dom.handTray.style.setProperty('--overlap', `${overlap}px`);

    let drawnBtnToScroll = null;
    ordered.forEach((card) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.cardId = card.id;
      const playable = isMyTurnInteractive && canPlayCard(checkState, myIndex, card);
      const isDrawn = state.phase === 'DRAWN_DECISION' && card.id === state.drawnCardId;
      const isJustDrawn = Boolean(app.lastSelfDrawnCardId && card.id === app.lastSelfDrawnCardId);
      const isPendingDealCard = isSelfDealing && isJustDrawn;
      const isDealtInCard = Boolean(app.justLandedDrawnCardId && card.id === app.justLandedDrawnCardId);
      let cls = 'hand-card-btn';
      if (isMyTurnInteractive && (state.phase === 'PLAYING' || state.phase === 'DRAWN_DECISION')) {
        cls += playable ? ' playable' : ' dimmed';
      } else {
        cls += ' waiting';
      }
      if (isDrawn && !isPendingDealCard) cls += ' drawn-highlight';
      if (isJustDrawn && !isPendingDealCard) cls += ' just-drawn';
      if (isPendingDealCard) cls += ' flight-pending';
      else if (isDealtInCard) cls += ' card-dealt-in';
      btn.className = cls;
      btn.disabled = !playable;
      btn.setAttribute('aria-label', `${COLOR_LABELS[card.color]} ${card.value ?? card.type}`);
      btn.appendChild(createCardElement(card, 'card-hand'));
      if ((isJustDrawn || isDrawn) && !isPendingDealCard) {
        const tag = document.createElement('span');
        tag.className = 'new-card-tag';
        tag.textContent = '新摸';
        btn.appendChild(tag);
        if (app.justScrolledDrawnId !== card.id) {
          drawnBtnToScroll = { btn, id: card.id };
        }
      }
      if (playable) {
        btn.addEventListener('click', (e) => handleHandCardClick(card, state, me, e.currentTarget));
      }
      dom.handTray.appendChild(btn);
    });
    if (app.justLandedDrawnCardId) {
      app.justLandedDrawnCardId = null;
    }

    if (drawnBtnToScroll && dom.handScroll) {
      app.justScrolledDrawnId = drawnBtnToScroll.id;
      const targetBtn = drawnBtnToScroll.btn;
      requestAnimationFrame(() => {
        targetBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
      });
    }
  }

  // Opening Wild Color Picker Modal
  if (isMyTurn && state.phase === 'OPENING_WILD_COLOR') {
    app.pendingOpeningWild = true;
    app.pendingWildCard = null;
    dom.colorModalTitle.textContent = '开局变色牌：选择起始颜色';
    dom.wildBluffWarning.classList.add('hidden');
    dom.cancelColorBtn.classList.add('hidden');
    dom.colorModal.classList.remove('hidden');
  } else if (app.pendingOpeningWild) {
    app.pendingOpeningWild = false;
    dom.colorModal.classList.add('hidden');
  }
  if (
    app.pendingWildCard &&
    (!isMyTurn || (state.phase !== 'PLAYING' && state.phase !== 'DRAWN_DECISION'))
  ) {
    app.pendingWildCard = null;
    dom.colorModal.classList.add('hidden');
  }

  // Wild +4 Challenge Modal (for victim only, after brief 1.2s landing reveal)
  const showWild4 =
    state.phase === 'WILD4_CHALLENGE' &&
    state.pendingWild4 &&
    state.pendingWild4.victimId === app.myId &&
    app.wild4DelayPendingSeq !== state.seq;
  dom.wild4Modal.classList.toggle('hidden', !showWild4);
  if (showWild4) {
    const pw = state.pendingWild4;
    const prevName = COLOR_LABELS[pw.previousColor] || '上一轮颜色';
    const nextName = COLOR_LABELS[pw.chosenColor] || '新颜色';
    dom.wild4Desc.textContent = `${pw.sourceName} 打出王牌 +4 并指定${nextName}。若你怀疑对方手中有${prevName}牌，可以发起质疑查验手牌。`;
  }

  // Challenge Verdict Proof Notice (auto-dismisses after pace-aware reading window)
  const cr = state.lastChallengeResult;
  if (
    cr &&
    cr.challenged &&
    state.phase !== 'ROUND_OVER' &&
    state.phase !== 'MATCH_OVER'
  ) {
    if (cr.id !== app.lastVerdictIdSeen) {
      app.lastVerdictIdSeen = cr.id;
      showVerdictModal(cr);
    }
  } else if (app.activeVerdictId || !dom.verdictModal.classList.contains('hidden')) {
    hideVerdictModal();
  }

  // Round / Match Settlement Modal
  const isOver =
    (state.phase === 'ROUND_OVER' || state.phase === 'MATCH_OVER') &&
    state.roundSummary &&
    app.resultDelayPendingSeq !== state.seq;
  dom.resultModal.classList.toggle('hidden', !isOver);
  if (isOver) {
    renderResultModal(state);
  }

  renderEmojiBubblesOnly();
}

function handleHandCardClick(card, state, me, btnEl = null) {
  dom.historyPopover.classList.add('hidden');
  if (btnEl && typeof btnEl.getBoundingClientRect === 'function') {
    const r = btnEl.getBoundingClientRect();
    app.lastPlayedOrigin = {
      cardId: card.id,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      ts: Date.now(),
    };
  } else {
    app.lastPlayedOrigin = null;
  }
  const isLastCard = me.hand.length === 1;
  if (card.color === 'wild' && !isLastCard) {
    app.pendingWildCard = card;
    app.pendingOpeningWild = false;
    dom.colorModalTitle.textContent =
      card.type === 'wild4' ? '打出王牌 +4：选择颜色' : '打出变色牌：选择颜色';
    const isBluff =
      card.type === 'wild4' && hasMatchingColor(me.hand, state.currentColor, card.id);
    dom.wildBluffWarning.classList.toggle('hidden', !isBluff);
    dom.cancelColorBtn.classList.remove('hidden');
    dom.colorModal.classList.remove('hidden');
    sfx.play('tap');
    return;
  }

  dispatchPlayerAction('PLAY_CARD', {
    cardId: card.id,
    chosenColor: card.color === 'wild' ? state.currentColor || 'red' : null,
    preCalledUno: Boolean(me.unoArmed),
  });
}

function renderResultModal(state) {
  const sum = state.roundSummary;
  const mySeat = state.players.find((p) => p.id === app.myId);
  if (mySeat && sum) {
    const wonRound = sum.winnerId === app.myId;
    const wonMatch = Boolean(sum.isMatchWin && wonRound);
    const pointsEarned = wonRound ? Number(sum.roundPoints) || 0 : 0;
    authManager.recordRoundResult({
      matchKey: app.isSolo ? 'solo' : app.roomCode || 'online',
      roundNumber: sum.roundNumber || 1,
      seq: state.seq || 0,
      wonRound,
      wonMatch,
      pointsEarned,
    });
  }
  if (sum.isMatchWin) {
    dom.resultTitle.textContent = `${sum.winnerName} 获得最终胜利`;
    dom.resultSubtitle.textContent =
      state.mode === 'single'
        ? `本局赢得 ${sum.roundPoints} 分`
        : `第 ${sum.roundNumber} 局赢下 ${sum.roundPoints} 分，累计 ${sum.winnerTotalScore} 分达成 500 分目标`;
  } else {
    dom.resultTitle.textContent = `第 ${sum.roundNumber} 局：${sum.winnerName} 获胜`;
    dom.resultSubtitle.textContent = `本局获得对手剩余手牌 ${sum.roundPoints} 分，累计 ${sum.winnerTotalScore} / ${TARGET_SCORE} 分`;
  }

  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);
  dom.leaderboardList.innerHTML = '';
  sortedPlayers.forEach((p) => {
    const bd = sum.breakdown.find((x) => x.id === p.id);
    const pct = Math.min(100, Math.round((p.score / TARGET_SCORE) * 100));
    const row = document.createElement('div');
    row.className = `lb-row${p.id === sum.winnerId ? ' winner' : ''}`;
    const subText =
      p.id === sum.winnerId
        ? `本局最先出完手牌，加 ${sum.roundPoints} 分`
        : `剩余 ${bd?.remainingCount || 0} 张，贡献 ${bd?.pointsContributed || 0} 分`;
    row.innerHTML = `
      <div class="lb-head">
        <span class="lb-player">${p.avatar} ${escapeHtml(p.name)}</span>
        <span class="lb-score">${p.score} 分</span>
      </div>
      ${state.mode === 'points500' ? `<div class="lb-bar"><div class="lb-bar-fill" style="width:${pct}%"></div></div>` : ''}
      <div class="lb-sub">${subText}</div>
    `;
    dom.leaderboardList.appendChild(row);
  });

  if (app.isHost) {
    dom.resultActions.classList.remove('hidden');
    dom.guestResultWait.classList.add('hidden');
    dom.nextRoundBtn.textContent = sum.isMatchWin ? '再来一场' : '开始下一局';
    dom.backLobbyResultBtn.textContent = app.isSolo ? '返回首页' : '返回房间大厅';
  } else {
    dom.resultActions.classList.add('hidden');
    dom.guestResultWait.classList.remove('hidden');
    dom.guestResultWait.textContent = sum.isMatchWin
      ? '等待房主开启新比赛'
      : '等待房主开始下一局';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Event Listeners Initialization
function init() {
  dom.nicknameInput.value = app.myName;
  dom.customBrokerInput.value = app.customBroker;
  syncSoundButtons();
  syncBotSpeedButton();

  // Render avatar buttons
  dom.avatarPicker.innerHTML = '';
  AVATARS.forEach((emoji) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `avatar-opt${emoji === app.myAvatar ? ' selected' : ''}`;
    btn.textContent = emoji;
    btn.setAttribute('aria-label', `头像 ${emoji}`);
    btn.addEventListener('click', () => {
      app.myAvatar = emoji;
      saveValue(STORAGE_AVATAR, emoji);
      authManager.updateProfile({ avatar: emoji });
      syncAvatarPickerSelection();
      sfx.play('tap');
    });
    dom.avatarPicker.appendChild(btn);
  });

  dom.nicknameInput.addEventListener('change', syncProfileInputs);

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
  });
  dom.roomCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinOnlineRoom(dom.roomCodeInput.value);
  });
  dom.soloPlayBtn.addEventListener('click', startSoloGame);

  // Lobby events
  dom.leaveLobbyBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.copyInviteBtn.addEventListener('click', () =>
    copyText(getInviteUrl(app.roomCode), '邀请链接已复制，发给好友即可加入')
  );
  dom.copyCodeBtn.addEventListener('click', () =>
    copyText(app.roomCode, `房号 ${app.roomCode} 已复制`)
  );
  dom.addBotBtn.addEventListener('click', hostAddBot);
  dom.startMatchBtn.addEventListener('click', () => hostStartRound(true));
  dom.lobbyModeSwitch.querySelectorAll('.mini-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => hostSetMode(btn.dataset.mode));
  });

  // Table events
  dom.exitTableBtn.addEventListener('click', () => leaveCurrentRoom());
  dom.tableRoomBtn.addEventListener('click', () => {
    if (!app.isSolo && app.roomCode) {
      copyText(getInviteUrl(app.roomCode), `邀请链接已复制，房号 ${app.roomCode}`);
    }
  });
  dom.drawPileBtn.addEventListener('click', () => {
    dom.historyPopover.classList.add('hidden');
    cancelAutoDraw();
    if (app.viewState) {
      app.autoDrawTriggeredSeq = app.viewState.seq;
    }
    app.lastDrawWasAuto = false;
    dispatchPlayerAction('DRAW_CARD');
  });
  dom.botSpeedBtn.addEventListener('click', cycleBotPace);
  dom.lastActionBar.addEventListener('click', (e) => {
    e.stopPropagation();
    dom.historyPopover.classList.toggle('hidden');
    dom.tableEmojiBar.classList.add('hidden');
  });
  document.addEventListener('click', (e) => {
    if (
      !dom.historyPopover.classList.contains('hidden') &&
      !dom.historyPopover.contains(e.target) &&
      e.target !== dom.lastActionBar
    ) {
      dom.historyPopover.classList.add('hidden');
    }
    if (
      !dom.tableEmojiBar.classList.contains('hidden') &&
      !dom.tableEmojiBar.contains(e.target) &&
      e.target !== dom.tableEmojiToggleBtn
    ) {
      dom.tableEmojiBar.classList.add('hidden');
    }
  });
  dom.passDrawnBtn.addEventListener('click', () => {
    dispatchPlayerAction('PASS_DRAWN');
  });
  dom.unoCallBtn.addEventListener('click', () => {
    dispatchPlayerAction('CALL_UNO');
  });
  dom.catchUnoBtn.addEventListener('click', () => {
    dispatchPlayerAction('CATCH_UNO');
  });
  dom.sortHandBtn.addEventListener('click', () => {
    app.sortHand = !app.sortHand;
    sfx.play('tap');
    if (app.viewState) renderTable(app.viewState);
  });

  // Emoji buttons
  dom.tableEmojiToggleBtn.addEventListener('click', () => {
    dom.tableEmojiBar.classList.toggle('hidden');
  });
  document.querySelectorAll('.emoji-btn').forEach((btn) => {
    btn.addEventListener('click', () => sendEmoji(btn.dataset.emoji));
  });

  // Wild Color Picker
  dom.colorModal.querySelectorAll('.color-choice').forEach((btn) => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      dom.colorModal.classList.add('hidden');
      if (app.pendingOpeningWild) {
        app.pendingOpeningWild = false;
        dispatchPlayerAction('CHOOSE_OPENING_COLOR', { color });
      } else if (app.pendingWildCard) {
        const card = app.pendingWildCard;
        app.pendingWildCard = null;
        const me = app.viewState?.players.find((p) => p.id === app.myId);
        dispatchPlayerAction('PLAY_CARD', {
          cardId: card.id,
          chosenColor: color,
          preCalledUno: Boolean(me?.unoArmed),
        });
      }
    });
  });
  dom.cancelColorBtn.addEventListener('click', () => {
    app.pendingWildCard = null;
    dom.colorModal.classList.add('hidden');
  });

  // Wild +4 Challenge Modal
  dom.challengeWild4Btn.addEventListener('click', () => {
    dom.wild4Modal.classList.add('hidden');
    dispatchPlayerAction('WILD4_DECISION', { challenge: true });
  });
  dom.acceptWild4Btn.addEventListener('click', () => {
    dom.wild4Modal.classList.add('hidden');
    dispatchPlayerAction('WILD4_DECISION', { challenge: false });
  });
  dom.verdictSheet?.addEventListener('click', () => {
    hideVerdictModal();
  });

  // Result Modal
  dom.nextRoundBtn.addEventListener('click', () => {
    if (!app.isHost || !app.hostState) return;
    const isMatchOver = app.hostState.phase === 'MATCH_OVER';
    hostStartRound(isMatchOver);
  });
  dom.backLobbyResultBtn.addEventListener('click', hostReturnToLobby);

  // Rules & Sound & Network Modals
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
    saveValue(STORAGE_BROKER, '');
    showToast('已恢复默认云端通道');
  });
  dom.saveBrokerBtn.addEventListener('click', () => {
    const val = dom.customBrokerInput.value.trim();
    if (val && !/^wss?:\/\//i.test(val)) {
      showToast('请输入以 wss:// 开头的有效地址', 'error');
      return;
    }
    app.customBroker = val;
    saveValue(STORAGE_BROKER, val);
    dom.netModal.classList.add('hidden');
    showToast('联机通道设置已保存', 'success');
  });

  // Automatic wake-up & state resync when returning from background on mobile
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

  // Account & Auth Modal Events
  dom.openAuthBtn.addEventListener('click', openAuthModal);
  dom.openAccountBtn.addEventListener('click', openAuthModal);
  dom.closeAuthBtn.addEventListener('click', closeAuthModal);
  dom.authModal.addEventListener('click', (e) => {
    if (e.target === dom.authModal) closeAuthModal();
  });
  dom.oauthGithubBtn.addEventListener('click', () => handleOAuthClick('github'));
  dom.oauthGoogleBtn.addEventListener('click', () => handleOAuthClick('google'));
  dom.copyCallbackUrlBtn.addEventListener('click', () =>
    copyText(SUPABASE_CALLBACK_URL, '回调地址已复制')
  );
  dom.authEmailModeTabs.querySelectorAll('.auth-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.play('tap');
      setAuthTab(btn.dataset.authTab);
    });
  });
  dom.authEmailForm.addEventListener('submit', handleEmailAuthSubmit);
  dom.verifyOtpBtn.addEventListener('click', handleVerifyOtpClick);
  dom.resendConfirmBtn.addEventListener('click', handleResendConfirmClick);
  dom.syncAccountBtn.addEventListener('click', async () => {
    if (app.authBusy) return;
    setAuthBusy(true);
    try {
      syncProfileInputs();
      const res = await authManager.syncProfileNow();
      if (res.ok) showToast('云端资料已同步', 'success');
      else showToast(res.error || '同步失败，请稍后重试', 'error');
    } finally {
      setAuthBusy(false);
    }
  });
  dom.signOutAccountBtn.addEventListener('click', async () => {
    if (app.authBusy) return;
    setAuthBusy(true);
    try {
      const res = await authManager.signOut();
      closeAuthModal();
      showToast(res.ok ? '已退出登录，切回游客模式' : res.error || '已清除本地登录态');
    } finally {
      setAuthBusy(false);
    }
  });
  setAuthTab('password');

  // Initialize persistent auth & instant 0ms cached profile hydration
  let urlRoomCode = '';
  let hasUrlAuthCallback = false;
  try {
    const url = new URL(window.location.href);
    const paramCode =
      url.searchParams.get('room') ||
      (url.hash.startsWith('#room=') ? url.hash.slice(6) : '');
    urlRoomCode = normalizeRoomCode(paramCode);
    hasUrlAuthCallback =
      url.searchParams.has('token_hash') ||
      url.searchParams.has('code') ||
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=');
  } catch {
    // ignore
  }

  authManager.subscribe(applyAuthState);
  const authReady = authManager.init({
    getLocalFallback: () => ({
      nickname: app.myName,
      avatar: app.myAvatar,
      botPace: app.botPace,
    }),
    onNotice: (text, variant) => showToast(text, variant),
  });

  // Deep-link auto-join via ?room=XXXX, #room=XXXX, or post-OAuth return room
  const tryAutoJoinRoom = (code) => {
    const normalized = normalizeRoomCode(code);
    if (normalized.length >= 4 && !app.channel && !app.viewState) {
      dom.roomCodeInput.value = normalized;
      joinOnlineRoom(normalized);
      return true;
    }
    return false;
  };

  if (hasUrlAuthCallback) {
    authReady.finally(() => {
      if (!tryAutoJoinRoom(urlRoomCode)) {
        tryAutoJoinRoom(authManager.consumePendingOAuthRoom());
      }
    });
  } else if (!tryAutoJoinRoom(urlRoomCode)) {
    authReady.finally(() => {
      tryAutoJoinRoom(authManager.consumePendingOAuthRoom());
    });
  }
}

init();
