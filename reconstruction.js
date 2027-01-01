(() => {
  const root = document.getElementById('agentic-reconstruction');
  const find = selector => root.querySelector(selector);
  const frame = find('.pr-scene');
  const slider = find('.pr-split');
  const left = find('.pr-left'), right = find('.pr-right');
  const status = find('.pr-announcement');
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

  // Pulses follow the diagram paths, including the verification loop.
  const diagram = find('.pr-connect');
  const nodes = [...root.querySelectorAll('[data-node]')];
  const wires = [...diagram.querySelectorAll('[data-wire]')].map(path => {
    const line = path.cloneNode(false);
    line.removeAttribute('data-wire');
    line.removeAttribute('marker-end');
    line.setAttribute('class', 'pr-stream');
    const dot = document.createElementNS(diagram.namespaceURI, 'circle');
    dot.setAttribute('class', 'pr-spark');
    dot.setAttribute('r', 3);
    diagram.append(line, dot);
    const length = path.getTotalLength(), tail = Math.min(38, length * .45);
    line.style.strokeDasharray = tail + ' ' + (length + tail);
    return {key: path.dataset.wire, path, line, dot, tail, length};
  });
  const intake = {input: [0,.28], poses: [.25,.42], parts: [.38,.7], assemble: [.67,.92], program: [.88,1]};
  const verify = {program: [0,.13], model: [.08,.19], physics: [.15,.31], review: [.25,.43],
                  test: [.34,.5], fitting: [.47,.65], check: [.63,.78]};
  const retry = {...verify, repair: [.77,1]};
  const accept = {...verify, pass: [.77,.89], result: [.88,1]};
  const appearance = {fitting: [0,.43], check: [.4,.61], pass: [.6,.76], result: [.74,1]};

  function trace(ranges, time) {
    for (const el of nodes) {
      const r = ranges[el.dataset.node];
      el.classList.toggle('pr-lit', !!r && time >= r[0] && time <= r[1]);
    }
    for (const {key, path, line, dot, length, tail} of wires) {
      const r = ranges[key];
      if (!r || time < r[0] || time > r[1]) {
        line.style.opacity = dot.style.opacity = 0;
        continue;
      }
      const f = (time - r[0]) / (r[1] - r[0]);
      const pt = path.getPointAtLength(f * length);
      line.style.strokeDashoffset = tail - f * length;
      dot.setAttribute('cx', pt.x);
      dot.setAttribute('cy', pt.y);
      line.style.opacity = dot.style.opacity = Math.min(1, f * 8, (1 - f) * 8);
    }
  }

  const buttons = [...steps, ...views];
  let active = steps[0], request = 0, visible = false, loading = false, dragging = false;
  let raf = 0, previous = 0, elapsed = 0, start = 50, hold = 0;
  for (const button of buttons) {
    button.title = button.getAttribute('aria-label');
    button.setAttribute('aria-pressed', String(button === active));
    button.addEventListener('click', () => show(button, true));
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

  async function show(button, manual = false) {
    loading = true;
    sync();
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
      loading = false;
      holdComparison();
      status.textContent = 'Could not load this comparison. Select a view to try again.';
      return;
    }
    // A newer selection may have completed first. Never mix two poses.
    if (id !== request) return;
    incoming[0].alt = pair.name + ' · ' + pair.left;
    incoming[1].alt = pair.name + ' · ' + pair.right;
    incoming[2].alt = pair.name + ' · Reference photograph';
    loading = false;
    find('.pr-previous')?.remove();
    originals.forEach((old, i) => old.replaceWith(incoming[i]));
    if (!reduced.matches && originals.every(img => img.naturalWidth)) {
      // Fade the old comparison as a unit, with its divider at the same position.
      const overlay = document.createElement('div');
      overlay.className = 'pr-previous';
      overlay.setAttribute('aria-hidden', 'true');
      const reveal = document.createElement('div');
      reveal.className = 'pr-reveal';
      originals[0].removeAttribute('class');
      originals[1].removeAttribute('class');
      reveal.append(originals[0]);
      overlay.append(originals[1], reveal);
      frame.insertBefore(overlay, find('.gt-inset'));
      const fade = overlay.animate([{opacity: 1}, {opacity: 0}], {duration: 430, easing: 'ease-in-out'});
      fade.onfinish = () => overlay.remove();
    }
    left.textContent = pair.left;
    right.textContent = pair.right;
    slider.setAttribute('aria-label', 'Compare ' + pair.description);
    active = button;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b === button));
    start = manual || reduced.matches ? 50 : slider.valueAsNumber;
    split(start);
    elapsed = 0;
    hold = manual ? 5000 : 0;
    trace({}, 0);
    sync();
  }

  // Automatically advance from geometry edits to the four fitted camera views.
  // Drive the wipe and the diagram with the same visible-time clock.
  const ease = t => t * t * (3 - 2 * t);
  function tick(now) {
    raf = 0;
    const dt = previous ? Math.min(100, now - previous) : 0;
    previous = now;
    if (hold > 0) {
      hold -= dt;
    } else {
      elapsed += dt;
      const intro = active === steps[0] ? 2200 : 0;
      const fitting = !!active.dataset.pose;
      const duration = fitting ? 4500 : 3700;
      const t = (elapsed - intro) / duration;
      if (t >= 1) {
        show(buttons[(buttons.indexOf(active) + 1) % buttons.length]);
        return;
      }
      if (t < 0) {
        trace(intake, elapsed / intro);
      } else {
        trace(fitting ? appearance : active === steps[steps.length - 1] ? accept : retry, t);
        const peak = fitting ? 69 : 64;
        if (t < .28) split(start + (peak - start) * ease(t / .28));
        else if (t < .78) split(peak + (24 - peak) * ease((t - .28) / .5));
        else split(24 + 26 * ease((t - .78) / .22));
      }
    }
    raf = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(raf);
    previous = 0;
    if (visible && !loading && !dragging && !document.hidden && !reduced.matches) {
      raf = requestAnimationFrame(tick);
    }
  }
  function holdComparison() {
    ++request;
    loading = false;
    start = slider.valueAsNumber;
    elapsed = 0;
    hold = 5000;
    trace({}, 0);
    sync();
  }
  bindSceneSplit(slider, value => {
    split(value);
    if (!dragging) holdComparison();
  }, activeDrag => {
    dragging = activeDrag;
    holdComparison();
  });
  new ResizeObserver(() => split(slider.valueAsNumber)).observe(frame);
  new IntersectionObserver(entries => {
    visible = entries[entries.length - 1].intersectionRatio >= .3;
    sync();
  }, {threshold: .3}).observe(frame);
  document.addEventListener('visibilitychange', sync);
  reduced.addEventListener('change', () => { trace({}, 0); sync(); });
})();
