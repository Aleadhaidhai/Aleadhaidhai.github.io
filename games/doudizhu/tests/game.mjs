import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../js/engine.js';

function newTable(count = 3) {
  const players = Array.from({ length: count }, (_, i) => ({ id: 'p_' + i, name: '玩家' + i }));
  return game.createMatchState({ players, hostId: players[0].id, roomCode: 'ABCD' });
}

function random(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function cards(ranks) {
  const deck = game.createDeck();
  return [...ranks].map(rank => {
    const value = '3456789TJQKA2xy'.indexOf(rank) + 3;
    const card = deck.find(c => c.value === value);
    deck.splice(deck.indexOf(card), 1);
    return card;
  });
}

test('14 种牌型、顺子上限和炸弹优先级', () => {
  const examples = {
    single: '3', pair: '33', triple: '333', triple_single: '3334', triple_pair: '33344',
    straight: '34567', pair_straight: '334455', airplane: '333444',
    airplane_single: '33344456', airplane_pair: '3334445566', four_two_singles: '333345',
    four_two_pairs: '33334455', bomb: '3333', rocket: 'xy',
  };
  const combo = ranks => game.classifyCombo(cards(ranks));
  for (const [type, ranks] of Object.entries(examples)) assert.equal(combo(ranks)?.type, type);
  assert.equal(combo('JQKA2'), null);
  assert.ok(game.canBeat(combo('xy'), combo('2222')));
  assert.ok(!game.canBeat(combo('AA'), combo('333')));
});

test('叫分、禁止首家不出、炸弹与春天叠加', () => {
  const s = newTable();
  game.startRound(s, random(1), { resetScores: true });
  const p = s.players[s.currentPlayerIndex];
  assert.ok(game.bidScore(s, p.id, 3).ok);
  assert.equal(p.hand.length, 20);
  assert.ok(!game.passTurn(s, p.id).ok);
  p.hand = cards('3333');
  assert.ok(game.playCards(s, p.id, p.hand.map(c => c.id)).ok);
  assert.equal(s.roundSummary.springType, 'spring');
  assert.deepEqual(s.roundSummary.doublings, ['bomb']);
  assert.equal(s.roundSummary.deltas[p.id], 24);
});

test('连续模拟 35 局，检查轮次、合法走法、牌数和结算守恒', () => {
  const rng = random(42);
  const s = newTable();
  for (let round = 0; round < 35; round++) {
    game.startRound(s, rng);
    for (let step = 0; step < 220 && !s.roundSummary; step++) {
      const id = s.players[s.currentPlayerIndex].id;
      const m = game.computeBotMove(s, id);
      const result = m.kind === 'BID' ? game.bidScore(s, id, m.score, rng)
        : m.kind === 'PASS' ? game.passTurn(s, id) : game.playCards(s, id, m.cardIds);
      assert.ok(result.ok, result.error);
      const all = [...s.playedPile, ...s.bottomCards, ...s.players.flatMap(p => p.hand)];
      assert.equal(all.length, 54);
      assert.equal(new Set(all.map(c => c.id)).size, 54);
    }
    assert.equal(s.phase, 'ROUND_OVER');
    assert.equal(s.players.reduce((sum, p) => sum + p.score, 0), 0);
  }
});

test('广播不携带手牌，座位快照只保留本人的手牌', () => {
  const s = newTable();
  game.startRound(s, random(12));
  const publicState = game.sanitizeStateForBroadcast(s);
  assert.ok(publicState.players.every(p => !('hand' in p)));
  for (const player of s.players) {
    const view = game.sanitizeStateForBroadcast(s, player.id);
    for (const p of view.players) {
      if (p.id === player.id) assert.deepEqual(p.hand, player.hand);
      else assert.ok(!('hand' in p));
      assert.equal(p.handCount, s.players.find(other => other.id === p.id).hand.length);
    }
  }
});

test('连续不叫有上限，农民能给只剩一张牌的队友让牌', () => {
  const s = newTable();
  const rng = random(4);
  game.startRound(s, rng);
  for (let i = 0; i < 9 && s.phase === 'BIDDING'; i++) {
    game.bidScore(s, s.players[s.currentPlayerIndex].id, 0, rng);
  }
  assert.equal(s.phase, 'PLAYING');
  const first = (s.landlordIndex + 1) % 3;
  s.currentPlayerIndex = first;
  const bot = s.players[first];
  bot.hand = cards('3889');
  s.players[(first + 1) % 3].hand = cards('A');
  assert.deepEqual(game.computeBotMove(s, bot.id).cardIds, [bot.hand[0].id]);
});

test('单人练习的不同场次使用独立的战绩编号', () => {
  const s = newTable();
  assert.notEqual(s.matchKey, newTable().matchKey);
  assert.equal(game.sanitizeStateForBroadcast(s, 'p_0').matchKey, s.matchKey);
});
