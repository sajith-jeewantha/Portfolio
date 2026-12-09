/** Social card for the projects page → /og/projects.png */
import type { APIRoute } from 'astro';
import { projectsIndexCard } from '../../lib/og';
import { getProjects } from '../../lib/content';

export const GET: APIRoute = async () => {
  const { projects } = await getProjects();
  return projectsIndexCard(
    projects.filter((p) => p.data.featured).map((p) => ({ title: p.data.title, icon: p.data.icon, tech: p.data.tech })),
    projects.length,
  );
};
