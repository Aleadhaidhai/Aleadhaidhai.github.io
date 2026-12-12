import { COLOR_LABELS, cardLabel } from './engine.js';
import { escapeHtml } from '../../shared/feedback.js';
import { SUIT_PIPS } from './state.js';

export function hashAngle(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return ((Math.abs(h) % 15) - 7); // -7deg..+7deg deterministic angle
}

export function createCardElement(card, sizeClass = 'card-hand') {
  const wrap = document.createElement('div');
  const colorClass = card.color === 'wild' ? 'card-wild' : `card-${card.color}`;
  wrap.className = `uno-card ${colorClass} ${sizeClass}`;

  let cornerText = '';
  let centerHtml = '';
  const pip = SUIT_PIPS[card.color] || '';

  if (card.type === 'number') {
    cornerText = escapeHtml(card.value);
    const underline = card.value === 6 || card.value === 9 ? ' underlined' : '';
    centerHtml = `<span class="card-symbol${underline}">${cornerText}</span>`;
  } else if (card.type === 'skip') {
    cornerText = '⊘';
    centerHtml = `
      <svg class="card-symbol-svg" viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="8"/>
        <line x1="16" y1="48" x2="48" y2="16" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
      </svg>`;
  } else if (card.type === 'reverse') {
    cornerText = '⇄';
    centerHtml = `
      <svg class="card-symbol-svg" viewBox="0 0 64 64" aria-hidden="true">
        <path d="M8 28V22H35V11L56 25L35 39V28ZM56 42V36H29V25L8 39L29 53V42Z" fill="currentColor" transform="rotate(-24 32 32)"/>
      </svg>`;
  } else if (card.type === 'draw2') {
    cornerText = '+2';
    centerHtml = `<span class="card-symbol symbol-sm">+2</span>`;
  } else if (card.type === 'wild') {
    cornerText = 'W';
    centerHtml = `<span class="card-symbol symbol-sm">变</span>`;
  } else if (card.type === 'wild4') {
    cornerText = '+4';
    centerHtml = `<span class="card-symbol symbol-sm">+4</span>`;
  }

  const ovalClass = card.color === 'wild' ? 'card-oval oval-wild' : 'card-oval';
  const pipHtml = pip ? `<span class="suit-pip">${pip}</span>` : '';
  const rimColor =
    card.color === 'red'
      ? '#d92626'
      : card.color === 'yellow'
        ? '#c98f00'
        : card.color === 'green'
          ? '#159947'
          : card.color === 'blue'
            ? '#1463d6'
            : '#ffffff';

  wrap.innerHTML = `
    <div class="card-rim">
      <span class="card-corner tl">${cornerText}${pipHtml}</span>
      <div class="${ovalClass}" style="color:${rimColor}">
        ${centerHtml}
      </div>
      <span class="card-corner br">${cornerText}${pipHtml}</span>
    </div>
  `;
  return wrap;
}

const RECENT_HISTORY_SLOTS = 5;

function createRecentCardChip(card, isLatest = false) {
  const chip = document.createElement('span');
  const colorKey = card.color === 'wild' ? 'wild' : card.color || 'wild';
  chip.className = `recent-card-chip chip-${colorKey}${isLatest ? ' is-latest' : ''}`;

  let glyph = '';
  let glyphCls = 'chip-symbol';
  if (card.type === 'number') {
    glyph = String(card.value ?? '');
    if (card.value === 6 || card.value === 9) glyphCls += ' underlined';
  } else if (card.type === 'skip') {
    glyph = '⊘';
  } else if (card.type === 'reverse') {
    glyph = '⇄';
  } else if (card.type === 'draw2') {
    glyph = '+2';
    glyphCls += ' is-compact';
  } else if (card.type === 'wild') {
    glyph = '变';
    glyphCls += ' is-compact';
  } else if (card.type === 'wild4') {
    glyph = '+4';
    glyphCls += ' is-compact';
  }

  const label =
    card.color === 'wild' && card.chosenColor && COLOR_LABELS[card.chosenColor]
      ? `${cardLabel(card)} 改${COLOR_LABELS[card.chosenColor]}`
      : cardLabel(card);
  chip.title = label;
  chip.setAttribute('aria-label', label);

  const chosenBarHtml =
    card.color === 'wild' && card.chosenColor
      ? `<span class="chip-chosen-bar color-${escapeHtml(card.chosenColor)}" aria-hidden="true"></span>`
      : '';
  chip.innerHTML = `<span class="${glyphCls}">${escapeHtml(glyph)}</span>${chosenBarHtml}`;
  return chip;
}

export function populateRecentCardsRail(container, history) {
  if (!container) return;
  container.innerHTML = '';
  const items = Array.isArray(history) ? history.slice(-RECENT_HISTORY_SLOTS) : [];
  for (let i = 0; i < RECENT_HISTORY_SLOTS; i++) {
    const card = items[i];
    if (card) {
      container.appendChild(createRecentCardChip(card, i === items.length - 1));
    } else {
      const slot = document.createElement('span');
      slot.className = 'recent-card-slot empty';
      slot.setAttribute('aria-hidden', 'true');
      container.appendChild(slot);
    }
  }
}
