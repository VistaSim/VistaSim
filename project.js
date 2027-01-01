'use strict';
const find = (selector, root = document) => root.querySelector(selector);
const all = (selector, root = document) => [...root.querySelectorAll(selector)];
const prefersStill = matchMedia('(prefers-reduced-motion: reduce)');
const hero = find('.hero-film');
const motion = find('.motion');
const demo = find('#demo');
const start = find('.big-play');
const clips = all('video[data-src]');
const manuallyPaused = new Set();
const inView = new Set();
const dialog = find('dialog');

// Keep the six-panel poster and frame matched to the selected video on rotation.
const taskVideo = find('.task-grid video');
const compactScreen = matchMedia('(max-width: 680px)');
// Native video posters and lazy iframes can start several screens early.
const nearby = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!isIntersecting) continue;
    nearby.unobserve(target);
    if (target === taskVideo) fitTaskGrid(true);
    else if (target.dataset.poster) target.poster = target.dataset.poster;
    else target.src = target.dataset.nearSrc;
  }
}, {rootMargin: '320px 0px'});
all('video[data-poster], [data-near-src]').forEach(el => nearby.observe(el));

let taskPosition = 0;
function fitTaskGrid(near = false) {
  const compact = compactScreen.matches;
  const grid = taskVideo.parentElement;
  if (grid.classList.contains('compact') === compact && taskVideo.hasAttribute('poster')) return;
  grid.classList.toggle('compact', compact);
  if (!near && !taskVideo.hasAttribute('poster')) return;
  taskVideo.poster = compact ? taskVideo.dataset.smallPoster : taskVideo.dataset.poster;
  if (!taskVideo.hasAttribute('src')) return;

  // MediaSource appends copies to one timeline. Keep the phase of this loop
  // even if a second rotation interrupts the replacement before it loads.
  if (!taskPosition && taskVideo.readyState >= HTMLMediaElement.HAVE_METADATA) {
    taskPosition = taskVideo.currentTime % Number(taskVideo.dataset.loopSeconds);
  }
  const previous = taskVideo.src;
  taskVideo.removeAttribute('src');
  taskVideo.load();
  if (previous.startsWith('blob:')) URL.revokeObjectURL(previous);
  syncClip(taskVideo);
}
if (taskVideo) {
  fitTaskGrid();
  // A fresh MediaSource has metadata before it has a seekable time range.
  function restoreTaskPosition() {
    if (!taskPosition || taskVideo.readyState < HTMLMediaElement.HAVE_METADATA) return;
    const ranges = taskVideo.seekable;
    if (taskVideo.src.startsWith('blob:') && (!ranges.length || ranges.end(ranges.length - 1) < taskPosition)) return;
    taskVideo.currentTime = taskPosition;
    taskPosition = 0;
    syncClip(taskVideo);
  }
  for (const event of ['loadedmetadata', 'canplay', 'progress']) {
    taskVideo.addEventListener(event, restoreTaskPosition);
  }
  let resizeTimer;
  compactScreen.addEventListener('change', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(fitTaskGrid, 160);
  });
}

function loadClip(clip) {
  if (clip.getAttribute('src')) return;
  if (clip !== hero) clip.preload = clip === taskVideo && taskPosition ? 'auto' : 'metadata';
  const smallScreen = clip === hero ? matchMedia('(max-width: 620px) and (orientation: portrait)') : compactScreen;
  if (clip === taskVideo) fitTaskGrid(true);
  const slow = ['slow-2g','2g','3g'].includes(navigator.connection?.effectiveType);
  // The hero and task grid have different crops on small screens.
  const lighter = slow && clip !== hero && clip !== taskVideo;
  const src = clip.dataset.smallSrc && (smallScreen.matches || lighter)
    ? clip.dataset.smallSrc : clip.dataset.src;
  if (!clip.dataset.loopSeconds || !playContinuous(clip, src)) clip.src = src;
}

// Keep the matching poster up while the first shot buffers. Browsers
// that wait for play() to fetch data still get a chance to start.
function primeHero() {
  hero.preload = 'auto';
  const timer = setTimeout(ready, 2200);
  function ready() {
    clearTimeout(timer);
    hero.removeEventListener('progress', check);
    hero.removeEventListener('canplaythrough', check);
    syncClip(hero);
  }
  function check() {
    if (hero.buffered.length && hero.buffered.end(0) >= .85) ready();
  }
  hero.addEventListener('progress', check);
  hero.addEventListener('canplaythrough', check);
  loadClip(hero);
}

function syncClip(clip) {
  const canPlay = demo.paused && !document.hidden && !document.querySelector('dialog[open]') && inView.has(clip) && !clip.closest('[hidden]');
  if (!canPlay) return clip.pause();
  if (prefersStill.matches || navigator.connection?.saveData) return;
  // A paused task still needs the matching frame when its layout changes.
  const paused = manuallyPaused.has(clip);
  if (paused && clip !== taskVideo) return;
  if (clip === hero && !hero.hasAttribute('src')) return primeHero();
  loadClip(clip);
  if (paused || (clip === taskVideo && taskPosition)) return;
  if (clip.paused) clip.play().catch(() => {});
}
function syncAll() { clips.forEach(syncClip); }

// Avoid opening a new video stream for every section passed in a quick scroll.
const pendingClips = new Map();
const visibility = new IntersectionObserver(entries => {
  for (const entry of entries) {
    const clip = entry.target;
    clearTimeout(pendingClips.get(clip));
    if (entry.isIntersecting && clip.controls && !clip.closest('[hidden]')) loadClip(clip);
    if (entry.intersectionRatio < .15) {
      inView.delete(clip);
      syncClip(clip);
      continue;
    }
    const enter = () => {
      inView.add(clip);
      syncClip(clip);
    };
    if (clip.hasAttribute('src') || (clip === hero && !location.hash)) enter();
    else pendingClips.set(clip, setTimeout(enter, 160));
  }
}, { threshold: [0, .15] });
for (const clip of clips) {
  visibility.observe(clip);
  if (clip !== hero && clip !== taskVideo && !clip.controls) continue;
  clip.addEventListener('pause', () => {
    if (clip === taskVideo && (!clip.paused || !clip.readyState || prefersStill.matches)) return;
    if (demo.paused && !document.hidden && !document.querySelector('dialog[open]') && inView.has(clip) && !clip.closest('[hidden]')) {
      manuallyPaused.add(clip);
    }
  });
  clip.addEventListener('play', () => manuallyPaused.delete(clip));
}
document.addEventListener('visibilitychange', syncAll);
prefersStill.addEventListener('change', () => {
  if (prefersStill.matches) clips.forEach(clip => clip.pause());
  else syncAll();
});
motion.hidden = false;
function motionState() {
  motion.setAttribute('aria-label', hero.paused ? 'Play background video' : 'Pause background video');
  find('use', motion).setAttribute('href', hero.paused ? '#i-play' : '#i-pause');
}
for (const event of ['play','pause']) hero.addEventListener(event, motionState);
motion.addEventListener('click', () => {
  if (hero.paused) {
    loadClip(hero);
    hero.play().catch(motionState);
  } else hero.pause();
});

// Fetch metadata on intent, never in competition with the opening loop.
const film = demo.closest('.film');
const watch = find('[data-watch]');
const timeline = find('.chapters');
const chapters = all('[data-time]', timeline);
const loader = find('.loading', film);
const network = navigator.connection;
function selectDemoSource() {
  const limited = network?.saveData || ['slow-2g','2g','3g'].includes(network?.effectiveType);
  if (limited && !demo.hasAttribute('src')) demo.src = find('source', demo).src;
}
function prepareDemo() {
  if (network?.saveData || demo.preload !== 'none') return;
  selectDemoSource();
  demo.preload = 'metadata';
}
for (const el of [watch, film, timeline]) {
  for (const event of ['pointerenter','focusin','touchstart']) {
    el.addEventListener(event, prepareDemo, {once:true, passive:true});
  }
}

// Interruptible easing keeps the whole video visible, even on short screens.
let scrollFrame;
function stopCentering() {
  if (scrollFrame) cancelAnimationFrame(scrollFrame);
  scrollFrame = null;
}
for (const event of ['wheel','touchstart','pointerdown','keydown']) {
  window.addEventListener(event, stopCentering, {passive:true});
}
function centerDemo() {
  stopCentering();
  if (document.fullscreenElement || document.pictureInPictureElement || demo.webkitDisplayingFullscreen) return;
  const box = film.getBoundingClientRect();
  const from = scrollY;
  const distance = box.top + (box.height - innerHeight) / 2;
  if (Math.abs(distance) < 2) return;
  const duration = Math.min(900, 390 + Math.abs(distance) * .32);
  const started = performance.now();
  function step(now) {
    const t = prefersStill.matches ? 1 : Math.max(0, Math.min(1, (now-started)/duration));
    const eased = t*t*t*(t*(6*t-15)+10);
    window.scrollTo({top:from + distance*eased, behavior:'instant'});
    scrollFrame = t < 1 ? requestAnimationFrame(step) : null;
  }
  step(started);
}

start.hidden = false;
demo.controls = false;
function playDemo(time) {
  selectDemoSource();
  start.hidden = true;
  demo.controls = true;
  if (time !== undefined) demo.currentTime = time;
  if (!demo.paused) centerDemo();
  demo.play().catch(() => {
    loader.hidden = true;
    demo.controls = true;
  });
}
start.addEventListener('click', () => playDemo());
watch.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  playDemo();
  demo.focus({preventScroll:true});
});
demo.addEventListener('play', () => {
  start.hidden = true;
  demo.controls = true;
  centerDemo();
  syncAll();
});
demo.addEventListener('pause', syncAll);
demo.addEventListener('waiting', () => { if (!demo.paused) loader.hidden = false; });
for (const type of ['playing','pause','ended','error']) {
  demo.addEventListener(type, () => { loader.hidden = true; });
}
for (const button of chapters) {
  button.addEventListener('click', () => playDemo(Number(button.dataset.time)));
}
demo.addEventListener('timeupdate', () => {
  const current = chapters.filter(button => demo.currentTime >= Number(button.dataset.time)).pop();
  if (current?.hasAttribute('aria-current') && !demo.ended) return;
  for (const button of chapters) {
    if (button === current && !demo.ended) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  }
  if (current && timeline.scrollWidth > timeline.clientWidth) {
    const box = current.getBoundingClientRect(), rail = timeline.getBoundingClientRect();
    if (box.right > rail.right || box.left < rail.left) {
      timeline.scrollBy({ left: box.left - rail.left + (box.width-rail.width) / 2,
        behavior: prefersStill.matches ? 'instant' : 'smooth' });
    }
  }
});
// Stop a mostly scrolled-away demo. A play request can also start offscreen
// and enter this threshold on its way to the center, so only pause on exit.
let demoVisible = false;
new IntersectionObserver(entries => {
  for (const entry of entries) {
    const visible = entry.intersectionRatio >= .5;
    if (demoVisible && !visible && !document.fullscreenElement &&
        !document.pictureInPictureElement && !demo.webkitDisplayingFullscreen) demo.pause();
    demoVisible = visible;
  }
}, {threshold: .5}).observe(demo);


for (const slider of all('.split input')) {
  const wrapper = slider.closest('.split');
  function update() {
    wrapper.style.setProperty('--pos', slider.value+'%');
    const [left,right] = all('.tags span',wrapper);
    left.style.visibility = slider.value < 25 ? 'hidden' : 'visible';
    right.style.visibility = slider.value > 74 ? 'hidden' : 'visible';
    slider.setAttribute('aria-valuetext', slider.value+'% '+left.textContent+', '+(100-slider.value)+'% '+right.textContent);
  }
  slider.addEventListener('input', update);
  slider.addEventListener('dblclick', () => { slider.value = slider.defaultValue; update(); });
  update();
}

// On phones, show task success first, then the two verification metrics.
const compactResults = matchMedia('(max-width: 600px)');
for (const table of all('.agent-results')) {
  const continuation = table.cloneNode(true);
  for (const row of continuation.rows) {
    while (row.cells.length > 1) row.deleteCell(1);
  }
  function layoutResults() {
    const narrow = compactResults.matches;
    const [from, to] = narrow ? [table, continuation] : [continuation, table];
    const keep = narrow ? 4 : 1;
    for (const row of from.rows) {
      to.rows[row.rowIndex].append(...Array.from(row.cells).slice(keep));
    }
    if (narrow) table.after(continuation);
    else continuation.remove();
  }
  compactResults.addEventListener('change', layoutResults);
  if (compactResults.matches) layoutResults();
}

let groupItems, currentIndex;
function openImage(index) {
  currentIndex = (index+groupItems.length)%groupItems.length;
  const link = groupItems[currentIndex];
  const img = find('img',dialog);
  img.src = link.href;
  img.alt = find('img',link).alt;
  find('span',dialog).textContent = img.alt+'  ·  '+(currentIndex+1)+' / '+groupItems.length;
}
for (const group of all('[data-gallery]')) {
  const links = all('a',group);
  links.forEach((link,index) => link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || !dialog.showModal) return;
    event.preventDefault();
    groupItems = links;
    openImage(index);
    dialog.showModal();
    syncAll();
  }));
}
find('.previous',dialog).addEventListener('click', () => openImage(currentIndex-1));
find('.next',dialog).addEventListener('click', () => openImage(currentIndex+1));
dialog.addEventListener('keydown',event => {
  if (event.key==='ArrowRight') openImage(currentIndex+1);
  if (event.key==='ArrowLeft') openImage(currentIndex-1);
});
dialog.addEventListener('click',event => { if (event.target===dialog) dialog.close(); });
dialog.addEventListener('close',syncAll);

// Pause the surrounding demos while the dataset viewer is open.
const sceneDetail = find('#scene-detail');
new MutationObserver(syncAll).observe(sceneDetail, {attributes:true, attributeFilter:['open']});
