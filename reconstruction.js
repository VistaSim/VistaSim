(() => {
  const root = document.getElementById('agentic-reconstruction');
  const find = selector => root.querySelector(selector);
  const frame = find('.pr-scene');
  const slider = find('.pr-split');
  const left = find('.pr-left'), right = find('.pr-right');
  const play = find('.pr-play'), status = find('.pr-announcement');
  const steps = [...root.querySelectorAll('[data-step]')];
  const views = [...root.querySelectorAll('[data-pose]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const image = (pose, name) => 'assets/bedroom/' + pose + '-' + name + '.webp';
  const rounds = ['draft', 'round1', 'round2', 'round3', 'round4', 'round5', 'round6', 'final'];
  const labels = ['Draft', 'Round 1', 'Round 2', 'Round 3', 'Round 4', 'Round 5', 'Round 6', 'Final geometry'];

  // Only the wide camera has a full geometry sequence. Each appearance
  // comparison uses the final geometry and photograph for its own camera.
  function comparison(button) {
    const {pose, step} = button.dataset;
    const name = button.getAttribute('aria-label');
    if (pose) return {
      before: image(pose, 'final'), after: button.querySelector('img').src, reference: image(pose, 'gt'),
      left: 'Before fitting', right: 'After fitting', name,
      description: name + ' before and after fitting materials and lighting'
    };
    return {
      before: image('room', rounds[step - 1]), after: image('room', rounds[step]), reference: image('room', 'gt'),
      left: labels[step - 1], right: labels[step], name: 'Wide view',
      description: name + ' of the bedroom reconstruction'
    };
  }

  let active = views[0], request = 0, playing = false, visible = false;
  let raf = 0, previous = 0, elapsed = 0, start = 40;
  const buttons = [...steps, ...views];
  for (const button of buttons) {
    button.title = button.getAttribute('aria-label');
    button.setAttribute('aria-pressed', String(button === active));
    button.addEventListener('click', () => {
      stop();
      show(button);
    });
  }

  function split(value) {
    slider.value = value;
    const fraction = slider.valueAsNumber / 100;
    frame.style.setProperty('--cut', slider.value + '%');
    const width = frame.clientWidth, pad = width * .025 + 10;
    left.style.opacity = fraction * width >= left.offsetWidth + pad ? 1 : 0;
    right.style.opacity = (1 - fraction) * width >= right.offsetWidth + pad ? 1 : 0;
    slider.setAttribute('aria-valuetext', Math.round(fraction * 100) + '% ' + left.textContent +
      ', ' + Math.round((1 - fraction) * 100) + '% ' + right.textContent);
  }

  async function show(button) {
    const id = ++request;
    const pair = comparison(button);
    status.textContent = '';
    const originals = [find('.pr-original'), find('.pr-current'), find('.gt-inset img')];
    const incoming = [pair.before, pair.after, pair.reference].map((src, i) => {
      const img = originals[i].cloneNode(false);
      img.loading = 'eager';
      img.src = src;
      return img;
    });
    try {
      await Promise.all(incoming.map(img => img.decode()));
    } catch {
      if (id !== request) return;
      stop();
      status.textContent = 'Could not load this comparison. Select a view to try again.';
      return;
    }
    // A newer selection may have completed first. Never mix two poses.
    if (id !== request) return;
    incoming[0].alt = pair.name + ' · ' + pair.left;
    incoming[1].alt = pair.name + ' · ' + pair.right;
    incoming[2].alt = pair.name + ' · Reference photograph';
    originals.forEach((old, i) => old.replaceWith(incoming[i]));
    left.textContent = pair.left;
    right.textContent = pair.right;
    slider.setAttribute('aria-label', 'Compare ' + pair.description);
    active = button;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
    start = active === views[0] ? 40 : 50;
    split(start);
    elapsed = previous = 0;
    if (playing && active === views[0]) stop();
    sync();
  }

  function playbackLabel() {
    play.title = playing ? 'Pause reconstruction sequence' : 'Play reconstruction sequence';
    play.setAttribute('aria-label', play.title);
    play.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
  }
  function stop() {
    if (!playing) return;
    playing = false;
    ++request;
    playbackLabel();
    sync();
  }
  // Play the seven consecutive geometry edits, then land on the
  // appearance comparison at the matching pose. Manual choices always hold.
  function tick(now) {
    raf = 0;
    if (previous) elapsed += Math.min(100, now - previous);
    previous = now;
    const t = Math.min(elapsed / 3200, 1);
    if (!reduced.matches) split(start + 15 * Math.sin(2 * Math.PI * t));
    if (t === 1) {
      show(steps[steps.indexOf(active) + 1] || views[0]);
    } else {
      raf = requestAnimationFrame(tick);
    }
  }
  function sync() {
    cancelAnimationFrame(raf);
    previous = 0;
    if (playing && visible && !document.hidden) raf = requestAnimationFrame(tick);
  }
  play.addEventListener('click', () => {
    if (playing) return stop();
    playing = true;
    playbackLabel();
    show(active.dataset.step ? active : steps[0]);
  });
  bindSceneSplit(slider, value => { stop(); split(value); }, dragging => { if (dragging) stop(); });
  new ResizeObserver(() => split(slider.valueAsNumber)).observe(frame);
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .3;
    root.classList.toggle('pr-in-view', visible);
    sync();
  }, {threshold: .3}).observe(frame);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', stop);
})();
