import { sfx } from '../../../js/sfx.js';
import { rankText, patterns } from './cards.js';
import { cardRow } from './card-view.js';
import { lessons, checkLesson } from './lessons.js';

export function setupTutorial(startPractice) {
  const $ = id => document.getElementById(id);
  let step, lesson;
  const last = lessons.length - 1;
  function open(index = 0) {
    step = index;
    lesson = lessons[index];
    $('lessonStep').textContent = `新手教程　${index + 1} / ${lessons.length}`;
    $('dots').innerHTML = lessons.map((_, i) => `<i class="${i <= step ? 'filled' : ''}"></i>`).join('');
    $('prev').disabled = index === 0;
    $('next').disabled = index === last;
    $('lessonTitle').textContent = lesson.title;
    $('explain').textContent = lesson.explain;
    const pattern = patterns(lesson.table, lesson.level)[0];
    $('exercise').innerHTML = `<p>打 ${rankText(lesson.level)}　${lesson.pass ? '队友' : '对手'}出了${pattern.label}</p>`
      + cardRow(lesson.table, lesson.level);
    $('question').textContent = lesson.question;
    $('practice').innerHTML = cardRow(lesson.hand, lesson.level, true);
    $('feedback').textContent = '';
    $('feedback').className = '';
    $('continue').hidden = true;
    $('continue').textContent = index === last ? '完成教程，开始练习' : '下一课';
    $('check').parentElement.hidden = false;
  }

  function submit(pass) {
    const selected = Array.from($('practice').querySelectorAll('[aria-pressed="true"]'), button =>
      lesson.hand.find(card => card.id === Number(button.dataset.id)));
    const error = checkLesson(lesson, selected, pass);
    $('feedback').textContent = error || lesson.success;
    if (error) return;
    $('feedback').className = 'success';
    $('check').parentElement.hidden = true;
    $('continue').hidden = false;
    $('practice').querySelectorAll('button').forEach(button => { button.disabled = true; });
    sfx.play('challenge_win');
    $('continue').focus();
  }

  $('practice').addEventListener('click', event => {
    const button = event.target.closest('.card');
    if (!button || button.disabled) return;
    button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
    $('feedback').textContent = '';
    sfx.play('select');
  });
  $('tip').onclick = () => { $('feedback').textContent = lesson.tip; };
  $('check').onclick = () => submit(false);
  $('practicePass').onclick = () => submit(true);
  $('continue').onclick = () => step === last ? startPractice() : open(step + 1);
  $('prev').onclick = () => open(step - 1);
  $('next').onclick = () => open(step + 1);
  return () => open();
}
