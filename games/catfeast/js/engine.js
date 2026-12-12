// Only the host holds the complete table. Players see a projection until the reveal.
export const DISHES = ['寿司', '炸鸡', '烤鱼', '牛奶'];
export const ROUNDS = 10;
export const TURN_MS = 22000;
export const REVEAL_MS = 6500;
export const SKILLS = {
  peek: { icon: '👀', name: '偷瞄', tip: '选一只已锁定的猫，立即看清它选的菜。' },
  fake: { icon: '🐾', name: '假动作', tip: '指定一道诱饵。两枚爪印都会避开真菜。' },
  steal: { icon: '🥷', name: '偷吃', tip: '分走对方本轮独享得分的一半，多只猫平分。' },
  flee: { icon: '💨', name: '溜了溜了', tip: '撞车也能拿 4 分保底。' },
  guard: { icon: '🛡️', name: '护食', tip: '挡住所有伸向你盘子的偷吃爪。' },
};

const pick = list => list[Math.floor(Math.random() * list.length)];
const isDish = value => Number.isInteger(value) && value >= 0 && value < DISHES.length;

// Validate public-room data before using it in the table or recording a score.
export function validView(game, id) {
  const players = game?.players;
  if (!Array.isArray(players) || players.length < 1 || players.length > 6 ||
      !players.every(p => typeof p?.id === 'string' && typeof p.name === 'string' &&
        typeof p.avatar === 'string' && p.name.length <= 12 && p.avatar.length <= 16) ||
      !players.some(p => p.id === id)) return false;
  if (game.phase === 'lobby') return true;
  if (!['choose', 'reveal', 'finished'].includes(game.phase) ||
      typeof game.match !== 'string' || !Number.isSafeInteger(game.deadline) ||
      !Number.isInteger(game.round) || game.round < 1 || game.round > ROUNDS) return false;
  if (!Array.isArray(game.dishes) || game.dishes.length !== DISHES.length ||
      !game.dishes.every((d, i) => d?.name === DISHES[i] && Number.isInteger(d.points) &&
        Number.isInteger(d.carry))) return false;
  if (!players.every(p => Number.isInteger(p.score) && p.score >= 0 && p.score <= 1000 &&
      Array.isArray(p.used))) return false;
  return Array.isArray(game.actions) && game.actions.length === players.length &&
    game.actions.every((a, i) => {
      if (typeof a?.locked !== 'boolean') return false;
      if (a.skill != null && (typeof a.skill !== 'string' || !Object.hasOwn(SKILLS, a.skill))) return false;
      if (a.skill === 'peek' && (!isDish(a.seen) || !Number.isInteger(a.target) || !players[a.target])) return false;
      if (a.locked && (!Array.isArray(a.prints) || !a.prints.every(isDish))) return false;
      if (game.phase === 'choose') return !a.locked || players[i].id !== id || isDish(a.dish);
      return isDish(a.dish) && Number.isInteger(a.gain) &&
        [a.stolen, a.loss].every(n => n == null || Number.isInteger(n));
    });
}

export function startGame(players, match, solo) {
  const game = {
    match, solo, players: players.map(({ id, name, avatar, bot }) =>
      ({ id, name, avatar, bot, score: 0, used: [] })),
    round: 0, dishes: [], actions: [], phase: 'lobby',
  };
  nextRound(game);
  return game;
}

export function nextRound(game) {
  if (game.phase !== 'lobby' && game.phase !== 'reveal') return;
  if (game.round === ROUNDS) {
    game.phase = 'finished';
    game.deadline = 0;
    return;
  }
  game.dishes = DISHES.map((name, i) => {
    const carry = game.actions.some(action => action.dish === i) ? 0 : game.dishes[i]?.points || 0;
    return { name, carry, points: carry + 3 + Math.floor(Math.random() * 8) };
  });
  game.actions = game.players.map(() => ({ locked: false }));
  game.round++;
  game.phase = 'choose';
  game.deadline = game.solo ? 0 : Date.now() + TURN_MS;
}

export function move(game, id, command) {
  if (game.phase !== 'choose' || command.round !== game.round || command.match !== game.match) return false;
  const index = game.players.findIndex(p => p.id === id);
  const action = game.actions[index];
  if (!action || action.locked) return false;
  const { skill, dish, target } = command;
  const player = game.players[index];
  const hasTarget = Number.isInteger(target) && target !== index && game.players[target];
  if (command.type === 'peek') {
    if (action.skill || player.used.includes('peek') || !hasTarget || !game.actions[target].locked) return false;
    action.skill = 'peek';
    action.target = target;
    action.seen = game.actions[target].dish;
    return true;
  }
  if (command.type !== 'lock' || !isDish(dish)) return false;
  if (skill) {
    if (typeof skill !== 'string' || !Object.hasOwn(SKILLS, skill) || skill === 'peek' ||
        player.used.includes(skill) || action.skill) return false;
    if (skill === 'steal' && !hasTarget) return false;
    if (skill === 'fake' && (!isDish(target) || dish === target)) return false;
    action.skill = skill;
    if (skill === 'steal' || skill === 'fake') action.target = target;
  }
  const clue = skill === 'fake' ? target : dish;
  const extra = pick(DISHES.map((_, i) => i).filter(i => i !== dish && i !== clue));
  action.prints = [clue, extra].sort();
  action.locked = true;
  action.dish = dish;
  return true;
}

export function chooseForBot(game, index, auto = false) {
  // Judge only the same paw prints and scores a human can see.
  const player = game.players[index];
  const opponents = game.players.map((_, i) => i).filter(i => i !== index);
  const locked = opponents.filter(i => game.actions[i].locked);
  const available = Object.keys(SKILLS).filter(skill =>
    !player.used.includes(skill) && (skill !== 'peek' || locked.length));
  const command = { match: game.match, round: game.round };
  let skill = !auto && Math.random() < 0.54 ? pick(available) : '';
  if (skill === 'peek') {
    move(game, player.id, { ...command, type: 'peek', target: pick(locked) });
    skill = '';
  }
  const weights = game.dishes.map(({ points }, i) => {
    const crowd = locked.filter(j => game.actions[j].prints.includes(i)).length;
    if (game.actions[index].seen === i) return 0;
    return (points + 2) * (0.36 + Math.random()) / (1 + crowd * 0.95);
  });
  const dish = weights.indexOf(Math.max(...weights));
  let target;
  if (skill === 'steal') target = pick(opponents);
  if (skill === 'fake') target = pick(DISHES.map((_, i) => i).filter(i => i !== dish));
  move(game, player.id, { ...command, type: 'lock', dish, skill, target });
  if (auto) game.actions[index].auto = true;
}

export function reveal(game) {
  if (game.phase !== 'choose' || !game.actions.every(a => a.locked)) return false;
  const { players, actions, dishes } = game;
  actions.forEach((a, i) => {
    const alone = actions.filter(b => b.dish === a.dish).length === 1;
    a.base = alone ? dishes[a.dish].points : 0;
    a.gain = alone ? a.base : a.skill === 'flee' ? 4 : 0;
    if (a.skill) players[i].used.push(a.skill);
  });
  // Compute transfers from the original prize, even when two cats steal from each other.
  actions.forEach((victim, i) => {
    const thieves = actions.filter(a => a.skill === 'steal' && a.target === i);
    if (!thieves.length) return;
    const share = victim.skill === 'guard' ? 0 : Math.floor(victim.base / (2 * thieves.length));
    for (const thief of thieves) {
      thief.stolen = share;
      thief.gain += share;
      victim.gain -= share;
    }
    victim.loss = share * thieves.length;
  });
  players.forEach((p, i) => { p.score += actions[i].gain; });
  game.phase = 'reveal';
  game.deadline = game.solo ? 0 : Date.now() + REVEAL_MS;
  return true;
}

export function viewFor(game, id) {
  if (game.phase !== 'choose') return game;
  const actions = game.actions.map((a, i) =>
    game.players[i].id === id ? a : { locked: a.locked, prints: a.prints });
  return { ...game, actions };
}
