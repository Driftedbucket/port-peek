// Short messages in the corner. One with an action stays longer, and none leave under the pointer.
window.toast = function toast({ title, text, bad = false, action }) {
  const box = document.createElement('div');
  box.className = bad ? 'toast bad' : 'toast';
  const p = document.createElement('p');
  const strong = document.createElement('strong');
  strong.textContent = title;
  p.append(strong, text || '');
  box.append(p);

  let timer;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const close = () => {
    clearTimeout(timer);
    if (still) return box.remove();
    box.animate({ opacity: [1, 0], translate: ['0 0', '0 12px'] }, { duration: 180, easing: 'ease-in', fill: 'forwards' })
      .finished.then(() => box.remove());
  };
  const wait = () => { timer = setTimeout(close, action ? 12_000 : bad ? 8000 : 4000); };

  if (action) {
    const button = document.createElement('button');
    button.className = 'btn';
    button.textContent = action.label;
    button.addEventListener('click', () => { close(); action.run(); });
    box.append(button);
  }
  box.addEventListener('mouseenter', () => clearTimeout(timer));
  box.addEventListener('mouseleave', wait);

  const stack = document.getElementById('toasts');
  stack.append(box);
  while (stack.children.length > 3) stack.firstElementChild.remove();
  if (!still) box.animate({ opacity: [0, 1], translate: ['0 24px', '0 0'] }, { duration: 320, easing: 'cubic-bezier(.2, 1.4, .4, 1)' });
  wait();
};
