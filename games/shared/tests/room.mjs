import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import { ActionQueue } from '../sync.js';
import { CardRoom } from '../room.js';

test('同一动作只裁决一次，过期动作不会修改房间', () => {
  const queue = new ActionQueue();
  let calls = 0;
  const apply = () => { calls++; return { ok: true }; };
  const move = { id: 'm', kind: 'PASS', args: {}, seq: 8 };
  const ack = queue.accept('p_a', move, 8, apply);
  assert.equal(ack.error, '');
  assert.deepEqual(queue.accept('p_a', move, 9, apply), ack);
  assert.match(queue.accept('p_b', move, 9, apply).error, /已更新/);
  assert.equal(calls, 1);
});

test('丢失回执后以原 ID 重试，迟到的回执不会清除新动作', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const packets = [];
  const queue = new ActionQueue(packet => packets.push(packet), assert.fail);
  queue.submit(1, 'DRAW', {});
  queue.submit(1, 'DRAW', {});
  t.mock.timers.tick(1500);
  assert.equal(packets.length, 2);
  assert.deepEqual(packets[0], packets[1]);
  queue.resolve(packets[0]);
  queue.submit(2, 'DRAW', {});
  queue.resolve(packets[0]);
  assert.equal(queue.pending.size, 1);
  queue.submit(3, 'DRAW', {});
  queue.resolve(packets[2]);
  assert.equal(queue.pending.size, 1);
  queue.clear();
  t.mock.timers.tick(5000);
  assert.equal(packets.length, 4);
});

test('加密入座、密文传输、丢包补发、拒绝回退和同名替换', async t => {
  const wires = [];
  const packets = [];
  function transport(playerId) {
    const wire = {
      playerId, connect() {}, close() {},
      send(type, payload) {
        packets.push({ type, payload });
        for (const other of wires) {
          if (other !== wire) other.onMessage?.({ type, payload, senderId: playerId });
        }
      },
    };
    wires.push(wire);
    return wire;
  }

  const views = [];
  let seq = 1;
  const host = new CardRoom({ isHost: true, playerId: 'p_host' }, {
    join() {}, changed: () => host.publish(), version: () => seq,
    snapshot: id => ({
      seq, hostId: 'p_host', roomCode: 'ABCD',
      players: [{ id, hand: ['secret-hand'] }],
    }),
    execute: () => { seq++; host.publish(); return { ok: true }; },
    leave() {}, error: assert.fail,
  }, transport('p_host'));
  let rejected = '';
  const guest = () => new CardRoom({ playerId: 'p_guest', roomCode: 'ABCD' }, {
    update: view => views.push(view), error: assert.fail,
    reject: reason => { rejected = reason; },
  }, transport('p_guest'));
  const client = guest();
  t.after(() => { client.close(); host.close(); });
  async function until(check) {
    for (let i = 0; i < 100 && !check(); i++) await wait(10);
    assert.ok(check());
  }

  await host.open();
  await client.open();
  await until(() => views.length === 1);
  assert.deepEqual(views[0].players[0].hand, ['secret-hand']);
  assert.ok(!JSON.stringify(packets).includes('secret-hand'));
  client.actions.submit(seq, 'BID', { score: 3 });
  await until(() => client.seq === 2 && !client.actions.pending.size);
  assert.ok(!JSON.stringify(packets).includes('BID'));
  seq++;
  client.pulse();
  await until(() => client.seq === 3);
  const old = { type: 'state', state: views[0] };
  client.receive('p_host', client.host.key, old);
  assert.equal(client.seq, 3);
  assert.equal(views.length, 3);

  const other = guest();
  t.after(() => other.close());
  await other.open();
  await until(() => rejected);
  assert.ok(!other.host);
  assert.equal(views.length, 3);
});
