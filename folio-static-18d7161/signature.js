(() => {
  const box = document.querySelector('.photo-signature');
  if (!box) return;

  const frames = Array.from({length: 4}, (_, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = true;
    button.setAttribute('aria-label', 'Change photo ' + (i + 1));
    box.append(button);
    return button;
  });

  async function show() {
    const sources = [
      ...Array.from({length: 13}, (_, i) => [i + '.webp']),
      ['adrf-panel.jpg', 'Panel discussion at ADRF 2026', '28%'],
      ['robot-boxing.jpg', 'Humanoid robot wearing red boxing gloves', '43%'],
      ['audience.jpg', 'Audience at a robotics event'],
      ['tabletop-robot.jpg', 'Purple and yellow tabletop robot', '42%'],
      ['building-in-the-house.jpg', 'Presenting Building in the House', '68%']
    ];
    const photos = await Promise.all(sources.map(async ([file, alt = '', position]) => {
      const img = new Image();
      img.src = 'folio-static-18d7161/assets/mosaic/' + file;
      img.alt = alt;
      if (position) img.style.objectPosition = position + ' center';
      img.draggable = false;
      try { await img.decode(); return img; } catch { return null; }
    }));
    const pool = photos.filter(Boolean);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const visible = pool.splice(0, frames.length);
    visible.forEach((img, i) => {
      const button = frames[i];
      button.append(img);
      button.disabled = !pool.length;
      function swap() {
        if (!pool.length) return;
        const previous = button.firstElementChild;
        button.replaceChildren(pool.shift());
        pool.push(previous);
      }
      button.onpointerenter = event => {
        if (event.pointerType === 'mouse') swap();
      };
      button.onclick = event => {
        if (!event.detail || event.pointerType !== 'mouse') swap();
      };
    });
  }

  const watch = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    show();
  }, {rootMargin: '400px 0px'});
  watch.observe(box);
})();
