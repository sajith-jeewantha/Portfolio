---
title: 'RAG explained: retrieval-augmented generation from first principles'
description: 'What retrieval-augmented generation (RAG) is, why LLMs need it, how indexing and retrieval work, a runnable Python example, and the pitfalls to avoid.'
pubDate: 2026-12-07T11:46:00Z
tags: ['rag', 'llm', 'embeddings', 'search']
series: 'llm-concepts'
seriesOrder: 7
draft: false
---

**Retrieval-augmented generation (RAG)** is a pattern where, before a language model answers a question, your application *retrieves* relevant passages from your own documents and puts them into the prompt. The model then *generates* an answer grounded in those passages, ideally citing them. The idea was formalised by [Lewis et al. (2020)](https://arxiv.org/abs/2005.11401), and today it is the most common way to connect an LLM to private or fresh knowledge.

## The problem RAG solves

A language model only knows what was in its training data. That leads to three practical problems:

1. **Knowledge cut-off.** Anything that happened after training is unknown to the model.
2. **Private data.** Your company wiki, tickets and contracts were never in the training set.
3. **No sources.** Even when the model knows something, it cannot point to where the fact came from, and it may confidently invent details.

You could try to fix the first two with [fine-tuning](/blog/fine-tuning-llms/), but fine-tuning is a poor way to add facts that change every week, and it still gives you no citations. RAG keeps the facts *outside* the model, in a store you can update, and passes only the relevant pieces in at question time.

The original paper describes this as combining two kinds of memory: **parametric memory** (what is stored in the model's weights) and **non-parametric memory** (a dense vector index of Wikipedia, read by a neural retriever). That combination set the state of the art on three open-domain question-answering tasks at the time.

## How RAG works

A RAG system has two phases: **indexing**, which you run once (and again whenever documents change), and **answering**, which runs for every question.

```mermaid
flowchart LR
  subgraph INDEX["Indexing (once)"]
    direction TB
    D["documents"] --> C["split into chunks"] --> E["embed each chunk"] --> V[("vector index")]
  end
  subgraph QUERY["Answering (every question)"]
    direction TB
    Q["question"] --> QE["embed the question"] --> S["find top-k similar chunks"] --> P["prompt = question + chunks"] --> L["LLM"] --> A["answer with citations"]
  end
  INDEX -- "search the index" --> QUERY
```

**Chunking.** Documents are split into passages small enough to be specific but large enough to make sense on their own, often a few hundred tokens, usually split on headings or paragraphs rather than at fixed character counts.

**Embedding.** Each chunk is turned into a vector by an embedding model. These are usually encoder models in the BERT family (see [BERT explained](/blog/bert-explained/)), trained so that texts with similar meaning land close together. [Sentence-BERT](https://arxiv.org/abs/1908.10084) and [Dense Passage Retrieval](https://arxiv.org/abs/2004.04906) are the classic papers here.

**Retrieval.** The question is embedded the same way, and the system finds the chunks whose vectors are most similar. Similarity is usually cosine similarity:

$$
\operatorname{sim}(q, d) = \frac{q \cdot d}{\lVert q \rVert \, \lVert d \rVert}
$$

With millions of chunks you can't compare against every vector, so vector databases use approximate nearest-neighbour indexes. [HNSW](https://arxiv.org/abs/1603.09320) is the one inside most of them.

**Generation.** The top chunks are pasted into the prompt with an instruction such as "answer only from these sources and cite them". The model's job changes from *remembering* to *reading*, which it is much better at.

## A runnable example

This example uses the `sentence-transformers` library and a small, widely used embedding model. It retrieves the two most relevant passages and builds a grounded prompt you can send to any LLM.

```python
# pip install sentence-transformers
from sentence_transformers import SentenceTransformer, util

docs = [
    "Choreo Labs (formerly WSO2) builds API management, integration and identity platforms.",
    "Ballerina is a programming language designed for integration.",
    "LoRA fine-tunes large models by training small low-rank matrices.",
    "Kubernetes schedules containers across a cluster of machines.",
]

encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
doc_vecs = encoder.encode(docs, convert_to_tensor=True)

def retrieve(question: str, k: int = 2) -> list[str]:
    q_vec = encoder.encode(question, convert_to_tensor=True)
    hits = util.semantic_search(q_vec, doc_vecs, top_k=k)[0]
    return [docs[h["corpus_id"]] for h in hits]

question = "Which language is made for integration work?"
sources = retrieve(question)
context = "\n".join(f"[{i + 1}] {text}" for i, text in enumerate(sources))

prompt = (
    "Answer using only the sources below and cite them by number. "
    "If the sources don't contain the answer, say you don't know.\n\n"
    f"{context}\n\nQuestion: {question}"
)
print(prompt)  # send this to the LLM of your choice
```

Two details in that prompt matter more than they look. Numbering the sources makes citations easy to check. Telling the model it may say "I don't know" stops it from filling gaps with guesses when retrieval fails.

## Making RAG work in practice

A demo like the one above takes an afternoon. A RAG system people trust takes much longer, and most of the work is on the retrieval side.

**Measure before you tune.** Write down 30–50 real questions with the answers and the documents that contain them. Then you can measure two separate things: *did retrieval find the right chunk?* and *did the model answer correctly from it?* Without this split, you can't tell which half to fix. Hamel Husain's [Your AI Product Needs Evals](https://hamel.dev/blog/posts/evals/) is a good guide to this habit.

**Use hybrid search.** Embeddings are good at meaning but weak at exact terms such as product codes, error messages and names. Combining keyword search (BM25) with vector search, then merging the results, fixes many "it couldn't find the obvious document" complaints.

**Add a reranker.** Retrieve a generous top 20–50, then let a more accurate (and slower) reranking model pick the best few. This usually improves answers more than switching embedding models.

**Give chunks their context.** A chunk like "Revenue grew 3% over the previous quarter" is useless if you don't know which company and which quarter. Anthropic's [Contextual Retrieval](https://www.anthropic.com/research/contextual-retrieval) technique prepends a short, generated description of where each chunk sits in its document before embedding it.

**Mind the order of passages.** [Lost in the Middle (Liu et al., 2023)](https://arxiv.org/abs/2307.03172) showed that models use information at the start and end of a long context better than information in the middle. Put the strongest evidence first, and don't stuff the prompt with 50 marginal chunks.

**Keep the index fresh.** RAG's big advantage is that updates don't need retraining. Use it: re-index changed documents on a schedule or on change events, and store source URLs and timestamps with every chunk.

## Common pitfalls

- **Treating RAG as a fix for everything.** If the model ignores your output format, that's a prompting or [fine-tuning](/blog/fine-tuning-llms/) problem, not a retrieval problem.
- **Chunks that are too small or too big.** Tiny chunks lose meaning; huge chunks dilute the match and waste context.
- **Asking "big picture" questions.** "What are the main themes across all our tickets?" has no single best chunk. That's what [GraphRAG](/blog/graphrag/) was designed for.
- **Ignoring access control.** If a user can't open a document, retrieval must not return it either. Filter by permissions *before* the model sees anything.

## When to use RAG

Use RAG when answers depend on knowledge that is private, large, or changing, and when users need to verify answers against sources: internal documentation assistants, support bots, policy and contract search, or code search over a large repository. If your knowledge fits comfortably in the prompt, try that first. If the questions require reasoning across the whole corpus, look at GraphRAG.

## How it connects

- [BERT explained](/blog/bert-explained/): the encoder family behind most embedding models.
- [In-context learning](/blog/in-context-learning/): RAG is in-context learning with retrieved context instead of hand-written examples.
- [GraphRAG](/blog/graphrag/): adds a knowledge graph for global, cross-document questions.
- [Function calling](/blog/function-calling/) and [MCP](/blog/model-context-protocol-mcp/): retrieval is often exposed to agents as a search tool.
- Roadmaps: [AI Engineering](/roadmaps/ai-engineering/) covers RAG evaluation in depth, and [Data Engineering](/roadmaps/data-engineering/) covers the pipelines that keep an index fresh.

This post is part of a series. The [map of LLM concepts](/blog/llm-concepts-transformers-to-agentic-ai/) shows how all the pieces fit together.

## References

- [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) — Lewis et al., 2020
- [Retrieval-Augmented Generation for Large Language Models: A Survey](https://arxiv.org/abs/2312.10997) — Gao et al., 2023
- [Dense Passage Retrieval for Open-Domain Question Answering](https://arxiv.org/abs/2004.04906) — Karpukhin et al., 2020
- [Sentence-BERT](https://arxiv.org/abs/1908.10084) — Reimers and Gurevych, 2019
- [Efficient and robust approximate nearest neighbor search using HNSW graphs](https://arxiv.org/abs/1603.09320) — Malkov and Yashunin, 2016
- [Lost in the Middle: How Language Models Use Long Contexts](https://arxiv.org/abs/2307.03172) — Liu et al., 2023
- [Contextual Retrieval](https://www.anthropic.com/research/contextual-retrieval) — Anthropic, 2024
- [Your AI Product Needs Evals](https://hamel.dev/blog/posts/evals/) — Hamel Husain, 2024
