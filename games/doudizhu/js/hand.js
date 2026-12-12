import { classifyCombo, canBeat, getPlayableHints, formatComboSummary, cardDisplayText } from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { escapeHtml, showToast } from '../../shared/feedback.js';
import { dom, app } from './state.js';
import { dispatchPlayerAction } from './room.js';

export function cardColorClass(card) {
  if (card.suit === 'joker') {
    return card.value === 17 ? 'is-joker-red' : 'is-joker-black';
  }
  return card.color === 'red' ? 'suit-red' : 'suit-black';
}

function getSelectedCardsFromHand(hand) {
  return (hand || []).filter((c) => app.selectedCardIds.has(c.id));
}

export function hintsFor(state, me, targetCombo) {
  if (app.hintSeq !== state.seq) {
    app.hintCandidates = getPlayableHints(me.hand, targetCombo);
    app.hintSeq = state.seq;
    app.hintCursor = 0;
  }
  return app.hintCandidates;
}

function updateSelectionControls(state, me) {
  const isMyTurn =
    state.phase === 'PLAYING' && state.players[state.currentPlayerIndex]?.id === app.myId;
  const isFreeLead = !state.lastPlay || state.lastPlay.playerId === app.myId;
  const targetCombo = isFreeLead ? null : state.lastPlay.combo;
  const selected = getSelectedCardsFromHand(me.hand);

  dom.clearSelectBtn.disabled = selected.length === 0;
  dom.passBtn.disabled = !isMyTurn || isFreeLead;

  const hints = isMyTurn ? hintsFor(state, me, targetCombo) : [];
  dom.hintBtn.disabled = !isMyTurn || hints.length === 0;

  if (selected.length === 0) {
    dom.selectionPreview.classList.add('hidden');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  const combo = classifyCombo(selected, targetCombo?.type || null);
  dom.selectionPreview.classList.remove('hidden');

  if (!combo) {
    dom.selectionPreview.textContent = '牌型不合法';
    dom.selectionPreview.classList.add('is-invalid');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  if (targetCombo && !canBeat(combo, targetCombo)) {
    dom.selectionPreview.textContent = `${formatComboSummary(combo)} · 管不住`;
    dom.selectionPreview.classList.add('is-invalid');
    dom.playSelectedBtn.disabled = true;
    return;
  }

  dom.selectionPreview.textContent = combo.isBomb
    ? `${formatComboSummary(combo)} (翻倍)`
    : formatComboSummary(combo);
  dom.selectionPreview.classList.remove('is-invalid');
  dom.playSelectedBtn.disabled = !isMyTurn;
}

export function renderHand(state, me) {
  const hand = me?.hand || [];
  // Prune any selected IDs no longer in hand
  const handIdSet = new Set(hand.map((c) => c.id));
  for (const id of Array.from(app.selectedCardIds)) {
    if (!handIdSet.has(id)) app.selectedCardIds.delete(id);
  }

  dom.handContainer.innerHTML = '';
  const containerWidth = dom.handContainer.clientWidth || window.innerWidth;
  const isNarrow = window.innerHeight > 500 && (window.innerWidth < 640 || containerWidth < 600);
  const rows = [];
  if (isNarrow && hand.length > 10) {
    const splitAt = Math.ceil(hand.length / 2);
    rows.push(hand.slice(0, splitAt), hand.slice(splitAt));
  } else {
    rows.push(hand);
  }

  rows.forEach((rowCards) => {
    const rowEl = document.createElement('div');
    rowEl.className = 'hand-row';
    const len = rowCards.length;
    rowEl.style.setProperty('--gaps', Math.max(1, len - 1));
    rowEl.style.setProperty('--cards', len);

    rowCards.forEach((card) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `hand-card ${cardColorClass(card)}${app.selectedCardIds.has(card.id) ? ' is-selected' : ''}`;
      btn.dataset.cardId = card.id;
      btn.setAttribute('aria-label', cardDisplayText(card));
      btn.setAttribute('aria-pressed', app.selectedCardIds.has(card.id) ? 'true' : 'false');

      if (card.suit === 'joker') {
        const ch = card.value === 17 ? '大' : '小';
        btn.innerHTML = `
          <span class="hc-joker-col"><span>${ch}</span><span>王</span></span>
          <span class="hc-center" aria-hidden="true">${card.value === 17 ? '👑' : '🃏'}</span>
        `;
      } else {
        btn.innerHTML = `
          <span class="hc-top">
            <span class="hc-rank">${escapeHtml(card.rankLabel)}</span>
            <span class="hc-suit">${escapeHtml(card.suitSymbol)}</span>
          </span>
          <span class="hc-center" aria-hidden="true">${escapeHtml(card.suitSymbol)}</span>
        `;
      }
      rowEl.appendChild(btn);
    });
    dom.handContainer.appendChild(rowEl);
  });

  updateSelectionControls(state, me);
}

export function handleHintClick() {
  const st = app.viewState;
  if (!st || st.phase !== 'PLAYING') return;
  const me = st.players.find((p) => p.id === app.myId);
  if (!me || st.players[st.currentPlayerIndex]?.id !== app.myId) return;

  const isFreeLead = !st.lastPlay || st.lastPlay.playerId === app.myId;
  const targetCombo = isFreeLead ? null : st.lastPlay.combo;

  hintsFor(st, me, targetCombo);

  if (app.hintCandidates.length === 0) {
    showToast('没有能管住上家的牌', 'error');
    return;
  }

  const pick = app.hintCandidates[app.hintCursor % app.hintCandidates.length];
  app.hintCursor = (app.hintCursor + 1) % app.hintCandidates.length;
  app.selectedCardIds = new Set(pick.map((c) => c.id));
  sfx.play('select');
  renderHand(st, me);
}

export function handlePlaySelectedClick() {
  const st = app.viewState;
  if (!st || st.phase !== 'PLAYING') return;
  const me = st.players.find((p) => p.id === app.myId);
  if (!me || st.players[st.currentPlayerIndex]?.id !== app.myId) return;
  const selectedIds = Array.from(app.selectedCardIds);
  if (selectedIds.length === 0) return;
  dispatchPlayerAction('PLAY', { cardIds: selectedIds });
}

// Treat the drag as a range relative to its starting point. Backtracking
// restores the prior selection, even if the pointer skipped several cards.
export function bindHandPointerEvents() {
  const tray = dom.handContainer;
  let drag;
  function update(to) {
    if (drag.to === to) return;
    drag.to = to;
    const low = Math.min(drag.start, to);
    const high = Math.max(drag.start, to);
    drag.buttons.forEach((btn, i) => {
      const id = btn.dataset.cardId;
      const selected = i >= low && i <= high ? drag.select : drag.before.has(id);
      if (selected) app.selectedCardIds.add(id);
      else app.selectedCardIds.delete(id);
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-pressed', String(selected));
    });
    sfx.play('select');
    const me = app.viewState.players.find(p => p.id === app.myId);
    updateSelectionControls(app.viewState, me);
  }

  function start(btn, pointerId) {
    const buttons = [...tray.querySelectorAll('.hand-card')];
    drag = {
      pointerId, buttons, start: buttons.indexOf(btn), before: new Set(app.selectedCardIds),
      select: !app.selectedCardIds.has(btn.dataset.cardId),
    };
    update(drag.start);
  }

  tray.addEventListener('pointerdown', e => {
    const btn = e.target.closest('.hand-card');
    if (!btn || !e.isPrimary || e.button !== 0) return;
    tray.setPointerCapture(e.pointerId);
    start(btn, e.pointerId);
  });
  tray.addEventListener('pointermove', e => {
    if (drag?.pointerId !== e.pointerId || !drag.buttons[0].isConnected) return;
    const btn = document.elementFromPoint(e.clientX, e.clientY)?.closest('.hand-card');
    const index = drag.buttons.indexOf(btn);
    if (index >= 0) update(index);
  });
  tray.addEventListener('lostpointercapture', () => { drag = null; });
  tray.addEventListener('click', e => {
    const btn = e.target.closest('.hand-card');
    if (btn && e.detail === 0) {
      start(btn);
      drag = null;
    }
  });
}
