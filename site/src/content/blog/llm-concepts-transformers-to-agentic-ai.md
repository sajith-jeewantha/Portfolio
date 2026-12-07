---
title: 'From Transformers to agentic AI: a 14-part guide to LLM concepts (2026)'
description: 'A map of the LLM ideas engineers meet today, from Transformers and LoRA to RAG, MCP, A2A, Agent Skills and Qwen 4, with one in-depth post for each.'
pubDate: 2026-12-07T12:00:00Z
tags: ['ai', 'llm', 'agents', 'series']
series: 'llm-concepts'
seriesOrder: 0
draft: false
---

Every week there is a new acronym. In one month you can hear *LoRA*, *GraphRAG*, *MCP*, *A2A* and *Agent Skills*, and it is easy to lose the thread. This series puts them all on one map. Each concept gets its own post with the idea, a diagram, working code and links to the original sources. This page is the overview: read it first, then jump to whichever part you need.

The concepts build on each other in layers:

```mermaid
flowchart TB
  subgraph L1["1 · The model"]
    direction LR
    T["Transformer"] --> B["BERT · GPT"] --> Q["Qwen 4 (new)"]
  end
  subgraph L2["2 · Adapting the model"]
    direction LR
    ICL["In-context learning"] --> FT["Fine-tuning"] --> LORA["LoRA · QLoRA"] --> KD["Distillation"]
  end
  subgraph L3["3 · Grounding in your data"]
    direction LR
    RAG["RAG"] --> GRAG["GraphRAG"]
  end
  subgraph L4["4 · Acting in the world"]
    direction LR
    FC["Function calling"] --> MCP["MCP"] --> SK["Agent Skills"]
  end
  subgraph L5["5 · Working together"]
    direction LR
    AG["AI agent"] --> A2A["A2A"] --> AAI["Agentic AI"]
  end
  L1 --> L2 --> L3 --> L4 --> L5
```

## Layer 1: the model

1. **[The Transformer](/blog/transformer-architecture-explained/)**: the 2017 architecture behind every modern LLM. Every token uses *attention* to decide how much each other token matters, which made training parallel and scalable.
2. **[BERT](/blog/bert-explained/)**: the encoder-only Transformer that learned to *read* by filling in masked words. Its descendants power semantic search and RAG embeddings.

## Layer 2: adapting the model

3. **[In-context learning](/blog/in-context-learning/)**: teaching a model a task with examples in the prompt, with no training at all. The cheapest way to adapt a model.
4. **[Fine-tuning](/blog/fine-tuning-llms/)**: continuing training on your own examples. When to choose it over prompting or RAG, and what it costs.
5. **[LoRA and QLoRA](/blog/lora-and-qlora/)**: fine-tuning by training small low-rank adapters, even on top of a 4-bit model. This is how most fine-tuning is done today, often on a single GPU.
6. **[Model distillation](/blog/model-distillation/)**: training a small *student* model to imitate a big *teacher*. It's the idea behind DistilBERT and the distilled DeepSeek-R1 models.

## Layer 3: grounding in your data

7. **[RAG](/blog/retrieval-augmented-generation-rag/)**: retrieval-augmented generation. Look up relevant passages first, then answer with citations.
8. **[GraphRAG](/blog/graphrag/)**: build a knowledge graph and community summaries first, so the model can answer "big picture" questions across a whole corpus.

## Layer 4: acting in the world

9. **[Function calling](/blog/function-calling/)**: the model asks for a tool call and *your code* runs it. The loop at the heart of every agent.
10. **[MCP (Model Context Protocol)](/blog/model-context-protocol-mcp/)**: one open standard for connecting AI apps to tools and data, so each tool is built once and works in every host.
11. **[Agent Skills](/blog/agent-skills/)**: packaged instructions and scripts an agent loads only when a task needs them.

## Layer 5: working together

12. **[A2A (Agent2Agent protocol)](/blog/a2a-agent2agent-protocol/)**: an open protocol for agents from different vendors to discover each other and share work.
13. **[AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/)**: one tool-using agent compared with a system of cooperating agents, and when you need each.

## New this month

14. **[Qwen 4](/blog/qwen-4/)**: Alibaba's new open MoE model with a hybrid linear and sparse attention design, a 1M-token context and Apache-2.0 weights. It uses ideas from almost every post above.

## Which one do I need?

| Your problem | Reach for |
| --- | --- |
| The model doesn't follow your format | a better prompt and few-shot examples ([ICL](/blog/in-context-learning/)), then [LoRA](/blog/lora-and-qlora/) |
| It doesn't know your company's documents | [RAG](/blog/retrieval-augmented-generation-rag/) |
| Questions need the "big picture" across many documents | [GraphRAG](/blog/graphrag/) |
| It's too big, slow or expensive | a [distilled](/blog/model-distillation/) or quantized model, or an MoE such as [Qwen 4](/blog/qwen-4/) |
| It must take actions (create tickets, query databases) | [function calling](/blog/function-calling/), then [MCP](/blog/model-context-protocol-mcp/) to reuse the tools |
| It keeps forgetting *how* your team does a task | an [Agent Skill](/blog/agent-skills/) |
| Several specialised agents must cooperate | [A2A](/blog/a2a-agent2agent-protocol/), with a carefully designed [agentic system](/blog/ai-agents-vs-agentic-ai/) |

All of these layers stay in use. A modern assistant is often a Transformer (an MoE such as Qwen 4), adapted with LoRA, grounded with RAG, acting through MCP tools, guided by Skills and coordinating with other agents over A2A.

## Going further

If you'd rather follow a structured study plan, my [Roadmaps](/roadmaps/) cover the same ground in depth, with staged projects and references:

- [Deep Learning](/roadmaps/deep-learning/): Transformers, pre-training, fine-tuning and post-training
- [AI Engineering](/roadmaps/ai-engineering/): RAG, evals and products on foundation models
- [Prompt & Context Engineering](/roadmaps/context-engineering/): getting the most out of the context window
- [Harness Engineering](/roadmaps/harness-engineering/): agent loops, tools, MCP and sandboxing
- [AI Security & Safety](/roadmaps/ai-security-safety/): prompt injection and keeping agents safe
