import { prefersReducedMotion } from './feedback.js';

// Purely visual. Removing the cards cancels the effect without blocking play.
export function dealCards(elements, reveal = false) {
  if (prefersReducedMotion()) return;
  elements.forEach((element, i) => {
    const start = reveal ? 'perspective(300px) rotateY(88deg)' : 'translate(32px, -42px) rotate(8deg)';
    element.animate?.([{ opacity: 0, transform: start }, { opacity: 1, transform: 'none' }], {
      delay: i * (reveal ? 80 : 19), duration: 240, easing: 'ease-out', fill: 'backwards',
    });
  });
}
