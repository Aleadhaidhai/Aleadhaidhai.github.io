const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function encodeUtf8String(str) {
  const bytes = textEncoder.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeVarLen(length) {
  const bytes = [];
  let x = length;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function buildPacket(headerByte, bodyParts) {
  const body = concatBytes(bodyParts);
  const rem = encodeVarLen(body.length);
  const header = new Uint8Array([headerByte]);
  return concatBytes([header, rem, body]);
}

function decodeVarLen(buf, startOffset) {
  let multiplier = 1;
  let value = 0;
  let offset = startOffset;
  let digit = 0;
  let count = 0;
  do {
    if (offset >= buf.length) return null; // incomplete
    digit = buf[offset++];
    value += (digit & 0x7f) * multiplier;
    multiplier *= 128;
    count += 1;
    if (count > 4) throw new Error('Invalid MQTT remaining length');
  } while ((digit & 0x80) !== 0);
  return { value, nextOffset: offset };
}

function randomClientId() {
  const rand = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  return `uno_${rand}`;
}

export class MqttWsClient {
  constructor(url, options = {}) {
    this.url = url;
    this.topic = options.topic;
    this.keepAliveSec = options.keepAliveSec || 25;
    this.onMessage = options.onMessage || (() => {});
    this.onStateChange = options.onStateChange || (() => {});

    this.ws = null;
    this.state = 'idle'; // idle | connecting | ready | closed
    this.closedByUser = false;
    this.reconnectAttempt = 0;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.packetId = 1;
    this.outQueue = [];
    this.rxBuf = new Uint8Array(0);
  }

  connect() {
    if (this.closedByUser) return;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;

    this._setState('connecting');
    this.rxBuf = new Uint8Array(0);

    try {
      const ws = new globalThis.WebSocket(this.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws || this.closedByUser) return;
        const protocolName = encodeUtf8String('MQTT');
        const flags = new Uint8Array([
          4, // MQTT 3.1.1
          0x02, // Clean Session
          (this.keepAliveSec >> 8) & 0xff,
          this.keepAliveSec & 0xff,
        ]);
        const clientId = encodeUtf8String(randomClientId());
        ws.send(buildPacket(0x10, [protocolName, flags, clientId]));
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws || this.closedByUser) return;
        const chunk =
          event.data instanceof ArrayBuffer
            ? new Uint8Array(event.data)
            : new Uint8Array(event.data.buffer || event.data);
        this._handleIncoming(chunk);
      };

      ws.onerror = () => {
        // Handled cleanly on close
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this._clearPing();
        this.ws = null;
        if (this.closedByUser) {
          this._setState('closed');
          return;
        }
        this._setState('connecting');
        this._scheduleReconnect();
      };
    } catch {
      this._scheduleReconnect();
    }
  }

  publish(payloadStr) {
    if (this.closedByUser) return false;
    if (this.state !== 'ready' || !this.ws || this.ws.readyState !== 1) {
      if (this.outQueue.length < 24) {
        this.outQueue.push(payloadStr);
      }
      return false;
    }
    try {
      const pkt = buildPacket(0x30, [
        encodeUtf8String(this.topic),
        textEncoder.encode(payloadStr),
      ]);
      this.ws.send(pkt);
      return true;
    } catch {
      return false;
    }
  }

  forceReconnect() {
    if (this.closedByUser) return;
    if (this.state === 'ready' && this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(new Uint8Array([0xc0, 0x00]));
      } catch {
        this._dropAndReconnect();
      }
      return;
    }
    this._dropAndReconnect();
  }

  close() {
    this.closedByUser = true;
    this._clearPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.outQueue.length = 0;
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      try {
        if (ws.readyState === 1) {
          ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
        }
        ws.close();
      } catch {
        // ignore close errors
      }
    }
    this._setState('closed');
  }

  _dropAndReconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.reconnectAttempt = 0;
    this.connect();
  }

  _setState(next) {
    if (this.state === next) return;
    this.state = next;
    this.onStateChange(next, this.url);
  }

  _startPing() {
    this._clearPing();
    const intervalMs = Math.max(8000, (this.keepAliveSec - 5) * 1000);
    this.pingTimer = setInterval(() => {
      if (this.ws && this.ws.readyState === 1) {
        try {
          this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch {
          // ignore
        }
      }
    }, intervalMs);
  }

  _clearPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  _scheduleReconnect() {
    if (this.closedByUser || this.reconnectTimer) return;
    const base = Math.min(6000, 1500 * Math.pow(2, this.reconnectAttempt));
    const jitter = Math.floor(Math.random() * 450);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 4);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, base + jitter);
  }

  _nextPacketId() {
    this.packetId = (this.packetId % 65534) + 1;
    return this.packetId;
  }

  _handleIncoming(chunk) {
    this.rxBuf = this.rxBuf.length > 0 ? concatBytes([this.rxBuf, chunk]) : chunk;
    let offset = 0;

    while (offset < this.rxBuf.length) {
      if (offset + 2 > this.rxBuf.length) break;
      const header = this.rxBuf[offset];
      let decoded;
      try {
        decoded = decodeVarLen(this.rxBuf, offset + 1);
      } catch {
        this.rxBuf = new Uint8Array(0);
        return;
      }
      if (!decoded) break;
      const packetEnd = decoded.nextOffset + decoded.value;
      if (packetEnd > this.rxBuf.length) break;

      const bodyStart = decoded.nextOffset;
      const packetType = header >> 4;
      this._dispatchPacket(packetType, header, this.rxBuf, bodyStart, packetEnd);
      offset = packetEnd;
    }

    if (offset > 0) {
      this.rxBuf = offset < this.rxBuf.length ? this.rxBuf.slice(offset) : new Uint8Array(0);
    }
  }

  _dispatchPacket(type, header, buf, start, end) {
    if (type === 2) {
      // CONNACK
      const returnCode = buf[start + 1];
      if (returnCode === 0 && this.ws && this.ws.readyState === 1) {
        const pid = this._nextPacketId();
        const pidBytes = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
        const qos = new Uint8Array([0]);
        this.ws.send(buildPacket(0x82, [pidBytes, encodeUtf8String(this.topic), qos]));
      }
      return;
    }

    if (type === 9) {
      // SUBACK
      this.reconnectAttempt = 0;
      this._setState('ready');
      this._startPing();
      while (this.outQueue.length > 0 && this.state === 'ready') {
        const queued = this.outQueue.shift();
        this.publish(queued);
      }
      return;
    }

    if (type === 3) {
      // PUBLISH
      if (start + 2 > end) return;
      const topicLen = (buf[start] << 8) | buf[start + 1];
      let pos = start + 2 + topicLen;
      const qos = (header >> 1) & 0x03;
      if (qos > 0) {
        if (pos + 2 > end) return;
        const pidHi = buf[pos];
        const pidLo = buf[pos + 1];
        pos += 2;
        if (qos === 1 && this.ws && this.ws.readyState === 1) {
          try {
            this.ws.send(new Uint8Array([0x40, 0x02, pidHi, pidLo]));
          } catch {
            // ignore
          }
        }
      }
      if (pos <= end) {
        const payload = textDecoder.decode(buf.subarray(pos, end));
        this.onMessage(payload, this.url);
      }
    }
  }
}
