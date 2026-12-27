// Copies public Google Photos albums into photos/ and lists them in photos/albums.json.
//
//   1. In Google Photos, open an album, choose Share, then Create link.
//   2. Add it to tools/albums.txt as:  https://photos.app.goo.gl/xxxx  Sicily
//   3. npm install --no-save sharp && node tools/photos.mjs
//
// Photos are re-encoded, so location and camera details are dropped.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const PER_ALBUM = Number(process.env.PER_ALBUM || 24);
const root = new URL('../', import.meta.url);
const list = (await readFile(new URL('tools/albums.txt', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
const albums = [];

for (const line of list) {
  const [link, ...words] = line.split(/\s+/);
  const title = words.join(' ');
  if (!title || !/^https:\/\/(photos\.app\.goo\.gl|photos\.google\.com\/share)\//.test(link)) throw new Error(`Expected "<Google Photos link> <title>", got: ${line}`);
  const res = await fetch(link);
  const html = await res.text();
  // Each item in the page's data looks like ["<id>",["https://lh3.googleusercontent.com/pw/...",<w>,<h>
  const found = [...html.matchAll(/\["(https:\/\/lh3\.googleusercontent\.com\/pw\/[\w-]+)",(\d+),(\d+)/g)];
  const urls = [...new Set(found.map((m) => m[1]))].slice(0, PER_ALBUM);
  if (!res.ok || !urls.length) throw new Error(`No photos found at ${link}. Is link sharing on?`);

  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const dir = new URL(`photos/${slug}/`, root);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const photos = [];
  for (const [i, url] of urls.entries()) {
    const img = await fetch(`${url}=w1800-h1800`);
    if (!img.ok) throw new Error(`Could not download photo ${i + 1} of ${title}`);
    const data = Buffer.from(await img.arrayBuffer());
    const n = String(i + 1).padStart(2, '0');
    const big = await sharp(data).rotate().webp({ quality: 80 }).toFile(fileURLToPath(new URL(`${n}.webp`, dir)));
    await sharp(data).rotate().resize({ height: 460 }).webp({ quality: 74 }).toFile(fileURLToPath(new URL(`${n}-s.webp`, dir)));
    photos.push({ small: `photos/${slug}/${n}-s.webp`, large: `photos/${slug}/${n}.webp`, w: big.width, h: big.height });
  }
  albums.push({ title, photos });
  console.log(`${title}: ${photos.length} photos`);
}
await writeFile(new URL('photos/albums.json', root), JSON.stringify(albums, null, 1) + '\n');
