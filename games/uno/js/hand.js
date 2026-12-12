import { cardLabel, canPlayCard, hasMatchingColor } from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { COLOR_ORDER, TYPE_ORDER, app, dom } from './state.js';
import { dispatchPlayerAction } from './room.js';
import { createCardElement } from './cardsView.js';

function getSortedHand(hand) {
  if (!app.sortHand) return hand;
  return [...hand].sort((a, b) => {
    if (COLOR_ORDER[a.color] !== COLOR_ORDER[b.color]) {
      return COLOR_ORDER[a.color] - COLOR_ORDER[b.color];
    }
    if (TYPE_ORDER[a.type] !== TYPE_ORDER[b.type]) {
      return TYPE_ORDER[a.type] - TYPE_ORDER[b.type];
    }
    return (a.value ?? 0) - (b.value ?? 0);
  });
}

export function renderHand(state, me, myIndex, isMyTurnInteractive, isSelfDealing, checkState) {
  const ordered = getSortedHand(me.hand);
  dom.handTray.replaceChildren();
  dom.handTray.style.setProperty('--gaps', Math.max(1, ordered.length - 1));

  let drawnBtnToScroll = null;
  ordered.forEach((card) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.cardId = card.id;
    const playable = isMyTurnInteractive && canPlayCard(checkState, myIndex, card);
    const isDrawn = state.phase === 'DRAWN_DECISION' && card.id === state.drawnCardId;
    const isJustDrawn = Boolean(app.lastSelfDrawnCardId && card.id === app.lastSelfDrawnCardId);
    const isPendingDealCard = isSelfDealing && isJustDrawn;
    const isDealtInCard = Boolean(app.justLandedDrawnCardId && card.id === app.justLandedDrawnCardId);
    let cls = 'hand-card-btn';
    if (isMyTurnInteractive && (state.phase === 'PLAYING' || state.phase === 'DRAWN_DECISION')) {
      cls += playable ? ' playable' : ' dimmed';
    } else {
      cls += ' waiting';
    }
    if (isDrawn && !isPendingDealCard) cls += ' drawn-highlight';
    if (isJustDrawn && !isPendingDealCard) cls += ' just-drawn';
    if (isPendingDealCard) cls += ' flight-pending';
    else if (isDealtInCard) cls += ' card-dealt-in';
    btn.className = cls;
    btn.disabled = !playable;
    btn.setAttribute('aria-label', cardLabel(card));
    btn.appendChild(createCardElement(card, 'card-hand'));
    if ((isJustDrawn || isDrawn) && !isPendingDealCard) {
      const tag = document.createElement('span');
      tag.className = 'new-card-tag';
      tag.textContent = '新摸';
      btn.appendChild(tag);
      if (app.justScrolledDrawnId !== card.id) {
        drawnBtnToScroll = { btn, id: card.id };
      }
    }
    if (playable) {
      btn.addEventListener('click', (e) => handleHandCardClick(card, state, me, e.currentTarget));
    }
    dom.handTray.appendChild(btn);
  });
  if (app.justLandedDrawnCardId) {
    app.justLandedDrawnCardId = null;
  }

  if (drawnBtnToScroll && dom.handScroll) {
    app.justScrolledDrawnId = drawnBtnToScroll.id;
    const targetBtn = drawnBtnToScroll.btn;
    requestAnimationFrame(() => {
      targetBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
  }
}
function handleHandCardClick(card, state, me, btnEl = null) {
  dom.historyPopover.classList.add('hidden');
  if (btnEl && typeof btnEl.getBoundingClientRect === 'function') {
    const r = btnEl.getBoundingClientRect();
    app.lastPlayedOrigin = {
      cardId: card.id,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height },
      ts: Date.now(),
    };
  } else {
    app.lastPlayedOrigin = null;
  }
  const isLastCard = me.hand.length === 1;
  if (card.color === 'wild' && !isLastCard) {
    app.pendingWildCard = card;
    app.pendingOpeningWild = false;
    dom.colorModalTitle.textContent =
      card.type === 'wild4' ? '打出王牌 +4：选择颜色' : '打出变色牌：选择颜色';
    const isBluff =
      card.type === 'wild4' && hasMatchingColor(me.hand, state.currentColor, card.id);
    dom.wildBluffWarning.classList.toggle('hidden', !isBluff);
    dom.cancelColorBtn.classList.remove('hidden');
    dom.colorModal.classList.remove('hidden');
    sfx.play('tap');
    return;
  }

  dispatchPlayerAction('PLAY_CARD', {
    cardId: card.id,
    chosenColor: card.color === 'wild' ? state.currentColor || 'red' : null,
    preCalledUno: Boolean(me.unoArmed),
  });
}
