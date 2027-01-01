// Run with Node and sharp from the page worktree when source images or their order change.
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
process.chdir(path.resolve(__dirname, '..'));

async function sheet(paths, out, columns, width, height, quality) {
  const tiles = await Promise.all(paths.map(async (file,i) => ({
    input: await sharp(file).resize(width,height).png().toBuffer(),
    left: i % columns * width, top: Math.floor(i / columns) * height
  })));
  const create = {width: width * columns, height: height * Math.ceil(paths.length / columns),
                  channels: 3, background: '#111'};
  await sharp({create}).composite(tiles).webp({quality, effort: 5}).toFile(out);
}

async function build() {
  const ids = [...fs.readFileSync('dataset.js','utf8').matchAll(/^\s*\["(\d{3})",/gm)].map(m => m[1]);
  if (!ids.length || new Set(ids).size !== ids.length) throw Error('Invalid scene list');
  // Both gallery page sizes are multiples of six. Name each strip after its scenes.
  for (let i=0; i+6<=ids.length; i+=6) {
    const row = ids.slice(i,i+6);
    await sheet(row.map(id => 'images/scenes/'+id+'.webp'),
      'images/scenes/row-'+row.join('-')+'.webp',6,424,265,79);
  }
  // Preserve the WebGL cube face order and use square tiles.
  for (const [, key] of fs.readFileSync('gallery.js','utf8').matchAll(/key:'(vistasim-\d+)'/g)) {
    const name = 'assets/gallery/'+key;
    await sheet(['px','nx','py','ny','pz','nz'].map(face=>name+'-'+face+'.webp'),
      name+'-quick.webp',3,384,384,72);
    await sharp('images/gallery/'+key+'.webp').resize(720).webp({quality:78}).toFile('images/gallery/'+key+'-small.webp');
  }
  for(const pose of ['room','toward','close','linen']) {
    const name='assets/bedroom/'+pose;
    await sharp(name+'-cr6.webp').resize(200).webp({quality:84}).toFile(name+'-thumb.webp');
  }
}
build().catch(e=>{console.error(e);process.exitCode=1});
