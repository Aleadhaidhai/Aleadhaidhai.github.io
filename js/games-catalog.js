/**
 * 游戏中心统一注册表。
 * 后续新增游戏只需两步：
 * 1. 在 games/<id>/ 目录下创建 index.html，并引入 ../../js/auth.js（及可选 net.js、sfx.js）。
 * 2. 在下方 GAMES_CATALOG 数组中追加一条游戏配置即可自动上架主页。
 */

export const GAME_CATEGORIES = [
  { id: 'all', label: '全部游戏' },
  { id: 'multiplayer', label: '好友联机' },
  { id: 'cards', label: '卡牌桌游' },
  { id: 'solo', label: '单人可玩' },
];

export const GAMES_CATALOG = [
  {
    id: 'uno',
    title: 'UNO 联机牌桌',
    subtitle: '108 张官方标准规则，支持好友房号直连、+4 质疑与 500 分积分赛',
    status: 'live',
    featured: false,
    path: './games/uno/',
    soloPath: './games/uno/?mode=solo',
    supportsRoomJoin: true,
    playersLabel: '2-6 人',
    durationLabel: '3-8 分钟/局',
    categories: ['multiplayer', 'cards', 'solo'],
    tags: ['免后端跨网联机', '+4 偷跑质疑', '单人陪练'],
    artwork: 'uno-fan',
  },
  {
    id: 'doudizhu',
    title: '经典斗地主',
    subtitle: '54 张标准三人规则，支持叫分抢地主、炸弹王炸翻倍、好友联机与智能农民配合',
    status: 'live',
    featured: false,
    path: './games/doudizhu/',
    soloPath: './games/doudizhu/?mode=solo',
    supportsRoomJoin: true,
    playersLabel: '3 人',
    durationLabel: '2-5 分钟/局',
    categories: ['multiplayer', 'cards', 'solo'],
    tags: ['好友建房联机', '智能出牌提示', '炸弹春天翻倍'],
    artwork: 'ddz-fan',
  },
  {
    id: 'imtheboss',
    title: '我是大老板',
    subtitle: 'Sid Sackson 经典商战谈判桌游，16 格商业版图与 98 张行动卡，支持 3-6 人联机分红、挖角与拍卡篡位',
    status: 'live',
    featured: false,
    path: './games/imtheboss/',
    soloPath: './games/imtheboss/?mode=solo',
    supportsRoomJoin: true,
    playersLabel: '3-6 人',
    durationLabel: '8-18 分钟/局',
    categories: ['multiplayer', 'cards', 'solo'],
    tags: ['3-6人联机谈判', '随时拍卡篡位', '98张官方行动卡'],
    artwork: 'boss-fan',
  },
  {
    id: 'catfeast',
    title: '猫猫抢夜宵',
    subtitle: '跟着爪印猜对手，独享整盘夜宵。小心假动作，还有偷吃的猫！',
    status: 'live',
    featured: false,
    path: './games/catfeast/',
    soloPath: './games/catfeast/?mode=solo',
    supportsRoomJoin: true,
    playersLabel: '2-6 人',
    durationLabel: '3-5 分钟/局',
    categories: ['multiplayer', 'cards', 'solo'],
    tags: ['同时暗选', '五种猫咪技能', '好友房与人机'],
    cover: './games/catfeast/night-market.webp',
    coverFocus: 'left',
  },
  {
    id: 'greyharbor',
    title: '灰港往事',
    subtitle: '从西区一个街角起家，在帮派、警局与市政厅之间，写下你的七季港城故事。',
    status: 'live',
    path: './games/greyharbor/',
    supportsRoomJoin: false,
    playersLabel: '单人',
    durationLabel: '七季 · 可存档',
    categories: ['solo'],
    tags: ['回合经营', '分支剧情', '多重结局'],
    cover: './games/greyharbor/assets/harbor.webp',
    coverFocus: 'left',
  },
  {
    id: 'gpt-tanks',
    title: 'GPT 坦克大乱斗',
    subtitle: '开房约战、组队对抗，或独自迎战五辆 AI 坦克。',
    status: 'live',
    path: './games/gpt-tanks/',
    soloPath: './games/gpt-tanks/pvp.html?solo=1',
    supportsRoomJoin: true,
    playersLabel: '1–6 人',
    durationLabel: '90 秒内/局',
    categories: ['solo','multiplayer'],
    tags: ['好友房间', '反弹射击', 'AI 补位'],
    cover: './games/gpt-tanks/cover.svg',
  },
  {
    id: 'number-puzzle',
    title: '数字华容道',
    subtitle: '滑动数字块，按顺序排好。第一关只需 5 步，卡住时点提示。',
    status: 'live',
    path: './games/number-puzzle/',
    supportsRoomJoin: false,
    playersLabel: '单人',
    durationLabel: '不限时',
    categories: ['solo'],
    tags: ['12 关挑战', '单步提示', '3×3 至 5×5'],
    cover: './games/number-puzzle/assets/cover.svg',
  },
  {
    id: 'guandan',
    title: '掼蛋',
    subtitle: '用红桃级牌配出同花顺，和对家联手抢下前两名！',
    status: 'live',
    path: './games/guandan/',
    soloPath: './games/guandan/?mode=solo',
    supportsRoomJoin: true,
    playersLabel: '4 人',
    durationLabel: '从 2 打到 A',
    categories: ['multiplayer', 'cards', 'solo'],
    tags: ['新手教程', '自动进贡还牌', '电脑补位'],
    cover: './games/guandan/assets/cover.svg',
  },
  {
    id: 'ustc',
    title: '科大漫游',
    subtitle: '穿过东区金寨路大门，走近高新校区图书馆。切换四个机位，收集两枚风景章。',
    status: 'live',
    path: './games/ustc/',
    supportsRoomJoin: false,
    playersLabel: '单人',
    durationLabel: '自由探索',
    categories: ['solo'],
    tags: ['第一人称', '高新校区图书馆', '金寨路大门', '风景集章'],
    cover: './games/ustc/art/library.webp',
  },
];

export function getGameById(id) {
  const cleanId = String(id || '').trim().toLowerCase();
  return GAMES_CATALOG.find((item) => item.id === cleanId) || null;
}

export function buildGameUrl(gameId, params = {}) {
  const game = getGameById(gameId) || GAMES_CATALOG[0];
  const basePath = game?.path || './games/uno/';
  const search = new URLSearchParams();
  if (params.room) {
    search.set('room', String(params.room).trim().toUpperCase());
  }
  if (params.mode) {
    search.set('mode', String(params.mode).trim().toLowerCase());
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
