# Portfolio — Sajith Jeewantha

[![Site (Astro) — check & build](https://github.com/sajith-jeewantha/Portfolio/actions/workflows/site.yml/badge.svg)](https://github.com/sajith-jeewantha/Portfolio/actions/workflows/site.yml)

Source code for **[sajithjeewantha.com](https://sajithjeewantha.com)**: my personal portfolio, blog and career roadmaps. It's a fast, fully static site built with **Astro** and **Tailwind CSS**. All content lives in this repository as JSON and Markdown, with no database and no server.

**Current version: v1.5.1** · [Releases](https://github.com/sajith-jeewantha/Portfolio/releases)

---

## About me

I'm **Sajith Jeewantha**, a Software Engineer Intern at **[Choreo Labs](https://choreolabs.com/)** (formerly WSO2) in Colombo, Sri Lanka. I work across deep learning, machine learning, AI agents, the Model Context Protocol (MCP), data collection and integration (Ballerina and Choreo Integration). Alongside engineering, I'm pursuing an MPhil in Software Engineering with a research focus on intelligent systems.

This site is where I show my work, write about what I learn, and keep my study plan in public.

## What's on the site

| Section | What you'll find |
| --- | --- |
| **[Home](https://sajithjeewantha.com/)** | About, experience, featured projects, my latest Hugging Face models and datasets, technology stack, education and certifications, latest posts and contact links |
| **[Projects](https://sajithjeewantha.com/projects/)** | All my projects (AI and MCP, Ballerina integration, backend, full-stack, mobile and IoT), grouped by year, with search and category filters. The homepage shows the featured ones. |
| **[Roadmaps](https://sajithjeewantha.com/roadmaps/)** | 12 career tracks for 2027, from math foundations and cloud IAM to training LLMs, AI engineering and harness engineering. Each has four stages, checklists saved in your browser, time estimates based on your weekly hours, diagrams and verified references. |
| **[Blog](https://sajithjeewantha.com/blog/)** | Researched articles on money, markets, business, leadership and family life, plus notes on software and AI, including a 14-part series, *[From Transformers to agentic AI](https://sajithjeewantha.com/blog/llm-concepts-transformers-to-agentic-ai/)* (Transformers, BERT, LoRA, RAG, GraphRAG, MCP, A2A, Agent Skills, Qwen 4 and more). Also available as an [RSS feed](https://sajithjeewantha.com/rss.xml). |

**Highlights**

- **"Cathedral Glass" design:** stained-glass colours, rose-window hero art drawn as a neural network, and a starry-sky homepage with gold crosses and shooting stars that move away from your cursor
- **Comfortable reading:** follows your device's light or dark setting by default, with a Light / Dark / System switch; roadmaps and blog posts use a calm, clear background
- **Rich posts:** syntax-highlighted code, math (KaTeX), Mermaid diagrams, a highlighted "On this page" list and series navigation
- **Fast and accessible:** static HTML on a CDN, very little JavaScript, optimised images, keyboard-friendly, and respects reduced motion
- **SEO built in:** sitemap with last-modified dates, RSS, JSON-LD structured data and generated social preview cards for every post and roadmap
- **Blog covers:** every post gets generated cover artwork in the site's night-sky style, with its topic, series part and an icon

## Tech stack

| Area | Choice |
| --- | --- |
| Framework | [Astro 7](https://astro.build) (static output) |
| Styling | [Tailwind CSS 4](https://tailwindcss.com) |
| Content | Astro content collections: JSON for portfolio data, Markdown for posts and roadmaps, validated with Zod |
| Math and diagrams | [KaTeX](https://katex.org) (rendered at build time) and [Mermaid](https://mermaid.js.org) |
| Social cards and blog covers | [Satori](https://github.com/vercel/satori) and sharp, generated at build time |
| Hosting | [Cloudflare Workers](https://developers.cloudflare.com/workers/static-assets/) (static assets) |
| CI | GitHub Actions: type and content check, then build, on pull requests into `master` and again after merging |

## Repository layout

```
Portfolio/
├── site/                      # The Astro site (all source code lives here)
│   ├── src/data/              # Portfolio content as JSON (profile, experience, projects, …)
│   ├── src/content/blog/      # Blog posts (Markdown)
│   ├── src/content/roadmaps/  # One Markdown file per roadmap track
│   ├── src/components/        # UI components (hero art, starry sky, diagrams, …)
│   ├── src/pages/             # Routes: home, /blog, /roadmaps, RSS, social cards
│   ├── wrangler.jsonc         # Cloudflare Workers deployment config
│   └── README.md              # Full developer guide
├── .github/workflows/site.yml # CI: check and build
├── .github/workflows/scheduled-rebuild.yml # Monthly rebuild via a Cloudflare Deploy Hook
└── .github/CODEOWNERS         # Review owners for pull requests
```

## Quick start

Requires **Node.js 22.23.4 or newer** and npm.

```sh
git clone https://github.com/sajith-jeewantha/Portfolio.git
cd Portfolio/site
npm install
npm run dev      # http://localhost:4321
```

Before pushing, run the same checks as CI:

```sh
npm run check && npm run build
```

**[site/README.md](site/README.md)** is the full guide. It covers every command, how to edit each kind of content (profile, projects, blog posts, series, roadmaps), the design system, themes, SEO and deployment.

## How changes ship

1. Work happens on a `feature/*` branch, and each change is a pull request.
2. Features are collected on a `release/vX.Y.Z` branch, which is merged into `master`. CI checks and builds that pull request before merging, and again after.
3. Merging into `master` deploys the live site to Cloudflare. A scheduled GitHub Actions job also rebuilds `master` on the 1st of every month (through a Cloudflare Deploy Hook) to refresh build-time data such as the Hugging Face cards.
4. Each release is tagged (`vX.Y.Z`) and published on GitHub. The version lives in `site/package.json` and `site/src/data/site.json`, and the site footer shows it.

Versions follow [semantic versioning](https://semver.org): new sections or features bump the minor version, fixes and small content changes bump the patch.

## Release history

| Version | Highlights |
| --- | --- |
| **v1.5.1** | Generated cover art for every blog post (topic, series part and a stained-glass icon), on blog cards and above each article |
| v1.5.0 | Hugging Face section with my latest 2 models and 2 datasets; X in Connect links; monthly scheduled rebuild via a Cloudflare Deploy Hook; CODEOWNERS |
| v1.4.0 | 14-part blog series *From Transformers to agentic AI*, with series navigation and diagrams in posts; clear background on roadmap and blog pages; new Docker logo |
| v1.3.0 | Starry-sky background with gold crosses and shooting stars; dark theme by default |
| v1.2.1 | WSO2 renamed to Choreo Labs across the site |
| v1.2.0 | Generated social preview cards for the blog and roadmaps |
| v1.1.0 | Roadmaps section (12 tracks); Hugging Face profile; social link tooltips and brand colours; highlighted "On this page" list |
| v1.0.0 | Rebuilt as a static Astro and Tailwind site, with content as JSON and Markdown |
| v0.x | The original Django and PostgreSQL site on Cloud Run, preserved in the git history before v1.0.0 |

## Contact

- Website: [sajithjeewantha.com](https://sajithjeewantha.com)
- LinkedIn: [sajith-jeewantha](https://www.linkedin.com/in/sajith-jeewantha/)
- GitHub: [sajith-jeewantha](https://github.com/sajith-jeewantha)
- Hugging Face: [sajith-jeewantha](https://huggingface.co/sajith-jeewantha)
- X: [@sajithjeewanth](https://x.com/sajithjeewanth)

© Sajith Jeewantha
