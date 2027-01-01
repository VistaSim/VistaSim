// Keys carry the original scene numbers from the VistaSim v0.1.0 release.
(() => {
  const scenes = [
    {key:'vistasim-062', name:'Kitchen', alt:'Oak cabinets and a stove beside a breakfast table under lace curtains'},
    {key:'vistasim-055', name:'Living Room', alt:'A sunlit living room with a bay window, fireplace and low coffee table'},
    {key:'vistasim-048', name:'Bedroom', alt:'A sunlit bedroom with a deep blue wall, paired bedside lamps and two tall windows'},
    {key:'vistasim-061', name:'Dining Room', alt:'A wooden dining table with a lace runner beside a glass-fronted cabinet'},
    {key:'vistasim-036', name:'Library', alt:'A floor lamp and a sofa between a piano and wall-to-wall bookshelves'},
    {key:'vistasim-054', name:'Bathroom', alt:'A freestanding bathtub and a green-tiled shower in a yellow bathroom'}
  ];

  const gallery = document.querySelector('#gallery');
  const list = gallery.querySelector('.scene-list');
  const stage = gallery.querySelector('.scene-stage');
  const figure = gallery.querySelector('#scene-view');
  const canvas = gallery.querySelector('.scene-3d');
  const tools = gallery.querySelector('.scene-tools');
  const feedback = gallery.querySelector('.scene-feedback');
  const modes = [...gallery.querySelectorAll('.scene-modes button')];
  const [out, zoomIn, reset] = gallery.querySelectorAll('.scene-camera button');
  let index, viewer, seq = 0, mode = 0, near = false, hinted = false, timer;

  function notice(text = '') {
    clearTimeout(timer);
    feedback.textContent = text;
    feedback.hidden = !text;
  }

  function posterOnly() {
    ++seq;
    stage.classList.remove('is-ready');
    canvas.tabIndex = -1;
    tools.hidden = true;
    notice();
  }

  async function renderView() {
    if (!near) return;
    const request = ++seq;
    const file = scenes[index].key;
    const layer = mode;
    notice();
    timer = setTimeout(() => notice('Loading ' + modes[layer].textContent + '…'), 400);
    try {
      viewer ??= import('./room-viewer.js?v=7').then(module => module.createRoomViewer(canvas));
      const controller = await viewer;
      if (seq !== request) return;
      await controller.show(file,layer);
      if (seq !== request) return;
      canvas.tabIndex = 0;
      tools.hidden = false;
      modes.forEach((button,i) => button.setAttribute('aria-pressed',String(i === layer)));
      stage.classList.add('is-ready');
      if (!hinted) {
        hinted = true;
        notice('Drag to look around');
        timer = setTimeout(() => notice(), 2700);
      } else notice();
    } catch (error) {
      if (request !== seq) return;
      console.warn('Gallery:',error);
      if (layer !== 0) {
        mode = 0;
        await renderView();
        if (request + 1 === seq && !tools.hidden) {
          notice('Geometry unavailable. Showing RGB.');
          timer = setTimeout(() => notice(), 3000);
        }
      } else {
        posterOnly();
        viewer = null;
        stage.querySelector('.scene-image').src = 'images/gallery/' + file + '.webp?v=2';
      }
    }
  }
  modes.forEach((button,i) => button.addEventListener('click', () => {
    mode = i;
    renderView();
  }));
  out.onclick = async () => (await viewer).zoom(8);
  zoomIn.onclick = async () => (await viewer).zoom(-8);
  reset.onclick = async () => (await viewer).reset();
  canvas.addEventListener('pointerdown', () => notice());
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    posterOnly();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    viewer = null;
    renderView();
  });
  // A few pixels of the stage may peek out below the scene index.
  // Start WebGL only when the visitor actually reaches the panorama.
  let enter;
  new IntersectionObserver((entries, observer) => {
    clearTimeout(enter);
    if (entries[entries.length-1].intersectionRatio < .15) return;
    enter = setTimeout(() => {
      near = true;
      observer.disconnect();
      renderView();
    }, 140);
  }, {threshold:.15}).observe(stage);

  function selectScene(i) {
    if (i === index) return;
    index = i;
    const scene = scenes[i];
    buttons.forEach((button,j) => button.setAttribute('aria-pressed', String(i === j)));
    figure.setAttribute('aria-labelledby', buttons[i].id);
    posterOnly();
    renderView();

    const image = stage.querySelector('.scene-image');
    image.alt = scene.alt;
    image.fetchPriority = 'low';
    image.src = 'images/gallery/' + scene.key + '-small.webp';
  }

  const buttons = scenes.map(({key,name}, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'scene-' + key;
    button.title = 'VistaSim v0.1.0 · Scene ' + key.split('-').at(-1);
    button.setAttribute('aria-controls', figure.id);
    button.textContent = name;
    button.addEventListener('click', () => selectScene(i));
    list.append(button);
    return button;
  });
  list.addEventListener('keydown', event => {
    if (event.metaKey || event.altKey || event.ctrlKey) return;
    const i = buttons.indexOf(event.target);
    const target = {ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:-1}[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = (target + buttons.length) % buttons.length;
    buttons[next].focus({preventScroll:true});
    selectScene(next);
  });
  selectScene(0);
})();
