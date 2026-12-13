import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeck } from '../js/cards.js';
import {
  createMatchState, startRound, playCards, passTurn, sanitizeStateForBroadcast, computeBotMove,
} from '../js/engine.js';

function table(count = 4) {
  const players = Array.from({ length: count }, (_, i) => ({ id: 'p' + i, name: '玩家' + i }));
  return createMatchState({ roomCode: 'ABCD', hostId: 'p0', players });
}

function fixture(...hands) {
  const st = table();
  const deck = createDeck();
  st.phase = 'PLAYING';
  st.round = 1;
  hands.forEach((ranks, seat) => {
    const hand = ranks.map(rank => {
      const at = deck.findIndex(c => rank === '配' ? c.suit === 'H' && c.rank === 2 : c.rank === rank);
      assert.notEqual(at, -1);
      return deck.splice(at, 1)[0];
    });
    Object.assign(st.players[seat], { hand, count: hand.length });
  });
  return st;
}

function playOne(st, seat) {
  const p = st.players[seat];
  assert.ok(playCards(st, p.id, [p.hand[0].id]).ok);
}

test('不足四座、重复发牌、越权出牌、重复编号和伪造牌型不改动状态', () => {
  assert.equal(startRound(table(3)).ok, false);
  const st = fixture([5, 6], [4, 7], [9], [10]);
  const before = structuredClone(st);
  const [a, b] = st.players[0].hand;
  const foreign = st.players[1].hand[0].id;
  for (const result of [
    startRound(st), passTurn(st, 'p0'), playCards(st, 'p1', [foreign]), playCards(st, 'p0', [foreign]),
    playCards(st, 'p0', []), playCards(st, 'p0', [a.id, a.id]), playCards(st, 'p0', [a.id, b.id]),
    playCards(st, 'p0', [a.id], { type: 'single', rank: 17 }),
  ]) {
    assert.equal(result.ok, false);
    assert.ok(result.error);
  }
  assert.deepEqual(st, before);
  playOne(st, 0);
  assert.equal(playCards(st, 'p1', [foreign]).ok, false);
  assert.equal(st.turn, 1);
  assert.equal(st.seq, 1);
});

test('配牌可以指定合法解释，客户端传入的张数和标签不能改变结算牌型', () => {
  const st = fixture(['配', 13, 13, 7, 7], [4], [5], [6]);
  const full = st.players[0].hand.map(c => c.id);
  assert.equal(playCards(st, 'p0', full, { type: 'full', rank: 17 }).ok, false);
  assert.ok(playCards(st, 'p0', full, { type: 'full', rank: 7, size: 9, label: '错误' }).ok);
  assert.equal(st.top.pattern.rank, 7);
  assert.equal(st.top.pattern.size, 5);
  assert.notEqual(st.top.pattern.label, '错误');
});

test('末手无人压由搭档接风，双下即升三级。末手被压则由新赢家领出', () => {
  const st = fixture([3], [4], [5], [6]);
  playOne(st, 0);
  for (const id of ['p1', 'p2', 'p3']) assert.ok(passTurn(st, id).ok);
  assert.equal(st.turn, 2);
  assert.equal(st.top, null);
  assert.deepEqual(st.last, [null, null, null, null]);
  playOne(st, 2);
  assert.deepEqual(st.order, [0, 2]);
  assert.deepEqual(st.result, { winner: 0, upgrade: 3, over: false });
  assert.deepEqual(st.levels, [5, 2]);
  assert.equal(st.phase, 'ROUND_END');
  const other = fixture([3], [4, 8], [5], [6]);
  playOne(other, 0);
  playOne(other, 1);
  assert.ok(passTurn(other, 'p2').ok);
  assert.ok(passTurn(other, 'p3').ok);
  assert.equal(other.turn, 1);
  assert.equal(other.top, null);
});

test('必须打 A，搭档末游不过 A，双方都到 A 时只有本副打级方能过 A', () => {
  for (const [banker, level, partnerLast, over] of [
    [0, 13, false, false], [0, 14, true, false], [1, 14, false, false], [0, 14, false, true],
  ]) {
    const st = fixture([3], [4], [5], [6]);
    st.banker = banker;
    st.levels = [level, level];
    st.level = level;
    playOne(st, 0);
    playOne(st, 1);
    if (partnerLast) assert.ok(passTurn(st, 'p2').ok);
    playOne(st, partnerLast ? 3 : 2);
    assert.deepEqual(st.order, partnerLast ? [0, 1, 3, 2] : [0, 1, 2, 3]);
    assert.deepEqual(st.result, { winner: 0, upgrade: partnerLast ? 1 : 2, over });
    assert.equal(st.levels[0], 14);
    const { matchId, seq } = st;
    assert.ok(startRound(st).ok);
    assert.equal(st.seq, seq + 1);
    assert.equal(st.matchId !== matchId, over);
    assert.equal(st.round, over ? 1 : 2);
    assert.equal(st.level, over ? 2 : 14);
    assert.equal(st.tribute === '', over);
  }
});

// 用指定几次换位让双副牌按已知分布发出，便于逐张核对贡牌和还牌。
function nextDeal(order, swaps = {}, level = 5) {
  const st = table();
  const winner = order[0] % 2;
  st.phase = 'ROUND_END';
  st.order = order;
  st.round = 1;
  st.levels[winner] = level;
  st.result = { winner, upgrade: order.length === 2 ? 3 : 2, over: false };
  let i = 107;
  assert.ok(startRound(st, () => ((swaps[i] ?? i) + 0.5) / (i-- + 1)).ok);
  return st;
}

const holds = (st, seat, id) => st.players[seat].hand.some(c => c.id === id);

test('单贡排除红桃级牌，还最小牌。单贡与双贡均可凭两张大王抗贡', () => {
  // 末游仅余红桃 8 一张级牌，改贡 7。头游最小牌为 9（8 是级牌）。
  const single = nextDeal([1, 0, 3, 2], { 78: 0, 80: 1 }, 8);
  assert.equal(single.turn, 2);
  assert.ok(holds(single, 2, 79));
  assert.ok(holds(single, 1, 74));
  assert.ok(holds(single, 2, 31));
  assert.match(single.tribute, /进贡7，还9/);
  for (const st of [nextDeal([0, 1, 2, 3], { 106: 53 }), nextDeal([0, 2])]) {
    assert.equal(st.turn, 0);
    assert.match(st.tribute, /抗贡/);
    assert.ok(holds(st, 3, 107));
  }
});

test('双贡大牌给头游，等大时头游下家进贡给头游，贡给头游者领出', () => {
  const unequal = nextDeal([1, 3], { 107: 0 });
  assert.equal(unequal.turn, 0);
  assert.ok(holds(unequal, 1, 107));
  assert.ok(holds(unequal, 0, 27));
  assert.ok(holds(unequal, 3, 66));
  assert.ok(holds(unequal, 2, 0)); // 3 号位以换入的黑桃 2 还贡。
  const equal = nextDeal([1, 3]);
  assert.equal(equal.turn, 2);
  assert.ok(holds(equal, 1, 66));
  assert.ok(holds(equal, 3, 12));
});

test('快照只含本座手牌，修改本地快照不会影响主机', () => {
  const st = table();
  startRound(st);
  playOne(st, 0);
  const view = sanitizeStateForBroadcast(st, 'p2');
  assert.deepEqual(view.players.map(p => p.count), [26, 27, 27, 27]);
  assert.deepEqual(view.players.map(p => p.hand.length), [0, 0, 27, 0]);
  assert.ok(sanitizeStateForBroadcast(st, 'unknown').players.every(p => !p.hand.length));
  view.players[2].hand.pop();
  view.top.cards.length = 0;
  assert.equal(st.players[2].hand.length, 27);
  assert.equal(st.top.cards.length, 1);
});

test('电脑优先整手走、保留炸弹、给搭档留出牌权', () => {
  const lead = fixture([3, 3, 3, 3, 4, 6, 6], [7], [8], [9]);
  assert.equal(computeBotMove(lead).args.pattern.type, 'pair');
  const bombs = fixture([3, 3, 3, 3, 3, 6, 6, 6, 6], [7], [8], [9]);
  assert.equal(computeBotMove(bombs).args.pattern.rank, 6);
  for (const cards of [[7, 8], [7]]) {
    const st = fixture([3, 5], [4], cards, [6]);
    playOne(st, 0);
    passTurn(st, 'p1');
    assert.equal(computeBotMove(st).kind, cards.length === 1 ? 'PLAY' : 'PASS');
  }
});

test('连续电脑对局始终仅凭公开信息合法出牌，每副 108 张牌守恒', () => {
  const st = table();
  let seed = 43;
  const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let round = 0; round < 24; round++) {
    assert.ok(startRound(st, rng).ok);
    const start = st.seq;
    const used = [];
    while (st.phase === 'PLAYING') {
      assert.ok(st.seq - start < 432, '每圈最多三次过牌，每次成功出牌至少一张');
      const { seq, turn, players } = st;
      const id = players[turn].id;
      const action = computeBotMove(st);
      assert.deepEqual(action, computeBotMove(sanitizeStateForBroadcast(st, id)));
      const { kind, args } = action;
      const res = kind === 'PLAY' ? playCards(st, id, args.cardIds, args.pattern) : passTurn(st, id);
      assert.ok(res.ok, res.error);
      if (kind === 'PLAY') used.push(...args.cardIds);
      assert.equal(st.seq, seq + 1);
      assert.ok(st.players.every(p => p.hand.length === p.count));
    }
    assert.equal(st.phase, 'ROUND_END');
    assert.ok([1, 2, 3].includes(st.result.upgrade));
    const all = used.concat(st.players.flatMap(p => p.hand.map(c => c.id)));
    assert.equal(all.length, 108);
    assert.equal(new Set(all).size, 108);
  }
});
