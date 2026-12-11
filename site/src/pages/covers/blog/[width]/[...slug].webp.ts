/** Cover artwork for each blog post → /covers/blog/<width>/<slug>.webp (see renderBlogCover). */
import type { APIRoute, GetStaticPaths } from 'astro';
import { renderBlogCover } from '../../../../lib/og';
import { COVER_SIZES } from '../../../../lib/covers';
import { blogSeries, getPosts } from '../../../../lib/content';

export const getStaticPaths = (async () => {
  const posts = await getPosts();
  return posts
    .filter((post) => !post.data.cover) // posts with their own cover image don't need one
    .flatMap((post) => {
      const { series, seriesOrder } = post.data;
      const parts = posts.filter((p) => p.data.series === series && (p.data.seriesOrder ?? 0) > 0).length;
      const name = series && blogSeries[series] ? blogSeries[series].title.split(':')[0] : undefined;
      const eyebrow = !name ? 'Blog' : seriesOrder ? `${name} · Part ${seriesOrder} of ${parts}` : `${name} · Series guide`;
      return COVER_SIZES.map((width) => ({
        params: { width: String(width), slug: post.id },
        props: {
          cover: { slug: post.id, title: post.data.title, tags: post.data.tags, label: post.data.coverLabel, icon: post.data.coverIcon, eyebrow },
          width,
        },
      }));
    });
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) => {
  const { cover, width } = props as Awaited<ReturnType<typeof getStaticPaths>>[number]['props'];
  return renderBlogCover(cover, width);
};
