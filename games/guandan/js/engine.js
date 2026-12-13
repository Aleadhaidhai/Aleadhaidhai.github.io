import { beats, createDeck, isWild, patterns, rankText, strength } from './cards.js';

export { computeBotMove } from './ai.js';

const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
const fail = (error) => ({ ok: false, error });
const partner = (seat) => (seat + 2) % 4;

export function createMatchState({ roomCode, hostId, players = [] }) {
  return {
    roomCode, hostId, matchId: newId(), seq: 0, phase: 'LOBBY', round: 0,
    players: players.map(({ id, name, avatar, isBot }) => ({
      id, name, avatar: avatar || '🃏', isBot: Boolean(isBot), hand: [], count: 0,
    })),
    turn: 0, banker: 0, level: 2, levels: [2, 2],
    top: null, last: Array(4).fill(null), order: [], result: null, tribute: '',
  };
}

function deal(players, random) {
  const deck = createDeck();
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  players.forEach((player, seat) => {
    player.hand = deck.slice(seat * 27, (seat + 1) * 27);
    player.count = player.hand.length;
  });
}

function exchange(st, compare) {
  const { order, players, level } = st;
  const first = order[0];
  // 双下时下家排在前面，等大时保留原顺序，由下家向头游进贡。
  const seats = st.result.upgrade === 3 ? [(first + 1) % 4, (first + 3) % 4] : [order[3]];
  const kings = seats.flatMap(seat => players[seat].hand).filter(c => c.rank === 17);
  if (kings.length === 2) {
    st.turn = first;
    st.tribute = `进贡方持两张大王，抗贡成功。${players[first].name}领出`;
    return;
  }
  const gifts = seats.map(seat => {
    const eligible = players[seat].hand.filter(c => !isWild(c, level));
    return { seat, card: eligible.sort(compare)[0] };
  });
  gifts.sort((a, b) => compare(a.card, b.card));
  st.turn = gifts[0].seat;
  st.tribute = gifts.map(({ seat, card }, i) => {
    const giver = players[seat];
    const receiver = players[order[i]];
    // 先在原手牌选最小牌还贡，若没有 10 以下（含 10）的牌，同样还最小牌。
    const back = receiver.hand.sort(compare).at(-1);
    giver.hand[giver.hand.indexOf(card)] = back;
    receiver.hand[receiver.hand.indexOf(back)] = card;
    return `${giver.name}向${receiver.name}进贡${rankText(card.rank)}，还${rankText(back.rank)}`;
  }).join('。');
}

export function startRound(st, random = Math.random) {
  if (st.phase !== 'LOBBY' && st.phase !== 'ROUND_END') return fail('本副尚未结束');
  if (st.players.length !== 4 || new Set(st.players.map(p => p.id)).size !== 4) {
    return fail('需要四位不同的玩家才能发牌');
  }
  if (st.result?.over) {
    st.matchId = newId();
    st.levels = [2, 2];
    st.round = 0;
    st.result = null;
  }

  st.round++;
  st.banker = st.result?.winner ?? 0;
  st.level = st.levels[st.banker];
  st.turn = 0;
  st.tribute = '';
  const compare = (a, b) => strength(b.rank, st.level) - strength(a.rank, st.level);
  deal(st.players, random);
  if (st.result) exchange(st, compare);
  for (const player of st.players) player.hand.sort(compare);

  st.phase = 'PLAYING';
  st.order = [];
  st.result = null;
  st.top = null;
  st.last.fill(null);
  st.seq++;
  return { ok: true };
}

function finish(st) {
  const first = st.order[0];
  const winner = first % 2;
  // 双下无需再区分负方名次。其他牌局在三人走完后即可确定末游。
  if (st.order.length === 3) st.order.push(st.players.findIndex(p => p.hand.length));
  const upgrade = 4 - st.order.indexOf(partner(first));
  const over = st.banker === winner && st.level === 14 && upgrade > 1;
  st.levels[winner] = Math.min(14, st.levels[winner] + upgrade);
  st.result = { winner, upgrade, over };
  st.phase = 'ROUND_END';
}

function advance(st) {
  // 走完的人不再跟牌，但绕回最后出牌者时仍须结束本圈，交由搭档接风。
  do {
    st.turn = (st.turn + 1) % 4;
    if (st.turn === st.top.seat) {
      if (!st.players[st.turn].count) st.turn = partner(st.turn);
      st.top = null;
      st.last.fill(null);
      return;
    }
  } while (!st.players[st.turn].count);
  st.last[st.turn] = null;
}

function checkTurn(st, id) {
  if (st.phase !== 'PLAYING') return fail('当前不能出牌');
  if (st.players[st.turn].id !== id) return fail('还没轮到你');
}

export function playCards(st, playerId, cardIds, pattern) {
  const error = checkTurn(st, playerId);
  if (error) return error;
  const seat = st.turn;
  const player = st.players[seat];
  if (!Array.isArray(cardIds) || !cardIds.length) return fail('请先选牌');
  if (cardIds.length > player.hand.length) return fail('选牌数量超出手牌');
  const ids = new Set(cardIds);
  const cards = player.hand.filter(c => ids.has(c.id));
  if (cards.length !== cardIds.length) return fail('选牌重复或不在手中');

  // 只信任主机按实体牌算出的牌型。客户端只能选择有歧义的解释。
  const options = patterns(cards, st.level).filter(p => pattern == null ||
    (p.type === pattern.type && p.rank === pattern.rank));
  if (!options.length) return fail('所选牌无法组成这个牌型');
  const chosen = options.find(p => !st.top || beats(p, st.top.pattern, st.level));
  if (!chosen) return fail('请出能压过上家的牌，或选择过牌');

  player.hand = player.hand.filter(c => !ids.has(c.id));
  player.count = player.hand.length;
  st.top = { seat, cards, pattern: chosen };
  st.last[seat] = { cards, pattern: chosen };
  if (!player.count) st.order.push(seat);
  if (st.order.length === 3 || (st.order.length === 2 && st.order[1] === partner(st.order[0]))) {
    finish(st);
  } else {
    advance(st);
  }
  st.seq++;
  return { ok: true };
}

export function passTurn(st, playerId) {
  const error = checkTurn(st, playerId);
  if (error) return error;
  if (!st.top) return fail('领出时不能过牌');
  st.last[st.turn] = { pass: true };
  advance(st);
  st.seq++;
  return { ok: true };
}

export function sanitizeStateForBroadcast(st, playerId) {
  const players = st.players.map(({ id, name, avatar, isBot, hand }) => ({
    id, name, avatar, isBot, count: hand.length, hand: id === playerId ? hand : [],
  }));
  return structuredClone({ ...st, players });
}
