/** URLs for generated blog covers (rendered by renderBlogCover in og.ts). */
export const COVER_WIDTH = 1200;
export const COVER_HEIGHT = 675;
/** Widths each cover is published at: /covers/blog/<width>/<slug>.webp */
export const COVER_SIZES = [800, 1600] as const;

export const coverSrc = (slug: string, width: (typeof COVER_SIZES)[number] = 800) => `/covers/blog/${width}/${slug}.webp`;
export const coverSrcset = (slug: string) => COVER_SIZES.map((w) => `${coverSrc(slug, w)} ${w}w`).join(', ');
