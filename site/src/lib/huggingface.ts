/**
 * Your public Hugging Face models and datasets, loaded at build time.
 *
 * The build calls the public Hub API (no token: public repos only). If the API
 * can't be reached, it falls back to src/data/huggingface-snapshot.json, which
 * `npm run hf` refreshes. Visitors never call Hugging Face: the section is plain
 * HTML, refreshed whenever the site is rebuilt.
 */
import profile from '../data/profile.json';
import snapshot from '../data/huggingface-snapshot.json';

export const HF_KINDS = ['models', 'datasets'] as const;
export type HfKind = (typeof HF_KINDS)[number];

export interface HfRepo {
  kind: HfKind;
  id: string; // "owner/name"
  title: string;
  url: string;
  description?: string;
  task?: string; // e.g. "Text generation"
  license?: string; // e.g. "apache-2.0"
  size?: string; // datasets, e.g. "1K–10K rows"
  languages: string[];
  tags: string[];
  library?: string; // models, e.g. "transformers"
  downloads: number;
  likes: number;
  updated: Date;
}

export interface HfData {
  user: string;
  profileUrl: string;
  source: 'live' | 'snapshot';
  /** Every public repo of each kind, newest first (the section shows the first few). */
  repos: Record<HfKind, HfRepo[]>;
  /** Hub search page listing all of the user's repos of a kind. */
  listUrl: Record<HfKind, string>;
}

type Raw = Record<string, any>;

/** Username from the Hugging Face link in profile.json → socials. */
const hfLink = profile.socials.find((s) => s.url.includes('huggingface.co'));
export const hfUser = hfLink ? new URL(hfLink.url).pathname.split('/').filter(Boolean)[0] : undefined;

// Hub tags that describe hosting/format, not the repo itself
const NOISE = /^(region|format|library|modality|size_categories|task_categories|task_ids|language|license|arxiv|doi|endpoints_compatible|autotrain_compatible|text-generation-inference|base_model|dataset):?/;

const humanize = (s: string) => s.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const fromTags = (tags: string[] = [], prefix: string) =>
  tags.filter((t) => t.startsWith(prefix)).map((t) => t.slice(prefix.length));

/** "1K<n<10K" → "1K–10K rows" */
const sizeLabel = (s?: string) => {
  if (!s) return undefined;
  const m = s.match(/^(\w+)<n<(\w+)$/);
  if (m) return `${m[1]}–${m[2]} rows`;
  return s.replace(/^n</, 'under ').replace(/^n>/, 'over ') + ' rows';
};

/**
 * The Hub's description is the card text, flattened. Tidy it into a short summary:
 * up to ~260 characters, ending at the last full sentence when there is one, else
 * at a word boundary with "…". (No sentence splitting: abbreviations like "e.g."
 * would break it.)
 */
function cleanDescription(text: string | undefined, title: string) {
  if (!text) return undefined;
  // Drop the card's heading: a short first line with no sentence ending
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length > 1 && lines[0].length < 100 && !/[.!?]$/.test(lines[0])) lines.shift();
  let t = lines.join(' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/…?\s*See the full description on the (dataset|model) page:.*$/i, '').trim();
  if (t.toLowerCase().startsWith(title.toLowerCase())) t = t.slice(title.length).trim();
  if (!t) return undefined;
  const MAX = 260;
  if (t.length <= MAX) return t;
  const cut = t.slice(0, MAX);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (end > 120) return cut.slice(0, end + 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:(\s]+$/, '') + '…';
}

function normalise(kind: HfKind, r: Raw): HfRepo {
  const card: Raw = r.cardData ?? {};
  const name = String(r.id).split('/').pop()!;
  const title = card.pretty_name ?? card.title ?? name;
  const tags: string[] = r.tags ?? [];
  const task = r.pipeline_tag ?? card.task_categories?.[0] ?? fromTags(tags, 'task_categories:')[0];
  const ownTags: string[] = (card.tags ?? tags.filter((t) => !NOISE.test(t) && !t.includes(':'))).slice(0, 6);
  const path = kind === 'models' ? r.id : `${kind}/${r.id}`;
  return {
    kind,
    id: r.id,
    title,
    url: `https://huggingface.co/${path}`,
    description: cleanDescription(r.description ?? card.description, title),
    task: task ? humanize(task) : undefined,
    license: card.license ?? fromTags(tags, 'license:')[0],
    size: sizeLabel(card.size_categories?.[0] ?? fromTags(tags, 'size_categories:')[0]),
    languages: [card.language ?? fromTags(tags, 'language:')].flat().filter(Boolean),
    tags: ownTags,
    library: r.library_name,
    downloads: r.downloads ?? 0,
    likes: r.likes ?? 0,
    updated: new Date(r.lastModified ?? r.createdAt ?? Date.now()),
  };
}

const byUpdated = (a: HfRepo, b: HfRepo) => b.updated.valueOf() - a.updated.valueOf();

async function load(): Promise<HfData | undefined> {
  if (!hfUser) return undefined;
  let raw: Record<HfKind, Raw[]>;
  let source: HfData['source'] = 'live';
  try {
    const lists = await Promise.all(
      HF_KINDS.map(async (kind) => {
        const res = await fetch(`https://huggingface.co/api/${kind}?author=${encodeURIComponent(hfUser)}&full=true&limit=100`, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`${kind}: HTTP ${res.status}`);
        return (await res.json()) as Raw[];
      }),
    );
    raw = { models: lists[0], datasets: lists[1] };
  } catch (err) {
    console.warn(`[huggingface] Hub API unavailable (${(err as Error).message}); using src/data/huggingface-snapshot.json`);
    raw = snapshot as unknown as Record<HfKind, Raw[]>;
    source = 'snapshot';
  }
  const repos = Object.fromEntries(
    HF_KINDS.map((k) => [k, (raw[k] ?? []).filter((r) => !r.private && !r.disabled).map((r) => normalise(k, r)).sort(byUpdated)]),
  ) as Record<HfKind, HfRepo[]>;
  const listUrl = Object.fromEntries(HF_KINDS.map((k) => [k, `https://huggingface.co/${k}?author=${encodeURIComponent(hfUser)}`])) as Record<HfKind, string>;
  return { user: hfUser, profileUrl: `https://huggingface.co/${hfUser}`, source, repos, listUrl };
}

// One fetch per build, however many pages ask.
let cached: Promise<HfData | undefined> | undefined;
export const getHuggingFace = () => (cached ??= load());
