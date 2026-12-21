// Run the lettering alongside startup, so slower connections don't wait twice.
export function intro(ready) {
  const layer = document.getElementById('intro');
  if (!layer) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const content = layer.nextElementSibling;
  const finish = () => {
    content.inert = false;
    layer.remove();
    reduced.removeEventListener('change', finish);
    document.removeEventListener('keydown', escape);
  };
  function escape(event) {
    if (event.key === 'Escape') finish();
  }
  if (reduced.matches) return finish();
  content.inert = true;
  layer.querySelector('button').onclick = finish;
  reduced.addEventListener('change', finish);
  document.addEventListener('keydown', escape);
  const painted = layer.querySelector('.underline').getAnimations()[0]?.finished.catch(() => {});
  Promise.all([ready, painted]).then(() => {
    if (!layer.isConnected) return;
    layer.classList.add('depart');
    const wipe = layer.getAnimations()[0];
    if (wipe) wipe.finished.then(finish, finish);
    else finish();
  });
}

if (!document.getElementById('app')) intro(document.fonts.ready);
