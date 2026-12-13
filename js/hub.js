import {
  authManager,
  AVATARS,
  CUSTOM_BROKER_KEY,
  getProviderLabel,
  SUPABASE_CALLBACK_URL,
} from './auth.js';
import {
  GAME_CATEGORIES,
  GAMES_CATALOG,
  getGameById,
  buildGameUrl,
} from './games-catalog.js';
import { normalizeRoomCode } from './net.js';
import { sfx } from './sfx.js';

const $ = (id) => document.getElementById(id);

const dom = {
  toastLayer: $('toastLayer'),
  hubMuteBtn: $('hubMuteBtn'),
  hubNetBtn: $('hubNetBtn'),

  returnBanner: $('returnBanner'),
  returnBannerText: $('returnBannerText'),
  returnGameBtn: $('returnGameBtn'),
  dismissReturnBtn: $('dismissReturnBtn'),

  playerPass: $('playerPass'),
  passAvatarBtn: $('passAvatarBtn'),
  passAvatarEmoji: $('passAvatarEmoji'),
  passNickname: $('passNickname'),
  passStatusBadge: $('passStatusBadge'),
  passSyncState: $('passSyncState'),
  passSubtext: $('passSubtext'),
  toggleEditProfileBtn: $('toggleEditProfileBtn'),
  passAuthBtn: $('passAuthBtn'),

  profileEditorTray: $('profileEditorTray'),
  hubNicknameInput: $('hubNicknameInput'),
  hubAvatarPicker: $('hubAvatarPicker'),
  hubPaceToggle: $('hubPaceToggle'),
  closeProfileEditorBtn: $('closeProfileEditorBtn'),

  passStatsStrip: $('passStatsStrip'),
  hubStatRounds: $('hubStatRounds'),
  hubStatWins: $('hubStatWins'),
  hubStatMatches: $('hubStatMatches'),
  hubStatPoints: $('hubStatPoints'),

  categoryTabs: $('categoryTabs'),
  quickRoomForm: $('quickRoomForm'),
  quickRoomGameSelect: $('quickRoomGameSelect'),
  quickRoomInput: $('quickRoomInput'),
  gamesGrid: $('gamesGrid'),

  netModal: $('netModal'),
  closeNetBtn: $('closeNetBtn'),
  customBrokerInput: $('customBrokerInput'),
  clearBrokerBtn: $('clearBrokerBtn'),
  saveBrokerBtn: $('saveBrokerBtn'),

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

const hubState = {
  activeCategory: 'all',
  profileEditorOpen: false,
  authTab: 'password',
  authOtpType: 'email',
  authBusy: false,
  lastAuthUserId: '',
  hasSeenAuthSnapshot: false,
  returnTarget: null,
  customBroker: '',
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

function showToast(text, variant = '') {
  const el = document.createElement('div');
  el.className = `toast${variant ? ` toast-${variant}` : ''}`;
  el.textContent = text;
  dom.toastLayer.appendChild(el);
  while (dom.toastLayer.children.length > 3) {
    dom.toastLayer.firstChild.remove();
  }
  setTimeout(() => {
    el.remove();
  }, 2600);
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

function syncSoundButton() {
  dom.hubMuteBtn.textContent = sfx.isMuted() ? '音效已关' : '音效已开';
}

function setProfileEditorOpen(open) {
  hubState.profileEditorOpen = Boolean(open);
  dom.profileEditorTray.classList.toggle('hidden', !hubState.profileEditorOpen);
  dom.passAvatarBtn.setAttribute('aria-expanded', hubState.profileEditorOpen ? 'true' : 'false');
  dom.toggleEditProfileBtn.setAttribute('aria-expanded', hubState.profileEditorOpen ? 'true' : 'false');
  dom.toggleEditProfileBtn.textContent = hubState.profileEditorOpen ? '收起' : '改形象';
  if (hubState.profileEditorOpen) {
    const snap = authManager.getSnapshot();
    dom.hubNicknameInput.value = snap.player.nickname;
  }
}

function renderReturnBanner(justSignedIn = false) {
  const target = hubState.returnTarget;
  if (!target || (!target.gameId && !target.roomCode)) {
    dom.returnBanner.classList.add('hidden');
    return;
  }
  const game = getGameById(target.gameId || 'uno') || GAMES_CATALOG[0];
  const gameTitle = game?.title || 'UNO 联机牌桌';
  if (target.roomCode) {
    dom.returnBannerText.textContent = justSignedIn
      ? `登录完成，可返回 ${gameTitle} 加入房间 ${target.roomCode}`
      : `你正从 ${gameTitle} 房间 ${target.roomCode} 前来`;
    dom.returnGameBtn.textContent = `回到房间 ${target.roomCode}`;
    dom.returnGameBtn.href = buildGameUrl(game.id, { room: target.roomCode });
  } else {
    dom.returnBannerText.textContent = justSignedIn
      ? `登录完成，可直接返回 ${gameTitle}`
      : `你正从 ${gameTitle} 前来`;
    dom.returnGameBtn.textContent = `返回 ${gameTitle}`;
    dom.returnGameBtn.href = buildGameUrl(game.id);
  }
  dom.returnBanner.classList.remove('hidden');
}

function syncEditorControls(player) {
  if (!player) return;
  if (document.activeElement !== dom.hubNicknameInput) {
    dom.hubNicknameInput.value = player.nickname || '';
  }
  dom.hubAvatarPicker.querySelectorAll('.avatar-opt').forEach((btn) => {
    const selected = btn.dataset.avatar === player.avatar;
    btn.classList.toggle('selected', selected);
    btn.setAttribute('aria-checked', selected ? 'true' : 'false');
  });
  dom.hubPaceToggle.querySelectorAll('.pace-btn').forEach((btn) => {
    const active = btn.dataset.pace === player.botPace;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

function getAggregatedStats(snap) {
  if (snap?.loggedIn && snap.profile) {
    return {
      rounds: Math.max(0, Number(snap.profile.rounds_played) || 0),
      wins: Math.max(0, Number(snap.profile.rounds_won) || 0),
      matches: Math.max(0, Number(snap.profile.matches_won) || 0),
      points: Math.max(0, Number(snap.profile.total_points) || 0),
    };
  }
  const all = authManager.getAllGameStats();
  let rounds = 0;
  let wins = 0;
  let matches = 0;
  let points = 0;
  Object.values(all).forEach((entry) => {
    rounds += Math.max(0, Number(entry?.roundsPlayed) || 0);
    wins += Math.max(0, Number(entry?.roundsWon) || 0);
    matches += Math.max(0, Number(entry?.matchesWon) || 0);
    points += Math.max(0, Number(entry?.totalPoints) || 0);
  });
  return { rounds, wins, matches, points };
}

function commitNicknameInput() {
  const raw = dom.hubNicknameInput.value.trim();
  if (!raw) {
    dom.hubNicknameInput.value = authManager.getSnapshot().player.nickname;
    return;
  }
  const clean = raw.slice(0, 12);
  dom.hubNicknameInput.value = clean;
  authManager.updateLocalProfile({ nickname: clean });
}

function setAuthFeedback(text = '', kind = '') {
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
  hubState.authBusy = Boolean(busy);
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
    if (btn) btn.disabled = hubState.authBusy;
  });
}

function setAuthTab(tab) {
  hubState.authTab = tab === 'register' || tab === 'otp' ? tab : 'password';
  dom.authEmailModeTabs.querySelectorAll('.auth-tab').forEach((btn) => {
    const isActive = btn.dataset.authTab === hubState.authTab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
  });
  const needPassword = hubState.authTab !== 'otp';
  dom.authPasswordRow.classList.toggle('hidden', !needPassword);
  dom.authPasswordInput.autocomplete =
    hubState.authTab === 'register' ? 'new-password' : 'current-password';
  if (hubState.authTab === 'password') {
    dom.authSubmitBtn.textContent = '立即登录';
  } else if (hubState.authTab === 'register') {
    dom.authSubmitBtn.textContent = '注册并同步全站资料';
  } else {
    dom.authSubmitBtn.textContent = '发送登录邮件';
  }
  setAuthFeedback('');
  dom.authOtpVerifyBox.classList.add('hidden');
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

function buildUnoFanMarkup() {
  return `
    <div class="uno-fan-art" aria-hidden="true">
      <div class="uno-card card-blue fan-c1">
        <div class="card-rim">
          <span class="card-corner tl">↺</span>
          <div class="card-oval"><span class="card-symbol">↺</span></div>
          <span class="card-corner br">↺</span>
        </div>
      </div>
      <div class="uno-card card-green fan-c2">
        <div class="card-rim">
          <span class="card-corner tl">+2</span>
          <div class="card-oval"><span class="card-symbol">+2</span></div>
          <span class="card-corner br">+2</span>
        </div>
      </div>
      <div class="uno-card card-red fan-c3">
        <div class="card-rim">
          <span class="card-corner tl">7</span>
          <div class="card-oval"><span class="card-logo">UNO</span></div>
          <span class="card-corner br">7</span>
        </div>
      </div>
      <div class="uno-card card-yellow fan-c4">
        <div class="card-rim">
          <span class="card-corner tl">9</span>
          <div class="card-oval"><span class="card-symbol underlined">9</span></div>
          <span class="card-corner br">9</span>
        </div>
      </div>
      <div class="uno-card card-wild fan-c5">
        <div class="card-rim">
          <span class="card-corner tl">+4</span>
          <div class="card-oval oval-wild"><span class="card-symbol">+4</span></div>
          <span class="card-corner br">+4</span>
        </div>
      </div>
    </div>
  `;
}

function buildDdzFanMarkup() {
  return `
    <div class="ddz-fan-art" aria-hidden="true">
      <div class="poker-mini-card suit-black ddz-c1">
        <span class="pm-corner"><span class="pm-rank">2</span><span class="pm-suit">♠</span></span>
        <span class="pm-center">♠</span>
      </div>
      <div class="poker-mini-card is-joker-black ddz-c2">
        <span class="pm-joker-tag"><span>小</span><span>王</span></span>
        <span class="pm-center">🃏</span>
      </div>
      <div class="poker-mini-card is-joker-red ddz-c3">
        <span class="pm-crown-badge">👑 地主</span>
        <span class="pm-joker-tag"><span>大</span><span>王</span></span>
        <span class="pm-center">👑</span>
      </div>
      <div class="poker-mini-card suit-red ddz-c4">
        <span class="pm-corner"><span class="pm-rank">A</span><span class="pm-suit">♥</span></span>
        <span class="pm-center">♥</span>
      </div>
      <div class="poker-mini-card suit-red ddz-c5">
        <span class="pm-corner"><span class="pm-rank">A</span><span class="pm-suit">♦</span></span>
        <span class="pm-center">♦</span>
      </div>
    </div>
  `;
}

function buildBossFanMarkup() {
  return `
    <div class="boss-fan-art" aria-hidden="true">
      <div class="boss-mini-card bm-clan boss-c1">
        <span class="bm-top">C氏</span>
        <span class="bm-glyph">🏛️</span>
        <span class="bm-foot">财团</span>
      </div>
      <div class="boss-mini-card bm-travel boss-c2">
        <span class="bm-top">旅行</span>
        <span class="bm-glyph">✈️</span>
        <span class="bm-foot">出差</span>
      </div>
      <div class="boss-mini-card bm-boss boss-c3">
        <span class="bm-crown-badge">👔 BOSS</span>
        <span class="bm-top">I'M THE</span>
        <span class="bm-title">我是<br/>大老板</span>
        <span class="bm-foot">夺权卡</span>
      </div>
      <div class="boss-mini-card bm-stop boss-c4">
        <span class="bm-top">STOP</span>
        <span class="bm-glyph">✋</span>
        <span class="bm-foot">停止!</span>
      </div>
      <div class="boss-mini-card bm-deal boss-c5">
        <span class="bm-top">$5M</span>
        <span class="bm-glyph">💰</span>
        <span class="bm-foot">500万/股</span>
      </div>
    </div>
  `;
}

function buildGameArtwork(game) {
  if (game.artwork === 'uno-fan') return buildUnoFanMarkup();
  if (game.artwork === 'ddz-fan') return buildDdzFanMarkup();
  if (game.artwork === 'boss-fan') return buildBossFanMarkup();
  if (game.cover) {
    const focus = game.coverFocus === 'left' ? ' focus-left' : '';
    return `<img class="game-cover${focus}" src="${escapeHtml(game.cover)}" alt="" />`;
  }
  return `<div class="generic-game-emblem" aria-hidden="true">${escapeHtml(game.icon || '🎲')}</div>`;
}

function renderRoomGameOptions() {
  if (!dom.quickRoomGameSelect) return;
  const roomGames = GAMES_CATALOG.filter((g) => g.status === 'live' && g.supportsRoomJoin);
  dom.quickRoomGameSelect.innerHTML = '';
  roomGames.forEach((game) => {
    const opt = document.createElement('option');
    opt.value = game.id;
    opt.textContent = game.id === 'uno' ? 'UNO' : game.id === 'doudizhu' ? '斗地主' : game.title;
    dom.quickRoomGameSelect.appendChild(opt);
  });
}

function renderCategoryTabs() {
  dom.categoryTabs.innerHTML = '';
  GAME_CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-tab${cat.id === hubState.activeCategory ? ' active' : ''}`;
    btn.dataset.category = cat.id;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', cat.id === hubState.activeCategory ? 'true' : 'false');
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      hubState.activeCategory = cat.id;
      sfx.play('tap');
      renderCategoryTabs();
      renderGamesGrid();
    });
    dom.categoryTabs.appendChild(btn);
  });
}

function renderGamesGrid() {
  const filtered = GAMES_CATALOG.filter((game) => {
    if (game.status !== 'live') return false;
    if (hubState.activeCategory === 'all') return true;
    return Array.isArray(game.categories) && game.categories.includes(hubState.activeCategory);
  });

  dom.gamesGrid.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-shelf';
    empty.textContent = '当前分类暂未上架游戏，可切换查看全部游戏。';
    dom.gamesGrid.appendChild(empty);
  } else {
    filtered.forEach((game) => {
      const stats = authManager.getGameStats(game.id);
      const isFeatured = Boolean(game.featured || filtered.length === 1);
      const article = document.createElement('article');
      article.className = `paper-card game-card${isFeatured ? ' is-featured' : ''}`;

      const tagsMarkup = (game.tags || [])
        .map((tag) => `<span class="game-tag">${escapeHtml(tag)}</span>`)
        .join('');

      const playHint = game.supportsRoomJoin
        ? '支持好友建房跨网开黑，也可离线单人开局练习'
        : '单人游玩，进度保存在当前浏览器';
      const progressMarkup =
        stats.roundsPlayed > 0
          ? `你的战绩：已玩 <strong>${stats.roundsPlayed}</strong> 局，获胜 <strong>${stats.roundsWon}</strong> 局，累计 <strong>${stats.totalPoints}</strong> 分`
          : playHint;

      const soloBtnMarkup = game.soloPath
        ? `<a href="${escapeHtml(game.soloPath)}" class="btn btn-green btn-lg" data-launch-game="${escapeHtml(game.id)}">单人速开</a>`
        : '';

      article.innerHTML = `
        <div class="game-stage">
          ${buildGameArtwork(game)}
          <div class="stage-meta-row">
            <span class="stage-pill">${escapeHtml(game.playersLabel || '多人')}</span>
            <span class="stage-pill">${escapeHtml(game.durationLabel || '随时开局')}</span>
          </div>
        </div>
        <div class="game-body">
          <div class="game-head">
            <h2 class="game-title">${escapeHtml(game.title)}</h2>
            <span class="live-badge">可畅玩</span>
          </div>
          <p class="game-desc">${escapeHtml(game.subtitle)}</p>
          <div class="game-tags">${tagsMarkup}</div>
          <div class="game-progress-line">${progressMarkup}</div>
          <div class="game-actions">
            <a href="${escapeHtml(game.path)}" class="btn btn-red btn-lg" data-launch-game="${escapeHtml(game.id)}">进入游戏</a>
            ${soloBtnMarkup}
          </div>
        </div>
      `;

      article.querySelectorAll('[data-launch-game]').forEach((link) => {
        link.addEventListener('click', () => {
          authManager.markGamePlayed(link.dataset.launchGame || game.id);
        });
      });

      dom.gamesGrid.appendChild(article);
    });
  }

  // Quiet single reserve mat on the green felt showing extensibility without fake cards
  const mat = document.createElement('aside');
  const shouldSpanFull = filtered.length <= 1 || filtered.length % 2 === 0;
  mat.className = `upcoming-mat${shouldSpanFull ? ' span-full' : ''}`;
  mat.setAttribute('aria-label', '新游戏开发席位');
  mat.innerHTML = `
    <div class="upcoming-mat-copy">
      <div class="upcoming-mat-head">
        <h3 class="upcoming-mat-title">新游戏席位筹备中</h3>
        <span class="upcoming-mat-tag">持续更新</span>
      </div>
      <p class="upcoming-mat-desc">后续开发的新游戏将直接上架此处，无需重复注册，使用上方同一账号即可直接开玩。</p>
    </div>
  `;
  dom.gamesGrid.appendChild(mat);
}

function renderAuthUI(snap) {
  const loggedIn = Boolean(snap?.loggedIn);
  const player = snap?.player || authManager.getLocalProfile();
  const providerName = getProviderLabel(snap?.provider);
  const totals = getAggregatedStats(snap);

  dom.passAvatarEmoji.textContent = player.avatar || '🦁';
  dom.passNickname.textContent = player.nickname || '玩家';
  dom.passStatusBadge.className = `account-badge ${loggedIn ? 'signed' : 'guest'}`;

  if (loggedIn) {
    dom.passStatusBadge.textContent = `${providerName} 已登录`;
    dom.passSyncState.classList.remove('hidden');
    dom.passSyncState.textContent = snap.syncing
      ? '同步中'
      : snap.isCachedOnly
        ? '离线缓存'
        : '全站通用';
    dom.passSyncState.classList.toggle('cached', Boolean(snap.isCachedOnly && !snap.syncing));
    dom.passSubtext.textContent = snap.email
      ? `${snap.email}，一次登录畅玩全站游戏`
      : '已绑定云端账号，一次登录畅玩全站游戏';
    dom.passAuthBtn.textContent = '账号管理';
    dom.passAuthBtn.className = 'btn btn-ink-outline btn-sm';
  } else {
    dom.passStatusBadge.textContent = '游客模式';
    dom.passSyncState.classList.add('hidden');
    dom.passSubtext.textContent = '未绑定云端，登录后跨设备保存所有游戏资料与战绩';
    dom.passAuthBtn.textContent = '账号登录';
    dom.passAuthBtn.className = 'btn btn-blue btn-sm';
  }

  syncEditorControls(player);

  const showStats = loggedIn || totals.rounds > 0;
  dom.passStatsStrip.classList.toggle('hidden', !showStats);
  if (showStats) {
    dom.hubStatRounds.textContent = String(totals.rounds);
    dom.hubStatWins.textContent = String(totals.wins);
    dom.hubStatMatches.textContent = String(totals.matches);
    dom.hubStatPoints.textContent = String(totals.points);
  }

  // Auth modal view sync
  dom.authGuestView.classList.toggle('hidden', loggedIn);
  dom.authUserView.classList.toggle('hidden', !loggedIn);
  dom.authModalTitle.textContent = loggedIn ? '全站账号与战绩' : '账号登录与云端存档';

  const provLoaded = Boolean(snap?.providers?.loaded);
  dom.githubStatusTag.classList.toggle('hidden', !provLoaded || Boolean(snap?.providers?.github));
  dom.googleStatusTag.classList.toggle('hidden', !provLoaded || Boolean(snap?.providers?.google));

  if (loggedIn) {
    dom.accountModalAvatar.textContent = player.avatar || '🦁';
    dom.accountModalName.textContent = player.nickname || '玩家';
    dom.accountModalMeta.textContent = snap.email ? `${providerName} ${snap.email}` : providerName;
    dom.accountModalPersist.textContent = snap.isCachedOnly
      ? '当前显示本地持久缓存，联网后自动同步云端'
      : '双层本地持久化与自动续期运行中';
    dom.modalStatRounds.textContent = String(totals.rounds);
    dom.modalStatWins.textContent = String(totals.wins);
    dom.modalStatMatches.textContent = String(totals.matches);
    dom.modalStatPoints.textContent = String(totals.points);
  }

  renderGamesGrid();
}

function handlePostSignInRedirect() {
  const target = authManager.peekPendingReturnTarget() || hubState.returnTarget;
  if (target?.roomCode) {
    authManager.consumePendingReturnTarget();
    window.location.href = buildGameUrl(target.gameId || 'uno', { room: target.roomCode });
    return true;
  }
  if (target?.gameId) {
    hubState.returnTarget = target;
    renderReturnBanner(true);
  }
  return false;
}

function applyAuthState(snap) {
  const prevUserId = hubState.lastAuthUserId;
  const justSignedIn =
    hubState.hasSeenAuthSnapshot &&
    Boolean(snap?.loggedIn) &&
    Boolean(snap.userId) &&
    snap.userId !== prevUserId &&
    !snap.isCachedOnly;

  hubState.hasSeenAuthSnapshot = true;
  hubState.lastAuthUserId = snap?.loggedIn && snap.userId ? snap.userId : '';

  renderAuthUI(snap);

  if (justSignedIn) {
    if (!dom.authModal.classList.contains('hidden')) {
      closeAuthModal();
      setAuthFeedback('');
      dom.authOtpVerifyBox.classList.add('hidden');
      dom.oauthSetupHint.classList.add('hidden');
    }
    if (!handlePostSignInRedirect()) {
      showToast('登录成功，全站游戏已同步你的账号', 'success');
    }
  }
}

async function handleOAuthClick(provider) {
  if (hubState.authBusy) return;
  commitNicknameInput();
  setAuthBusy(true);
  setAuthFeedback('');
  dom.oauthSetupHint.classList.add('hidden');
  try {
    const pendingRoom = hubState.returnTarget?.roomCode || normalizeRoomCode(dom.quickRoomInput.value);
    if (hubState.returnTarget) {
      authManager.setPendingReturnTarget(hubState.returnTarget);
    } else if (pendingRoom.length >= 4) {
      authManager.setPendingReturnTarget({ gameId: 'uno', roomCode: pendingRoom });
    }
    const res = await authManager.signInWithOAuth(provider, pendingRoom);
    if (res.notEnabled) {
      const label = getProviderLabel(provider);
      dom.oauthSetupText.textContent = `${label} 登录尚未在 Supabase 后台启用。请先使用下方免备案邮箱账号登录；管理员开启开关并填入客户端密钥后自动生效，回调地址如下：`;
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
  if (hubState.authBusy) return;
  const email = dom.authEmailInput.value.trim();
  const password = dom.authPasswordInput.value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setAuthFeedback('请输入有效的邮箱地址', 'error');
    dom.authEmailInput.focus();
    return;
  }

  commitNicknameInput();
  const currentPlayer = authManager.getSnapshot().player;
  setAuthBusy(true);
  setAuthFeedback('');

  try {
    if (hubState.authTab === 'password') {
      if (password.length < 6) {
        setAuthFeedback('密码长度至少需要 6 位', 'error');
        dom.authPasswordInput.focus();
        return;
      }
      const res = await authManager.signInWithPassword(email, password);
      if (!res.ok) {
        setAuthFeedback(res.error, 'error');
        if (res.unconfirmed) {
          hubState.authOtpType = 'signup';
          dom.authOtpHint.textContent = '请点击邮件里的确认链接，或输入 6 位验证码完成激活：';
          dom.resendConfirmBtn.classList.remove('hidden');
          dom.authOtpVerifyBox.classList.remove('hidden');
        }
        return;
      }
      dom.authPasswordInput.value = '';
      closeAuthModal();
      if (!handlePostSignInRedirect()) {
        showToast('登录成功，全站游戏已同步你的账号', 'success');
      }
      return;
    }

    if (hubState.authTab === 'register') {
      if (password.length < 6) {
        setAuthFeedback('请设置至少 6 位登录密码', 'error');
        dom.authPasswordInput.focus();
        return;
      }
      const res = await authManager.signUpWithPassword(email, password, {
        nickname: currentPlayer.nickname,
        avatar: currentPlayer.avatar,
      });
      if (!res.ok) {
        setAuthFeedback(res.error, 'error');
        return;
      }
      if (res.needsConfirmation) {
        hubState.authOtpType = 'signup';
        setAuthFeedback('注册邮件已发送，打开邮箱点击确认链接即可自动激活并保持长期登录。', 'success');
        dom.authOtpHint.textContent = '若邮件中包含 6 位验证码，也可以直接在此输入完成验证：';
        dom.resendConfirmBtn.classList.remove('hidden');
        dom.authOtpVerifyBox.classList.remove('hidden');
      } else {
        dom.authPasswordInput.value = '';
        closeAuthModal();
        if (!handlePostSignInRedirect()) {
          showToast('注册并登录成功，全站资料已同步云端', 'success');
        }
      }
      return;
    }

    const res = await authManager.sendMagicLinkOrOtp(email, {
      nickname: currentPlayer.nickname,
      avatar: currentPlayer.avatar,
    });
    if (!res.ok) {
      setAuthFeedback(res.error, 'error');
      return;
    }
    hubState.authOtpType = 'email';
    setAuthFeedback('登录邮件已发送，点击邮件内链接即可直接免密登录。', 'success');
    dom.authOtpHint.textContent = '若邮件中包含 6 位数字验证码，也可在此输入验证：';
    dom.resendConfirmBtn.classList.add('hidden');
    dom.authOtpVerifyBox.classList.remove('hidden');
  } finally {
    setAuthBusy(false);
  }
}

async function handleVerifyOtpClick() {
  if (hubState.authBusy) return;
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
    const res = await authManager.verifyOtpCode(email, code, hubState.authOtpType);
    if (!res.ok) {
      setAuthFeedback(res.error, 'error');
      return;
    }
    dom.authOtpCodeInput.value = '';
    dom.authPasswordInput.value = '';
    closeAuthModal();
    if (!handlePostSignInRedirect()) {
      showToast('验证成功，已开启全站长期免密登录', 'success');
    }
  } finally {
    setAuthBusy(false);
  }
}

async function handleResendConfirmClick() {
  if (hubState.authBusy) return;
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

function init() {
  // Inspect URL query/hash for legacy UNO invite links, cross-page login requests, or auth callbacks
  let urlRoom = '';
  let fromGame = '';
  let wantLogin = false;
  let wantAccount = false;
  let hasAuthCallback = false;

  try {
    const url = new URL(window.location.href);
    const paramRoom =
      url.searchParams.get('room') ||
      (url.hash.startsWith('#room=') ? url.hash.slice(6) : '');
    urlRoom = normalizeRoomCode(paramRoom);
    fromGame = String(url.searchParams.get('from') || url.searchParams.get('game') || '').trim().toLowerCase();
    wantLogin = url.searchParams.get('login') === '1';
    wantAccount = url.searchParams.get('account') === '1';
    hasAuthCallback =
      url.searchParams.has('token_hash') ||
      url.searchParams.has('code') ||
      url.hash.includes('access_token=') ||
      url.hash.includes('refresh_token=');

    // Case A: Legacy UNO or game-specific room invite link (/?room=XXXX or /?game=doudizhu&room=XXXX)
    if (urlRoom.length >= 4 && !wantLogin && !wantAccount && !hasAuthCallback) {
      window.location.replace(buildGameUrl(fromGame || 'uno', { room: urlRoom }));
      return;
    }

    // Case B: Navigated here from a game to sign in or manage account
    if (wantLogin || wantAccount || fromGame) {
      if (fromGame || urlRoom.length >= 4) {
        const target = {
          gameId: fromGame || 'uno',
          roomCode: urlRoom.length >= 4 ? urlRoom : '',
        };
        authManager.setPendingReturnTarget(target);
        hubState.returnTarget = target;
      }
      ['login', 'account', 'from', 'game', 'room'].forEach((key) => url.searchParams.delete(key));
      window.history.replaceState({}, '', url.toString());
    } else {
      const existingTarget = authManager.peekPendingReturnTarget();
      if (existingTarget) {
        hubState.returnTarget = existingTarget;
      }
    }
  } catch {
    // ignore invalid URL environments
  }

  hubState.customBroker = loadSavedBroker();
  dom.customBrokerInput.value = hubState.customBroker;
  syncSoundButton();
  renderReturnBanner(false);

  // Build avatar picker buttons
  dom.hubAvatarPicker.innerHTML = '';
  AVATARS.forEach((emoji) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'avatar-opt';
    btn.dataset.avatar = emoji;
    btn.textContent = emoji;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-label', `头像 ${emoji}`);
    btn.addEventListener('click', () => {
      authManager.updateLocalProfile({ avatar: emoji });
      sfx.play('tap');
    });
    dom.hubAvatarPicker.appendChild(btn);
  });

  // Profile editor events
  const toggleEditor = () => {
    sfx.play('tap');
    setProfileEditorOpen(!hubState.profileEditorOpen);
  };
  dom.passAvatarBtn.addEventListener('click', toggleEditor);
  dom.toggleEditProfileBtn.addEventListener('click', toggleEditor);
  dom.closeProfileEditorBtn.addEventListener('click', () => {
    commitNicknameInput();
    setProfileEditorOpen(false);
    sfx.play('tap');
    showToast('全站资料已保存', 'success');
  });
  dom.hubNicknameInput.addEventListener('change', commitNicknameInput);
  dom.hubNicknameInput.addEventListener('blur', commitNicknameInput);
  dom.hubNicknameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitNicknameInput();
      setProfileEditorOpen(false);
      showToast('全站资料已保存', 'success');
    }
  });

  dom.hubPaceToggle.querySelectorAll('.pace-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      authManager.updateLocalProfile({ botPace: btn.dataset.pace });
      sfx.play('tap');
    });
  });

  // Return banner dismiss
  dom.dismissReturnBtn.addEventListener('click', () => {
    authManager.consumePendingReturnTarget();
    hubState.returnTarget = null;
    dom.returnBanner.classList.add('hidden');
  });
  dom.returnGameBtn.addEventListener('click', () => {
    authManager.consumePendingReturnTarget();
  });

  // Sound & Network controls
  dom.hubMuteBtn.addEventListener('click', () => {
    sfx.toggleMute();
    syncSoundButton();
  });
  dom.hubNetBtn.addEventListener('click', () => {
    dom.customBrokerInput.value = hubState.customBroker;
    dom.netModal.classList.remove('hidden');
  });
  dom.closeNetBtn.addEventListener('click', () => dom.netModal.classList.add('hidden'));
  dom.netModal.addEventListener('click', (e) => {
    if (e.target === dom.netModal) dom.netModal.classList.add('hidden');
  });
  dom.clearBrokerBtn.addEventListener('click', () => {
    hubState.customBroker = '';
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
    hubState.customBroker = val;
    saveBroker(val);
    dom.netModal.classList.add('hidden');
    showToast('全站联机通道设置已保存', 'success');
  });

  // Quick room jump form
  renderRoomGameOptions();
  dom.quickRoomInput.addEventListener('input', () => {
    dom.quickRoomInput.value = normalizeRoomCode(dom.quickRoomInput.value);
  });
  dom.quickRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeRoomCode(dom.quickRoomInput.value);
    if (code.length < 4) {
      showToast('请输入 4 位以上房间号', 'error');
      dom.quickRoomInput.focus();
      return;
    }
    const targetGame = dom.quickRoomGameSelect?.value || 'uno';
    authManager.markGamePlayed(targetGame);
    window.location.href = buildGameUrl(targetGame, { room: code });
  });

  // Auth modal bindings
  dom.passAuthBtn.addEventListener('click', openAuthModal);
  dom.closeAuthBtn.addEventListener('click', closeAuthModal);
  dom.authModal.addEventListener('click', (e) => {
    if (e.target === dom.authModal) closeAuthModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAuthModal();
      dom.netModal.classList.add('hidden');
    }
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
    if (hubState.authBusy) return;
    setAuthBusy(true);
    try {
      commitNicknameInput();
      const res = await authManager.syncProfileNow();
      if (res.ok) showToast('云端资料已同步', 'success');
      else showToast(res.error || '同步失败，请稍后重试', 'error');
    } finally {
      setAuthBusy(false);
    }
  });
  dom.signOutAccountBtn.addEventListener('click', async () => {
    if (hubState.authBusy) return;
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
  renderCategoryTabs();

  // Subscribe & hydrate shared auth state
  authManager.subscribe(applyAuthState);
  applyAuthState(authManager.getSnapshot());

  const authReady = authManager.init({
    getLocalFallback: () => authManager.getLocalProfile(),
    onNotice: (text, variant) => showToast(text, variant),
  });

  if (wantLogin || wantAccount) {
    openAuthModal();
  }

  // Case C: Returning from OAuth / magic link verification
  if (hasAuthCallback) {
    authReady.finally(() => {
      const snap = authManager.getSnapshot();
      const pending = authManager.consumePendingReturnTarget();
      if (pending?.roomCode) {
        window.location.replace(buildGameUrl(pending.gameId || 'uno', { room: pending.roomCode }));
        return;
      }
      if (urlRoom.length >= 4) {
        window.location.replace(buildGameUrl(fromGame || 'uno', { room: urlRoom }));
        return;
      }
      if (pending?.gameId) {
        hubState.returnTarget = pending;
        renderReturnBanner(Boolean(snap.loggedIn));
      }
    });
  }
}

init();
