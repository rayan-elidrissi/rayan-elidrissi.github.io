(() => {
  const box = document.querySelector('.photo-signature');
  if (!box) return;
  const frames = [...box.querySelectorAll('button')];
  const base = new URL('assets/mosaic/', document.currentScript.src);
  const available = [];
  const waiting = new Set();
  let onReady = null;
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
    if (onReady && available.length) onReady();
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
    // Load two alternates ahead. Each swap requests at most one more.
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
    fetchNext();
    fetchNext();
  }

  // Swapping the image can fire new boundary events under a stationary
  // cursor. Only physical movement into a different frame advances it.
  let hovered = null;
  box.addEventListener('pointerleave', () => { hovered = null; });
  box.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse') return;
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
    frame.addEventListener('click', e => {
      if (!e.detail || e.pointerType !== 'mouse') swap(frame);
    });
    const first = frame.firstElementChild;
    first.addEventListener('error', () => swap(frame), {once:true});
    if (first.complete && !first.naturalWidth) swap(frame);
  }

// Give touch users one example of the tap interaction per page load.
  const touch = matchMedia('(hover: none) and (pointer: coarse) and (prefers-reduced-motion: no-preference)');
  if (touch.matches && frames.length > 1 && 'IntersectionObserver' in window) {
    const frame = frames[1];
    const first = frame.firstElementChild;
    let visible = false, timer;
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio >= 0.6;
      schedule();
    }, {threshold: 0.6});

    function cancel() {
      clearTimeout(timer);
      observer.disconnect();
      first.removeEventListener('load', schedule);
      document.removeEventListener('visibilitychange', schedule);
      box.removeEventListener('click', cancel, true);
      onReady = null;
    }

    function schedule() {
      clearTimeout(timer);
      if (!visible || document.hidden || !first.naturalWidth || !available.length) return;
      timer = setTimeout(() => {
        if (!onReady || !visible || document.hidden || !touch.matches ||
            !available.length || frame.firstElementChild !== first) return;
        cancel();
        const overlay = first.cloneNode(false);
        waiting.add(frame);
        fill();
        if (!overlay.animate) return;
        overlay.setAttribute('aria-hidden', 'true');
        overlay.style.cssText += ';position:absolute;inset:0;pointer-events:none';
        frame.append(overlay);
        const fade = overlay.animate([{opacity: 1}, {opacity: 0}], {
          duration: 360, easing: 'ease-in-out'
        });
        fade.onfinish = fade.oncancel = () => overlay.remove();
      }, 850);
    }

    onReady = schedule;
    first.addEventListener('load', schedule);
    box.addEventListener('click', cancel, true);
    document.addEventListener('visibilitychange', schedule);
    observer.observe(box);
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
