(() => {
  const box = document.querySelector('.photo-signature');
  if (!box) return;
  const frames = [...box.querySelectorAll('button')];
  const base = new URL('assets/mosaic/', document.currentScript.src);
  const available = [];
  const waiting = new Set();
  let started = false;
  let replenish = () => {};

  function fill() {
    for (const frame of waiting) {
      if (!available.length) break;
      waiting.delete(frame);
      const old = frame.firstElementChild;
      frame.replaceChildren(available.shift());
      replenish();
      if (old.complete && old.naturalWidth) { old.loading = 'eager'; available.push(old); }
    }
  }

  function preload() {
    if (started) return;
    started = true;
    const files = Array.from({ length: 13 }, (_, i) => [i + '.webp']);
    files.push(['audience.jpg', 'Audience at a robotics event']);
    for (let i = files.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [files[i], files[j]] = [files[j], files[i]];
    }
    // Keep one alternate per frame ready on touch screens.
    function fetchNext() {
      if (!files.length) return;
      const [file, alt = ''] = files.pop();
      const img = new Image();
      img.alt = alt;
      img.draggable = false;
      img.fetchPriority = 'low';
      img.onload = () => {
        img.onload = img.onerror = null;
        available.push(img);
        fill();
      };
      img.onerror = fetchNext;
      img.src = new URL(file, base).href;
    }
    replenish = fetchNext;
    const count = matchMedia("(any-pointer: coarse)").matches ? frames.length : 2;
    for (let i = 0; i < count; i++) fetchNext();
  }

  // Swapping the image can fire new boundary events under a stationary
  // cursor. Only physical movement into a different frame advances it.
  let hovered = null;
  box.addEventListener('pointerleave', () => { hovered = null; });
  box.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || !matchMedia('(any-hover: hover)').matches) return;
    const frame = event.target.closest('button');
    if (hovered === frame) return;
    hovered = frame;
    if (frame) swap(frame);
  });
  function swap(frame) {
    waiting.add(frame);
    preload();
    fill();
  }
  for (const frame of frames) {
    frame.disabled = false;
    // Native activation handles taps, keyboard and assistive technology.
    // Keep the button stable even when the image inside it is replaced.
    frame.addEventListener('click', () => swap(frame));
    const first = frame.firstElementChild;
    first.addEventListener('error', () => swap(frame), {once:true});
    if (first.complete && !first.naturalWidth) swap(frame);
  }

  if ('IntersectionObserver' in window) {
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      preload();
    }, {rootMargin: '400px 0px'});
    watch.observe(box);
  } else preload();
})();
