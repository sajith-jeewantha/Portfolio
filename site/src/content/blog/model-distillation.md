---
title: 'Model distillation explained: teaching a small model to think like a big one'
description: 'How knowledge distillation transfers what a large teacher model knows into a small, fast student, with the math, PyTorch code, DistilBERT and DeepSeek-R1.'
pubDate: 2026-12-07T11:48:00Z
tags: ['llm', 'distillation', 'deep-learning', 'efficiency']
series: 'llm-concepts'
seriesOrder: 6
draft: false
---

**Model distillation** (or *knowledge distillation*) trains a small **student** model to imitate a large **teacher** model. The student learns from the teacher's outputs, not just from the original labels, and ends up far smaller and faster while keeping much of the teacher's quality. It is one of the main reasons capable AI models now run on laptops, phones and cheap servers.

## The problem: the best models are too big to serve

Large models are accurate, but every request costs memory, GPU time and latency. Often you don't need all of that general ability. You need a model that is very good at *your* task and cheap to run. Training a small model directly on your labelled data is one option, but it usually performs noticeably worse than the big model. Distillation closes much of that gap by letting the big model teach the small one.

## The key idea: learn from soft targets

The classic paper, [Distilling the Knowledge in a Neural Network (Hinton, Vinyals and Dean, 2015)](https://arxiv.org/abs/1503.02531), made a simple but powerful point. A normal label says only "this image is a 2". The teacher's full probability distribution says much more: "it's a 2, it looks a little like a 3, and it looks nothing like a 7". Those small probabilities on the wrong answers carry "dark knowledge" about how classes relate, and the student can learn from them.

The problem is that a confident teacher puts almost all its probability on one answer, hiding that information. Distillation fixes this with a **temperature** $T$ in the softmax:

$$
p_i = \frac{\exp(z_i / T)}{\sum_j \exp(z_j / T)}
$$

where $z_i$ are the logits (raw scores). With $T = 1$ you get the normal softmax; a higher $T$ spreads the probability out. For example, logits of $(5, 3, 1)$ give:

| Temperature | Probabilities |
| --- | --- |
| $T = 1$ | 0.867, 0.117, 0.016 |
| $T = 4$ | 0.506, 0.307, 0.186 |

At $T = 4$, the student can clearly see that the second class is "closer" than the third.

## How training works

The student is trained on a weighted mix of two losses: the normal cross-entropy with the true labels, and the KL divergence between the teacher's and student's softened distributions:

$$
\mathcal{L} = \alpha \, \mathrm{CE}\big(y, \sigma(z_s)\big) + (1 - \alpha)\, T^2 \, \mathrm{KL}\big(\sigma(z_t / T) \,\|\, \sigma(z_s / T)\big)
$$

Here $z_t$ and $z_s$ are the teacher and student logits. The $T^2$ factor keeps the gradient sizes comparable when you change the temperature, as the original paper notes.

```mermaid
flowchart TB
  X["training input"] --> T["teacher model (large, frozen)"]
  X --> S["student model (small, trainable)"]
  T --> ST["soft targets: softmax(z_t / T)"]
  S --> SS["student outputs: softmax(z_s / T)"]
  ST --> KL["KL divergence"]
  SS --> KL
  S --> CE["cross-entropy with true label"]
  KL --> L["total loss"]
  CE --> L
  L -->|"backprop into student only"| S
```

## Code: a distillation training step in PyTorch

```python
import torch
import torch.nn.functional as F


def distillation_loss(student_logits, teacher_logits, labels, T=2.0, alpha=0.5):
    hard = F.cross_entropy(student_logits, labels)
    soft = F.kl_div(
        F.log_softmax(student_logits / T, dim=-1),
        F.softmax(teacher_logits / T, dim=-1),
        reduction="batchmean",
    ) * (T * T)
    return alpha * hard + (1 - alpha) * soft


def train_step(student, teacher, optimizer, inputs, labels):
    teacher.eval()
    with torch.no_grad():                 # the teacher is frozen
        teacher_logits = teacher(inputs)
    student_logits = student(inputs)
    loss = distillation_loss(student_logits, teacher_logits, labels)
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()
    return loss.item()
```

`teacher` and `student` can be any models with the same output classes. Start with `T` between 2 and 4 and `alpha` around 0.5, then tune on a validation set.

## Three flavours of distillation

1. **Logit (response) distillation.** The student matches the teacher's output probabilities, as above. It needs access to the teacher's logits, so it works when you run the teacher yourself.
2. **Feature distillation.** The student also matches the teacher's internal representations, such as hidden states or attention patterns. DistilBERT used this idea alongside logit matching.
3. **Sequence-level (data) distillation.** The teacher generates complete answers, and the student is [fine-tuned](/blog/fine-tuning-llms/) on them as ordinary training data. This is the common approach for LLMs, because it only needs the teacher's text output.

## Two well-known results

**DistilBERT** ([Sanh et al., 2019](https://arxiv.org/abs/1910.01108)) distilled [BERT](/blog/bert-explained/) into a model that is **40% smaller and 60% faster** while keeping **97%** of its language-understanding performance. It became a default choice for fast text classification and is still widely used ([model card](https://huggingface.co/distilbert/distilbert-base-uncased)).

**DeepSeek-R1** ([DeepSeek-AI, 2025](https://arxiv.org/abs/2501.12948)) used sequence-level distillation for reasoning. The team fine-tuned six small dense models, based on Qwen2.5 and Llama, on samples generated by R1. According to the [project repository](https://github.com/deepseek-ai/DeepSeek-R1), the distilled Qwen-32B model scores 72.6 on AIME 2024 (pass@1), ahead of OpenAI o1-mini's 63.6, although it doesn't beat o1-mini on every benchmark.

## Practical tips and pitfalls

- **Pick a teacher that is good at your task.** The student can rarely beat its teacher on the distilled task; a weak teacher gives a weak student.
- **Filter the teacher's outputs.** For sequence-level distillation, check answers before training: run the tests for code, verify the result for math, and remove obviously wrong samples.
- **Mind the capacity gap.** If the student is tiny compared with the teacher, it may not be able to imitate it. A middle-sized "teacher assistant" or more training data can help.
- **Check the terms of use.** Many commercial model licences and API terms restrict using outputs to train other models. Read them before you distil from a hosted model.
- **Evaluate on your own data.** Compare teacher, student and a non-distilled baseline on the same held-out set.

**When to use distillation:** when you have a model that works but is too slow or expensive to serve, when you need to run on limited hardware, or when you want a specialist model for one task. It combines naturally with quantization and [LoRA](/blog/lora-and-qlora/) for even cheaper deployment.

## How it connects

- Distillation shrinks the [Transformer](/blog/transformer-architecture-explained/)-based models used everywhere else in this series.
- Sequence-level distillation is just [fine-tuning](/blog/fine-tuning-llms/) on teacher-generated data, often done with [LoRA or QLoRA](/blog/lora-and-qlora/).
- Mixture-of-Experts designs such as [Qwen 4](/blog/qwen-4/) take a different route to efficiency: a large model that only uses a small part of itself per token.
- For deployment-side efficiency (quantization, KV caches, serving), see my [Inference Optimization & GPU roadmap](/roadmaps/inference-gpu/).

## References

- [Distilling the Knowledge in a Neural Network](https://arxiv.org/abs/1503.02531) — Hinton, Vinyals and Dean, 2015
- [DistilBERT, a distilled version of BERT: smaller, faster, cheaper and lighter](https://arxiv.org/abs/1910.01108) — Sanh et al., 2019
- [DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning](https://arxiv.org/abs/2501.12948) — DeepSeek-AI, 2025
- [DeepSeek-R1 repository](https://github.com/deepseek-ai/DeepSeek-R1) — distilled model results
- [distilbert-base-uncased model card](https://huggingface.co/distilbert/distilbert-base-uncased) — Hugging Face
