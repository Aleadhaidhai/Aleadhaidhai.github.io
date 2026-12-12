import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  advance,
  act,
  decide,
  forecast,
  finish,
  actions,
  block,
  affordable,
  outcomes,
  count,
  partner,
} from '../js/engine.js';
import { currentStory, sides, main, incidents } from '../js/stories.js';
import { valid } from '../js/storage.js';
import { voices, recruits, weeks } from '../js/world.js';
import { sheetFor } from '../js/sheets.js';

function play(s, index = 0) {
  const opts = currentStory(s).choices;
  const i = affordable(s, opts[index][1]) ? index : opts.findIndex(([, e]) => affordable(s, e));
  assert.ok(decide(s, i));
  assert.ok(advance(s));
  assert.ok(s.report);
  assert.equal(advance(s), false);
  s.report = null;
}
test('城市、原创角色和剧本数量，任意一集破产时仍能选择', () => {
  assert.ok(new Set([...voices, ...recruits.map((r) => r[0])]).size >= 30);
  const stories = [...main.flat(), ...sides.flat(), ...incidents.map((i) => i.story)];
  assert.equal(new Set(stories.map((p) => p.title)).size, 113);
  for (const story of stories) {
    assert.ok(voices[story.who]);
    assert.ok(
      story.choices.some(([, e]) => affordable({ cash: -1, stock: 0 }, e)),
      story.title,
    );
  }
});
test('开局经营、重复选择、成本与行动点', () => {
  const s = createGame(99);
  assert.equal(s.lots.length, 32);
  assert.equal(forecast(s).balance, 230);
  assert.equal(advance(s), false);
  assert.ok(decide(s, 2));
  assert.equal(decide(s, 0), false);
  assert.ok(act(s, 'lot', 3, 0));
  assert.equal(count(s), 2);
  assert.equal(s.cash, 1180);
  assert.equal(act(s, 'asset', 5, 0), false);
  assert.ok(act(s, 'district', 0, 1));
  assert.ok(act(s, 'law', 0, 1));
  assert.equal(act(s, 'district', 0, 1), false);
  assert.equal(s.ap, 0);
  assert.ok(advance(s));
  s.report = null;
  play(s);
  assert.ok(s.news.some((n) => n.includes('当票')));
  assert.match(currentStory(s).text, /当票/);
});
test('联盟保护地盘，和平交接会改变归属', () => {
  const s = createGame(89);
  s.cash = 9000;
  s.gangs[1] = 50;
  assert.ok(act(s, 'gang', 1, 1));
  assert.ok(partner(s, 1));
  assert.equal(act(s, 'lot', 1, 0), false);
  assert.ok(act(s, 'lot', 1, 1));
  assert.equal(s.lots[1].owner, 0);
  assert.equal(s.gangs[1], 38);
  assert.ok(act(s, 'asset', 0, 0));
  assert.equal(forecast(s).legal, 180);
});
test('储存并重放同一周不重掷，条件支线一次触发后锁定', () => {
  const a = createGame(42);
  a.heat = 62;
  const b = JSON.parse(JSON.stringify(a));
  play(a, 2);
  play(b, 2);
  assert.deepEqual(a, b);
  const chosen = currentStory(a);
  assert.ok(incidents.some((i) => i.story.title === chosen.title));
  a.heat = 0;
  assert.equal(currentStory(a), chosen);
  assert.equal(valid(a), true);
  assert.equal(valid({ ...a, version: 999 }), false);
  assert.equal(valid(null), false);
});
test('选举、政策、提案和市长人情', () => {
  const s = createGame(46);
  s.week = 10;
  s.side = 0;
  s.votes = [10, 10, 100];
  s.friends[2] = 22;
  s.assets = [0];
  play(s, 1);
  assert.equal(s.mayor, 2);
  assert.equal(forecast(s).legal, 225);
  assert.ok(s.power >= 10);
  assert.ok(act(s, 'vote', 2, 1));
  assert.ok(s.friends[2] < 15);
  assert.equal(currentStory(s).title, '市长的第一通电话');
});
test('律师、被捕与副手接棒，第二次判刑进入终局', () => {
  const s = createGame(0);
  s.crew[1].jail = 2;
  assert.ok(act(s, 'crew', 1, 0));
  assert.equal(s.crew[1].jail, 0);
  s.cash = 5000;
  s.file = 80;
  assert.ok(act(s, 'law', 0, 0));
  assert.equal(s.file, 62);
  function trial(turn) {
    const copy = structuredClone(turn);
    for (let seed = 0; seed < 100; seed++) {
      const state = structuredClone(copy);
      state.seed = seed;
      state.lawyer = false;
      state.heat = 60;
      state.file = 100;
      play(state, 0);
      if (state.strikes === copy.strikes + 1) return state;
    }
    assert.fail('未触发审判');
  }
  const heir = trial(s);
  assert.equal(heir.boss, 0);
  assert.equal(heir.crew.length, 1);
  const lost = trial(heir);
  assert.deepEqual(lost.options, [4]);
});
test('七类结局均能判定，终局不能继续经营或重复记分', () => {
  const s = createGame(11);
  s.week = weeks;
  assert.deepEqual(outcomes(s), [6]);
  s.lots.slice(0, 14).forEach((l) => (l.owner = 0));
  Object.assign(s, {
    cash: 21000,
    assets: [0, 1, 3, 4],
    power: 85,
    rep: 83,
    trust: 60,
    mayor: 0,
    friends: [80, 0, 0],
  });
  assert.deepEqual(outcomes(s), [0, 1, 2, 3]);
  assert.deepEqual(outcomes({ ...s, file: 80 }), [4]);
  assert.deepEqual(outcomes({ ...s, crew: [] }), [5]);
  for (let id = 0; id < 7; id++) {
    const copy = { ...s, options: [id] };
    assert.ok(finish(copy, id));
    assert.equal(act(copy, 'hire', 4, 0), false);
    assert.equal(finish(copy, id), false);
    assert.ok(sheetFor('ending', copy, {}).content.length > 40);
  }
});
test('200 个种子连续推进，检查资源边界、全季事件、自动档和周报', () => {
  let completed = 0;
  for (let run = 0; run < 200; run++) {
    const s = createGame(run);
    const seen = new Set();
    for (let i = 1; i <= weeks; i++) {
      assert.equal(s.week, i);
      const title = currentStory(s).title;
      assert.ok(!seen.has(title), title);
      seen.add(title);
      if (run % 2) {
        const id = (run + i * 3) % 32;
        for (const [group, key] of [
          ['lot', id],
          ['vote', i % 3],
          ['gang', (i % 5) + 1],
        ]) {
          const index = actions(s, group, key).findIndex((a) => !block(s, a));
          if (index !== -1) assert.ok(act(s, group, key, index));
        }
      }
      play(s, (i + run) % 2);
      for (const k of [
        'heat',
        'rep',
        'trust',
        'crime',
        'jobless',
        'school',
        'fund',
        'press',
        'power',
        'file',
      ]) {
        assert.ok(Number.isFinite(s[k]) && s[k] >= 0 && s[k] <= 100, k);
      }
      assert.ok(valid(s));
      assert.ok(count(s) >= 1);
      assert.equal(s.history.length, i);
      assert.ok(sheetFor('report', s, {}).content.includes('期末现金'));
      if (s.options.length) break;
    }
    assert.ok(s.options.length);
    if (s.history.length === weeks) completed++;
  }
  assert.ok(completed >= 90);
});
