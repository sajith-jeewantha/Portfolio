---
title: 'GraphRAG explained: knowledge graphs for big-picture questions'
description: 'What GraphRAG is, why plain RAG fails on global questions, how entity graphs and community summaries work, a runnable sketch, and when it is worth the cost.'
pubDate: 2026-12-07T11:44:00Z
tags: ['graphrag', 'rag', 'knowledge-graphs', 'llm']
series: 'llm-concepts'
seriesOrder: 8
draft: false
---

**GraphRAG** is a retrieval-augmented generation technique from Microsoft Research that first builds a **knowledge graph** from your documents (entities and the relationships between them) and then uses that structure to answer questions. It was introduced in [From Local to Global: A Graph RAG Approach to Query-Focused Summarization (Edge et al., 2024)](https://arxiv.org/abs/2404.16130) and is available as an open-source project, [microsoft/graphrag](https://github.com/microsoft/graphrag).

If you haven't read about plain RAG yet, start with [RAG explained](/blog/retrieval-augmented-generation-rag/). This post assumes that background.

## The problem: questions with no single best chunk

Plain RAG is excellent at **local** questions: "What does our refund policy say about digital products?" There is a passage that answers it, retrieval finds it, and the model reads it.

It struggles with **global** questions:

- "What are the main themes across all 2,000 support tickets from last quarter?"
- "Which teams and systems keep appearing together in our incident reports?"
- "Summarise the main arguments across these 300 research interviews."

No single chunk contains the answer, because the answer *is* the pattern across many chunks. Top-k retrieval returns a handful of passages that happen to be similar to the question, and the model summarises those few passages as if they were the whole corpus. The answer sounds confident and is quietly incomplete.

The GraphRAG paper calls these **global sense-making** questions and targets them directly.

## How GraphRAG works

GraphRAG moves most of the work to indexing time. It reads the whole corpus once and builds structure that query time can use.

```mermaid
flowchart LR
  subgraph IDX["Indexing"]
    direction TB
    T["text chunks"] --> X["LLM extracts entities + relations"] --> G[("knowledge graph")]
    G --> CL["community detection (Leiden)"] --> CS["community summaries"]
  end
  subgraph QRY["Global query"]
    direction TB
    Q["question"] --> MAP["each summary → partial answer"] --> RED["combine → final answer"]
  end
  IDX -- "use the summaries" --> QRY
```

**1. Extract a knowledge graph.** An LLM reads every chunk and extracts *entities* (people, systems, organisations, concepts) and the *relationships* between them, with short descriptions. Entities mentioned in many chunks become single nodes with many edges.

**2. Find communities.** The graph is clustered into **communities**: groups of entities that are densely connected to each other. GraphRAG uses **hierarchical Leiden clustering**, so you get communities at several levels, from broad topics down to narrow sub-topics.

**3. Summarise communities ahead of time.** For each community, an LLM writes a summary of its entities, relationships and claims. Summaries are built bottom-up, so higher-level summaries draw on the lower-level ones.

**4. Answer by map and reduce.** At query time, each relevant community summary is asked to produce a *partial answer* (the "map" step). The partial answers are then combined into one final answer (the "reduce" step). Because every community contributes, the answer reflects the whole corpus rather than a few lucky chunks.

The paper evaluated this on global sense-making questions over datasets of roughly 1 million tokens. GraphRAG's answers were judged more **comprehensive** and more **diverse** than those from baseline RAG.

## Query modes

The [GraphRAG documentation](https://microsoft.github.io/graphrag/) describes four ways to query the index:

| Mode | Best for |
| --- | --- |
| **Global** | whole-corpus questions, using community summaries (the map-reduce above) |
| **Local** | questions about specific entities, combining their neighbourhood in the graph with source text |
| **DRIFT** | local questions enriched with community-level context |
| **Basic** | plain vector top-k search, the same as baseline RAG |

In practice you pick the mode per question type. Local and Basic for lookups, Global for themes and summaries.

## A runnable sketch of the core idea

The real pipeline uses an LLM for extraction and summarisation. To show the *structure* without any API keys, this sketch starts from entity relationships as an LLM might extract them, builds the graph with `networkx`, and finds communities. (It uses networkx's Louvain method, a close relative of the Leiden algorithm GraphRAG uses, to keep dependencies small.)

```python
# pip install networkx
import networkx as nx

# Step 1 output: (entity, relation, entity) triples an LLM extracted from chunks
triples = [
    ("Payments API", "depends on", "Auth Service"),
    ("Payments API", "writes to", "Ledger DB"),
    ("Auth Service", "uses", "Token Store"),
    ("Checkout UI", "calls", "Payments API"),
    ("Search API", "reads from", "Product Index"),
    ("Product Index", "built by", "Indexer Job"),
    ("Recommendations", "reads from", "Product Index"),
    ("Incident 42", "affected", "Payments API"),
    ("Incident 42", "affected", "Auth Service"),
]

G = nx.DiGraph()  # relations have a direction: head → tail
for head, relation, tail in triples:
    G.add_edge(head, tail, relation=relation)

# Step 2: group densely connected entities into communities
communities = nx.community.louvain_communities(G.to_undirected(), seed=42)

# Step 3: in GraphRAG an LLM writes one summary per community.
# Here we just print what each summary would be about.
for i, members in enumerate(sorted(communities, key=len, reverse=True), start=1):
    edges = [
        f"{u} —{d['relation']}→ {v}"
        for u, v, d in G.subgraph(members).edges(data=True)
    ]
    print(f"Community {i}: {sorted(members)}")
    for e in edges:
        print("   ", e)
```

Running it splits the nine relationships into three communities: **search and the product index**, **payments and checkout**, and **auth together with the incident that affected it**. A global question like "what are our riskiest areas?" would then get one partial answer per community, and the final answer would combine them. A plain top-k search might only ever retrieve the chunks about one of those areas.

## Costs and pitfalls

**Indexing is expensive.** Extraction and summarisation call the LLM for every chunk and every community. On a large corpus that is many calls before you answer a single question. Start with a representative subset and estimate cost before indexing everything.

**Extraction quality caps everything.** If the extraction prompt misses entity types that matter in your domain (say, internal service names or ticket IDs), the graph won't contain them. Tune the extraction prompt on a sample and read the output.

**Duplicates fragment the graph.** "Auth Service", "auth-service" and "the authentication service" should be one node. Entity resolution is part of the job.

**Updates are harder than in plain RAG.** Adding a document can change communities and their summaries. Plan how often you re-index.

**It's not a replacement for plain RAG.** For a simple lookup, Basic or Local search is cheaper and just as good.

## When to use GraphRAG

Use it when your users ask questions **about the corpus as a whole**: themes, trends, recurring relationships, and "what connects X and Y". Good fits include research synthesis, incident and ticket analysis, investigative work over large document sets, and internal knowledge bases where the connections between systems and teams matter.

Skip it when questions are mostly lookups, when the corpus changes constantly, or when indexing cost isn't justified. A good path is to build plain RAG with an evaluation set first. Add GraphRAG only if that evaluation shows the global questions failing.

## How it connects

- [RAG explained](/blog/retrieval-augmented-generation-rag/): GraphRAG extends plain RAG, and Basic mode *is* plain RAG.
- [Transformer architecture](/blog/transformer-architecture-explained/): the LLM doing extraction and summarisation.
- [AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/): agents can call GraphRAG's global and local search as tools.
- Roadmaps: [AI Engineering](/roadmaps/ai-engineering/) for retrieval systems and evaluation, and [Data Engineering](/roadmaps/data-engineering/) for indexing pipelines.

This post is part of a series. The [map of LLM concepts](/blog/llm-concepts-transformers-to-agentic-ai/) shows how all the pieces fit together.

## References

- [From Local to Global: A Graph RAG Approach to Query-Focused Summarization](https://arxiv.org/abs/2404.16130) — Edge et al., Microsoft, 2024
- [GraphRAG documentation](https://microsoft.github.io/graphrag/) — Microsoft
- [microsoft/graphrag](https://github.com/microsoft/graphrag) — source code
- [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) — Lewis et al., 2020
- [Louvain communities in NetworkX](https://networkx.org/documentation/stable/reference/algorithms/generated/networkx.algorithms.community.louvain.louvain_communities.html) — NetworkX documentation
