(() => {
  const pattern = document.querySelector('#pattern');
  const ctx = pattern.querySelector('canvas').getContext('2d');
  const size = 12;
  const cols = ctx.canvas.width / size, rows = ctx.canvas.height / size;
  const index = (x,y) => ((y+rows)%rows)*cols + (x+cols)%cols;
  let cells = new Uint8Array(cols*rows);
  let mode = -1;
  const recent = new Set();

  function seed() {
    mode = (mode+1)%3;
    recent.clear();
    cells.fill(0);
    const seeds = [
      ['..OOO...OOO..','.............','O....O.O....O','O....O.O....O','O....O.O....O','..OOO...OOO..'],
      ['.O...........', '...O.........','OO..OOO......','.........OOO.','.........O...','..........O..'],
      ['....OOO....','...........','..O.....O..','..O.....O..','..O.....O..','...........','....OOO....']
    ];
    const rowsOfCells = seeds[mode];
    const y0 = Math.floor((rows-rowsOfCells.length)/2);
    rowsOfCells.forEach((line,y) => {
      const x0 = Math.floor((cols-line.length)/2);
      [...line].forEach((cell,x) => {
        if (cell === 'O') cells[index(x+x0,y+y0)] = 2;
      });
    });
    if (mode === 0) {
      for (let x=0; x<cols; x++) for (let y=0; y<5; y++)
        cells[index(x,10-y)] = cells[index(x,y)];
    }
    if (mode === 2) {
      for (let i=0; i<cells.length; i++) if (Math.random()<0.12) cells[i]=2;
    }
    draw();
  }

  function draw() {
    ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    cells.forEach((age,i) => {
      if (!age) return;
      ctx.fillStyle = age === 1 ? '#537cc3' : '#000066';
      ctx.fillRect(i%cols*size,Math.floor(i/cols)*size,size-1,size-1);
    });
  }

  function step() {
    let changes = 0;
    cells = cells.map((age,i) => {
      let count = 0;
      for (let dy=-1; dy<=1; dy++) for (let dx=-1; dx<=1; dx++)
        if ((dx || dy) && cells[index(i%cols+dx,Math.floor(i/cols)+dy)]) count++;
      const alive = count === 3 || (age && count === 2);
      if (Boolean(age) !== alive) changes++;
      return alive ? (age ? 2 : 1) : 0;
    });
    // Start another pattern if the board settles or repeats.
    const state = cells.join('');
    if (changes < 5 || recent.has(state)) return seed();
    recent.add(state);
    if (recent.size > 24) recent.delete(recent.values().next().value);
    draw();
  }

  pattern.onclick = seed;
  seed();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = !('IntersectionObserver' in window), timer;
  function sync(){
    clearInterval(timer);
    if (visible && !document.hidden && !reduced.matches) timer = setInterval(step, 145);
  }
  if (!visible) new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(pattern);
  reduced.addEventListener('change',sync);
  document.addEventListener('visibilitychange',sync);
  sync();
})();
