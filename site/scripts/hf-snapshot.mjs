#!/usr/bin/env node
/**
 * Save a snapshot of your public Hugging Face models and datasets
 * to src/data/huggingface-snapshot.json.
 *
 *   npm run hf
 *
 * The build always tries the live Hub API first; this snapshot is only the
 * fallback used when huggingface.co can't be reached during a build. Refresh it
 * now and then so the fallback isn't too stale. The username comes from the
 * Hugging Face link in src/data/profile.json → socials.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const profile = JSON.parse(readFileSync(new URL('src/data/profile.json', root), 'utf8'));
const link = profile.socials.find((s) => s.url.includes('huggingface.co'));
if (!link) {
  console.error('No Hugging Face link in src/data/profile.json → socials.');
  process.exit(1);
}
const user = new URL(link.url).pathname.split('/').filter(Boolean)[0];

const snapshot = { user, fetchedAt: new Date().toISOString() };
for (const kind of ['models', 'datasets']) {
  const url = `https://huggingface.co/api/${kind}?author=${encodeURIComponent(user)}&full=true&limit=100`;
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    console.error(`${kind}: HTTP ${res.status} from ${url}`);
    process.exit(1);
  }
  snapshot[kind] = await res.json();
  console.log(`${kind}: ${snapshot[kind].length}`);
}

const out = fileURLToPath(new URL('src/data/huggingface-snapshot.json', root));
writeFileSync(out, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`Saved ${out}`);

