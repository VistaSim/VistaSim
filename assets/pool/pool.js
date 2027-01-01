// Each lane repeats the same strip twice. Scrubbing the animation clock keeps
// the same assets in view across a resize and lets idle motion run on the GPU.
(() => {
  const section = document.getElementById('asset-pool');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const period = 40000;
  const wrap = time => ((time % period) + period) % period;
  const lanes = [];
  let visible = false;

  function prepare(lane) {
    const viewport = lane.querySelector('.pool-viewport');
    const track = viewport.querySelector('.pool-track');
    const image = track.querySelector('img');
    image.loading = 'eager';
    image.src = image.dataset.src;
    const copy = image.cloneNode();
    copy.alt = '';
    copy.setAttribute('aria-hidden', 'true');
    track.append(copy);

    const reverse = lane.classList.contains('pool-props');
    const motion = track.animate([
      {transform: 'translate3d(-50%,0,0)'},
      {transform: 'translate3d(0,0,0)'}
    ], {duration: period, iterations: Infinity, direction: reverse ? 'reverse' : 'normal'});
    const timePerPixel = () => (reverse ? -period : period) / image.getBoundingClientRect().width;
    let drag = null, coast;
    const running = () => visible && !document.hidden && !reduced.matches;

    function sync() {
      cancelAnimationFrame(coast);
      if (drag && (!visible || document.hidden)) {
        if (viewport.hasPointerCapture(drag.id)) viewport.releasePointerCapture(drag.id);
        drag = null;
        viewport.classList.remove('is-dragging');
      }
      if (running() && !drag) motion.play();
      else motion.pause();
    }

    function move(pixels) {
      motion.currentTime = wrap(motion.currentTime + pixels * timePerPixel());
    }

    viewport.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      viewport.setPointerCapture(event.pointerId);
      drag = {id: event.pointerId, x: event.clientX, time: event.timeStamp, speed: 0};
      viewport.classList.add('is-dragging');
      sync();
    });
    viewport.addEventListener('pointermove', event => {
      if (event.pointerId !== drag?.id) return;
      const dx = event.clientX - drag.x;
      const dt = Math.max(4, event.timeStamp - drag.time);
      drag.speed += (dx / dt - drag.speed) * (1 - Math.exp(-dt / 30));
      drag.x = event.clientX;
      drag.time = event.timeStamp;
      move(dx);
    });

    function release(event) {
      if (event.pointerId !== drag?.id) return;
      const speed = Math.max(-2.5, Math.min(2.5, drag.speed)) *
        Math.exp(-(event.timeStamp - drag.time) / 55);
      drag = null;
      viewport.classList.remove('is-dragging');
      if (event.type !== 'pointerup' || !running()) return sync();

      // Integrate the release speed back to the normal rate, even if the
      // user flung the strip against its flow. Distance is frame-rate independent.
      const start = performance.now(), origin = motion.currentTime;
      const extra = speed * timePerPixel() - 1;
      function glide(now) {
        const t = Math.max(0, now - start);
        motion.currentTime = wrap(origin + t + extra * 250 * (1 - Math.exp(-t / 250)));
        if (t < 1500) coast = requestAnimationFrame(glide);
        else motion.play();
      }
      coast = requestAnimationFrame(glide);
    }
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      viewport.addEventListener(name, release);
    }

    // Trackpads supply their own momentum. Leave vertical scrolling and zoom alone.
    viewport.addEventListener('wheel', event => {
      if (drag || event.ctrlKey || event.metaKey) return;
      const shifted = event.shiftKey && !event.deltaX;
      if (!shifted && Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const scale = [1, 16, viewport.clientWidth][event.deltaMode];
      sync();
      move(-(shifted ? event.deltaY : event.deltaX) * scale);
    }, {passive: false});
    viewport.addEventListener('keydown', event => {
      if (drag || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      sync();
      move(viewport.clientWidth * (event.key === 'ArrowLeft' ? .25 : -.25));
    });
    return sync;
  }

  function syncAll() {
    for (const sync of lanes) sync();
  }

  const preload = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    preload.disconnect();
    for (const lane of section.querySelectorAll('.pool-lane')) lanes.push(prepare(lane));
    syncAll();
  }, {rootMargin: '400px 0px'});
  preload.observe(section);

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncAll();
  }).observe(section);
  document.addEventListener('visibilitychange', syncAll);
  reduced.addEventListener('change', syncAll);
})();
