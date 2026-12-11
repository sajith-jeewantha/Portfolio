/**
 * Rehype plugin: turns a Markdown line like
 *
 *   ▶ **Watch:** [Video title](https://www.youtube.com/watch?v=ID) — Channel (year).
 *
 * into a video card: the YouTube thumbnail with a play button, and the original
 * line underneath as the caption. The thumbnail links to YouTube, so it works
 * without JavaScript; VideoEmbeds.astro swaps in the player when it is clicked.
 */

const YOUTUBE = /^https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?(?:[^#]*&)?v=|youtu\.be\/)([\w-]{11})/;

const text = (node) =>
  node.type === 'text' ? node.value : (node.children ?? []).map(text).join('');

function findLink(node) {
  if (node.type === 'element' && node.tagName === 'a' && YOUTUBE.test(String(node.properties?.href ?? ''))) return node;
  for (const child of node.children ?? []) {
    const found = findLink(child);
    if (found) return found;
  }
  return undefined;
}

function toCard(p) {
  const first = p.children[0];
  if (!first || first.type !== 'text' || !first.value.trimStart().startsWith('▶')) return undefined;
  const link = findLink(p);
  if (!link) return undefined;

  const href = String(link.properties.href);
  const id = href.match(YOUTUBE)[1];
  const title = text(link).trim();
  // The caption is the original line without its leading "▶ ".
  const caption = [{ ...first, value: first.value.replace(/^\s*▶\s*/, '') }, ...p.children.slice(1)];

  return {
    type: 'element',
    tagName: 'figure',
    properties: { className: ['video-card', 'not-prose'], dataVideo: id, dataTitle: title },
    children: [
      {
        type: 'element',
        tagName: 'a',
        properties: {
          href,
          className: ['video-thumb'],
          target: '_blank',
          rel: ['noopener'],
          ariaLabel: `Play video: ${title}`,
        },
        children: [
          {
            type: 'element',
            tagName: 'img',
            // hqdefault exists for every video; it is 4:3, and the card crops it to 16:9
            properties: {
              src: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
              alt: '',
              width: 480,
              height: 360,
              loading: 'lazy',
              decoding: 'async',
            },
            children: [],
          },
          { type: 'element', tagName: 'span', properties: { className: ['video-play'], ariaHidden: 'true' }, children: [] },
          { type: 'element', tagName: 'span', properties: { className: ['video-badge'], ariaHidden: 'true' }, children: [{ type: 'text', value: 'YouTube' }] },
        ],
      },
      { type: 'element', tagName: 'figcaption', properties: {}, children: caption },
    ],
  };
}

export default function rehypeVideoCards() {
  const walk = (node) => {
    if (!node.children) return;
    node.children = node.children.map((child) => {
      if (child.type === 'element' && child.tagName === 'p') return toCard(child) ?? child;
      walk(child);
      return child;
    });
  };
  return walk;
}
