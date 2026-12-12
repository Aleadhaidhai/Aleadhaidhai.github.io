import { RoomChannel, makeMsgId } from '../../../js/net.js';
import { CUSTOM_BROKER_KEY } from '../../../js/auth.js';
import { chooseForBot, move, nextRound, reveal, startGame, validView, viewFor } from './engine.js';

export const REACTIONS = ['😻', '🙀', '😼', '😿', '🐟', '❤️'];
const BOT_NAMES = ['茶泡饭', '小橘', '芝麻糊', '年糕', '布丁'];
const BOT_FACES = ['😺', '😼', '😸', '😽', '😻'];
const HEARTBEAT = 3000;

// The shared broker broadcasts packets to the room. Use a fresh per-peer key
// to keep locked choices and private views out of other players' packets.
async function createMailbox(channel, receive) {
  const subtle = globalThis.crypto?.subtle;
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const keys = subtle && await subtle.generateKey(curve, true, ['deriveKey']);
  const address = keys ? btoa(String.fromCharCode(...new Uint8Array(
    await subtle.exportKey('raw', keys.publicKey)))) : '';
  const peers = new Map();
  const decode = str => Uint8Array.from(atob(str), char => char.charCodeAt(0));

  async function keyFor(other) {
    if (peers.has(other)) return peers.get(other);
    const publicKey = await subtle.importKey('raw', decode(other), curve, false, []);
    const key = await subtle.deriveKey({ name: 'ECDH', public: publicKey }, keys.privateKey,
      { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    if (peers.size > 12) peers.clear();
    peers.set(other, key);
    return key;
  }

  channel.onMessage = async ({ type, senderId, payload }) => {
    if (!payload || typeof senderId !== 'string' || !/^p_[\w-]{1,64}$/.test(senderId)) return;
    if (type === 'hello') {
      if (payload.type === 'join' && typeof payload.address === 'string' && payload.address.length < 128) {
        receive(senderId, payload.address, payload);
      }
      return;
    }
    if (type !== 'mail' || payload.to !== channel.playerId) return;
    let message;
    try {
      if (address && payload.address) {
        const data = await subtle.decrypt({ name: 'AES-GCM', iv: decode(payload.iv) },
          await keyFor(payload.address), decode(payload.data));
        message = JSON.parse(new TextDecoder().decode(data));
      } else {
        // Plain HTTP LAN previews may have no Web Crypto support.
        message = payload.data;
      }
    } catch {
      return; // Old session key or invalid packet.
    }
    if (message && typeof message === 'object') receive(senderId, payload.address, message);
  };

  return {
    hello(profile) {
      channel.send('hello', { type: 'join', address, name: profile.nickname, avatar: profile.avatar });
    },
    async send(to, other, message) {
      if (!address || !other) {
        channel.send('mail', { to, address, data: message });
        return;
      }
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const bytes = new TextEncoder().encode(JSON.stringify(message));
      const data = await subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(other), bytes);
      channel.send('mail', { to, address, iv: btoa(String.fromCharCode(...iv)),
        data: btoa(String.fromCharCode(...new Uint8Array(data))) });
    },
  };
}

function human(id, name, avatar) {
  return { id, name: String(name || '小猫').trim().slice(0, 12) || '小猫',
    avatar: String(avatar || '🐱').slice(0, 16), bot: false };
}

export class Table {
  constructor({ code, host, id, profile, onView, onNotice, onReaction, onStatus, onClosed }) {
    Object.assign(this, { code, host, id, profile, onView, onNotice, onReaction, onStatus, onClosed });
    this.solo = !code;
    this.seats = new Map();
    this.lastContact = Date.now();
    this.lastPulse = 0;
    this.version = 0;
    this.game = { phase: 'lobby', players: [human(id, profile.nickname, profile.avatar)] };
  }

  async open(saved) {
    if (this.solo) {
      for (let i = 0; i < 3; i++) this.addBot();
      this.start();
    } else {
      if (saved && validView(saved.game, this.id)) {
        this.game = saved.game;
        this.version = saved.version;
        this.restoredAt = Date.now();
        this.planBots();
      }
      let customBrokerUrl;
      try { customBrokerUrl = localStorage.getItem(CUSTOM_BROKER_KEY); } catch {}
      this.channel = new RoomChannel({
        gameId: 'catfeast', roomCode: this.code, playerId: this.id, customBrokerUrl,
        onStatusChange: status => {
          if (this.closed) return;
          this.ready = status.readyCount > 0;
          this.status();
          if (this.ready && !this.host) this.lastPulse = 0;
        },
      });
      this.mail = await createMailbox(this.channel, (...args) => this.receive(...args));
      if (this.closed) return;
      this.channel.connect();
      if (this.host) this.publish();
    }
    this.timer = setInterval(() => this.tick(), 200);
    this.tick();
  }

  status() {
    const stale = !this.host && Date.now() - this.lastContact > 9500;
    this.onStatus(stale ? '等待房主重连…' : this.ready ? '联机通道已连接' : '同机可用 · 连接网络中');
  }

  send(id, message) {
    const seat = this.seats.get(id);
    if (!seat) return;
    this.mail.send(id, seat.address, message).catch(() => {
      if (!this.closed) this.onNotice('消息发送失败，正在重连');
    });
  }

  sync(id) {
    this.send(id, { type: 'state', version: this.version, sent: Date.now(), game: viewFor(this.game, id) });
  }

  publish() {
    this.version++;
    if (!this.solo) {
      this.save();
      for (const id of this.seats.keys()) this.sync(id);
    }
    this.onView(viewFor(this.game, this.id));
  }

  save() {
    try {
      sessionStorage.setItem('catfeast-host', JSON.stringify({
        id: this.id, code: this.code, game: this.game, version: this.version, time: Date.now(),
      }));
    } catch {}
  }

  receive(id, address, message) {
    if (this.closed) return;
    const { type } = message;
    if (this.host) {
      if (type === 'join') {
        const returning = this.game.players.some(p => p.id === id);
        if (!returning && (this.game.phase !== 'lobby' || this.game.players.length >= 6)) {
          const text = this.game.phase === 'lobby' ? '这桌已满，换一桌试试' : '这桌已经开吃啦';
          this.mail.send(id, address, { type: 'closed', text }).catch(() => {});
          return;
        }
        this.seats.set(id, { address, time: Date.now() });
        if (returning) {
          this.sync(id);
        } else {
          this.game.players.push(human(id, message.name, message.avatar));
          this.publish();
        }
        return;
      }
      if (this.seats.get(id)?.address !== address) return;
      if (type === 'leave') this.remove(id);
      if (type === 'reaction') this.react(message.face, id);
      if (type === 'lock' || type === 'peek') {
        if (!this.apply(id, message)) this.sync(id);
      }
      return;
    }

    if (this.hostId && this.hostId !== id) return;
    if (type === 'closed') {
      this.onClosed(String(message.text || '房主已离开'));
      return;
    }
    if (type === 'reaction' && REACTIONS.includes(message.face)) {
      this.onReaction(message.from, message.face);
      return;
    }
    if (type !== 'state' || !Number.isSafeInteger(message.version) || !Number.isSafeInteger(message.sent) ||
        !validView(message.game, this.id) || message.game.players[0].id !== id) return;
    this.hostId = id;
    this.seats.set(id, { address });
    this.lastContact = Date.now();
    this.status();
    if (message.version <= this.version) return;
    this.version = message.version;
    this.game = message.game;
    if (this.game.deadline) this.game.deadline += Date.now() - message.sent;
    const action = this.game.actions?.[this.game.players.findIndex(p => p.id === this.id)];
    if (this.pending && (this.pending.match !== this.game.match || this.pending.round !== this.game.round ||
        action?.locked || (this.pending.type === 'peek' && action?.skill === 'peek'))) {
      this.pending = null;
    }
    this.onView(this.game);
  }

  remove(id) {
    this.seats.delete(id);
    if (this.game.phase === 'lobby') {
      this.game.players = this.game.players.filter(p => p.id !== id);
      this.publish();
    }
  }

  addBot() {
    if (!this.host || this.game.phase !== 'lobby' || this.game.players.length >= 6) return;
    const index = BOT_NAMES.findIndex((_, i) => !this.game.players.some(p => p.id === 'bot' + i));
    this.game.players.push({ id: 'bot' + index, bot: true, name: BOT_NAMES[index], avatar: BOT_FACES[index] });
    if (!this.solo) this.publish();
  }

  start() {
    if (!this.host || this.game.players.length < 2) return;
    if (this.game.phase === 'finished' && !this.solo) {
      const players = this.game.players.filter(p => p.bot || p.id === this.id || this.seats.has(p.id));
      this.game = { phase: 'lobby', players };
    } else if (this.game.phase === 'lobby' || (this.solo && this.game.phase === 'finished')) {
      this.game = startGame(this.game.players, makeMsgId(), this.solo);
      this.planBots();
    } else return;
    this.publish();
  }

  planBots() {
    const pace = { slow: 1.5, fast: 0.55 }[this.profile.botPace] || 1;
    this.botTimes = this.game.players.map(() => Date.now() + pace * (1300 + Math.random() * 3500));
  }

  next() {
    if (!this.host || this.game.phase !== 'reveal') return;
    nextRound(this.game);
    this.planBots();
    this.publish();
  }

  apply(id, command) {
    if (this.game.deadline && Date.now() >= this.game.deadline) return false;
    if (!move(this.game, id, command)) return false;
    reveal(this.game);
    this.publish();
    return true;
  }

  play(action) {
    const command = { ...action, match: this.game.match, round: this.game.round };
    if (this.host) return this.apply(this.id, command);
    if (!this.pending) {
      this.pending = command;
      this.sentAt = Date.now();
      this.send(this.hostId, command);
    }
    return true;
  }

  react(face, id = this.id) {
    if (!REACTIONS.includes(face)) return;
    if (!this.host) {
      this.send(this.hostId, { type: 'reaction', face });
      return;
    }
    this.onReaction(id, face);
    for (const peer of this.seats.keys()) this.send(peer, { type: 'reaction', face, from: id });
  }

  tick() {
    const now = Date.now();
    if (!this.host) {
      if (now - this.lastPulse > (this.hostId ? HEARTBEAT : 1100)) {
        this.lastPulse = now;
        this.mail.hello(this.profile);
        this.status();
      }
      if (this.pending && now - this.sentAt > 1100) {
        this.sentAt = now;
        this.send(this.hostId, this.pending);
      }
      return;
    }
    for (const [id, seat] of this.seats) {
      if (now - seat.time > HEARTBEAT * 5) this.remove(id);
    }
    const game = this.game;
    if (this.restoredAt && now - this.restoredAt > HEARTBEAT * 5) {
      this.restoredAt = 0;
      if (game.phase === 'lobby') {
        for (const p of game.players) {
          if (!p.bot && p.id !== this.id && !this.seats.has(p.id)) this.remove(p.id);
        }
      }
    }
    const timeout = game.deadline && now >= game.deadline;
    if (game.phase === 'reveal' && timeout) return this.next();
    if (game.phase !== 'choose') return;
    let changed = false;
    game.players.forEach((player, i) => {
      if (game.actions[i].locked) return;
      if (timeout || (player.bot && now >= this.botTimes[i])) {
        chooseForBot(game, i, !player.bot);
        changed = true;
      }
    });
    if (changed) {
      reveal(game);
      this.publish();
    }
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    if (!this.channel) return;
    if (this.host) {
      for (const id of this.seats.keys()) this.send(id, { type: 'closed', text: '房主已离开' });
      try { sessionStorage.removeItem('catfeast-host'); } catch {}
    } else {
      this.send(this.hostId, { type: 'leave' });
    }
    setTimeout(() => this.channel.close(), 500);
  }
}
