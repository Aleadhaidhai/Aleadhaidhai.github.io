// Only rooms that support seat recovery need to keep their identity on reload.
async function roomKeys(subtle, curve, sessionKey) {
  if (sessionKey) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(sessionKey));
      if (saved) {
        const { kty, crv, x, y } = saved;
        return {
          privateKey: await subtle.importKey('jwk', saved, curve, false, ['deriveKey']),
          publicKey: await subtle.importKey('jwk', { kty, crv, x, y }, curve, true, []),
        };
      }
    } catch { /* Missing or expired tab storage. */ }
  }
  const keys = await subtle.generateKey(curve, true, ['deriveKey']);
  if (sessionKey) {
    try {
      sessionStorage.setItem(sessionKey, JSON.stringify(await subtle.exportKey('jwk', keys.privateKey)));
    } catch { /* The current page can still play without reload recovery. */ }
  }
  return keys;
}

// The shared broker broadcasts packets to the room. Each pair of players uses
// its own key to keep locked choices and private views out of public packets.
export async function createMailbox(channel, receive, { requireEncryption = false, sessionKey } = {}) {
  const subtle = globalThis.crypto?.subtle;
  if (requireEncryption && !subtle) throw new Error('联机请使用 HTTPS 或本机地址');
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const keys = subtle && await roomKeys(subtle, curve, sessionKey);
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
    if (!payload || typeof senderId !== 'string' || !/^[pu]_[\w-]{1,64}$/.test(senderId)) return;
    if (requireEncryption && (typeof payload.address !== 'string' || payload.address.length !== 88)) return;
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
      if (requireEncryption && !other) throw new Error('房间密钥尚未就绪');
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
