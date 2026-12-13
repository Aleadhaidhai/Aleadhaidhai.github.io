import test from 'node:test';
import assert from 'node:assert/strict';
import { beats, createDeck, hints, isWild, patterns, rankText, strength } from '../js/cards.js';
import { cardRow, orderedPlay } from '../js/card-view.js';

const level = 7;

function cards(names) {
  const deck = createDeck();
  return names.split(' ').map((name) => {
    const index = deck.findIndex((card) => card.suit + rankText(card.rank) === name);
    assert.notEqual(index, -1, name);
    return deck.splice(index, 1)[0];
  });
}

const types = (names) => patterns(cards(names), level).map((p) => p.type + p.rank);
const best = (names) => patterns(cards(names), level)[0];

test('桌面按所选牌型排列，配牌标出代替的点数，保留原牌和编号', () => {
  for (const [names, type, rank, expected] of [
    ['H7 C9 S8 S5 D6', 'straight', 9, [5, 6, 7, 8, 9]],
    ['H7 C3 S2 S5 HA', 'straight', 5, [14, 2, 3, 4, 5]],
    ['D8 C3 H7 S8 S3', 'full', 3, [3, 3, 3, 8, 8]],
    ['D8 C3 H7 S8 S3', 'full', 8, [8, 8, 8, 3, 3]],
    ['S3 C3 S4 C4 H7 H7', 'pairs', 5, [3, 3, 4, 4, 5, 5]],
    ['S3 C3 S4 C4 H7 H7', 'plate', 4, [3, 3, 3, 4, 4, 4]],
    ['J小王 J大王 J大王 J小王', 'kings', 17, [16, 17, 17, 16]],
  ]) {
    const hand = cards(names);
    const pattern = patterns(hand, level).find(p => p.type === type && p.rank === rank);
    const row = orderedPlay({ cards: hand, pattern }, level);
    assert.deepEqual(row.map(c => c.as ?? c.rank), expected);
    assert.deepEqual(new Set(row.map(c => c.id)), new Set(hand.map(c => c.id)));
    assert.deepEqual(hand, cards(names));
    for (const c of row.filter(c => isWild(c, level))) {
      assert.ok(cardRow(row, level).includes('<small>作' + rankText(c.as) + '</small>'));
    }
  }
});

test('两副牌各有 54 张，实体编号不重复，只有红桃级牌可配', () => {
  const deck = createDeck();
  assert.deepEqual(deck.map((c) => c.id), Array.from({ length: 108 }, (_, i) => i));
  const counts = new Map();
  for (const { rank, suit } of deck) {
    const key = suit + rankText(rank);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  assert.equal(counts.size, 54);
  assert.ok([...counts.values()].every((n) => n === 2));
  for (const rank of [2, 7, 14]) {
    assert.equal(deck.filter((c) => isWild(c, rank)).length, 2);
    assert.equal(strength(rank, rank), 15);
  }
  assert.deepEqual([10, 11, 12, 13, 14, 16, 17].map(rankText), ['10', 'J', 'Q', 'K', 'A', '小王', '大王']);
});

test('单张、对子、三张与三带对按主牌比较，级牌在 A 与小王之间', () => {
  const singles = ['S3', 'SA', 'H7', 'J小王', 'J大王'].map(best);
  assert.equal(singles[2].rank, 7);
  for (const [i, p] of singles.entries()) {
    assert.ok(beats(p, null, level));
    singles.forEach((q, j) => assert.equal(beats(p, q, level), i > j));
  }
  assert.deepEqual(types('SA H7'), ['pair14']);
  assert.deepEqual(types('S9 H7 H7'), ['triple9']);
  assert.deepEqual(types('SA S7 CA S7 H7'), ['full7', 'full14']);
  assert.deepEqual(types('S8 D8 H7 J大王 J大王'), ['full8']);
  assert.ok(beats(best('S8 C8 D8 S2 C2'), best('S6 C6 D6 SA CA'), level));
  assert.ok(!beats(best('S8 C8 D8 SK CK'), best('S8 C8 D8 S2 C2'), level));
  assert.ok(!beats(best('S8 C8 D8'), best('S2 C2'), level));
});

test('双王仅同点可配对，红桃级牌不能配王，拒绝重复选择实体牌', () => {
  assert.deepEqual(types('J小王 J小王'), ['pair16']);
  assert.deepEqual(types('J大王 J大王'), ['pair17']);
  for (const names of ['J大王 H7', 'J大王 J小王', 'J小王 J小王 H7', 'S4 D4 C4 J大王 H7', 'J小王 J大王 H7 H7']) {
    assert.deepEqual(types(names), []);
  }
  const [card] = cards('SA');
  assert.deepEqual(patterns([card, card], level), []);
  assert.deepEqual(patterns([], level), []);
});

test('纯双配单独出只提示本级对子，搭配实牌仍可配成不同牌型', () => {
  const pair = cards('H7 H7');
  assert.deepEqual(types('H7 H7'), ['pair7']);
  assert.deepEqual(hints(pair, level).map(({ pattern }) => pattern.type + pattern.rank), ['single7', 'pair7']);
  assert.ok(beats(best('H7 H7'), best('SA HA'), level));
  assert.ok(!beats(best('H7 H7'), best('J小王 J小王'), level));
  assert.deepEqual(types('D9 S9 C9 H7 H7'), ['bomb9', 'full9']);
});

test('A 可作高低端，顺子、钢板和三连对均不得绕回，级牌不升点', () => {
  assert.deepEqual(types('SA H2 S3 S4 S5'), ['straight5']);
  assert.deepEqual(types('S10 CJ SQ SK SA'), ['straight14']);
  assert.deepEqual(types('SA HA S2 D2 S3 D3'), ['pairs3']);
  assert.deepEqual(types('SA HA DA S2 D2 C2'), ['plate2']);
  assert.deepEqual(types('S3 C3 S4 C4 H7 H7'), ['pairs5', 'pairs4', 'plate4']);
  assert.ok(beats(best('S4 D5 C6 S7 D8'), best('S3 D4 C5 S6 D7'), level));
  for (const names of ['SQ HK SA D2 S3', 'SK HK SA HA S2 D2', 'S2 S3 S4 S5 S6 S7', 'SA CA DA S3 C3 D3']) {
    assert.deepEqual(types(names), []);
  }
});

test('单配、双配可补顺子或同花顺，多种合法解释都能选择', () => {
  assert.deepEqual(types('S3 S4 S5 S6 S7'), ['flush7']);
  assert.deepEqual(types('S3 S4 S5 S6 H7'), ['flush7', 'flush6', 'straight7', 'straight6']);
  assert.deepEqual(types('S3 S4 S5 H7 H7'), ['flush7', 'flush6', 'flush5', 'straight7', 'straight6', 'straight5']);
  assert.deepEqual(types('S3 S4 D5 H7 H7'), ['straight7', 'straight6', 'straight5']);
  assert.deepEqual(types('S3 C3 D3 S4 H7'), ['full3']);
});

test('炸弹比张数再比点数，同花顺在五炸与六炸间，四大天王最大', () => {
  const tens = cards('SK HK CK DK SK HK CK DK H7 H7');
  const bombs = Array.from({ length: 7 }, (_, i) => patterns(tens.slice(0, i + 4), level)[0]);
  assert.ok(bombs.every((p, i) => p.type === 'bomb' && p.rank === 13 && p.size === i + 4));
  const order = [
    best('J大王'), bombs[0], best('S7 C7 D7 S7'), bombs[1],
    best('SA S2 S3 S4 S5'), best('S10 SJ SQ SK SA'), ...bombs.slice(2),
    best('J大王 J大王 J小王 J小王'),
  ];
  order.forEach((p, i) => order.forEach((q, j) => assert.equal(beats(p, q, level), i > j)));
  assert.equal(order.at(-1).type, 'kings');
  assert.deepEqual(hints(tens, level, order.at(-1)), []);
});

test('提示只使用真实手牌，小手牌穷举校验所有可出牌型及强度，跟牌过滤同样完整', () => {
  const key = (p) => [p.type, p.rank, p.size].join(':');
  const targets = [null, best('D9'), best('S5 C5'), best('S3 C3 D3 S4 C4'), best('S6 D6 C6 H6')];
  for (const names of ['S3 S4 S5 D3 D4 D5 H7 H7 J小王 J小王', 'S8 S9 S10 SJ SQ H8 H7 H7', 'S5 C5 D5 H5 S5 J小王 J小王 J大王 J大王 H7']) {
    const hand = cards(names);
    const original = structuredClone(hand);
    const all = new Map();
    for (let mask = 1; mask < 2 ** hand.length; mask++) {
      const selection = hand.filter((_, i) => mask & (1 << i));
      for (const p of patterns(selection, level)) all.set(key(p), p);
    }
    for (const target of targets) {
      const expected = [...all.values()].filter((p) => beats(p, target, level)).map(key).sort();
      const choices = hints(hand, level, target);
      assert.deepEqual(choices.map(({ pattern }) => key(pattern)).sort(), expected);
      for (const { cards: chosen, pattern } of choices) {
        assert.ok(chosen.every((c) => hand.includes(c)));
        assert.ok(patterns(chosen, level).some((p) => key(p) === key(pattern)));
      }
    }
    assert.deepEqual(hand, original);
  }
});
