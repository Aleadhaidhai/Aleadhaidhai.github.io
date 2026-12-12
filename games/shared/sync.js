import { makeMsgId } from '../../js/net.js';

// Retry the same command, never a new move. A duplicate gets its first receipt.
export class ActionQueue {
  constructor(send, onError) {
    this.send = send;
    this.onError = onError;
    this.pending = new Map();
    this.receipts = new Map();
  }

  submit(seq, kind, args) {
    const previous = this.pending.get(kind);
    if (previous?.seq === seq) return;
    if (previous) clearTimeout(previous.timer);
    const packet = { type: 'move', id: makeMsgId(), seq, kind, args };
    let attempts = 0;
    const attempt = () => {
      if (++attempts > 3) {
        this.resolve({ ...packet, error: '操作未确认，正在重新同步' });
        return;
      }
      this.pending.set(kind, { seq, id: packet.id, timer: setTimeout(attempt, 1400) });
      this.send(packet);
    };
    attempt();
  }

  resolve({ kind, id, error }) {
    const item = this.pending.get(kind);
    if (!item || item.id !== id) return;
    clearTimeout(item.timer);
    this.pending.delete(kind);
    if (error) this.onError(error);
  }

  accept(playerId, move, seq, apply) {
    const { id, kind, args } = move;
    if (typeof id !== 'string' || id.length > 60 || typeof kind !== 'string') return;
    const key = playerId + ':' + id;
    if (this.receipts.has(key)) return this.receipts.get(key);
    const result = move.seq === seq && args && typeof args === 'object'
      ? apply(playerId, kind, args)
      : { error: '牌局已更新，请重新选择' };
    const receipt = { type: 'receipt', id, kind, error: result.ok ? '' : result.error || '操作无效' };
    this.receipts.set(key, receipt);
    if (this.receipts.size > 256) this.receipts.delete(this.receipts.keys().next().value);
    return receipt;
  }

  clear() {
    for (const item of this.pending.values()) clearTimeout(item.timer);
    this.pending.clear();
    this.receipts.clear();
  }
}
