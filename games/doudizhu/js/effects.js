import { dealCards } from '../../shared/animation.js';
import { prefersReducedMotion } from '../../shared/feedback.js';
import { dom, app } from './state.js';

export function triggerTableShake(amount) {
  if (prefersReducedMotion()) return;
  app.shakeTrauma = Math.min(1, app.shakeTrauma + amount);
  if (app.shakeRaf) return;
  app.lastShakeTs = performance.now();
  const step = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - app.lastShakeTs) / 1000));
    app.lastShakeTs = now;
    app.shakeTrauma = Math.max(0, app.shakeTrauma - 2.1 * dt);
    if (app.shakeTrauma <= 0.001) {
      app.shakeTrauma = 0;
      dom.tableArena.style.setProperty('--shake-x', '0px');
      dom.tableArena.style.setProperty('--shake-y', '0px');
      app.shakeRaf = null;
      return;
    }
    app.shakeTime += dt * 36;
    const mag = app.shakeTrauma * app.shakeTrauma;
    const sx = (10 * mag * Math.sin(app.shakeTime * 1.7)).toFixed(2);
    const sy = (7 * mag * Math.sin(app.shakeTime * 2.3)).toFixed(2);
    dom.tableArena.style.setProperty('--shake-x', `${sx}px`);
    dom.tableArena.style.setProperty('--shake-y', `${sy}px`);
    app.shakeRaf = requestAnimationFrame(step);
  };
  app.shakeRaf = requestAnimationFrame(step);
}

export function showImpactBanner(head, sub, tone = '') {
  dom.impactBannerHead.textContent = head;
  dom.impactBannerSub.textContent = sub;
  dom.impactBanner.className = `impact-banner${tone ? ` tone-${tone}` : ''}`;
  void dom.impactBanner.offsetWidth;
  if (app.impactBannerTimer) clearTimeout(app.impactBannerTimer);
  app.impactBannerTimer = setTimeout(() => {
    app.impactBannerTimer = null;
    dom.impactBanner.classList.add('hidden');
  }, 1350);
}

export function animateDeal(ev) {
  if (prefersReducedMotion()) return;
  if (['round_start', 'redeal', 'landlord'].includes(ev.kind)) {
    const target = ev.kind === 'landlord' ? dom.bottomCardsTray : dom.handContainer;
    dealCards(target.querySelectorAll('.hand-card, .bottom-mini-card'), ev.kind === 'landlord');
  } else if (ev.combo?.type?.startsWith('airplane')) {
    dom.impactBanner.animate([{ translate: '-35vw' }, { translate: '0', offset: .3 }, { translate: '0', offset: .8 }, { translate: '50vw', opacity: 0 }], 1300);
  }
}
