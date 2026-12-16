(() => {
  const width = 30, height = 50, resolution = 10;
  const canvas = document.querySelector('#sand-grid');
  const context = canvas.getContext('2d');
  const colors = ['#000', '#e9d09b', '#858a92'];
  const sources = new Map([[1, 'TRY MOVE 0 1\nTRY MOVE -1 1\nTRY MOVE 1 1'], [2, ''], [3, 'TRY EMIT 0 1']]);
  const selector = document.querySelector('#rule-block');
  const editor = document.querySelector('#sand-rule');
  const status = document.querySelector('#rule-status');
  const run = document.querySelector('#sand-run');
  const stepButton = document.querySelector('#sand-step');
  let cells = new Uint8Array(width * height);
  const items = new Uint8Array(width * height);
  let selected = 1, tick = 0, timer = null, stroke = null;
  const drafts = new Map(sources);

  function compile(source, item = false) {
    const moves = [];
    for (const [index, line] of source.split('\n').entries()) {
      const instruction = line.split('#')[0].replaceAll('−', '-').trim();
      if (!instruction) continue;
      const match = /^TRY\s+(MOVE|EMIT)\s+(-1|0|1)\s+(-1|0|1)$/i.exec(instruction);
      if (!match || match[1].toUpperCase() !== (item ? 'EMIT' : 'MOVE') || (!item && match[2] === '0' && match[3] === '0')) throw Error('Invalid instruction on line ' + (index + 1) + '.');
      moves.push([Number(match[2]), Number(match[3])]);
    }
    return moves;
  }
  const rules = new Map([...sources].map(([id, source]) => [id, compile(source, id === 3)]));

  canvas.width = width * resolution;
  canvas.height = height * resolution;
  new ResizeObserver(([entry]) => {
    const { width: spaceWidth, height: spaceHeight } = entry.contentRect;
    const size = Math.min(spaceWidth / width, spaceHeight / height);
    canvas.style.width = width * size + 'px';
    canvas.style.height = height * size + 'px';
    if (size <= 0) return;
    const scale = devicePixelRatio || 1;
    canvas.width = Math.round(width * size * scale);
    canvas.height = Math.round(height * size * scale);
    draw();
  }).observe(canvas.parentElement);

  function draw() {
    context.fillStyle = '#000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const cellWidth = canvas.width / width;
    const cellHeight = canvas.height / height;
    context.fillStyle = '#272a30';
    for (let x = 1; x < width; x++) context.fillRect(Math.round(x * cellWidth), 0, 1, canvas.height);
    for (let y = 1; y < height; y++) context.fillRect(0, Math.round(y * cellHeight), canvas.width, 1);
    for (let index = 0; index < cells.length; index++) {
      if (!cells[index]) continue;
      const x = index % width, y = Math.floor(index / width);
      const left = Math.round(x * cellWidth), top = Math.round(y * cellHeight);
      const right = Math.round((x + 1) * cellWidth), bottom = Math.round((y + 1) * cellHeight);
      context.fillStyle = colors[cells[index]];
      context.fillRect(left + 1, top + 1, Math.max(0, right - left - 1), Math.max(0, bottom - top - 1));
    }
    context.strokeStyle = '#71c6c0';
    for (let index = 0; index < items.length; index++) {
      if (!items[index]) continue;
      const x = Math.round(index % width * cellWidth), y = Math.round(Math.floor(index / width) * cellHeight);
      context.strokeRect(x + cellWidth * .2, y + cellHeight * .2, cellWidth * .6, cellHeight * .6);
    }
  }

  function step() {
    const next = cells.slice();
    for (let i = 0; i < cells.length; i++) {
      const from = tick % 2 ? cells.length - i - 1 : i;
      const block = cells[from];
      if (!block) continue;
      for (const [dx, dy] of rules.get(block)) {
        const x = from % width + dx, y = Math.floor(from / width) + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const to = y * width + x;
        if (cells[to] || next[to]) continue;
        next[from] = 0;
        next[to] = block;
        break;
      }
    }
    for (let from = 0; from < items.length; from++) {
      if (!items[from]) continue;
      for (const [dx, dy] of rules.get(items[from])) {
        const x = from % width + dx, y = Math.floor(from / width) + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const to = y * width + x;
        if (cells[to] || next[to]) continue;
        next[to] = 1;
        break;
      }
    }
    cells = next;
    tick++;
    draw();
  }

  function pause() {
    clearInterval(timer);
    timer = null;
    run.textContent = 'Run';
    stepButton.disabled = false;
  }
  run.onclick = () => {
    if (timer !== null) { pause(); return; }
    timer = setInterval(step, 75);
    run.textContent = 'Pause';
    stepButton.disabled = true;
  };
  stepButton.onclick = step;
  document.querySelector('#sand-clear').onclick = () => {
    pause();
    cells.fill(0);
    items.fill(0);
    tick = 0;
    draw();
  };
  document.querySelector('#screen .close').addEventListener('click', pause);

  const brushes = document.querySelectorAll('[data-brush]');
  for (const button of brushes) button.onclick = () => {
    selected = Number(button.dataset.brush);
    for (const item of brushes) item.setAttribute('aria-pressed', String(item === button));
  };

  function paint(event) {
    const bounds = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(width - 1, Math.floor((event.clientX - bounds.left) / bounds.width * width)));
    const y = Math.max(0, Math.min(height - 1, Math.floor((event.clientY - bounds.top) / bounds.height * height)));
    const from = stroke.last || { x, y };
    const distance = Math.max(1, Math.abs(x - from.x), Math.abs(y - from.y));
    for (let i = 0; i <= distance; i++) {
      const column = Math.round(from.x + (x - from.x) * i / distance);
      const row = Math.round(from.y + (y - from.y) * i / distance);
      const index = row * width + column;
      if (stroke.brush >= 3) items[index] = stroke.brush === 3 ? 3 : 0;
      else cells[index] = stroke.brush;
    }
    stroke.last = { x, y };
    draw();
  }
  canvas.onpointerdown = event => {
    if (event.button !== 0 || stroke) return;
    canvas.setPointerCapture(event.pointerId);
    stroke = { id: event.pointerId, brush: event.shiftKey ? 0 : selected };
    paint(event);
  };
  canvas.onpointermove = event => { if (stroke?.id === event.pointerId) paint(event); };
  canvas.onlostpointercapture = event => { if (stroke?.id === event.pointerId) stroke = null; };

  selector.onchange = () => {
    editor.value = drafts.get(Number(selector.value));
    status.textContent = '';
  };
  editor.oninput = () => { drafts.set(Number(selector.value), editor.value); status.textContent = ''; };
  document.querySelector('#rule-apply').onclick = () => {
    try {
      const id = Number(selector.value);
      rules.set(id, compile(editor.value, id === 3));
      drafts.set(Number(selector.value), editor.value);
      status.textContent = 'Applied.';
    } catch (error) {
      status.textContent = error.message + ' Previous rule kept.';
    }
  };
  selector.onchange();
  draw();
})();
