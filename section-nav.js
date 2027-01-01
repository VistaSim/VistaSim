// Use the page headings as the index so new sections inherit navigation.
(() => {
  // Land directly on deep links once the dynamic gallery has its height.
  // Smooth scrolling through every preceding section would start their media.
  if (location.hash && location.hash !== '#top') {
    const root = document.documentElement;
    root.style.scrollBehavior = 'auto';
    window.addEventListener('load', () => {
      requestAnimationFrame(() => root.style.removeProperty('scroll-behavior'));
    }, {once:true});
  }

  // Keep links to the former standalone comparison working.
  function showMethod() {
    if (location.hash === '#method') {
      document.getElementById('agentic-reconstruction').scrollIntoView({behavior: 'instant'});
    }
  }
  window.addEventListener('hashchange', showMethod);
  window.addEventListener('load', showMethod);
  const sections = [...document.querySelectorAll('#top, main > section[id]')];
  const hero = document.querySelector('.hero');
  const nav = document.createElement('nav');
  nav.className = 'section-nav';
  nav.setAttribute('aria-label', 'Page sections');
  nav.innerHTML = `
    <button aria-label="Show sections" aria-controls="section-links" aria-expanded="false">
      <svg aria-hidden="true" viewBox="0 0 20 20"><path d="M3 5h14M3 10h9M3 15h14"/></svg>
    </button>
    <div id="section-links"></div>`;
  const toggle = nav.querySelector('button');
  const list = nav.querySelector('#section-links');
  const labels = { top: 'Back to top', video: 'Project Video' };
  const links = sections.map(section => {
    const link = document.createElement('a');
    const label = document.createElement('span');
    link.href = '#' + section.id;
    label.textContent = labels[section.id] || section.querySelector('h2')?.textContent.trim()
      || section.getAttribute('aria-label') || section.id;
    link.append(label);
    list.append(link);
    return link;
  });
  document.querySelector('main').before(nav);

  function expand(open) {
    if (toggle.getAttribute('aria-expanded') === String(open)) return;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Hide sections' : 'Show sections');
  }
  toggle.addEventListener('click', () => expand(toggle.getAttribute('aria-expanded') !== 'true'));
  list.addEventListener('click', event => {
    expand(false);
    const link = event.target.closest('a');
    if (!event.detail || !link?.matches(':hover') || toggle.offsetWidth) return;
    // A smooth jump moves the page, but the pointer stays on the same mark.
    link.classList.add('just-used');
    link.addEventListener('pointerleave', () => link.classList.remove('just-used'), { once: true });
  });
  for (const event of ['pointerdown', 'focusin']) {
    document.addEventListener(event, e => { if (!nav.contains(e.target)) expand(false); });
  }
  nav.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.offsetWidth) {
      expand(false);
      toggle.focus({ preventScroll: true });
    }
  });

  // Use the same CSS scroll margins for anchor links and manual scrolling.
  const sizeChapters = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      target.style.setProperty('--chapter-height', contentRect.height + 'px');
    }
    // Updating chapter margins also resizes the body. Schedule from here
    // instead of observing that second layout in the same frame.
    schedule();
  });
  for (const section of sections.slice(1)) sizeChapters.observe(section);

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const touchScreen = matchMedia('(pointer: coarse)');
  const desktopPointer = matchMedia('(hover: hover) and (pointer: fine)');
  let lastY = scrollY, origin = null, touching = false, skip = false;
  let wheelScroll = false;
  let settleTimer, glide, rotationTimer, rotatingFrom;

  function cancelRotation() {
    clearTimeout(rotationTimer);
    rotatingFrom = null;
  }
  function cancelSnap() {
    cancelRotation();
    clearTimeout(settleTimer);
    cancelAnimationFrame(glide);
    origin = null;
    wheelScroll = false;
    lastY = scrollY;
  }
  function queueSnap() {
    clearTimeout(settleTimer);
    if (!touching) settleTimer = setTimeout(settle, 115);
  }
  // Let link jumps, video centering, focus and history set their own positions.
  function leaveToBrowser() {
    cancelSnap();
    skip = true;
    queueSnap();
  }
  window.addEventListener('scroll', () => {
    if (lastY === scrollY) return;
    cancelAnimationFrame(glide);
    origin ??= lastY;
    lastY = scrollY;
    queueSnap();
  }, {passive: true});
  window.addEventListener('wheel', e => {
    cancelRotation();
    if (e.ctrlKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    cancelAnimationFrame(glide);
    // Only a desktop wheel or trackpad can initiate a snap. A pause in
    // touch momentum or a change in Safari's toolbar must never start one.
    wheelScroll = desktopPointer.matches && !touching;
    skip = false;
    queueSnap();
  }, {passive: true});
  window.addEventListener('touchstart', e => {
    cancelSnap();
    touching = true;
    skip = e.touches.length !== 1;
  }, {passive: true});
  for (const event of ['touchend', 'touchcancel']) {
    window.addEventListener(event, e => {
      touching = e.touches.length > 0;
      queueSnap();
    }, {passive: true});
  }
  window.addEventListener('pointerdown', cancelSnap, {passive: true});
  for (const event of ['click', 'keydown', 'hashchange', 'popstate', 'pageshow', 'blur']) {
    window.addEventListener(event, leaveToBrowser, {passive: true});
  }
  document.querySelector('#demo')?.addEventListener('play', leaveToBrowser);
  reducedMotion.addEventListener('change', leaveToBrowser);

  function settle() {
    const travel = scrollY - (origin ?? scrollY);
    origin = null;
    const snap = wheelScroll && !skip;
    wheelScroll = false;
    skip = false;
    if (!snap || Math.abs(travel) < 2 || reducedMotion.matches || document.hidden ||
        document.fullscreenElement || document.querySelector('dialog[open]') ||
        window.visualViewport?.scale > 1) return;

    const root = document.documentElement;
    const inset = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const limit = root.scrollHeight - root.clientHeight;
    const radius = Math.min(118, innerHeight * .14);
    let distance = Infinity;
    for (const section of sections) {
      const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
      const top = scrollY + section.getBoundingClientRect().top - inset - margin;
      const delta = Math.max(0, Math.min(limit, top)) - scrollY;
      if (Math.abs(delta) < Math.abs(distance)) distance = delta;
    }
    const gap = Math.abs(distance);
    if (gap < 2 || gap > radius) return;
    // Only correct a small overshoot. Always allow scrolling away from a stop.
    if (distance * travel < 0 && (gap > radius * .4 || gap + 2 >= Math.abs(travel))) return;

    const from = scrollY;
    const started = performance.now();
    const duration = 155 + gap * .8;
    function step(now) {
      const t = Math.min(1, Math.max(0, (now - started) / duration));
      window.scrollTo({top: from + distance * (1 - (1 - t) ** 3), behavior: 'instant'});
      lastY = scrollY;
      if (t < 1) glide = requestAnimationFrame(step);
    }
    glide = requestAnimationFrame(step);
  }

  let active, reading, scheduled = false;
  function update() {
    scheduled = false;
    const visible = hero.getBoundingClientRect().bottom < innerHeight * .35;
    nav.classList.toggle('is-visible', visible);
    if (!visible) {
      reading = null;
      expand(false);
      return;
    }
    // The citation section is shorter than the viewport on large screens.
    const end = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const index = end ? sections.length - 1 :
      sections.findLastIndex(section => section.getBoundingClientRect().top <= innerHeight * .35);
    if (touchScreen.matches) {
      const section = sections[index + 1]?.getBoundingClientRect().top <= innerHeight / 2
        ? sections[index + 1] : sections[index];
      const rect = section.getBoundingClientRect();
      const travel = rect.height - innerHeight;
      reading = {
        section, width: innerWidth, height: innerHeight,
        progress: travel > 0 ? Math.max(0, Math.min(1, -rect.top / travel)) : 0
      };
    }
    if (links[index] !== active) {
      active?.removeAttribute('aria-current');
      active = links[index];
      active.setAttribute('aria-current', 'location');
    }
  }
  function schedule() {
    if (!scheduled) requestAnimationFrame(update);
    scheduled = true;
  }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', () => {
    // A phone rotation can reflow several preceding chapters. Ignore keyboard
    // and toolbar height changes, desktop resizing, and active navigation.
    const before = rotatingFrom || reading;
    const rotate = before && !touching && touchScreen.matches &&
      (rotatingFrom || (!skip && origin === null)) &&
      (before.width > before.height) !== (innerWidth > innerHeight) &&
      (innerWidth - before.width) * (innerHeight - before.height) < 0;
    leaveToBrowser();
    schedule();
    if (!rotate) return;

    // Wait for the video layout and chapter margins. New input cancels this
    // correction, and long sections keep their relative reading position.
    rotatingFrom = before;
    rotationTimer = setTimeout(() => {
      rotatingFrom = null;
      if (document.hidden || document.fullscreenElement || document.querySelector('dialog[open]') ||
          window.visualViewport?.scale > 1) return;
      const rect = before.section.getBoundingClientRect();
      if (rect.top >= 0 && rect.bottom <= innerHeight) return;
      const offset = before.progress * Math.max(0, rect.height - innerHeight);
      const inset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const margin = parseFloat(getComputedStyle(before.section).scrollMarginTop) || 0;
      const distance = offset ? rect.top + offset : rect.top - inset - margin;
      if (Math.abs(distance) < innerHeight * .15) return;
      leaveToBrowser();
      window.scrollBy({top: distance, behavior: 'instant'});
    }, 220);
  });
  update();
})();
