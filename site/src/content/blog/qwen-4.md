---
title: 'Qwen 4 explained: a 1M-token, multimodal MoE you can run yourself'
description: 'What is new in Qwen4-35B-A3B: hybrid sparse attention, 256-expert MoE, n-gram embeddings, reasoning effort, and how to run and fine-tune it.'
pubDate: 2026-12-07T11:32:00Z
tags: ['llm', 'qwen', 'open-models', 'moe']
series: 'llm-concepts'
seriesOrder: 14
draft: false
---

**Qwen 4** is the new model family from Alibaba's Qwen team, released in December 2026. The first open model in the series is **[Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)**: a multimodal Mixture-of-Experts (MoE) model that reads text, images and video, supports a context of **1,048,576 tokens**, and is released under the **Apache-2.0** licence. This post walks through what is new in its design, how to run it, and how it brings together many of the ideas from this series.

## Why it matters

Open models usually force a trade-off: big models are capable but expensive, and small models are cheap but limited. Qwen4-35B-A3B tries to have both. It has about 35B main parameters, but only a small fraction is used for each token, and its attention design keeps very long contexts affordable. Hugging Face's [launch post](https://huggingface.co/blog/qwen4) says it is "comparable to the much larger Qwen 3.8 Flash Next, or even better in some tasks", and it shipped with day-0 support in Transformers, vLLM, SGLang, llama.cpp and MLX.

The model card also mentions **[Qwen4-Max](https://qwen.ai/blog?id=qwen4-max)**, the flagship of the series: an ultra-sparse model designed for long-horizon agentic work. The open release covered here is the 35B-A3B model.

## The numbers, and one discrepancy

| | Qwen4-35B-A3B |
| --- | --- |
| Main parameters | about 35B |
| Active per token | **3B** per the model card; **~3.8B** per the Hugging Face post |
| N-gram embedding table | 20B (card) / ~20.5B (post) |
| Multi-token prediction head | 2B (card) |
| Layers / hidden size | 40 / 2,048 |
| Experts | 256, with 8 routed + 1 shared active per token |
| Context length | 1,048,576 tokens natively |
| Inputs → output | text, image, video → text |
| Licence | Apache-2.0 |

The two official sources disagree slightly on the active parameter count: the [model card](https://huggingface.co/Qwen/Qwen4-35B-A3B) says "35B with 3B activated, plus 20B n-gram embedding and 2B MTP", while the [Hugging Face post](https://huggingface.co/blog/qwen4) says "~3.8B active parameters per token". The difference is likely what each counts as "active", but neither page explains it, so I show both.

## How the architecture works

### 1. Mixture-of-Experts

In a normal [Transformer](/blog/transformer-architecture-explained/), every token passes through the same feed-forward network. In an MoE model, each layer has many smaller "expert" networks, and a router picks a few for each token. Qwen4-35B-A3B has **256 experts**; each token uses **8 routed experts plus 1 shared expert**. You store all the parameters, but compute only a few billion per token, which is why it can be fast.

### 2. Hybrid attention: mostly linear, sometimes sparse

Full attention compares every token with every other token, so its cost grows with the square of the sequence length. That makes a 1M-token context very expensive. Qwen 4 mixes two kinds of layers in a fixed pattern:

```mermaid
flowchart TB
  IN["tokens (text, image and video patches)"] --> EMB["embeddings + n-gram table (layer 2)"]
  EMB --> BLOCK
  subgraph BLOCK["repeated 10 times = 40 layers"]
    direction TB
    G1["Gated DeltaNet → MoE"] --> G2["Gated DeltaNet → MoE"] --> G3["Gated DeltaNet → MoE"] --> QSA["Qwen Sparse Attention → MoE"]
  end
  BLOCK --> OUT["next-token head + MTP drafter"]
```

- **Gated DeltaNet** layers are a form of *linear attention*: they keep a fixed-size memory that is updated as each token is read, so their cost doesn't grow with context length.
- Every fourth layer is **Qwen Sparse Attention (QSA)**, which lets a token look back at specific earlier tokens anywhere in the context. A small indexer groups tokens in fours, averages their keys, and picks up to 512 groups, so each query reads at most about 2,048 selected tokens instead of all of them.

The model card describes the result as faster inference and a "drastically reduced cache footprint" for long sequences.

### 3. Four residual streams

Each token starts with four copies of its 2,048-dimensional embedding, which become four residual streams. Before each attention or MoE block, learned gates mix the streams into one input, and the block's output is added back to each stream with its own learned scale. This gives the model more flexible ways to route information between layers.

### 4. N-gram embeddings

The second layer contains a large **per-layer n-gram embedding table** (about 20B parameters). For each token, the model looks up just 16 rows that encode the last two and the last three tokens, then gates them into the residual streams. In the model card's words, this "improves model quality without extra compute or accelerator memory overhead", because only a tiny part of the table is read per token.

### 5. Vision and video

A vision transformer turns images into 16 × 16 patches and merges each 2 × 2 group into one visual token. For video, the processor samples 2 frames per second and groups them into pairs.

### 6. Multi-token prediction and reasoning effort

A **multi-token prediction (MTP)** head drafts upcoming tokens, which inference engines use for speculative decoding. You can also set a **reasoning effort**: `"xhigh"`, `"high"`, `"low"` or `"off"`. The launch post says it defaults to `"high"` when no value is given.

## Running it with Transformers

This is the example from the launch post. It loads the model with `AutoModelForMultimodalLM` and turns reasoning off for a quick answer:

```python
from transformers import AutoModelForMultimodalLM, AutoProcessor

model_id = "Qwen/Qwen4-35B-A3B"

processor = AutoProcessor.from_pretrained("huggingface/Qwen4-35B-A3B-processor")
model = AutoModelForMultimodalLM.from_pretrained(
    model_id,
    device_map="auto"
)

messages = [{"role": "user", "content": "Who are you?"}]
inputs = processor.apply_chat_template(
    messages,
    add_generation_prompt=True,
    tokenize=True,
    return_dict=True,
    return_tensors="pt",
    reasoning_effort="off",  # "xhigh", "high", "low", or "off"
).to(model.device)

outputs = model.generate(**inputs, max_new_tokens=512)
print(processor.batch_decode(outputs, skip_special_tokens=True))
```

### Tool calling

The same chat template accepts Python functions as tools. The function's signature and docstring become the tool description, which is the [function calling](/blog/function-calling/) pattern:

```python
def get_current_temperature(location: str, unit: str):
    """
    Get the current temperature at a location.

    Args:
        location: The location to get the temperature for, in the format "City, Country"
        unit: The unit to return the temperature in. (choices: ["celsius", "fahrenheit"])
    """
    return 22.0  # A real function would call a weather API here

messages = [{"role": "user", "content": "Hey, what's the temperature in Paris right now?"}]
inputs = processor.apply_chat_template(
    messages,
    tools=[get_current_temperature],
    add_generation_prompt=True,
    tokenize=True,
    return_dict=True,
    return_tensors="pt",
    reasoning_effort="off",
).to(model.device)

outputs = model.generate(**inputs, max_new_tokens=512)
print(processor.batch_decode(outputs, skip_special_tokens=True))
```

## Serving it with vLLM

For production use, the launch post serves the BF16 checkpoint on a single NVIDIA H200 (141 GB) with vLLM's dedicated `qwen4` image, with tool calling, reasoning parsing and MTP speculative decoding (2 draft tokens) enabled:

```bash
docker run --gpus all --shm-size 16g -p 8000:8000 \
    -v ~/.cache/huggingface:/root/.cache/huggingface \
    -e HF_TOKEN \
    vllm/vllm-openai:qwen4 \
    --model Qwen/Qwen4-35B-A3B \
    --trust-remote-code \
    --max-model-len auto \
    --kv-cache-dtype nvfp4 \
    --attention-config.indexer_kv_dtype fp8 \
    --enable-auto-tool-choice \
    --tool-call-parser qwen4 \
    --reasoning-parser qwen4 \
    --speculative-config '{"method": "mtp", "num_speculative_tokens": 2, "index_share_for_mtp_iteration": true}'
```

With this setup, Hugging Face measured about **330 tokens per second** for a single request (about 90 ms to the first token) and about **2,660 output tokens per second** across 64 concurrent requests. The result is an OpenAI-compatible endpoint you can point agents and [MCP](/blog/model-context-protocol-mcp/) hosts at. More recipes are in the [vLLM recipes](https://recipes.vllm.ai/Qwen/Qwen4-35B-A3B).

Other ways to run it:

- **Checkpoints:** BF16 ([Qwen/Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B)) and FP8 ([Qwen/Qwen4-35B-A3B-FP8](https://huggingface.co/Qwen/Qwen4-35B-A3B-FP8)) from Qwen, all in the [Qwen4 collection](https://huggingface.co/collections/Qwen/qwen4).
- **Local:** quantized GGUF builds for llama.cpp ([ggml-org/Qwen4-35B-A3B-GGUF](https://huggingface.co/ggml-org/Qwen4-35B-A3B-GGUF)) and MLX builds for Apple silicon.

## Fine-tuning it: LoRA + reinforcement learning

The most interesting part of the launch post, for me, is a fine-tuning demo. It trains Qwen4-35B-A3B to triage security alerts and cite the evidence behind each decision, using reinforcement learning with TRL's [`AsyncGRPOTrainer`](https://huggingface.co/docs/trl/en/async_grpo_trainer):

```mermaid
flowchart TB
  C["security alert + evidence"] --> S["Qwen 4 + LoRA adapter samples several replies (vLLM)"]
  S --> V["verifier: reward 1 if the label and citations are correct, else 0"]
  V --> U["GRPO compares replies in the group and updates the LoRA adapter"]
  U --> S
  U --> E["evaluate saved adapters on held-out incidents"]
```

Only a [LoRA adapter](/blog/lora-and-qlora/) is trained; the base model stays frozen. The training run used two H200 GPUs on Hugging Face Jobs, one for vLLM sampling and one for training.

The result is an honest lesson in evaluation. On 12 held-out CyberDefense Bench tasks, the base model passed **4/12**, the adapter saved after 50 updates passed **6/12**, and the adapter after 100 updates passed only **3/12**, even though the training reward kept rising. More training isn't automatically better: keep checkpoints and choose one with a held-out evaluation.

## Practical notes

- **Hardware:** the published vLLM recipe uses one 141 GB H200 for the BF16 model. For smaller GPUs or laptops, look at the FP8, GGUF and MLX builds.
- **Pick the reasoning effort per task.** Use `"off"` or `"low"` for simple chat and extraction, and higher levels for hard reasoning. Higher effort uses more tokens and time.
- **Long context isn't free.** A 1M-token window is possible, but filling it is still slow and costly. Retrieval with [RAG](/blog/retrieval-augmented-generation-rag/) is often cheaper than pasting everything in.
- **Use tools through the parsers.** When serving with vLLM, keep `--tool-call-parser qwen4` and `--reasoning-parser qwen4`, so tool calls and reasoning come back as structured fields.

## How it connects

- Its core is still the [Transformer](/blog/transformer-architecture-explained/), but with MoE layers and mostly linear attention.
- It supports [function calling](/blog/function-calling/), so it can act as the model inside an [AI agent](/blog/ai-agents-vs-agentic-ai/).
- Its fine-tuning demo uses [LoRA](/blog/lora-and-qlora/) with reinforcement learning, a form of [fine-tuning](/blog/fine-tuning-llms/).
- MoE is another route to efficiency, next to [model distillation](/blog/model-distillation/) and quantization.
- To understand designs like this from the ground up, see my [Deep Learning roadmap](/roadmaps/deep-learning/) and [Inference Optimization & GPU roadmap](/roadmaps/inference-gpu/).

## References

- [Welcome Qwen 4: Cutting-edge intelligence on-device](https://huggingface.co/blog/qwen4) — Hugging Face, December 2026
- [Qwen4-35B-A3B model card](https://huggingface.co/Qwen/Qwen4-35B-A3B) — Qwen team
- [Qwen4 collection](https://huggingface.co/collections/Qwen/qwen4) — Hugging Face
- [Qwen4-Max](https://qwen.ai/blog?id=qwen4-max) — Qwen team
- [vLLM recipe for Qwen4-35B-A3B](https://recipes.vllm.ai/Qwen/Qwen4-35B-A3B)
- [AsyncGRPOTrainer documentation](https://huggingface.co/docs/trl/en/async_grpo_trainer) — Hugging Face TRL
