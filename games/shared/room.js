import { RoomChannel } from '../../js/net.js';
import { createMailbox } from '../../js/room-mail.js';
import { ActionQueue } from './sync.js';

// Public discovery carries no game state. Once seated, bind each player to
// the key they joined with, including across a reload in the same tab.
export class CardRoom {
  constructor(options, callbacks, transport = new RoomChannel(options)) {
    this.options = options;
    this.ui = callbacks;
    this.wire = transport;
    this.seats = new Map();
    this.host = null;
    this.lastSync = Date.now();
    this.seq = -1;
    this.actions = new ActionQueue(packet => this.toHost(packet), error => {
      callbacks.error(error);
      this.wakeUp();
    });
    this.wire.onStatusChange = status => {
      if (this.closed) return;
      callbacks.status(status);
      if (status.readyCount > (this.ready || 0)) this.pulse();
      this.ready = status.readyCount;
    };
  }

  async open() {
    const { gameId, roomCode, playerId } = this.options;
    this.mail = await createMailbox(this.wire, (...args) => this.receive(...args), {
      requireEncryption: true,
      sessionKey: [gameId, roomCode, playerId, 'seat'].join(':'),
    });
    if (this.closed) return;
    this.wire.connect();
    this.pulse();
    this.timer = setInterval(() => this.pulse(), 4000);
  }

  pulse() {
    if (this.closed || !this.mail) return;
    if (this.options.isHost) {
      // Guests request a fresh snapshot only when their sequence differs.
      for (const [id, key] of this.seats) this.send(id, key, { type: 'pulse' });
    } else {
      if (!this.host) this.mail.hello({});
      else this.toHost({ type: 'sync', seq: this.seq });
      if (Date.now() - this.lastSync > 12000 && !this.waiting) {
        this.waiting = true;
        this.ui.status(null);
        this.ui.error('正在重新连接房主…');
      }
    }
  }

  wakeUp() {
    this.wire.wakeUp();
    this.pulse();
  }

  send(id, key, packet) {
    return this.mail.send(id, key, packet).catch(() => {
      if (!this.closed) this.ui.error('消息未送达，请检查网络');
    });
  }

  toHost(packet) {
    if (this.host) return this.send(this.host.id, this.host.key, packet);
  }

  snapshot(id) {
    const key = this.seats.get(id);
    if (!key) return;
    const state = this.ui.snapshot(id);
    if (state.players.some(p => p.id === id && !p.isBot)) {
      this.send(id, key, { type: 'state', state });
    } else {
      this.seats.delete(id);
      this.send(id, key, { type: 'reject', reason: '你已离开该座位' });
    }
  }

  publish() {
    for (const id of this.seats.keys()) this.snapshot(id);
  }

  emoji(emoji, from = this.options.playerId) {
    if (!this.options.isHost) return this.toHost({ type: 'emoji', emoji });
    for (const [id, key] of this.seats) {
      if (from !== id) this.send(id, key, { type: 'emoji', from, emoji });
    }
  }

  receive(id, key, msg) {
    if (this.closed || !key || id === this.options.playerId) return;
    if (this.options.isHost) return this.receiveGuest(id, key, msg);
    if (msg.type === 'offer' && !this.host) {
      this.send(id, key, { type: 'seat', ...this.options.profile });
      return;
    }
    if (this.host && (this.host.key !== key || this.host.id !== id)) return;
    if (msg.type === 'reject') {
      this.ui.reject(msg.reason);
      return;
    }
    if (msg.type === 'pulse' && this.host) {
      this.connected();
      return;
    }
    if (msg.type === 'state') {
      const s = msg.state;
      if (s?.hostId !== id || s.roomCode !== this.options.roomCode || !Array.isArray(s.players) ||
          !s.players.some(p => p.id === this.options.playerId && Array.isArray(p.hand))) return;
      this.host = { id, key };
      this.connected();
      // Heartbeats must not restart effects or submit a second score.
      if (s.seq > this.seq) {
        this.seq = s.seq;
        this.ui.update(s);
      }
    } else if (this.host && msg.type === 'receipt') {
      this.actions.resolve(msg);
    } else if (this.host && msg.type === 'emoji') {
      this.ui.bubble(msg.from, msg.emoji);
    }
  }

  connected() {
    this.lastSync = Date.now();
    if (this.waiting) this.ui.status(this.wire.getStatus());
    this.waiting = false;
  }

  receiveGuest(id, key, msg) {
    const bound = this.seats.get(id);
    if (msg.type === 'join') {
      this.send(id, key, { type: 'offer' });
      return;
    }
    if (msg.type === 'seat') {
      if (bound === key) return this.snapshot(id);
      if (bound || [...this.seats.values()].includes(key)) {
        this.send(id, key, { type: 'reject', reason: '座位已在其他页面使用' });
        return;
      }
      const reason = this.ui.join(id, msg);
      if (reason) return this.send(id, key, { type: 'reject', reason });
      this.seats.set(id, key);
      this.ui.changed();
      return;
    }
    if (!bound || bound !== key) return;
    if (msg.type === 'sync') {
      if (this.ui.version() !== msg.seq) this.snapshot(id);
    } else if (msg.type === 'move') {
      const before = this.ui.version();
      const receipt = this.actions.accept(id, msg, before, this.ui.execute);
      if (receipt) this.send(id, key, receipt);
      // A successful move already published the new state to every seat.
      if (before === this.ui.version()) this.snapshot(id);
    } else if (msg.type === 'leave') {
      this.seats.delete(id);
      this.ui.leave(id);
    } else if (msg.type === 'emoji' && typeof msg.emoji === 'string' && msg.emoji.length <= 16) {
      this.ui.bubble(id, msg.emoji);
      this.emoji(msg.emoji, id);
    }
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    this.actions.clear();
    const leaving = this.options.isHost
      ? Promise.all([...this.seats].map(([id, key]) => this.send(id, key, { type: 'reject', reason: '房主已结束房间' })))
      : this.toHost({ type: 'leave' });
    // Finish encrypting the final message before closing the transport.
    Promise.resolve(leaving).finally(() => this.wire.close());
  }
}
