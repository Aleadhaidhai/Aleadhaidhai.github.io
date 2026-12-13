import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons, checkLesson } from '../js/lessons.js';
import { patterns } from '../js/cards.js';

test('七节教程均可完成，遍历选牌和过牌，只接受符合题意的答案', () => {
  const answers = [
    ['8,8'], ['2'], ['3,3,7,7,7'], ['4,5,7,8,2'],
    Array(3).fill('6,6,7,7,8,8'), ['4,5,6,7,8'], ['过牌'],
  ];
  assert.equal(lessons.length, answers.length);
  for (const [index, lesson] of lessons.entries()) {
    const { hand, table, title, level } = lesson;
    const all = [...hand, ...table];
    assert.equal(new Set(all.map(c => c.id)).size, all.length, title);
    assert.ok(patterns(table, level).length, title);
    const accepted = [];
    for (let mask = 0; mask < 2 ** hand.length; mask++) {
      const chosen = hand.filter((_, bit) => mask & (1 << bit));
      if (!checkLesson(lesson, chosen, false)) accepted.push(chosen.map(c => c.rank).join(','));
    }
    if (!checkLesson(lesson, [], true)) accepted.push('过牌');
    assert.deepEqual(accepted, answers[index], title);
  }
});
