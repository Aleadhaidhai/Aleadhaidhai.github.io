import { formatComboSummary } from './engine.js';
import { sfx } from '../../../js/sfx.js';
import { showToast } from '../../shared/feedback.js';
import { app, dom } from './state.js';
import { triggerTableShake, showImpactBanner, animateDeal } from './effects.js';
import { renderLobby, renderTable } from './view.js';

export function applyViewState(state) {
  app.viewState = state;
  const ev = state.lastEvent;
  const isNewEvent = Boolean(ev && ev.seq > app.lastEventSeqSeen);

  if (isNewEvent) {
    app.lastEventSeqSeen = ev.seq;
    // Reset hint cycle on every new state change
    app.hintSeq = -1;
    app.hintCandidates = [];
    app.hintCursor = 0;

    if (ev.kind === 'round_start') {
      app.selectedCardIds.clear();
      app.lastMultiplierSeen = 1;
      sfx.play('round_start');
    } else if (ev.kind === 'redeal') {
      app.selectedCardIds.clear();
      sfx.play('round_start');
      showToast('三家不叫，已重新发牌');
    } else if (ev.kind === 'landlord') {
      sfx.play('bid');
      showImpactBanner('👑 地主驾到', ev.text, '');
    } else if (ev.kind === 'bid') {
      sfx.play('bid');
    } else if (ev.kind === 'pass') {
      sfx.play('pass');
    } else if (ev.kind === 'rocket') {
      sfx.play('rocket');
      triggerTableShake(0.95);
      showImpactBanner('🚀 王炸！', `倍数翻倍至 x${state.multiplier}`, 'rocket');
    } else if (ev.kind === 'bomb') {
      sfx.play('bomb');
      triggerTableShake(0.72);
      showImpactBanner(`💥 炸弹！`, `倍数翻倍至 x${state.multiplier}`, 'bomb');
    } else if (ev.kind === 'combo') {
      sfx.play('combo');
      if (ev.combo) {
        showImpactBanner(formatComboSummary(ev.combo), ev.text, '');
      }
    } else if (ev.kind === 'play') {
      sfx.play('play');
    } else if (ev.kind === 'win') {
      if (ev.playKind === 'rocket') triggerTableShake(0.95);
      else if (ev.playKind === 'bomb') triggerTableShake(0.72);
      sfx.play('win');
      if (ev.springType === 'spring') {
        showImpactBanner('🌸 春天！', `地主完胜，倍数翻倍至 x${state.multiplier}`, 'rocket');
      } else if (ev.springType === 'anti_spring') {
        showImpactBanner('⚡ 反春！', `农民反杀，倍数翻倍至 x${state.multiplier}`, 'bomb');
      }
    }

    if (ev.alarmCount === 1 || ev.alarmCount === 2) {
      setTimeout(() => { if (app.viewState === state) sfx.play('alarm'); }, 180);
    }
  }

  if (state.phase === 'LOBBY') {
    renderLobby(state);
  } else {
    if (isNewEvent && !['landlord', 'bomb', 'rocket', 'combo', 'win'].includes(ev.kind)) {
      dom.impactBanner.classList.add('hidden');
    }
    renderTable(state);
    if (isNewEvent) animateDeal(ev);
  }
}
