---
title: 'BERT explained: the encoder that taught models to read'
description: 'How BERT works: bidirectional attention, masked language modelling, model sizes, fine-tuning for classification, and why it still powers search and RAG.'
pubDate: 2026-12-07T11:56:00Z
tags: ['ai', 'llm', 'bert', 'nlp']
series: 'llm-concepts'
seriesOrder: 2
draft: false
---

**BERT** (Bidirectional Encoder Representations from Transformers) is a language model that turns text into rich vectors by reading every word in the context of the words on *both* sides of it. Google introduced it in 2018 in [BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding](https://arxiv.org/abs/1810.04805). It doesn't chat or write essays, but its ideas are behind the search engines, classifiers and embedding models that many AI systems, including [RAG](/blog/retrieval-augmented-generation-rag/), still depend on.

## The problem: reading in only one direction

Earlier language models read text left to right (or combined a left-to-right and a right-to-left model). That's natural for *generating* text, but for *understanding* it you often need both sides at once. In "The **bank** raised interest rates", the word *bank* only becomes clear from what comes after it.

BERT is the encoder half of the [Transformer](/blog/transformer-architecture-explained/) with no causal mask, so every token attends to every other token in both directions. The question was how to *train* such a model: if every word can see every other word, plain next-word prediction becomes trivial, because the model could just look at the answer.

## How BERT is trained

BERT solved that with two self-supervised tasks, pre-trained on BooksCorpus (800M words) and English Wikipedia (2,500M words):

**1. Masked language modelling (MLM).** Pick 15% of the input tokens and hide them, then predict the originals from the surrounding context. Of the chosen tokens, 80% are replaced with a `[MASK]` token, 10% with a random token and 10% are left unchanged. That mix stops the model from learning that it only has to work hard when it sees `[MASK]`.

**2. Next sentence prediction (NSP).** Given sentences A and B, predict whether B really followed A in the text (50% of the time) or is a random sentence (the other 50%). This was meant to teach relationships between sentences. Later work found it matters less than MLM.

```mermaid
flowchart TB
  IN["[CLS] the bank raised [MASK] rates [SEP]"] --> ENC["12 or 24 Transformer encoder layers<br/>(bidirectional attention)"]
  ENC --> CLS["[CLS] vector → sentence-level tasks"]
  ENC --> TOK["token vectors → predict the masked word: 'interest'"]
```

Two special tokens matter in practice: `[CLS]` at the start, whose final vector summarises the whole input, and `[SEP]` between and after sentences.

## Model sizes

| Model | Layers | Hidden size | Attention heads | Parameters |
| --- | --- | --- | --- | --- |
| BERT-Base | 12 | 768 | 12 | 110M |
| BERT-Large | 24 | 1024 | 16 | 340M |

These are tiny next to today's LLMs, which is exactly why BERT-style models are still everywhere: they are cheap and fast enough to run on a CPU for millions of documents.

## Using BERT

**Fill in the blank** with the pre-trained model:

```python
from transformers import pipeline

fill = pipeline("fill-mask", model="google-bert/bert-base-uncased")
for guess in fill("Colombo is the largest [MASK] in Sri Lanka.")[:3]:
    print(guess["token_str"], round(guess["score"], 3))
```

**Fine-tune it for classification.** This is how BERT is usually used: add a small classification head on top of the `[CLS]` vector and train on labelled examples. When it was released, this recipe set new records on 11 NLP tasks, including a GLUE score of 80.5 (a 7.7-point absolute improvement).

```python
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import torch

name = "google-bert/bert-base-uncased"
tokenizer = AutoTokenizer.from_pretrained(name)
model = AutoModelForSequenceClassification.from_pretrained(name, num_labels=3)  # BUG / BILLING / FEATURE

batch = tokenizer(["I was charged twice.", "The app crashes on export."], padding=True, return_tensors="pt")
labels = torch.tensor([1, 0])
loss = model(**batch, labels=labels).loss   # backpropagate this inside your training loop
print(loss.item())
```

The new head starts random, so the printed loss means nothing until you train. With a few thousand labelled tickets and a normal training loop (or the Hugging Face `Trainer`), a model like this becomes a fast, cheap classifier.

## Where BERT lives today

**Embeddings for search and RAG.** Sentence-embedding models such as [Sentence-BERT](https://arxiv.org/abs/1908.10084) are BERT-style encoders trained so that similar sentences get similar vectors. They are the retrieval half of most [RAG](/blog/retrieval-augmented-generation-rag/) systems:

```python
from sentence_transformers import SentenceTransformer, util

encoder = SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")
a, b = encoder.encode(["How do I reset my password?", "I forgot my login details."])
print(util.cos_sim(a, b))   # high similarity, even with no shared keywords
```

**Smaller and faster variants.** [DistilBERT](https://arxiv.org/abs/1910.01108) is 40% smaller and 60% faster while keeping 97% of BERT's language understanding. It's a classic example of [model distillation](/blog/model-distillation/).

**Rerankers and classifiers.** Many production pipelines use a small encoder to rerank search results or route requests before a larger LLM ever runs.

## BERT vs GPT-style models

| | BERT (encoder) | GPT-style (decoder) |
| --- | --- | --- |
| Reads text | both directions | left to right |
| Pre-training task | fill in masked words | predict the next word |
| Output | a vector per token | new text |
| Best for | classification, search, embeddings, reranking | chat, generation, reasoning, agents |
| Typical size | 100M–400M parameters | billions of parameters |

## Practical tips and pitfalls

- **Pick the job first.** If you need a label, a score or a vector, an encoder is usually cheaper and more reliable than prompting a big LLM. If you need to *write* or *reason*, use a decoder.
- **Watch the input limit.** Classic BERT models accept 512 tokens. Long documents must be split into chunks, which is also why RAG chunks text.
- **Use a model trained for embeddings.** Raw BERT `[CLS]` vectors are poor sentence embeddings. Use a model fine-tuned for similarity, such as the Sentence-Transformers family.
- **Match the tokenizer.** Always load the tokenizer from the same checkpoint as the model.

## How it connects

BERT is the encoder side of the [Transformer](/blog/transformer-architecture-explained/). Its fine-tuning recipe is the ancestor of [fine-tuning LLMs](/blog/fine-tuning-llms/), DistilBERT is the textbook case of [model distillation](/blog/model-distillation/), and BERT-style encoders do the retrieval in [RAG](/blog/retrieval-augmented-generation-rag/). The [ML Engineering roadmap](/roadmaps/ml-engineering/) and [AI Engineering roadmap](/roadmaps/ai-engineering/) cover deploying models like these.

## References

- [BERT: Pre-training of Deep Bidirectional Transformers for Language Understanding](https://arxiv.org/abs/1810.04805) — Devlin et al., 2018.
- [Attention Is All You Need](https://arxiv.org/abs/1706.03762) — Vaswani et al., 2017.
- [Sentence-BERT](https://arxiv.org/abs/1908.10084) — Reimers and Gurevych, 2019.
- [DistilBERT, a distilled version of BERT](https://arxiv.org/abs/1910.01108) — Sanh et al., 2019.
- [Hugging Face LLM Course](https://huggingface.co/learn/llm-course) — tokenizers, Transformers and fine-tuning in practice.
- [The Illustrated Transformer](https://jalammar.github.io/illustrated-transformer/) — Jay Alammar.
