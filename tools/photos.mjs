// Builds the photo timeline: copies chosen photos from shared Google Photos
// albums into photos/ and lists them, newest stop first, in photos/albums.json.
//
//   npm install --no-save sharp && node tools/photos.mjs
//
// It reads tools/albums.json. The album links are shown on the page, so only list
// albums whose every photo can be public:
//
//   [{ "title": "Salta, Argentina",
//      "links": [{ "url": "https://photos.app.goo.gl/xxxx", "label": "optional" }],
//      "pick": { "<end of the photo's id>": "Alt text", ... } }]
//
// Leave out "pick" to list an album's photo ids. Dates come from Google Photos.
// Photos are re-encoded, so location and camera details are dropped.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = new URL('../', import.meta.url);
const stops = JSON.parse(await readFile(new URL('tools/albums.json', root), 'utf8'));
const ITEM = /\["(AF1Qip[\w-]+)",\["(https:\/\/lh3\.googleusercontent\.com\/[^"]+)",\d+,\d+.*?\],(\d{12,13}),"[^"]*",(-?\d+),\d{12,13}/gs;
const month = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

async function readAlbum(link) {
  if (!/^https:\/\/(photos\.app\.goo\.gl|goo\.gl\/photos|photos\.google\.com\/share)\//.test(link)) throw new Error(`Not a Google Photos link: ${link}`);
  const res = await fetch(link);
  const html = await res.text();
  const items = new Map();
  for (const [, id, url, taken, offset] of html.matchAll(ITEM)) items.set(id, { id, url, taken: Number(taken) + Number(offset) });
  if (!res.ok || !items.size) throw new Error(`No photos found at ${link}. Is link sharing on?`);
  return [...items.values()];
}

const albums = [];
for (const { title, links, pick } of stops) {
  const all = (await Promise.all(links.map((l) => readAlbum(l.url)))).flat();
  if (!pick) {
    console.log(`${title}:`);
    for (const p of all) console.log(`  ${p.id.slice(-10)}  ${new Date(p.taken).toISOString().slice(0, 10)}  ${p.url}=w600`);
    continue;
  }
  const slug = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const dir = new URL(`photos/${slug}/`, root);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const photos = [];
  for (const [id, alt] of Object.entries(pick)) {
    const item = all.find((p) => p.id.endsWith(id));
    if (!item) throw new Error(`${title}: no photo ends in ${id}`);
    const res = await fetch(`${item.url}=w1600-h1600`);
    if (!res.ok) throw new Error(`${title}: could not download ${id}`);
    const data = Buffer.from(await res.arrayBuffer());
    const n = String(photos.length + 1).padStart(2, '0');
    const save = (img, name) => img.toFile(fileURLToPath(new URL(name, dir)));
    const big = await save(sharp(data).rotate().webp({ quality: 76 }), `${n}.webp`);
    await save(sharp(data).rotate().resize({ height: 440 }).webp({ quality: 72 }), `${n}-s.webp`);
    photos.push({ small: `photos/${slug}/${n}-s.webp`, large: `photos/${slug}/${n}.webp`, w: big.width, h: big.height, alt });
  }
  const times = all.map((p) => p.taken);
  let from = month(Math.min(...times));
  const to = month(Math.max(...times));
  if (from !== to && from.slice(-4) === to.slice(-4)) from = from.slice(0, 3);
  albums.push({ title, when: from === to ? from : `${from} – ${to}`, latest: Math.max(...times), links, photos });
  console.log(`${title}, ${albums.at(-1).when}: ${photos.length} photos`);
}
if (albums.length) {
  albums.sort((a, b) => b.latest - a.latest);
  await writeFile(new URL('photos/albums.json', root), JSON.stringify(albums.map(({ latest, ...a }) => a), null, 1) + '\n');
}
