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

function fixture() {
  const s = newTable();
  game.startRound(s, random(11));
  s.phase = 'PLAYING';
  s.currentPlayerIndex = 0;
  s.currentColor = 'red';
  s.direction = 1;
  return s;
}

test('漏喊只能抓一次，预喊后安全', () => {
  for (const preCall of [false, true]) {
    const s = fixture();
    const p = s.players[0];
    p.hand = game.createClassicDeck().slice(0, 2);
    if (preCall) assert.ok(game.callUno(s, p.id).ok);
    assert.ok(game.playCard(s, p.id, p.hand[0].id).ok);
    assert.equal(game.catchUno(s, 'p_1').ok, !preCall);
    assert.equal(p.hand.length, preCall ? 1 : 3);
    assert.ok(!game.catchUno(s, 'p_1').ok);
  }
});

test('质疑 +4 的资格、罚牌与下一个回合', () => {
  const deck = game.createClassicDeck();
  const wild = deck.find(c => c.type === 'wild4');
  for (const bluff of [false, true]) {
    const s = fixture();
    const [actor, victim] = s.players;
    actor.hand = [wild, deck.find(c => c.color === (bluff ? 'red' : 'blue'))];
    const before = victim.hand.length;
    assert.ok(game.playCard(s, actor.id, wild.id, 'yellow').ok);
    assert.ok(!game.resolveWild4Challenge(s, actor.id, true).ok);
    assert.ok(game.resolveWild4Challenge(s, victim.id, true).ok);
    assert.equal(actor.hand.length, bluff ? 5 : 1);
    assert.equal(victim.hand.length, before + (bluff ? 0 : 6));
    assert.equal(s.currentPlayerIndex, bluff ? 1 : 2);
  }
});

test('二至六人完整对局，验证机器人决策、108 张牌守恒及得分', () => {
  for (let n = 2; n <= 6; n++) {
    const rng = random(100 + n);
    const s = newTable(n);
    for (let round = 0; round < 6; round++) {
      game.startRound(s, rng, { resetScores: s.phase === 'MATCH_OVER' });
      for (let step = 0; step < 1500 && !s.roundSummary; step++) {
        const id = s.players[s.currentPlayerIndex].id;
        const m = game.computeBotMove(s, id, rng);
        const actions = {
          CHOOSE_OPENING_COLOR: () => game.chooseOpeningColor(s, id, m.color),
          WILD4_DECISION: () => game.resolveWild4Challenge(s, id, m.challenge, rng),
          PLAY_CARD: () => game.playCard(s, id, m.cardId, m.chosenColor, m.preCalledUno, rng),
          DRAW_CARD: () => game.drawCardAction(s, id, rng),
          PASS_DRAWN: () => game.passAfterDraw(s, id),
        };
        const result = actions[m.kind]();
        assert.ok(result.ok, result.error);
        const all = [...s.drawPile, ...s.discardPile, ...s.players.flatMap(p => p.hand)];
        assert.equal(all.length, 108);
        assert.equal(new Set(all.map(c => c.id)).size, 108);
      }
      assert.ok(s.roundSummary);
      assert.ok(game.sanitizeStateForBroadcast(s).roundSummary.breakdown.every(row => !('cards' in row)));
      assert.equal(s.roundSummary.roundPoints, game.calculateHandPoints(s.players.flatMap(p => p.hand)));
    }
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

test('质疑者可验牌，旁观者无法获得查验手牌和摸牌编号', () => {
  const s = fixture();
  const deck = game.createClassicDeck();
  const wild = deck.find(c => c.type === 'wild4');
  const [actor, victim, viewer] = s.players;
  actor.hand = [wild, deck[0]];
  game.playCard(s, actor.id, wild.id, 'blue');
  assert.equal(game.sanitizeStateForBroadcast(s, victim.id).pendingWild4.snapshotHand, undefined);
  game.resolveWild4Challenge(s, victim.id, true);
  assert.deepEqual(game.sanitizeStateForBroadcast(s, victim.id).lastChallengeResult.snapshotHand, [deck[0]]);
  assert.deepEqual(game.sanitizeStateForBroadcast(s, viewer.id).lastChallengeResult.snapshotHand, []);
  s.drawnCardId = deck[0].id;
  assert.equal(game.sanitizeStateForBroadcast(s, viewer.id).drawnCardId, null);
});

test('两人反转等同跳过，三人反转按相反顺序出牌', () => {
  for (const count of [2, 3]) {
    const s = fixture();
    s.players.length = count;
    const reverse = game.createClassicDeck().find(card => card.type === 'reverse');
    s.players[0].hand = [reverse, ...s.players[0].hand.slice(0, 2)];
    assert.ok(game.playCard(s, 'p_0', reverse.id).ok);
    assert.equal(s.currentPlayerIndex, count === 2 ? 0 : 2);
  }
});

test('摸牌时只允许打出新牌，选择保留后结束回合', () => {
  const s = fixture();
  const deck = game.createClassicDeck();
  s.drawPile = [deck[0]];
  s.players[0].hand = [deck[1]];
  assert.ok(game.drawCardAction(s, 'p_0').playable);
  assert.equal(s.phase, 'DRAWN_DECISION');
  assert.ok(!game.playCard(s, 'p_0', deck[1].id).ok);
  assert.ok(game.passAfterDraw(s, 'p_0').ok);
  assert.equal(s.currentPlayerIndex, 1);
  assert.equal(s.drawnCardId, null);
});
