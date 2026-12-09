export const SUPABASE_URL = 'https://slrrukgeotpyexvlquxd.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_P2WUq7rbcbi13HHoxLtWHw_mgJk0cAu';
export const SUPABASE_CALLBACK_URL = `${SUPABASE_URL}/auth/v1/callback`;

export const AUTH_STORAGE_KEY = 'uno_sb_auth_v1';
export const PROFILE_CACHE_KEY = 'uno_profile_cache_v1';
export const RECORDED_ROUNDS_KEY = 'uno_recorded_rounds_v1';
export const OAUTH_RETURN_ROOM_KEY = 'uno_oauth_return_room';
export const COOKIE_MAX_AGE = 34560000; // 400 days (RFC 6265bis max)

export const AVATARS = ['🦁', '🦊', '🐼', '🐸', '🐙', '🦋', '🐯', '🐧'];
export const PLAYER_NAME_KEY = 'uno_player_name';
export const PLAYER_AVATAR_KEY = 'uno_player_avatar';
export const PLAYER_BOT_PACE_KEY = 'uno_bot_pace';
export const CUSTOM_BROKER_KEY = 'uno_custom_broker';
export const SESSION_GUEST_ID_KEY = 'uno_player_id';
export const GAME_STATS_CACHE_KEY = 'gc_game_stats_v1';
export const AUTH_RETURN_TARGET_KEY = 'gc_auth_return_v1';

let memoryGuestId = '';
let memoryDefaultName = '';
let memoryDefaultAvatar = '';

const DEFAULT_CHUNK_SIZE = 2800;
const MAX_COOKIE_CHUNKS = 64;
const PROACTIVE_REFRESH_WINDOW_MS = 10 * 60 * 1000;
const WAKE_THROTTLE_MS = 15 * 1000;
const PROFILE_FLUSH_DEBOUNCE_MS = 500;
const VALID_BOT_PACES = new Set(['normal', 'slow', 'fast']);

function parseCookieMap(rawCookie) {
  const map = new Map();
  if (!rawCookie || typeof rawCookie !== 'string') return map;
  const parts = rawCookie.split(';');
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i].trim();
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const val = part.slice(eq + 1);
    map.set(name, val);
  }
  return map;
}

/**
 * Dual-layer persistent browser storage backed by localStorage + chunked first-party cookies.
 * Accepts optional injected env adapters so the logic can be unit-tested cleanly in Node.
 */
export function createDualPersistentStorage(env = {}) {
  const maxChunkSize = Math.max(256, Number(env.maxChunkSize) || DEFAULT_CHUNK_SIZE);
  const maxAge = Number(env.maxAge) > 0 ? Number(env.maxAge) : COOKIE_MAX_AGE;

  const getLocalStorage = () => {
    if ('storage' in env) return env.storage;
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  };

  const readRawCookie = () => {
    if (typeof env.getCookie === 'function') return env.getCookie() || '';
    try {
      return typeof document !== 'undefined' ? document.cookie || '' : '';
    } catch {
      return '';
    }
  };

  const writeRawCookie = (cookieStr) => {
    if (typeof env.setCookie === 'function') {
      env.setCookie(cookieStr);
      return;
    }
    try {
      if (typeof document !== 'undefined') {
        document.cookie = cookieStr;
      }
    } catch {
      // ignore privacy restrictions
    }
  };

  const isHttps = () => {
    if (typeof env.isHttps === 'boolean') return env.isHttps;
    try {
      return typeof window !== 'undefined' && window.location?.protocol === 'https:';
    } catch {
      return false;
    }
  };

  const buildCookieAttrs = (ttlSeconds) => {
    const secureFlag = isHttps() ? '; Secure' : '';
    return `; Max-Age=${ttlSeconds}; Path=/; SameSite=Lax${secureFlag}`;
  };

  const clearCookieKey = (key, startIndex = 0) => {
    const map = parseCookieMap(readRawCookie());
    const prefix = `${key}__`;
    const expireAttrs = buildCookieAttrs(0);
    if (startIndex === 0 && map.has(`${prefix}n`)) {
      writeRawCookie(`${prefix}n=${expireAttrs}`);
    }
    const prevCount = Number.parseInt(map.get(`${prefix}n`) || '0', 10);
    const upper = Number.isFinite(prevCount) && prevCount > 0 ? Math.min(prevCount, MAX_COOKIE_CHUNKS) : 0;
    for (let i = startIndex; i < upper; i += 1) {
      writeRawCookie(`${prefix}${i}=${expireAttrs}`);
    }
    for (const cookieName of map.keys()) {
      if (!cookieName.startsWith(prefix)) continue;
      const suffix = cookieName.slice(prefix.length);
      if (suffix === 'n') {
        if (startIndex === 0) writeRawCookie(`${cookieName}=${expireAttrs}`);
        continue;
      }
      const idx = Number.parseInt(suffix, 10);
      if (Number.isInteger(idx) && idx >= startIndex) {
        writeRawCookie(`${cookieName}=${expireAttrs}`);
      }
    }
  };

  const writeCookieValue = (key, value) => {
    try {
      const encoded = encodeURIComponent(String(value));
      const count = Math.max(1, Math.ceil(encoded.length / maxChunkSize));
      if (count > MAX_COOKIE_CHUNKS) return false;
      const attrs = buildCookieAttrs(maxAge);
      const prefix = `${key}__`;
      for (let i = 0; i < count; i += 1) {
        const chunk = encoded.slice(i * maxChunkSize, (i + 1) * maxChunkSize);
        writeRawCookie(`${prefix}${i}=${chunk}${attrs}`);
      }
      writeRawCookie(`${prefix}n=${count}${attrs}`);
      clearCookieKey(key, count);
      return true;
    } catch {
      return false;
    }
  };

  const readCookieValue = (key) => {
    try {
      const map = parseCookieMap(readRawCookie());
      const prefix = `${key}__`;
      const countRaw = map.get(`${prefix}n`);
      if (!countRaw) return null;
      const count = Number.parseInt(countRaw, 10);
      if (!Number.isInteger(count) || count <= 0 || count > MAX_COOKIE_CHUNKS) return null;
      let joined = '';
      for (let i = 0; i < count; i += 1) {
        const chunk = map.get(`${prefix}${i}`);
        if (chunk === undefined) return null;
        joined += chunk;
      }
      return decodeURIComponent(joined);
    } catch {
      return null;
    }
  };

  return {
    getItem(key) {
      const ls = getLocalStorage();
      let val = null;
      if (ls) {
        try {
          val = ls.getItem(key);
        } catch {
          val = null;
        }
      }
      if (val !== null && val !== '') {
        return val;
      }
      const fromCookie = readCookieValue(key);
      if (fromCookie !== null && fromCookie !== '') {
        if (ls) {
          try {
            ls.setItem(key, fromCookie);
          } catch {
            // ignore quota errors
          }
        }
        return fromCookie;
      }
      return null;
    },

    setItem(key, value) {
      const str = String(value);
      const ls = getLocalStorage();
      if (ls) {
        try {
          ls.setItem(key, str);
        } catch {
          // ignore quota errors
        }
      }
      writeCookieValue(key, str);
    },

    removeItem(key) {
      const ls = getLocalStorage();
      if (ls) {
        try {
          ls.removeItem(key);
        } catch {
          // ignore
        }
      }
      clearCookieKey(key, 0);
    },

    renewCookies(keys = []) {
      let renewed = 0;
      for (const key of keys) {
        const val = this.getItem(key);
        if (val !== null && val !== '') {
          if (writeCookieValue(key, val)) {
            renewed += 1;
          }
        }
      }
      return renewed;
    },
  };
}

/**
 * Ring-buffer deduplicator for recorded round settlement events.
 */
export function createRoundDeduper(storage, key = RECORDED_ROUNDS_KEY, limit = 30) {
  const loadList = () => {
    if (!storage) return [];
    try {
      const raw = storage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  };

  const saveList = (list) => {
    if (!storage) return;
    try {
      storage.setItem(key, JSON.stringify(list.slice(-limit)));
    } catch {
      // ignore
    }
  };

  return {
    has(fingerprint) {
      if (!fingerprint) return false;
      return loadList().includes(fingerprint);
    },
    mark(fingerprint) {
      if (!fingerprint) return false;
      const list = loadList();
      if (list.includes(fingerprint)) return false;
      list.push(fingerprint);
      saveList(list);
      return true;
    },
  };
}

export function getProviderLabel(provider) {
  const p = String(provider || 'email').toLowerCase();
  if (p === 'github') return 'GitHub';
  if (p === 'google') return 'Google';
  return '邮箱账号';
}

export function translateAuthError(err) {
  const msg = String(err?.message || err?.error_description || err || '').trim();
  const lower = msg.toLowerCase();
  if (!msg) return '操作失败，请稍后重试';
  if (lower.includes('invalid login credentials')) return '邮箱或密码错误，请核对后重试';
  if (lower.includes('email not confirmed')) return '该邮箱尚未完成验证，请先打开验证邮件确认或点击重发';
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return '该邮箱已注册，请切换到密码登录或邮箱免密登录';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return '密码长度至少需要 6 位';
  }
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) {
    return '请输入有效的邮箱地址';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('over_email_send_rate_limit')) {
    return '发送过于频繁，请稍等几分钟后再试';
  }
  if (lower.includes('token has expired') || lower.includes('otp_expired') || lower.includes('invalid token')) {
    return '验证码或登录链接已过期，请重新发送';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return '该第三方登录尚未在后台开启，请先使用下方邮箱登录';
  }
  if (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('timeout') || lower.includes('abort')) {
    return '无法连接云端认证服务，请检查网络后重试';
  }
  if (lower.includes('signup is disabled')) return '当前暂未开放新账号注册';
  if (lower.includes('access_denied')) return '你已取消第三方授权登录';
  return msg;
}

export async function fetchProviderSettingsFromApi(fetchImpl = globalThis.fetch, timeoutMs = 4500) {
  if (typeof fetchImpl !== 'function') {
    return { github: false, google: false, email: true, mailerAutoconfirm: false, loaded: false, fetchFailed: true };
  }
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl(`${SUPABASE_URL}/auth/v1/settings`, {
      method: 'GET',
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY },
      signal: controller ? controller.signal : undefined,
    });
    if (!res.ok) {
      return { github: false, google: false, email: true, mailerAutoconfirm: false, loaded: false, fetchFailed: true };
    }
    const data = await res.json();
    const ext = data?.external || {};
    return {
      github: Boolean(ext.github),
      google: Boolean(ext.google),
      email: ext.email !== false,
      mailerAutoconfirm: Boolean(data?.mailer_autoconfirm),
      loaded: true,
      fetchFailed: false,
    };
  } catch {
    return { github: false, google: false, email: true, mailerAutoconfirm: false, loaded: false, fetchFailed: true };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function getSiteRootUrl() {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      const resolved = new URL('../', import.meta.url);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        return resolved.href;
      }
    }
  } catch {
    // fallback below
  }
  if (typeof window === 'undefined') return 'https://aleadhaidhai.github.io/';
  try {
    if (window.location?.origin && window.location.origin !== 'null') {
      return `${window.location.origin}/`;
    }
  } catch {
    // ignore
  }
  return 'https://aleadhaidhai.github.io/';
}

function getCleanRedirectUrl() {
  return getSiteRootUrl();
}

export function getOrCreateGuestPlayerId() {
  try {
    if (typeof sessionStorage !== 'undefined') {
      let id = sessionStorage.getItem(SESSION_GUEST_ID_KEY);
      if (!id) {
        id = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
        sessionStorage.setItem(SESSION_GUEST_ID_KEY, id);
      }
      memoryGuestId = id;
      return id;
    }
  } catch {
    // ignore privacy restrictions
  }
  if (!memoryGuestId) {
    memoryGuestId = `p_${Math.random().toString(36).slice(2, 10)}`;
  }
  return memoryGuestId;
}

export function getAccountPlayerId(userId) {
  const compact = String(userId || '').replace(/-/g, '').slice(0, 12);
  return compact ? `u_${compact}` : getOrCreateGuestPlayerId();
}

function extractOAuthDisplayName(user, fallbackName = '玩家') {
  const meta = user?.user_metadata || {};
  const candidates = [
    meta.nickname,
    meta.preferred_username,
    meta.user_name,
    meta.name,
    meta.full_name,
    user?.email ? String(user.email).split('@')[0] : '',
    fallbackName,
    '玩家',
  ];
  for (const item of candidates) {
    const clean = String(item || '').trim();
    if (clean) return clean.slice(0, 12);
  }
  return '玩家';
}

function normalizeProfileRow(row, user, fallback = {}) {
  const safePace = VALID_BOT_PACES.has(row?.bot_pace)
    ? row.bot_pace
    : VALID_BOT_PACES.has(fallback.botPace)
      ? fallback.botPace
      : 'normal';
  const rawNickname = String(row?.nickname || '').trim();
  const nickname = (rawNickname || extractOAuthDisplayName(user, fallback.nickname)).slice(0, 12);
  const rawAvatar = String(row?.avatar || user?.user_metadata?.uno_avatar || fallback.avatar || '🦁').trim();
  const provider = String(
    user?.app_metadata?.provider ||
      row?.provider ||
      (Array.isArray(user?.identities) && user.identities[0]?.provider) ||
      'email'
  );
  return {
    id: row?.id || user?.id || '',
    nickname,
    avatar: rawAvatar ? rawAvatar.slice(0, 16) : '🦁',
    avatar_url: row?.avatar_url || user?.user_metadata?.avatar_url || null,
    bot_pace: safePace,
    rounds_played: Math.max(0, Number(row?.rounds_played) || 0),
    rounds_won: Math.max(0, Number(row?.rounds_won) || 0),
    matches_won: Math.max(0, Number(row?.matches_won) || 0),
    total_points: Math.max(0, Number(row?.total_points) || 0),
    email: user?.email || row?.email || '',
    provider,
    updated_at: row?.updated_at || new Date().toISOString(),
  };
}

function createAuthManager() {
  const storage = createDualPersistentStorage();
  const deduper = createRoundDeduper(storage, RECORDED_ROUNDS_KEY, 30);
  const listeners = new Set();

  let client = null;
  let initialized = false;
  let getLocalFallback = () => ({ nickname: '', avatar: '🦁', botPace: 'normal' });
  let onNotice = () => {};
  let syncSeq = 0;
  let flushTimer = null;
  let pendingPatch = null;
  let lastWakeCheckAt = 0;

  const state = {
    sdkAvailable: false,
    ready: false,
    user: null,
    session: null,
    profile: null,
    isCachedOnly: false,
    syncing: false,
    providers: {
      github: false,
      google: false,
      email: true,
      mailerAutoconfirm: false,
      loaded: false,
      fetchFailed: false,
    },
  };

  function ensureLocalDefaults() {
    let nickname = String(storage.getItem(PLAYER_NAME_KEY) || '').trim().slice(0, 12);
    let avatar = String(storage.getItem(PLAYER_AVATAR_KEY) || '').trim().slice(0, 16);
    const rawPace = String(storage.getItem(PLAYER_BOT_PACE_KEY) || '').trim();
    const botPace = VALID_BOT_PACES.has(rawPace) ? rawPace : 'normal';

    if (!nickname) {
      if (!memoryDefaultName) {
        memoryDefaultName = `玩家${Math.floor(100 + Math.random() * 900)}`;
      }
      nickname = memoryDefaultName;
      storage.setItem(PLAYER_NAME_KEY, nickname);
    } else {
      memoryDefaultName = nickname;
    }

    if (!avatar) {
      if (!memoryDefaultAvatar) {
        memoryDefaultAvatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
      }
      avatar = memoryDefaultAvatar;
      storage.setItem(PLAYER_AVATAR_KEY, avatar);
    } else {
      memoryDefaultAvatar = avatar;
    }

    if (!VALID_BOT_PACES.has(rawPace)) {
      storage.setItem(PLAYER_BOT_PACE_KEY, botPace);
    }

    return { nickname, avatar, botPace };
  }

  function getLocalProfile() {
    return ensureLocalDefaults();
  }

  function mirrorProfileToLocal(profile) {
    if (!profile || typeof profile !== 'object') return;
    const cleanName = String(profile.nickname || '').trim().slice(0, 12);
    const cleanAvatar = String(profile.avatar || '').trim().slice(0, 16);
    const cleanPace = String(profile.bot_pace || profile.botPace || '').trim();
    if (cleanName) {
      memoryDefaultName = cleanName;
      storage.setItem(PLAYER_NAME_KEY, cleanName);
    }
    if (cleanAvatar) {
      memoryDefaultAvatar = cleanAvatar;
      storage.setItem(PLAYER_AVATAR_KEY, cleanAvatar);
    }
    if (VALID_BOT_PACES.has(cleanPace)) {
      storage.setItem(PLAYER_BOT_PACE_KEY, cleanPace);
    }
  }

  function readAllGameStats() {
    try {
      const raw = storage.getItem(GAME_STATS_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeAllGameStats(map) {
    try {
      storage.setItem(GAME_STATS_CACHE_KEY, JSON.stringify(map || {}));
    } catch {
      // ignore
    }
  }

  function normalizeGameStatsEntry(entry) {
    return {
      roundsPlayed: Math.max(0, Number(entry?.roundsPlayed) || 0),
      roundsWon: Math.max(0, Number(entry?.roundsWon) || 0),
      matchesWon: Math.max(0, Number(entry?.matchesWon) || 0),
      totalPoints: Math.max(0, Number(entry?.totalPoints) || 0),
      lastPlayedAt: typeof entry?.lastPlayedAt === 'string' ? entry.lastPlayedAt : '',
    };
  }

  function getGameStats(gameId = 'uno') {
    const cleanId =
      String(gameId || 'uno')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '') || 'uno';
    const all = readAllGameStats();
    const entry = normalizeGameStatsEntry(all[cleanId]);
    if (cleanId === 'uno' && state.profile && (state.user?.id || state.profile.id)) {
      entry.roundsPlayed = Math.max(entry.roundsPlayed, Math.max(0, Number(state.profile.rounds_played) || 0));
      entry.roundsWon = Math.max(entry.roundsWon, Math.max(0, Number(state.profile.rounds_won) || 0));
      entry.matchesWon = Math.max(entry.matchesWon, Math.max(0, Number(state.profile.matches_won) || 0));
      entry.totalPoints = Math.max(entry.totalPoints, Math.max(0, Number(state.profile.total_points) || 0));
    }
    return entry;
  }

  function getAllGameStats() {
    const raw = readAllGameStats();
    const result = {};
    for (const key of Object.keys(raw)) {
      result[key] = getGameStats(key);
    }
    if (!result.uno && state.profile) {
      result.uno = getGameStats('uno');
    }
    return result;
  }

  function getSnapshot() {
    const userId = state.user?.id || state.profile?.id || '';
    const loggedIn = Boolean(userId);
    const localProfile = getLocalProfile();
    const nickname = (loggedIn && state.profile?.nickname ? state.profile.nickname : localProfile.nickname).slice(0, 12);
    const avatar = (loggedIn && state.profile?.avatar ? state.profile.avatar : localProfile.avatar).slice(0, 16);
    const botPace =
      loggedIn && VALID_BOT_PACES.has(state.profile?.bot_pace)
        ? state.profile.bot_pace
        : localProfile.botPace;
    return {
      sdkAvailable: state.sdkAvailable,
      ready: state.ready,
      loggedIn,
      userId,
      email: state.user?.email || state.profile?.email || '',
      provider: state.user?.app_metadata?.provider || state.profile?.provider || 'email',
      profile: state.profile ? { ...state.profile } : null,
      localProfile,
      player: {
        id: loggedIn ? getAccountPlayerId(userId) : getOrCreateGuestPlayerId(),
        nickname,
        avatar,
        botPace,
      },
      isCachedOnly: state.isCachedOnly,
      syncing: state.syncing,
      providers: { ...state.providers },
    };
  }

  function emit() {
    const snap = getSnapshot();
    listeners.forEach((fn) => {
      try {
        fn(snap);
      } catch {
        // isolate subscriber errors
      }
    });
  }

  function readCachedProfile() {
    try {
      const raw = storage.getItem(PROFILE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !parsed.id) return null;
      return normalizeProfileRow(parsed, null, getLocalFallback());
    } catch {
      return null;
    }
  }

  function writeCachedProfile(profile) {
    if (!profile || !profile.id) return;
    try {
      storage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
      mirrorProfileToLocal(profile);
    } catch {
      // ignore
    }
  }

  function clearCachedProfile() {
    storage.removeItem(PROFILE_CACHE_KEY);
  }

  function hasStoredRefreshToken() {
    try {
      const raw = storage.getItem(AUTH_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed?.refresh_token || parsed?.currentSession?.refresh_token);
    } catch {
      return false;
    }
  }

  function cancelPendingFlush() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    pendingPatch = null;
  }

  async function flushPendingProfilePatch() {
    if (!client || !state.user?.id || !pendingPatch) return { ok: false };
    const patch = { ...pendingPatch };
    pendingPatch = null;
    const uid = state.user.id;
    state.syncing = true;
    emit();
    try {
      const { data, error } = await client
        .from('profiles')
        .update(patch)
        .eq('id', uid)
        .select('*')
        .maybeSingle();
      if (error) {
        return { ok: false, error: translateAuthError(error) };
      }
      if (data && state.user?.id === uid) {
        state.profile = normalizeProfileRow(data, state.user, getLocalFallback());
        state.isCachedOnly = false;
        writeCachedProfile(state.profile);
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: translateAuthError(err) };
    } finally {
      state.syncing = false;
      emit();
    }
  }

  async function loadOrCreateCloudProfile(user) {
    if (!client || !user?.id) return null;
    const mySeq = ++syncSeq;
    const fallback = getLocalFallback();
    state.syncing = true;
    emit();
    try {
      const { data: existing, error: selError } = await client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (mySeq !== syncSeq) return null;

      if (selError) {
        // Keep cached or minimal metadata profile on transient network error
        if (!state.profile || state.profile.id !== user.id) {
          state.profile = normalizeProfileRow({ id: user.id }, user, fallback);
          state.isCachedOnly = true;
          writeCachedProfile(state.profile);
        }
        return state.profile;
      }

      if (existing) {
        const normalized = normalizeProfileRow(existing, user, fallback);
        state.profile = normalized;
        state.isCachedOnly = false;
        writeCachedProfile(normalized);
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
        return normalized;
      }

      // Row does not exist yet (e.g., if trigger didn't run); insert initial row
      const initialRow = {
        id: user.id,
        nickname: extractOAuthDisplayName(user, fallback.nickname),
        avatar: String(user.user_metadata?.uno_avatar || fallback.avatar || '🦁').slice(0, 16),
        avatar_url: user.user_metadata?.avatar_url || null,
        bot_pace: VALID_BOT_PACES.has(fallback.botPace) ? fallback.botPace : 'normal',
      };

      const { data: inserted, error: insError } = await client
        .from('profiles')
        .insert(initialRow)
        .select('*')
        .maybeSingle();

      if (mySeq !== syncSeq) return null;

      if (insError && insError.code === '23505') {
        const { data: retried } = await client
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        if (retried && mySeq === syncSeq) {
          state.profile = normalizeProfileRow(retried, user, fallback);
          state.isCachedOnly = false;
          writeCachedProfile(state.profile);
          return state.profile;
        }
      }

      const finalRow = normalizeProfileRow(inserted || initialRow, user, fallback);
      state.profile = finalRow;
      state.isCachedOnly = Boolean(insError);
      writeCachedProfile(finalRow);
      storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      return finalRow;
    } catch {
      if (mySeq === syncSeq && (!state.profile || state.profile.id !== user.id)) {
        state.profile = normalizeProfileRow({ id: user.id }, user, fallback);
        state.isCachedOnly = true;
        writeCachedProfile(state.profile);
      }
      return state.profile;
    } finally {
      if (mySeq === syncSeq) {
        state.syncing = false;
        emit();
      }
    }
  }

  async function handleUrlAuthParams() {
    if (typeof window === 'undefined' || !client) return;
    try {
      const url = new URL(window.location.href);
      const tokenHash = url.searchParams.get('token_hash');
      const tokenType = url.searchParams.get('type');
      const queryError = url.searchParams.get('error_description') || url.searchParams.get('error');

      let hashError = '';
      if (url.hash && url.hash.includes('error')) {
        const hashParams = new URLSearchParams(url.hash.slice(1));
        hashError = hashParams.get('error_description') || hashParams.get('error') || '';
        if (hashError) {
          url.hash = '';
        }
      }

      const authKeys = ['token_hash', 'type', 'error', 'error_code', 'error_description'];
      let cleaned = Boolean(hashError);
      authKeys.forEach((k) => {
        if (url.searchParams.has(k)) {
          url.searchParams.delete(k);
          cleaned = true;
        }
      });

      if (cleaned) {
        window.history.replaceState({}, '', url.toString());
      }

      if (queryError || hashError) {
        onNotice(translateAuthError(queryError || hashError), 'error');
        return;
      }

      if (tokenHash && tokenType) {
        const { error } = await client.auth.verifyOtp({
          token_hash: tokenHash,
          type: tokenType,
        });
        if (error) {
          onNotice(translateAuthError(error), 'error');
        } else {
          onNotice('邮箱验证成功，已为你保持长期登录', 'success');
        }
      }
    } catch {
      // ignore invalid URL errors (e.g., file://)
    }
  }

  async function handleWakeUp(force = false) {
    if (!client) return;
    const now = Date.now();
    if (!force && now - lastWakeCheckAt < WAKE_THROTTLE_MS) return;
    lastWakeCheckAt = now;

    try {
      storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      if (typeof client.auth.startAutoRefresh === 'function') {
        client.auth.startAutoRefresh();
      }
      const expiresAtMs = (state.session?.expires_at || 0) * 1000;
      if (state.session && expiresAtMs > 0 && expiresAtMs - now < PROACTIVE_REFRESH_WINDOW_MS) {
        await client.auth.refreshSession();
      } else if (!state.session && hasStoredRefreshToken()) {
        await client.auth.getSession();
      }
    } catch {
      // Never sign out on transient offline errors
    }
  }

  function bindWakeListeners() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        handleWakeUp(false);
      }
    });
    window.addEventListener('focus', () => handleWakeUp(false));
    window.addEventListener('online', () => handleWakeUp(true));
    window.addEventListener('storage', (ev) => {
      const key = ev?.key || '';
      if (
        key !== AUTH_STORAGE_KEY &&
        key !== PROFILE_CACHE_KEY &&
        key !== PLAYER_NAME_KEY &&
        key !== PLAYER_AVATAR_KEY &&
        key !== PLAYER_BOT_PACE_KEY &&
        key !== GAME_STATS_CACHE_KEY
      ) {
        return;
      }
      if (key === AUTH_STORAGE_KEY && !ev.newValue) {
        state.session = null;
        state.user = null;
        state.profile = null;
        state.isCachedOnly = false;
        emit();
        return;
      }
      if (key === PROFILE_CACHE_KEY) {
        const nextCached = readCachedProfile();
        if (nextCached) {
          state.profile = nextCached;
          mirrorProfileToLocal(nextCached);
        } else if (!hasStoredRefreshToken()) {
          state.profile = null;
        }
      }
      emit();
    });
  }

  return {
    storage,
    deduper,
    getSnapshot,
    getLocalProfile,
    getGameStats,
    getAllGameStats,
    markGamePlayed(gameId = 'uno') {
      const cleanId =
        String(gameId || 'uno')
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '') || 'uno';
      const all = readAllGameStats();
      const prev = normalizeGameStatsEntry(all[cleanId]);
      all[cleanId] = {
        ...prev,
        lastPlayedAt: new Date().toISOString(),
      };
      writeAllGameStats(all);
      storage.renewCookies([GAME_STATS_CACHE_KEY]);
      emit();
      return all[cleanId];
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async fetchProviderSettings(force = false) {
      if (state.providers.loaded && !force) {
        return { ...state.providers };
      }
      const res = await fetchProviderSettingsFromApi();
      state.providers = res;
      emit();
      return { ...res };
    },

    async init(options = {}) {
      if (initialized) return getSnapshot();
      initialized = true;
      if (typeof options.getLocalFallback === 'function') {
        getLocalFallback = options.getLocalFallback;
      }
      if (typeof options.onNotice === 'function') {
        onNotice = options.onNotice;
      }

      // Renew sliding cookies immediately on page visit
      storage.renewCookies([
        AUTH_STORAGE_KEY,
        PROFILE_CACHE_KEY,
        PLAYER_NAME_KEY,
        PLAYER_AVATAR_KEY,
        PLAYER_BOT_PACE_KEY,
        GAME_STATS_CACHE_KEY,
      ]);

      // Instant 0ms hydration from local dual-layer cache
      const cached = readCachedProfile();
      if (cached && hasStoredRefreshToken()) {
        state.profile = cached;
        state.isCachedOnly = true;
        mirrorProfileToLocal(cached);
        emit();
      } else if (cached && !hasStoredRefreshToken()) {
        clearCachedProfile();
      }

      const sdk = typeof window !== 'undefined' ? window.supabase : null;
      if (!sdk || typeof sdk.createClient !== 'function') {
        state.sdkAvailable = false;
        state.ready = true;
        emit();
        return getSnapshot();
      }

      state.sdkAvailable = true;
      client = sdk.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          storage,
          storageKey: AUTH_STORAGE_KEY,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      });

      client.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          syncSeq += 1;
          cancelPendingFlush();
          state.session = null;
          state.user = null;
          state.profile = null;
          state.isCachedOnly = false;
          state.ready = true;
          clearCachedProfile();
          emit();
          return;
        }

        if (session?.user) {
          const prevUserId = state.user?.id || '';
          state.session = session;
          state.user = session.user;
          state.ready = true;
          storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);

          if (cached && cached.id === session.user.id && !state.profile) {
            state.profile = cached;
          }
          emit();

          const shouldFetchProfile =
            event === 'INITIAL_SESSION' ||
            event === 'SIGNED_IN' ||
            event === 'USER_UPDATED' ||
            prevUserId !== session.user.id ||
            !state.profile ||
            state.isCachedOnly;

          if (shouldFetchProfile) {
            // Defer outside onAuthStateChange callback to avoid auth client lock contention
            setTimeout(() => {
              loadOrCreateCloudProfile(session.user);
            }, 0);
          }

          if (event === 'SIGNED_IN' && prevUserId !== session.user.id) {
            // Clean OAuth hash tokens if still present in address bar while preserving ?room=
            try {
              const u = new URL(window.location.href);
              if (u.hash && (u.hash.includes('access_token=') || u.hash.includes('refresh_token='))) {
                u.hash = '';
                window.history.replaceState({}, '', u.toString());
              }
            } catch {
              // ignore
            }
          }
          return;
        }

        if (event === 'INITIAL_SESSION' && !session) {
          state.session = null;
          state.user = null;
          state.ready = true;
          if (!hasStoredRefreshToken()) {
            state.profile = null;
            state.isCachedOnly = false;
            clearCachedProfile();
          }
          emit();
        }
      });

      bindWakeListeners();

      // Non-blocking provider settings check
      this.fetchProviderSettings(false);

      await handleUrlAuthParams();

      try {
        const { data } = await client.auth.getSession();
        if (data?.session?.user) {
          state.session = data.session;
          state.user = data.session.user;
          state.ready = true;
          storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
          emit();
          await loadOrCreateCloudProfile(data.session.user);
        } else {
          state.ready = true;
          if (!hasStoredRefreshToken()) {
            state.profile = null;
            state.isCachedOnly = false;
            clearCachedProfile();
          }
          emit();
        }
      } catch {
        // Keep cached identity when offline
        state.ready = true;
        emit();
      }

      return getSnapshot();
    },

    async signInWithOAuth(provider, pendingRoomCode = '') {
      if (!client) {
        return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      }
      const settings = await this.fetchProviderSettings(true);
      if (settings.fetchFailed) {
        return { ok: false, error: '无法连接认证服务器，请检查网络后重试' };
      }
      if (!settings[provider]) {
        return {
          ok: false,
          notEnabled: true,
          provider,
          callbackUrl: SUPABASE_CALLBACK_URL,
        };
      }
      try {
        if (pendingRoomCode && typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(OAUTH_RETURN_ROOM_KEY, String(pendingRoomCode).trim().toUpperCase());
        }
      } catch {
        // ignore
      }
      const { error } = await client.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: getCleanRedirectUrl(),
        },
      });
      if (error) {
        return { ok: false, error: translateAuthError(error) };
      }
      return { ok: true, redirecting: true };
    },

    async signInWithPassword(email, password) {
      if (!client) return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      const cleanEmail = String(email || '').trim();
      const { data, error } = await client.auth.signInWithPassword({
        email: cleanEmail,
        password: String(password || ''),
      });
      if (error) {
        const unconfirmed = String(error.message || '').toLowerCase().includes('email not confirmed');
        return { ok: false, unconfirmed, error: translateAuthError(error) };
      }
      if (data?.session?.user) {
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      }
      return { ok: true, session: data?.session || null };
    },

    async signUpWithPassword(email, password, profileMeta = {}) {
      if (!client) return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      const cleanEmail = String(email || '').trim();
      const cleanNick = String(profileMeta.nickname || '').trim().slice(0, 12);
      const cleanAvatar = String(profileMeta.avatar || '🦁').trim().slice(0, 16);
      const { data, error } = await client.auth.signUp({
        email: cleanEmail,
        password: String(password || ''),
        options: {
          emailRedirectTo: getCleanRedirectUrl(),
          data: {
            nickname: cleanNick || undefined,
            uno_avatar: cleanAvatar || '🦁',
          },
        },
      });
      if (error) {
        return { ok: false, error: translateAuthError(error) };
      }
      // Supabase returns user with empty identities array when email is already registered (obfuscated)
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        return { ok: false, error: '该邮箱已注册，请直接切换到密码登录或邮箱免密登录' };
      }
      const needsConfirmation = !data?.session;
      if (data?.session?.user) {
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      }
      return { ok: true, needsConfirmation, session: data?.session || null };
    },

    async sendMagicLinkOrOtp(email, profileMeta = {}) {
      if (!client) return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      const cleanEmail = String(email || '').trim();
      const cleanNick = String(profileMeta.nickname || '').trim().slice(0, 12);
      const cleanAvatar = String(profileMeta.avatar || '🦁').trim().slice(0, 16);
      const { error } = await client.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: getCleanRedirectUrl(),
          data: {
            nickname: cleanNick || undefined,
            uno_avatar: cleanAvatar || '🦁',
          },
        },
      });
      if (error) {
        return { ok: false, error: translateAuthError(error) };
      }
      return { ok: true };
    },

    async verifyOtpCode(email, token, preferredType = 'email') {
      if (!client) return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      const cleanEmail = String(email || '').trim();
      const cleanToken = String(token || '').replace(/\s+/g, '');
      if (!cleanToken) return { ok: false, error: '请输入邮件中的 6 位验证码' };

      const first = await client.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: preferredType,
      });
      if (!first.error) {
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
        return { ok: true, session: first.data?.session || null };
      }

      const fallbackType = preferredType === 'signup' ? 'email' : 'signup';
      const second = await client.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: fallbackType,
      });
      if (!second.error) {
        storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
        return { ok: true, session: second.data?.session || null };
      }
      return { ok: false, error: translateAuthError(first.error) };
    },

    async resendConfirmation(email) {
      if (!client) return { ok: false, error: '认证模块尚未加载，请刷新页面重试' };
      const cleanEmail = String(email || '').trim();
      if (!cleanEmail) return { ok: false, error: '请先输入注册邮箱' };
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: getCleanRedirectUrl(),
        },
      });
      if (error) {
        return { ok: false, error: translateAuthError(error) };
      }
      return { ok: true };
    },

    updateLocalProfile(patch = {}) {
      const next = {};
      if (typeof patch.nickname === 'string') {
        const trimmed = patch.nickname.trim().slice(0, 12);
        if (trimmed) {
          memoryDefaultName = trimmed;
          storage.setItem(PLAYER_NAME_KEY, trimmed);
          next.nickname = trimmed;
        }
      }
      if (typeof patch.avatar === 'string' && patch.avatar.trim()) {
        const cleanAvatar = patch.avatar.trim().slice(0, 16);
        memoryDefaultAvatar = cleanAvatar;
        storage.setItem(PLAYER_AVATAR_KEY, cleanAvatar);
        next.avatar = cleanAvatar;
      }
      const paceVal = typeof patch.botPace === 'string' ? patch.botPace : patch.bot_pace;
      if (typeof paceVal === 'string' && VALID_BOT_PACES.has(paceVal)) {
        storage.setItem(PLAYER_BOT_PACE_KEY, paceVal);
        next.bot_pace = paceVal;
      }
      if (Object.keys(next).length === 0) return getLocalProfile();

      const uid = state.user?.id || state.profile?.id;
      if (uid) {
        this.updateProfile(next);
      } else {
        emit();
      }
      return getLocalProfile();
    },

    updateProfile(patch = {}) {
      const uid = state.user?.id || state.profile?.id;
      const clean = {};
      if (typeof patch.nickname === 'string') {
        const trimmed = patch.nickname.trim().slice(0, 12);
        if (trimmed) clean.nickname = trimmed;
      }
      if (typeof patch.avatar === 'string' && patch.avatar.trim()) {
        clean.avatar = patch.avatar.trim().slice(0, 16);
      }
      const paceVal = typeof patch.bot_pace === 'string' ? patch.bot_pace : patch.botPace;
      if (typeof paceVal === 'string' && VALID_BOT_PACES.has(paceVal)) {
        clean.bot_pace = paceVal;
      }
      if (Object.keys(clean).length === 0) return;

      mirrorProfileToLocal(clean);
      if (!uid) {
        emit();
        return;
      }

      const base = state.profile || normalizeProfileRow({ id: uid }, state.user, getLocalFallback());
      state.profile = { ...base, ...clean, updated_at: new Date().toISOString() };
      writeCachedProfile(state.profile);
      storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      emit();

      if (!client || !state.user?.id) return;
      pendingPatch = { ...(pendingPatch || {}), ...clean };
      if (flushTimer) clearTimeout(flushTimer);
      flushTimer = setTimeout(() => {
        flushTimer = null;
        flushPendingProfilePatch();
      }, PROFILE_FLUSH_DEBOUNCE_MS);
    },

    async syncProfileNow() {
      if (!client || !state.user?.id) {
        return { ok: false, error: '当前处于离线或未登录状态' };
      }
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      if (pendingPatch) {
        const res = await flushPendingProfilePatch();
        if (!res.ok) return res;
      }
      const loaded = await loadOrCreateCloudProfile(state.user);
      if (!loaded || state.isCachedOnly) {
        return { ok: false, error: '云端同步失败，已保留本地缓存' };
      }
      return { ok: true, profile: loaded };
    },

    async recordGameResult({
      gameId = 'uno',
      matchKey = 'solo',
      roundNumber = 1,
      seq = 0,
      wonRound = false,
      wonMatch = false,
      pointsEarned = 0,
    } = {}) {
      const cleanGameId =
        String(gameId || 'uno')
          .toLowerCase()
          .replace(/[^a-z0-9_-]/g, '') || 'uno';
      const uid = state.user?.id || state.profile?.id || '';
      const actorKey = uid || getOrCreateGuestPlayerId();

      const fingerprint = `${actorKey}:${cleanGameId}:${matchKey || 'solo'}:${roundNumber}:${seq}`;
      const legacyFingerprint =
        cleanGameId === 'uno' && uid ? `${uid}:${matchKey || 'solo'}:${roundNumber}:${seq}` : '';
      if (deduper.has(fingerprint) || (legacyFingerprint && deduper.has(legacyFingerprint))) {
        return { recorded: false, duplicate: true };
      }
      deduper.mark(fingerprint);

      const addRoundWin = wonRound ? 1 : 0;
      const addMatchWin = wonMatch ? 1 : 0;
      const addPoints = Math.max(0, Math.round(Number(pointsEarned) || 0));

      const allStats = readAllGameStats();
      const prevGame = normalizeGameStatsEntry(allStats[cleanGameId]);
      allStats[cleanGameId] = {
        roundsPlayed: prevGame.roundsPlayed + 1,
        roundsWon: prevGame.roundsWon + addRoundWin,
        matchesWon: prevGame.matchesWon + addMatchWin,
        totalPoints: prevGame.totalPoints + addPoints,
        lastPlayedAt: new Date().toISOString(),
      };
      writeAllGameStats(allStats);
      storage.renewCookies([GAME_STATS_CACHE_KEY]);

      if (!uid) {
        emit();
        return { recorded: true, synced: false, reason: 'guest' };
      }

      const base = state.profile || normalizeProfileRow({ id: uid }, state.user, getLocalFallback());
      state.profile = {
        ...base,
        rounds_played: base.rounds_played + 1,
        rounds_won: base.rounds_won + addRoundWin,
        matches_won: base.matches_won + addMatchWin,
        total_points: base.total_points + addPoints,
        updated_at: new Date().toISOString(),
      };
      writeCachedProfile(state.profile);
      storage.renewCookies([AUTH_STORAGE_KEY, PROFILE_CACHE_KEY]);
      emit();

      if (!client || !state.user?.id) {
        return { recorded: true, synced: false };
      }

      try {
        const { data: latest } = await client
          .from('profiles')
          .select('rounds_played, rounds_won, matches_won, total_points')
          .eq('id', uid)
          .maybeSingle();

        const nextStats = latest
          ? {
              rounds_played: Math.max(0, Number(latest.rounds_played) || 0) + 1,
              rounds_won: Math.max(0, Number(latest.rounds_won) || 0) + addRoundWin,
              matches_won: Math.max(0, Number(latest.matches_won) || 0) + addMatchWin,
              total_points: Math.max(0, Number(latest.total_points) || 0) + addPoints,
            }
          : {
              rounds_played: state.profile.rounds_played,
              rounds_won: state.profile.rounds_won,
              matches_won: state.profile.matches_won,
              total_points: state.profile.total_points,
            };

        const { data: updated, error } = await client
          .from('profiles')
          .update(nextStats)
          .eq('id', uid)
          .select('*')
          .maybeSingle();

        if (!error && updated && state.user?.id === uid) {
          state.profile = normalizeProfileRow(updated, state.user, getLocalFallback());
          state.isCachedOnly = false;
          writeCachedProfile(state.profile);
          emit();
          return { recorded: true, synced: true };
        }
        return { recorded: true, synced: false };
      } catch {
        return { recorded: true, synced: false };
      }
    },

    async recordRoundResult(opts = {}) {
      return this.recordGameResult({ gameId: 'uno', ...opts });
    },

    setPendingReturnTarget({ gameId = '', roomCode = '', mode = '' } = {}) {
      const cleanGame = String(gameId || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const cleanRoom = String(roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
      const cleanMode = String(mode || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      try {
        if (typeof sessionStorage === 'undefined') return;
        if (!cleanGame && !cleanRoom && !cleanMode) {
          sessionStorage.removeItem(AUTH_RETURN_TARGET_KEY);
          sessionStorage.removeItem(OAUTH_RETURN_ROOM_KEY);
          return;
        }
        sessionStorage.setItem(
          AUTH_RETURN_TARGET_KEY,
          JSON.stringify({
            gameId: cleanGame || 'uno',
            roomCode: cleanRoom,
            mode: cleanMode,
          })
        );
        if (cleanRoom) {
          sessionStorage.setItem(OAUTH_RETURN_ROOM_KEY, cleanRoom);
        }
      } catch {
        // ignore
      }
    },

    peekPendingReturnTarget() {
      try {
        if (typeof sessionStorage === 'undefined') return null;
        const raw = sessionStorage.getItem(AUTH_RETURN_TARGET_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && (parsed.gameId || parsed.roomCode)) {
            return {
              gameId: String(parsed.gameId || 'uno'),
              roomCode: String(parsed.roomCode || ''),
              mode: String(parsed.mode || ''),
            };
          }
        }
        const legacyRoom = sessionStorage.getItem(OAUTH_RETURN_ROOM_KEY) || '';
        if (legacyRoom) {
          return { gameId: 'uno', roomCode: legacyRoom, mode: '' };
        }
      } catch {
        // ignore
      }
      return null;
    },

    consumePendingReturnTarget() {
      const target = this.peekPendingReturnTarget();
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(AUTH_RETURN_TARGET_KEY);
          sessionStorage.removeItem(OAUTH_RETURN_ROOM_KEY);
        }
      } catch {
        // ignore
      }
      return target;
    },

    consumePendingOAuthRoom() {
      try {
        if (typeof sessionStorage === 'undefined') return '';
        const code = sessionStorage.getItem(OAUTH_RETURN_ROOM_KEY) || '';
        if (code) sessionStorage.removeItem(OAUTH_RETURN_ROOM_KEY);
        return code;
      } catch {
        return '';
      }
    },

    async signOut() {
      syncSeq += 1;
      cancelPendingFlush();
      let errorMsg = '';
      if (client) {
        try {
          const { error } = await client.auth.signOut();
          if (error) errorMsg = translateAuthError(error);
        } catch (err) {
          errorMsg = translateAuthError(err);
        }
      }
      storage.removeItem(AUTH_STORAGE_KEY);
      clearCachedProfile();
      state.session = null;
      state.user = null;
      state.profile = null;
      state.isCachedOnly = false;
      emit();
      return errorMsg ? { ok: false, error: errorMsg } : { ok: true };
    },
  };
}

export const authManager = createAuthManager();
