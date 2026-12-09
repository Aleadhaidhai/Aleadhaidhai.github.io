import { MqttWsClient } from './mqtt-ws.js';

export const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081',
];

export const FALLBACK_BROKERS = [
  'wss://broker.hivemq.com:8884/mqtt',
];

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const TOPIC_PREFIX = 'aleadhaidhai/uno/v1/room/';
const MAX_SEEN_IDS = 600;

export function generateRoomCode(length = 4) {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

export function makeMsgId() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export class RoomChannel {
  constructor(options = {}) {
    const gameId =
      String(options.gameId || 'uno')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '') || 'uno';
    const prefix = options.topicPrefix || `aleadhaidhai/${gameId}/v1/room/`;
    this.gameId = gameId;
    this.roomCode = normalizeRoomCode(options.roomCode);
    this.playerId = options.playerId;
    this.topic = `${prefix}${this.roomCode}`;
    this.onMessage = options.onMessage || (() => {});
    this.onStatusChange = options.onStatusChange || (() => {});
    this.enableCloud = options.enableCloud !== false;
    this.enableBroadcast = options.enableBroadcast !== false;
    this.customBrokerUrl = (options.customBrokerUrl || '').trim();

    this.clients = [];
    this.bc = null;
    this.fallbackTimer = null;
    this.fallbackAdded = false;
    this.seenSet = new Set();
    this.seenOrder = [];
    this.closed = false;
  }

  connect() {
    if (this.closed) return;

    if (this.enableBroadcast && typeof globalThis.BroadcastChannel === 'function') {
      try {
        this.bc = new globalThis.BroadcastChannel(`${this.gameId}_room_${this.roomCode}`);
        this.bc.onmessage = (ev) => {
          if (typeof ev.data === 'string') {
            this._receiveRaw(ev.data, 'broadcast');
          }
        };
      } catch {
        this.bc = null;
      }
    }

    if (this.enableCloud && typeof globalThis.WebSocket === 'function') {
      const urls = [...DEFAULT_BROKERS];
      if (
        this.customBrokerUrl &&
        /^wss?:\/\//i.test(this.customBrokerUrl) &&
        !urls.includes(this.customBrokerUrl)
      ) {
        urls.unshift(this.customBrokerUrl);
      }

      for (const url of urls) {
        this._addBroker(url);
      }

      this.fallbackTimer = setTimeout(() => {
        if (this.closed || this.fallbackAdded) return;
        if (this.getStatus().readyCount === 0) {
          this.fallbackAdded = true;
          for (const url of FALLBACK_BROKERS) {
            if (!this.clients.some((c) => c.url === url)) {
              this._addBroker(url);
            }
          }
          this._emitStatus();
        }
      }, 3500);
    }

    this._emitStatus();
  }

  _addBroker(url) {
    const client = new MqttWsClient(url, {
      topic: this.topic,
      onMessage: (raw) => this._receiveRaw(raw, url),
      onStateChange: () => this._emitStatus(),
    });
    this.clients.push(client);
    client.connect();
  }

  send(type, payload = {}) {
    if (this.closed) return null;
    const msgId = makeMsgId();
    this._markSeen(msgId);

    const envelope = JSON.stringify({
      v: 1,
      room: this.roomCode,
      msgId,
      senderId: this.playerId,
      ts: Date.now(),
      type,
      payload,
    });

    if (this.bc) {
      try {
        this.bc.postMessage(envelope);
      } catch {
        // ignore
      }
    }

    for (const client of this.clients) {
      client.publish(envelope);
    }

    return msgId;
  }

  wakeUp() {
    if (this.closed) return;
    for (const client of this.clients) {
      client.forceReconnect();
    }
  }

  getStatus() {
    const readyBrokers = this.clients.filter((c) => c.state === 'ready').map((c) => c.url);
    return {
      readyCount: readyBrokers.length,
      totalCount: this.clients.length,
      readyBrokers,
      hasBroadcast: Boolean(this.bc),
      cloudEnabled: this.enableCloud,
    };
  }

  close() {
    this.closed = true;
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // ignore
      }
      this.bc = null;
    }
    for (const client of this.clients) {
      client.close();
    }
    this.clients = [];
    this._emitStatus();
  }

  _emitStatus() {
    this.onStatusChange(this.getStatus());
  }

  _markSeen(msgId) {
    if (this.seenSet.has(msgId)) return false;
    this.seenSet.add(msgId);
    this.seenOrder.push(msgId);
    if (this.seenOrder.length > MAX_SEEN_IDS) {
      const oldest = this.seenOrder.shift();
      this.seenSet.delete(oldest);
    }
    return true;
  }

  _receiveRaw(raw, source) {
    if (this.closed) return;
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    if (!data || data.v !== 1 || data.room !== this.roomCode || !data.msgId) return;
    if (data.senderId === this.playerId) return;
    if (!this._markSeen(data.msgId)) return;
    this.onMessage(data, source);
  }
}
