(() => {
  const box = document.querySelector('.photo-signature');
  if (!box) return;
  const frames = [...box.querySelectorAll('button')];
  const base = new URL('assets/mosaic/', document.currentScript.src);
  const available = [];
  const waiting = new Set();
  let started = false;

  function fill() {
    for (const frame of waiting) {
      if (!available.length) break;
      waiting.delete(frame);
      const old = frame.firstElementChild;
      frame.replaceChildren(available.shift());
      if (old.complete && old.naturalWidth) available.push(old);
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
    for (const [file, alt = ''] of files) {
      const img = new Image();
      img.alt = alt;
      img.draggable = false;
      img.fetchPriority = 'low';
      img.onload = () => {
        available.push(img);
        fill();
      };
      img.src = new URL(file, base).href;
    }
  }

  for (const frame of frames) {
    const swap = () => {
      waiting.add(frame);
      preload();
      fill();
    };
    frame.disabled = false;
    frame.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') swap();
    });
    frame.addEventListener('click', e => {
      if (!e.detail || e.pointerType !== 'mouse') swap();
    });
    const first = frame.firstElementChild;
    first.addEventListener('error', swap, {once:true});
    if (first.complete && !first.naturalWidth) swap();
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
