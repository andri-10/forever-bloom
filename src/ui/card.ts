import type { Phrase } from '../text/phrases';

/** The small glass card that names a tapped phrase's language. */
export function createRevealCard() {
  const el = document.querySelector<HTMLElement>('.card')!;
  const phraseEl = el.querySelector<HTMLElement>('.card__phrase')!;
  const langEl = el.querySelector<HTMLElement>('.card__lang')!;
  const meansEl = el.querySelector<HTMLElement>('.card__means')!;
  let visible = false;

  return {
    show(p: Phrase) {
      phraseEl.textContent = p.text;
      phraseEl.dir = p.rtl ? 'rtl' : 'ltr';
      phraseEl.style.fontFamily = `"${p.font}", "FB Sans", sans-serif`;
      langEl.textContent = p.lang;
      meansEl.style.display = p.lang === 'English' ? 'none' : '';
      el.classList.add('show');
      visible = true;
    },
    hide() {
      if (!visible) return;
      el.classList.remove('show');
      visible = false;
    },
  };
}
