// Source: VistaSim-Dataset v0.1.0. IDs refer to the published scene folders.
// ID, name, source, room type, object count, size in bytes, demo, capture ID.
(() => {
  const rooms = [
    ["062","Kitchen and Dining Area with Lace Curtains","ARKitScenes","kitchen",455,586703069,false,"47331654"],
    ["048","Deep Blue Headboard Wall","ARKitScenes","bedroom",174,396256116,false,"45662943"],
    ["005","Living and Dining Room","ARKitScenes","living dining room",335,316327107,false,"41159541"],
    ["054","Bathroom","ARKitScenes","bathroom",102,251958402,false,"47115469"],
    ["042","Living Room","ARKitScenes","living room",292,228979467,false,"45260905"],
    ["018","Kitchen","ARKitScenes","kitchen",162,199741909,true,"42897501"],
    ["070","Glass Dining Table and Red Flowers","ARKitScenes","open plan living kitchen",400,740920981,true,"47333493"],
    ["036","Piano Room with a Fireplace and Christmas Tree","ARKitScenes","living room",788,782236405,false,"43649382"],
    ["103","Display Cabinet and Graduation Cap","ScanNet","office",320,378905890,true,"scene0700_02"],
    ["067","Twin Beds and Desk","ARKitScenes","bedroom",198,616658405,false,"47332886"],
    ["087","Living Room","ARKitScenes","living room",180,277983765,false,"48458472"],
    ["061","Sideboard and Holiday Decorations","ARKitScenes","living dining room",364,592151900,false,"47331644"],
    ["019","Kitchen","ARKitScenes","kitchen",159,203414657,false,"42897528"],
    ["032","Wall Lamps and Rose Bedspread","ARKitScenes","bedroom",121,290891528,false,"42899612"],
    ["049","Living Room","ARKitScenes","living room",98,248673413,false,"45662987"],
    ["083","Mirrored Wardrobe and Whiteboard","ARKitScenes","bedroom office",288,581167281,false,"47895355"],
    ["003","Kitchen with a Patterned Rug","ARKitScenes","kitchen",533,461735816,false,"41159525"],
    ["091","Meeting Room","ScanNet","meeting room",106,220192314,false,"scene0169_01"],
    ["044","Fireplace and Full-Height Doors","ARKitScenes","living room",238,388756336,false,"45260993"],
    ["016","Twin Room with a Red Carpet","ARKitScenes","bedroom",210,288979807,false,"42446517"],
    ["006","Telescope and Wall of Books","ARKitScenes","living room",846,813259105,false,"41159572"],
    ["029","Kitchen Island and Entry Stairs","ARKitScenes","open plan living kitchen",545,595971624,false,"42898849"],
    ["095","Toy Cabinet and Children's Chairs","ScanNet","playroom",203,373661334,false,"scene0568_02"],
    ["014","Living Room","ARKitScenes","living room",253,232401664,false,"42446151"],
    ["053","Kitchen","ARKitScenes","kitchen",270,337258056,false,"47115460"],
    ["009","Bedroom with a Swivel Chair and Wardrobe","ARKitScenes","bedroom",320,422544158,false,"42445031"],
    ["057","Deep Blue TV Wall and Corner Sofa","ARKitScenes","living room",158,309841561,false,"47204578"],
    ["079","Dark Brown Sectional Sofa","ARKitScenes","open plan living kitchen",502,810022152,false,"47430468"],
    ["037","Home Office","ARKitScenes","home office",440,233078902,false,"44358436"],
    ["093","Twin Guest Room","ScanNet","bedroom",108,262232328,false,"scene0435_02"],
    ["008","Cooktop and Stainless Steel Backsplash","ARKitScenes","kitchen",360,432604756,false,"42444976"],
    ["012","Children's Tent and Toy Shelves","ARKitScenes","children bedroom",91,197304282,false,"42446056"],
    ["055","TV Stand and Two Sofas","ARKitScenes","living room",156,331197938,false,"47115525"],
    ["072","Vase and Dried Flowers by the Window","ARKitScenes","bedroom",139,236534436,false,"47333932"],
    ["033","Wall Lamps and Gray Sofa","ARKitScenes","open plan living kitchen",210,295492747,false,"42899714"],
    ["099","Framed Art and TV Wall","ScanNet","lounge",82,62647111,false,"scene0647_00"],
    ["001","Double Roller Blinds and Glass Dining Table","ARKitScenes","living dining room",222,274698641,false,"41125700"],
    ["002","Bathroom","ARKitScenes","bathroom",75,82869929,false,"41125760"],
    ["004","Red Entryway with Checkerboard Flooring","ARKitScenes","entryway",246,296623337,false,"41159530"],
    ["007","Living Room with a Dark Leather Sofa","ARKitScenes","living room",205,248522741,false,"41254432"],
    ["010","Stair Hall","ARKitScenes","dining room",304,495071011,false,"42445984"],
    ["011","Five-Burner Kitchen with Wooden Counters","ARKitScenes","kitchen",302,343502628,false,"42446049"],
    ["013","Curved Island and Wooden Cabinets","ARKitScenes","open plan living kitchen",443,420556442,false,"42446103"],
    ["015","Bedroom","ARKitScenes","bedroom",100,138018770,false,"42446167"],
    ["017","Open-Plan Living, Dining and Kitchen Area","ARKitScenes","open plan living kitchen",209,249222976,false,"42446541"],
    ["020","Two Sofas and String Lights around Picture Frames","ARKitScenes","open plan living kitchen",221,395458351,false,"42897538"],
    ["021","Fir Tree and Toy Chest","ARKitScenes","living room",131,306635514,false,"42897647"],
    ["022","Woodwork and Dressing Table","ARKitScenes","bedroom",289,459735700,false,"42897688"],
    ["023","Wooden Window and Crib","ARKitScenes","bedroom",220,469298048,false,"42897692"],
    ["024","Open-Plan Living, Dining and Kitchen Area","ARKitScenes","open plan living kitchen",248,232708122,false,"42898163"],
    ["025","Christmas Tree and Twin Arches around the TV","ARKitScenes","living room",168,341935913,false,"42898508"],
    ["026","Kitchen","ARKitScenes","kitchen",234,204101456,false,"42898527"],
    ["027","Pine Wardrobe and Five-Arm Chandelier","ARKitScenes","bedroom",206,379847144,false,"42898544"],
    ["028","Bedroom with a Home Theater","ARKitScenes","bedroom",112,193374998,false,"42898581"],
    ["030","Double Curtains and Corner Sofa","ARKitScenes","living room",129,278437033,false,"42898869"],
    ["031","Wooden Spiral Staircase and Holiday Tree","ARKitScenes","open plan living kitchen",289,438646077,false,"42899461"],
    ["034","Bedroom Vanity and Bathroom","ARKitScenes","bedroom",102,178072311,false,"42899734"],
    ["035","Open-Plan Living, Dining and Kitchen Area","ARKitScenes","open plan living kitchen",470,690536304,false,"42899935"],
    ["038","Workspace with a Poster Wall","ARKitScenes","bedroom office",235,386230069,false,"44358442"],
    ["039","Center Island and Metal Bucket","ARKitScenes","open plan living kitchen",401,521719150,false,"44358499"],
    ["040","Bedroom with a Drying Rack","ARKitScenes","bedroom",111,191756047,false,"44358582"],
    ["041","Pink Walls and Wooden Floor","ARKitScenes","bedroom",128,226486193,false,"45260856"],
    ["043","Dining Room","ARKitScenes","dining room",120,189790396,false,"45260928"],
    ["045","Kitchen with Wooden Counters","ARKitScenes","kitchen",232,278678948,false,"45261121"],
    ["046","Bedroom","ARKitScenes","bedroom",112,104796328,false,"45261575"],
    ["047","Kitchen with Herringbone Flooring","ARKitScenes","kitchen",285,433984584,false,"45662924"],
    ["050","Glass Door with a Wooden Grid","ARKitScenes","entryway",182,345668383,false,"45663105"],
    ["051","Living Room","ARKitScenes","living room",141,283203922,false,"45663154"],
    ["052","Kitchen with Wooden Beams and a Checkered Rug","ARKitScenes","kitchen",222,297583772,false,"45663164"],
    ["056","Round Table and Blinds","ARKitScenes","living dining room",253,288977249,false,"47204552"],
    ["058","Living Room with Floor-to-Ceiling Windows","ARKitScenes","living room",126,221665395,false,"47204607"],
    ["059","Dining Table and TV Stand","ARKitScenes","living dining room",167,285742861,false,"47331262"],
    ["060","Bedroom","ARKitScenes","bedroom",80,212239182,false,"47331331"],
    ["063","Plaid Bedding","ARKitScenes","bedroom",314,451661839,false,"47331661"],
    ["064","Living Room with Picture Frames and Wooden Stairs","ARKitScenes","living room",267,429651950,false,"47331972"],
    ["065","Wreath and Display Shelves","ARKitScenes","bedroom",183,331669284,false,"47331990"],
    ["066","Two-Flight Wooden Stairs and Restroom","ARKitScenes","stairwell",238,366641789,false,"47332005"],
    ["068","Rattan Cabinet and Plants by the Window","ARKitScenes","studio apartment",193,602461813,false,"47333436"],
    ["069","Studio Apartment","ARKitScenes","studio apartment",212,341477602,false,"47333457"],
    ["071","Storage Room with a Folding Table and Aluminum Ladder","ARKitScenes","storage room",392,499003275,false,"47333918"],
    ["073","Open-Plan Living, Dining and Kitchen Area","ARKitScenes","open plan living kitchen",311,368345423,false,"47334096"],
    ["074","Sheer Curtains and Parquet Flooring","ARKitScenes","kitchen",230,426904817,false,"47334254"],
    ["075","Magenta Cushions and Curtains","ARKitScenes","living room",167,644467911,false,"47334362"],
    ["076","Orange Curtains and Posters","ARKitScenes","kitchen",308,425127385,false,"47334380"],
    ["077","Bathroom","ARKitScenes","bathroom",132,146301119,false,"47430051"],
    ["078","Bathroom","ARKitScenes","bathroom",149,242964811,false,"47430422"],
    ["080","Bookcase and Plush Snake","ARKitScenes","bedroom",165,317436120,false,"47430475"],
    ["081","Fish Tank, Sideboard and Dining Table for Eight","ARKitScenes","living dining room",372,539171166,false,"47669959"],
    ["082","Bedroom and Workspace","ARKitScenes","bedroom office",175,280575760,false,"47895350"],
    ["084","Home Office","ARKitScenes","home office",242,322487515,false,"47895371"],
    ["085","Built-In TV and Bookshelves","ARKitScenes","open plan living kitchen",210,245926487,false,"47895732"],
    ["086","Wall Art and Sofa by the Window","ARKitScenes","living room",303,425799849,false,"48018632"],
    ["088","Office Area","ScanNet","dining room",56,137354544,false,"scene0081_02"],
    ["089","Double Sinks and Dispensers","ScanNet","bathroom",70,150936775,false,"scene0086_02"],
    ["090","Kitchen","ScanNet","kitchen",198,217698327,false,"scene0149_00"],
    ["092","Mailroom","ScanNet","mailroom",1110,294444396,false,"scene0304_00"],
    ["094","Wood Paneling between Windows","ScanNet","classroom",499,343775744,false,"scene0500_00"],
    ["096","Mail Sorter and Copier","ScanNet","mailroom",338,459467432,false,"scene0593_00"],
    ["097","Recreation Room with a Brick Fireplace","ScanNet","common room",78,174901133,false,"scene0616_01"],
    ["098","Attic Bedroom","ScanNet","attic bedroom",120,305882135,false,"scene0629_01"],
    ["100","Mesh Chairs and Workstations","ScanNet","office",187,341110877,false,"scene0663_00"],
    ["101","Paper Cutting Table and Picture Frames","ScanNet","workroom",93,166614536,false,"scene0685_00"],
    ["102","Bedroom","ScanNet","bedroom",138,293993737,false,"scene0699_00"]
  ].map(([id, name, source, type, objects, bytes, demo, capture]) =>
    ({id, name, source, type, objects, bytes, demo, capture}));
  const section = document.querySelector('#dataset');
  const hub = 'https://huggingface.co/datasets/VistaSim/VistaSim-Dataset';
  const grid = section.querySelector('.catalog-grid');
  const all = section.querySelector('.catalog-all');
  const search = section.querySelector('input');
  const empty = section.querySelector('.catalog-zero');
  const status = section.querySelector('[role=status]');
  const [prev,next] = section.querySelectorAll('.catalog-pager button');
  const detail = document.querySelector('#scene-detail');
  const item = name => detail.querySelector('.room-' + name);
  const narrow = matchMedia('(max-width:1100px)');
  let selection = rooms, page = 0, current = 0;
  const perPage = () => narrow.matches ? 12 : 18;
  const shortNames = {
    '036': 'Library', '061': 'Dining room',
    '070': 'Dining room', '088': 'Office', '103': 'Display room',
    'children bedroom': 'Kids’ room', 'open plan living kitchen': 'Open kitchen',
    'living dining room': 'Living & dining', 'studio apartment': 'Studio',
    'bedroom office': 'Bed & study'
  };
  const label = room => shortNames[room.id] || shortNames[room.type] ||
    room.type[0].toUpperCase() + room.type.slice(1);

  // One request per six cards on full pages. Filtered results use single thumbnails.
  const stripSize = 6;
  function stripAt(offset) {
    return 'images/scenes/row-' + rooms.slice(offset,offset+stripSize).map(r=>r.id).join('-') + '.webp';
  }
  function thumbnail(img, room, index) {
    const single = () => {
      img.style.removeProperty('object-position');
      img.src = 'images/scenes/' + room.id + '-sm.webp';
    };
    const slot = index % stripSize;
    if (selection !== rooms || index-slot+stripSize > rooms.length) return single();
    img.addEventListener('error', single, {once:true});
    img.style.objectPosition = (slot * 100 / (stripSize - 1)) + '% center';
    img.src = stripAt(index-slot);
  }

  // Warm only the adjacent page on intent. Reuse the browser's image cache.
  function preparePage(direction) {
    if (navigator.connection?.saveData || selection !== rooms) return;
    const count = perPage(), start = (page + direction) * count;
    if (start < 0 || start >= rooms.length) return;
    for (let i = start; i < Math.min(start+count, rooms.length); i += stripSize) {
      const img = new Image();
      img.fetchPriority = 'low';
      img.src = i+stripSize <= rooms.length ? stripAt(i) : 'images/scenes/'+rooms[i].id+'-sm.webp';
    }
  }
  for (const [button,direction] of [[next,1],[prev,-1]]) {
    for (const event of ['pointerenter','focus']) {
      button.addEventListener(event, () => preparePage(direction));
    }
  }

  function render() {
    const count = perPage(), start = page * count;
    const slice = selection.slice(start,start+count);
    grid.replaceChildren(...slice.map((room,i) => {
      const card = document.createElement('button');
      card.className = 'catalog-card';
      card.setAttribute('aria-label','Scene ' + room.id + ' · ' + room.name);
      card.setAttribute('aria-haspopup','dialog');
      card.title = room.name;
      card.innerHTML = '<img alt="" loading="lazy" decoding="async" width="420" height="263">' +
        '<span class="catalog-label"><b></b><span></span></span>';
      const img = card.querySelector('img');
      if (page || search.value || location.hash === '#dataset') img.fetchPriority = 'high';
      thumbnail(img, room, start+i);
      card.querySelector('b').textContent = room.id;
      card.querySelector('.catalog-label span').textContent = label(room);
      card.addEventListener('click', () => show(start+i));
      return card;
    }));
    empty.hidden = !!selection.length;
    prev.disabled = !start;
    next.disabled = start + count >= selection.length;
    status.textContent = selection.length ? (start+1) + '–' + (start+slice.length) + ' of ' + selection.length : '0 scenes';
  }

  function refresh() {
    const query = search.value.trim().toLowerCase();
    const sceneId = query.match(/^(?:scene[ _-]*)?(\d{1,6})$/);
    const terms = query.split(/\s+/);
    selection = !query ? rooms : rooms.filter(room => {
      if (sceneId) return Number(room.id) === Number(sceneId[1]);
      const text = [room.name,label(room),room.type,room.source,room.capture,'scene_000'+room.id].join(' ').toLowerCase();
      return terms.every(term => text.includes(term));
    });
    page = 0;
    render();
  }
  function flip(direction) {
    page += direction;
    render();
    if (grid.getBoundingClientRect().top < 0) section.scrollIntoView({block:'start'});
  }
  prev.onclick = () => flip(-1);
  next.onclick = () => flip(1);
  function clearSearch() {
    search.value = '';
    refresh();
  }
  all.onclick = clearSearch;
  empty.querySelector('button').onclick = () => { clearSearch(); search.focus(); };
  search.oninput = refresh;
  narrow.addEventListener('change', () => { page = 0; render(); });

  // Cover the previous detail image with the cached thumbnail while HD loads.
  const preview = item('preview'), quick = item('quick');
  preview.addEventListener('load', () => { quick.hidden = true; });
  function show(index) {
    current = (index + selection.length) % selection.length;
    const room = selection[current];
    const folder = 'scenes/scene_000' + room.id;
    item('number').textContent = 'Scene ' + room.id + '  ·  ' + (current+1) + ' / ' + selection.length;
    const thumb = grid.children[current - page * perPage()]?.querySelector('img');
    quick.hidden = !thumb?.naturalWidth;
    if (!quick.hidden) {
      quick.style.objectPosition = thumb.style.objectPosition;
      quick.src = thumb.currentSrc;
    }
    preview.alt = 'Reconstruction preview of ' + room.name;
    preview.src = 'images/scenes/' + room.id + '.webp';
    if (preview.complete && preview.naturalWidth) quick.hidden = true;
    detail.querySelector('h3').textContent = room.name;
    item('meta').textContent = room.objects + ' objects  ·  ' + Math.round(room.bytes / 1e6) + ' MB';
    item('files').href = hub + '/tree/main/' + folder;
    item('model').href = hub + '/blob/main/previews/scene_000' + room.id + '.glb';
    item('prev').disabled = item('next').disabled = selection.length === 1;
    item('copy').textContent = 'Copy download command';
    item('command').hidden = true;
    item('command').value = 'hf download VistaSim/VistaSim-Dataset --repo-type dataset --local-dir ./VistaSim-Dataset --include "' + folder + '/*"';
    const pano = document.getElementById('scene-vistasim-' + room.id);
    item('pano').hidden = !pano;
    item('pano').onclick = () => {
      detail.close();
      pano.click();
      location.hash = 'gallery';
      pano.focus({preventScroll:true});
      document.getElementById('gallery').scrollIntoView({block:'start'});
    };
    if (!detail.open) detail.showModal();
  }
  item('copy').onclick = async () => {
    const field = item('command'), text = field.value;
    try {
      await navigator.clipboard.writeText(text);
      if (field.value === text) item('copy').textContent = 'Command copied';
    } catch {
      if (field.value !== text) return;
      field.hidden = false;
      field.select();
    }
  };
  item('prev').onclick = () => show(current-1);
  item('next').onclick = () => show(current+1);
  item('close').onclick = () => detail.close();
  detail.addEventListener('click', e => {
    if (e.target !== detail) return;
    const {left,right,top,bottom} = detail.getBoundingClientRect();
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) detail.close();
  });
  detail.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft') show(current-1);
    if (e.key === 'ArrowRight') show(current+1);
  });
  render();
})();
