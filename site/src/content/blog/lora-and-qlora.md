---
title: 'LoRA and QLoRA explained: fine-tuning large models on one GPU'
description: 'How LoRA trains tiny low-rank adapters instead of billions of weights, how QLoRA adds 4-bit quantization, and a working PEFT example.'
pubDate: 2026-12-07T11:50:00Z
tags: ['llm', 'fine-tuning', 'lora', 'peft']
series: 'llm-concepts'
seriesOrder: 5
draft: false
---

**LoRA (Low-Rank Adaptation)** is a way to fine-tune a large model by freezing all of its original weights and training only a pair of small matrices added next to each layer. **QLoRA** is LoRA on top of a base model that has been quantized to 4 bits. Together they are the reason you can fine-tune a billion-parameter model on a single consumer GPU, or a free Colab notebook, instead of a cluster.

## The problem: full fine-tuning is expensive

[Fine-tuning](/blog/fine-tuning-llms/) normally updates every weight in the model. That is costly in three ways:

1. **Memory.** You need room for the weights, their gradients, and the optimizer state. With Adam, the optimizer keeps two extra numbers per parameter, so training needs several times the memory of just running the model.
2. **Storage.** Every fine-tuned version is a full copy of the model. Ten tasks means ten multi-gigabyte checkpoints.
3. **Risk.** Changing all the weights on a small dataset can make the model forget general skills it already had.

The LoRA paper ([Hu et al., 2021](https://arxiv.org/abs/2106.09685)) started from an observation: the *change* a model needs during fine-tuning seems to have a low "intrinsic rank". You don't need to move every weight independently; a much smaller update captures most of what matters.

## How LoRA works

Take one weight matrix $W_0$ in the model, say the query projection in an attention layer. Full fine-tuning would learn a new matrix $W_0 + \Delta W$. LoRA keeps $W_0$ frozen and writes the update as the product of two thin matrices:

$$
W = W_0 + \Delta W = W_0 + \frac{\alpha}{r} BA, \qquad B \in \mathbb{R}^{d \times r},\ A \in \mathbb{R}^{r \times k},\ r \ll \min(d, k)
$$

$r$ is the **rank**, usually between 4 and 64, and $\alpha$ is a scaling factor (`lora_alpha` in code). $A$ starts with small random values and $B$ starts at zero, so at the beginning $BA = 0$ and the model behaves exactly like the base model. Training then moves only $A$ and $B$.

```mermaid
flowchart TB
  X["input x"] --> W0["W₀ (frozen, d × k)"]
  X --> A["A (trainable, r × k)"]
  A --> B["B (trainable, d × r)"]
  W0 --> SUM(("+"))
  B --> SUM
  SUM --> H["output h = W₀x + BAx"]
```

The saving is large. For a $4096 \times 4096$ projection:

| | Trainable numbers |
| --- | --- |
| Full fine-tuning | $4096 \times 4096 \approx 16.8\text{M}$ |
| LoRA, $r = 8$ | $8 \times (4096 + 4096) \approx 65\text{k}$ |
| LoRA, $r = 16$ | $16 \times (4096 + 4096) \approx 131\text{k}$ |

On GPT-3 175B, the paper reports that LoRA cut the number of trainable parameters by **10,000×** and GPU memory by **3×** compared with full fine-tuning, while matching its quality on the tasks they tested.

LoRA has practical advantages beyond memory:

- **Tiny checkpoints.** You save only the adapter, often a few megabytes to a few hundred megabytes.
- **Swappable skills.** One base model can load different adapters for different tasks or customers.
- **No extra latency if you merge.** After training you can add $BA$ into $W_0$ and serve a normal model.

## How QLoRA goes further

LoRA shrinks what you *train*, but the frozen base model still has to fit in memory. **QLoRA** ([Dettmers et al., 2023](https://arxiv.org/abs/2305.14314)) shrinks the base model too, by storing it in 4 bits and training LoRA adapters in higher precision on top. Three ideas make that work without losing quality:

1. **4-bit NormalFloat (NF4).** Neural network weights are roughly normally distributed, so NF4 places its 16 possible values where the weights actually are, instead of spacing them evenly.
2. **Double quantization.** Quantization needs small "scale" constants for each block of weights. QLoRA quantizes those constants as well, saving a bit more memory per parameter.
3. **Paged optimizers.** When memory spikes (for example on a long sequence), optimizer state is paged to CPU memory instead of crashing the run.

The headline result: QLoRA fine-tuned a **65B-parameter model on a single 48 GB GPU** while keeping the quality of 16-bit fine-tuning. The paper's Guanaco models, trained this way in 24 hours on one GPU, reached 99.3% of ChatGPT's level on the Vicuna benchmark.

During the forward pass, each 4-bit weight block is de-quantized on the fly to the compute type (bfloat16), multiplied, and discarded. Gradients flow only into the LoRA matrices.

## A working example with PEFT

This sets up QLoRA for a small open model with Hugging Face [PEFT](https://huggingface.co/docs/peft/index) and [bitsandbytes](https://huggingface.co/docs/transformers/quantization/bitsandbytes):

```python
import torch
from transformers import AutoModelForCausalLM, BitsAndBytesConfig
from peft import LoraConfig, get_peft_model

bnb = BitsAndBytesConfig(                 # the "Q" in QLoRA: 4-bit frozen base model
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",            # NormalFloat 4
    bnb_4bit_use_double_quant=True,       # quantize the quantization constants too
    bnb_4bit_compute_dtype=torch.bfloat16,
)
model = AutoModelForCausalLM.from_pretrained(
    "Qwen/Qwen2.5-1.5B-Instruct", quantization_config=bnb, device_map="auto"
)

lora = LoraConfig(
    r=16,                         # rank of the update
    lora_alpha=32,                # scaling factor
    lora_dropout=0.05,
    target_modules="all-linear",  # add adapters to every linear layer
    task_type="CAUSAL_LM",
)
model = get_peft_model(model, lora)
model.print_trainable_parameters()   # typically well under 1% of all parameters
```

From here, train it like any other model, for example with [TRL's SFTTrainer](https://huggingface.co/docs/trl/sft_trainer) on a dataset of chat-formatted examples. Remove `quantization_config` and the same code becomes plain LoRA in 16-bit, which trains a little faster if the model fits in memory.

## Practical tips

**Start with these settings and change one thing at a time:**

- **Rank:** `r=8` or `r=16` is enough for most format and style tasks. Go higher only if the model underfits a genuinely new skill.
- **Alpha:** a common starting point is `lora_alpha = 2 * r`. Because the update is scaled by $\alpha / r$, changing the rank without changing alpha changes the effective learning rate.
- **Target modules:** adapting all linear layers (`"all-linear"`) usually beats adapting only the attention projections, at a small memory cost.
- **Learning rate:** LoRA tolerates higher learning rates than full fine-tuning, but watch the validation loss; small datasets overfit fast.

**Pitfalls I would watch for:**

- **Data matters more than settings.** A few hundred clean, consistent examples beat thousands of noisy ones.
- **Chat templates.** Train with the same chat template the model uses at inference, or the adapter learns the wrong format.
- **Merging a QLoRA adapter.** You can't merge directly into 4-bit weights. Load the base model in 16-bit, apply the adapter, then merge.
- **Always evaluate against the base model.** Keep a held-out set and compare before and after, so you know the adapter helped.

**When to use LoRA or QLoRA:** when prompting and [in-context learning](/blog/in-context-learning/) can't reliably produce the behaviour you need, when you need a fixed output format, or when you want a smaller model to specialise in one task. For adding fresh facts, [RAG](/blog/retrieval-augmented-generation-rag/) is usually the better tool.

## How it connects

- LoRA is the most common form of [fine-tuning](/blog/fine-tuning-llms/) today, and the adapters sit inside the attention and feed-forward layers of the [Transformer](/blog/transformer-architecture-explained/).
- It pairs well with [model distillation](/blog/model-distillation/): generate training data with a strong teacher, then LoRA-train a small student on it.
- The [Qwen 4](/blog/qwen-4/) launch post fine-tunes a LoRA adapter with reinforcement learning (GRPO), showing LoRA isn't only for supervised training.
- For a full study plan, see the Intermediate and Advanced stages of my [Deep Learning roadmap](/roadmaps/deep-learning/).

## References

- [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685) — Hu et al., 2021
- [QLoRA: Efficient Finetuning of Quantized LLMs](https://arxiv.org/abs/2305.14314) — Dettmers et al., 2023
- [PEFT documentation](https://huggingface.co/docs/peft/index) — Hugging Face
- [bitsandbytes quantization in Transformers](https://huggingface.co/docs/transformers/quantization/bitsandbytes) — Hugging Face
- [SFTTrainer documentation](https://huggingface.co/docs/trl/sft_trainer) — Hugging Face TRL
