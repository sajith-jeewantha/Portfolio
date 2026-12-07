---
title: 'The Transformer explained: attention, step by step (with code)'
description: 'What the Transformer is, why attention replaced RNNs, how a decoder block works, and a from-scratch attention layer in PyTorch.'
pubDate: 2026-12-07T11:58:00Z
tags: ['ai', 'llm', 'transformer', 'deep-learning']
series: 'llm-concepts'
seriesOrder: 1
draft: false
---

A **Transformer** is a neural network architecture that processes a whole sequence at once and lets every token decide how much to "pay attention" to every other token. It was introduced in the 2017 paper [Attention Is All You Need](https://arxiv.org/abs/1706.03762), and today it is the engine inside almost every large language model: GPT, Llama, Claude, Gemini, Qwen and BERT are all Transformers.

In this post I explain the problem it solved, how attention works (with the one equation you need), what a modern decoder block looks like, and a small PyTorch implementation you can run.

## The problem: reading one word at a time

Before 2017, most language models were **recurrent neural networks** (RNNs and LSTMs). They read text one token at a time and carried a hidden state forward, like a person reading with a finger under each word. That design had two big problems:

- **It was slow to train.** Token 100 could not be processed until tokens 1 to 99 were done, so GPUs, which love doing many things in parallel, sat partly idle.
- **It forgot long-range context.** Information from the start of a long sentence had to survive many steps of the hidden state, and it often faded.

The Transformer dropped recurrence (and convolution) entirely and used only **attention**. Every token can look directly at every other token in one step, and all positions are computed in parallel. On the WMT 2014 English–German translation benchmark the original model scored 28.4 BLEU, more than 2 BLEU above the previous best results, ensembles included. Just as important, it trained much faster, and that is what later made training on trillions of tokens possible.

## Attention in one equation

Each token is turned into three vectors:

- a **query** $q$: "what am I looking for?"
- a **key** $k$: "what do I contain?"
- a **value** $v$: "what information do I pass on?"

Stacked into matrices for the whole sequence, scaled dot-product attention is:

$$
\operatorname{Attention}(Q,K,V) = \operatorname{softmax}\left(\frac{QK^\top}{\sqrt{d_k}}\right)V
$$

Reading it from the inside out:

1. $QK^\top$ scores every query against every key. A high score means "this token is relevant to me".
2. Dividing by $\sqrt{d_k}$ (the key dimension) keeps the scores from growing too large as vectors get longer. Without it, softmax would saturate and gradients would vanish.
3. **Softmax** turns each row of scores into weights that add up to 1.
4. Multiplying by $V$ mixes the values using those weights. Each token's output is a weighted blend of the information it found useful.

**Multi-head attention** runs several of these in parallel, each with its own learned projections, so one head can track grammar while another tracks which noun a pronoun refers to. The heads' outputs are concatenated and projected back.

## Seeing only the past: the causal mask

A model that *generates* text must not look at future tokens, because at generation time they don't exist yet. Decoder models such as GPT add a **causal mask**: a value of $-\infty$ above the diagonal of the score matrix, so softmax gives future positions a weight of zero. Encoder models such as BERT skip the mask and read in both directions (see [BERT explained](/blog/bert-explained/)).

## A Transformer block

Attention alone is not enough. A Transformer stacks the same **block** many times (12 layers in BERT-Base; 40 in Qwen4-35B-A3B). A modern decoder block looks like this:

```mermaid
flowchart TB
  X["token embeddings + position"] --> N1["RMSNorm"]
  N1 --> ATT["masked multi-head attention"]
  ATT --> ADD1(("+"))
  X --> ADD1
  ADD1 --> N2["RMSNorm"]
  N2 --> MLP["feed-forward MLP (SwiGLU)"]
  MLP --> ADD2(("+"))
  ADD1 --> ADD2
  ADD2 --> OUT["to the next block"]
```

The pieces:

- **Embeddings** turn token IDs into vectors. Because attention has no built-in sense of order, the model adds **position information**. Most modern models use rotary position embeddings ([RoPE](https://arxiv.org/abs/2104.09864)).
- **Residual connections** (the `+` nodes) add each sub-layer's output back to its input. This "residual stream" lets gradients flow through very deep stacks.
- **Normalization** keeps activations in a stable range. The original paper used LayerNorm after each sub-layer; most current models use [RMSNorm](https://arxiv.org/abs/1910.07467) before it ("pre-norm"), which trains more stably.
- **The feed-forward network** is an MLP applied to each token separately. It holds much of the model's stored knowledge. Many models use the [SwiGLU](https://arxiv.org/abs/2002.05202) variant.

At the very end, a linear layer turns each position's vector into a score for every token in the vocabulary, and softmax gives the next-token probabilities.

## Attention from scratch in PyTorch

Here is causal multi-head attention, small enough to read in one go:

```python
import torch
import torch.nn as nn
import torch.nn.functional as F


class CausalSelfAttention(nn.Module):
    def __init__(self, d_model: int = 64, n_heads: int = 4):
        super().__init__()
        assert d_model % n_heads == 0
        self.n_heads, self.d_k = n_heads, d_model // n_heads
        self.qkv = nn.Linear(d_model, 3 * d_model)   # one projection for q, k and v
        self.out = nn.Linear(d_model, d_model)

    def forward(self, x):
        batch, seq, d_model = x.shape
        q, k, v = self.qkv(x).split(d_model, dim=-1)
        # (batch, seq, d_model) -> (batch, heads, seq, d_k)
        q, k, v = (t.view(batch, seq, self.n_heads, self.d_k).transpose(1, 2) for t in (q, k, v))

        scores = q @ k.transpose(-2, -1) / self.d_k**0.5            # (batch, heads, seq, seq)
        mask = torch.triu(torch.ones(seq, seq, dtype=torch.bool, device=x.device), diagonal=1)
        scores = scores.masked_fill(mask, float("-inf"))            # hide future tokens
        weights = F.softmax(scores, dim=-1)

        y = (weights @ v).transpose(1, 2).reshape(batch, seq, d_model)  # merge the heads
        return self.out(y)


attn = CausalSelfAttention()
x = torch.randn(2, 10, 64)          # 2 sequences, 10 tokens, 64 dims
print(attn(x).shape)                # torch.Size([2, 10, 64])
```

In real code you would call PyTorch's built-in `F.scaled_dot_product_attention(q, k, v, is_causal=True)`, which uses fused kernels such as [FlashAttention](https://arxiv.org/abs/2205.14135) under the hood. Writing it by hand once is still the best way to understand the shapes.

## The cost: attention is quadratic

Every token attends to every other token, so the score matrix has $n \times n$ entries for a sequence of length $n$. Doubling the context length roughly quadruples the attention compute and memory. This is the main reason long context is expensive, and it explains a lot of recent research:

- **FlashAttention** computes exactly the same result but never stores the full $n \times n$ matrix in slow GPU memory.
- **Grouped-query attention** ([GQA](https://arxiv.org/abs/2305.13245)) shares keys and values across heads to shrink the KV cache used during generation.
- **Hybrid designs** replace most attention layers with cheaper ones. [Qwen 4](/blog/qwen-4/), for example, uses three linear-attention layers for every one sparse-attention layer, which is how it supports a 1M-token context.

## Encoders, decoders and both

The original Transformer had an **encoder** (reads the input) and a **decoder** (writes the output) for translation. Later models kept one half:

| Type | Attention | Typical job | Examples |
| --- | --- | --- | --- |
| Encoder-only | bidirectional | understanding: classification, search, embeddings | [BERT](/blog/bert-explained/) |
| Decoder-only | causal (masked) | generating text, chat, code, agents | GPT, Llama, Qwen |
| Encoder–decoder | both | translation, summarization | T5, the original Transformer |

Decoder-only models won the generative race because one simple objective, *predict the next token*, scales to huge amounts of unlabeled text.

## Practical tips

- **Start with the shapes.** Most bugs in Transformer code are shape bugs. Print tensor shapes at every step the first time you write a block.
- **Don't re-implement for production.** Use your framework's attention kernel; it is faster and numerically safer.
- **Context length is a cost, not just a feature.** Longer prompts mean quadratically more attention work and a bigger KV cache. Put only what matters in the context.
- **Read the config.** A model card's config (number of layers, heads, KV heads, hidden size, RoPE settings) tells you most of what you need to estimate memory and speed.

## How it connects

The Transformer is the foundation of everything else in this series. [BERT](/blog/bert-explained/) is its encoder half. [In-context learning](/blog/in-context-learning/) is an ability that appears when decoder Transformers get large. [Fine-tuning](/blog/fine-tuning-llms/) and [LoRA](/blog/lora-and-qlora/) change its weights, and [Qwen 4](/blog/qwen-4/) shows where the architecture is heading. For a structured path to building one from scratch, see my [Deep Learning roadmap](/roadmaps/deep-learning/), and for the inference side see [Inference & GPU](/roadmaps/inference-gpu/).

## References

- [Attention Is All You Need](https://arxiv.org/abs/1706.03762) — Vaswani et al., 2017. The original paper.
- [The Illustrated Transformer](https://jalammar.github.io/illustrated-transformer/) — Jay Alammar. The best visual introduction.
- [The Annotated Transformer](https://nlp.seas.harvard.edu/annotated-transformer/) — Harvard NLP. The paper as runnable code.
- [Let's build GPT: from scratch, in code, spelled out](https://www.youtube.com/watch?v=kCc8FmEb1nY) — Andrej Karpathy, 2023.
- [RoFormer: Enhanced Transformer with Rotary Position Embedding](https://arxiv.org/abs/2104.09864) — Su et al., 2021.
- [Root Mean Square Layer Normalization](https://arxiv.org/abs/1910.07467) — Zhang and Sennrich, 2019.
- [GLU Variants Improve Transformer](https://arxiv.org/abs/2002.05202) — Shazeer, 2020.
- [FlashAttention](https://arxiv.org/abs/2205.14135) — Dao et al., 2022.
- [GQA: Training Generalized Multi-Query Transformer Models](https://arxiv.org/abs/2305.13245) — Ainslie et al., 2023.
