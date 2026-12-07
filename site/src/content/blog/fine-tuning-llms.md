---
title: 'Fine-tuning LLMs: when, why and how to change the weights'
description: 'What fine-tuning is, how it compares with prompting and RAG, SFT and preference tuning, data quality, and a practical supervised fine-tuning example.'
pubDate: 2026-12-07T11:52:00Z
tags: ['ai', 'llm', 'fine-tuning', 'training']
series: 'llm-concepts'
seriesOrder: 4
draft: false
---

**Fine-tuning** means taking a pre-trained model and continuing to train it on your own, smaller dataset so that its weights change to fit your task. Pre-training gives a model broad knowledge of language; fine-tuning teaches it a specific behaviour, such as following a house style, always replying in valid JSON, or handling the vocabulary of one domain.

This post covers when fine-tuning is worth it, the main kinds (SFT and preference tuning), what makes training data good, and a small example you can run.

## The problem: a general model, a specific job

A strong base model can already do a lot with good prompts and [in-context learning](/blog/in-context-learning/). But some needs are hard to meet with prompts alone:

- **A consistent format or tone** across thousands of requests.
- **Long instructions** you pay for on every request; fine-tuning can "bake them in".
- **A smaller, cheaper model** that must match a larger one on one narrow task.
- **Skills that examples can't fully show**, such as a particular way of reasoning about your domain.

Fine-tuning is how the instruction-following chat models we use every day were made. InstructGPT ([Ouyang et al., 2022](https://arxiv.org/abs/2203.02155)) showed the classic recipe: supervised fine-tuning on human-written demonstrations, then reinforcement learning from human preferences.

## Prompting, RAG or fine-tuning?

These are complementary, not competitors:

| Need | Best first tool | Why |
| --- | --- | --- |
| Use up-to-date or private facts | [RAG](/blog/retrieval-augmented-generation-rag/) | facts change; retrieval is easy to update and cite |
| Try a new task quickly | prompting / few-shot | no training, changes in minutes |
| Consistent format, style or narrow skill | **fine-tuning** | behaviour is learned, not re-explained each time |
| Take actions in other systems | [function calling](/blog/function-calling/) | needs tools, not weights |
| Same quality from a smaller model | fine-tuning or [distillation](/blog/model-distillation/) | trades training cost for cheaper inference |

The most common mistake I see is using fine-tuning to add **facts**. A model fine-tuned on last month's documentation still won't know next month's, and it can't cite where an answer came from. Fine-tune for *behaviour*; retrieve for *knowledge*.

## The kinds of fine-tuning

```mermaid
flowchart TB
  BASE["pre-trained base model"] --> SFT["supervised fine-tuning (SFT)<br/>learn from example answers"]
  SFT --> PREF["preference tuning<br/>RLHF · DPO"]
  PREF --> RL["RL with verifiable rewards<br/>math, code, tests"]
  RL --> FINAL["assistant or task model"]
```

**Supervised fine-tuning (SFT).** Train on pairs of *prompt* and *ideal response*. It uses the same next-token loss as pre-training, but the loss is usually computed only on the response tokens, so the model learns to answer rather than to repeat prompts. This is where most custom fine-tunes stop.

**Preference tuning.** Train on pairs of a *better* and a *worse* answer to the same prompt. Classic RLHF ([Christiano et al., 2017](https://arxiv.org/abs/1706.03741); InstructGPT) trains a reward model and then optimises with PPO. [Direct Preference Optimization (DPO)](https://arxiv.org/abs/2305.18290) gets a similar effect without a separate reward model or an RL loop, which makes it much easier to run.

**Reinforcement learning with verifiable rewards.** For tasks with checkable answers, such as maths or code that must pass tests, the model is rewarded for correct results. [Tulu 3](https://arxiv.org/abs/2411.15124) describes a fully open recipe, and [DeepSeek-R1](https://arxiv.org/abs/2501.12948) showed it can teach reasoning. The [Qwen 4](/blog/qwen-4/) launch post uses this kind of RL to fine-tune a LoRA adapter for a security task.

## Full fine-tuning vs parameter-efficient fine-tuning

**Full fine-tuning** updates every weight. It needs memory for the weights, their gradients and the optimizer state, often several times the model's own size, so it is only practical for small models or large GPU budgets.

**Parameter-efficient fine-tuning (PEFT)** freezes the original weights and trains a small number of new ones. The most popular method is [LoRA](/blog/lora-and-qlora/), which can cut trainable parameters by thousands of times; [QLoRA](/blog/lora-and-qlora/) also loads the frozen model in 4-bit so a large model fits on one GPU. For most teams today, "fine-tuning" in practice means LoRA or QLoRA.

## Data matters more than anything

Fine-tuning learns exactly what you show it, including your mistakes. A few hundred to a few thousand **high-quality, consistent** examples usually beat a large, noisy dataset. Before training:

- **Write the examples you wish the model produced.** If the format varies in your data, it will vary in the output.
- **Cover the real distribution**, including hard and unusual inputs, not just easy ones.
- **Remove duplicates and contradictions.** Two examples that answer the same question differently teach confusion.
- **Hold out an evaluation set** that never goes into training, and measure before and after.
- **Use the model's chat template.** Every chat model expects a specific format for roles and turns; training with the wrong one quietly hurts quality.

Synthetic data can help: [Self-Instruct](https://arxiv.org/abs/2212.10560) showed a model can generate useful instruction data from a small seed set. Always review a sample by hand.

## A practical SFT example

This uses Hugging Face [TRL](https://huggingface.co/docs/trl/index) with a LoRA adapter on a small instruction-tuned model. The dataset is a list of chat conversations in the standard `messages` format:

```python
from datasets import Dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer

train = Dataset.from_list([
    {"messages": [
        {"role": "user", "content": "Ticket: I was charged twice this month."},
        {"role": "assistant", "content": '{"label": "BILLING", "priority": "high"}'},
    ]},
    {"messages": [
        {"role": "user", "content": "Ticket: The export button crashes the app."},
        {"role": "assistant", "content": '{"label": "BUG", "priority": "high"}'},
    ]},
    # ... a few hundred more real, reviewed examples
])

trainer = SFTTrainer(
    model="Qwen/Qwen2.5-1.5B-Instruct",
    train_dataset=train,
    args=SFTConfig(output_dir="ticket-triage-lora", num_train_epochs=3, learning_rate=2e-4),
    peft_config=LoraConfig(r=16, lora_alpha=32, target_modules="all-linear", task_type="CAUSAL_LM"),
)
trainer.train()
trainer.save_model()   # saves only the small LoRA adapter
```

After training, compare the base and fine-tuned models on your held-out set: format accuracy, label accuracy, and a few hand-read samples. If the fine-tuned model isn't clearly better, improve the data before adding more epochs.

## Pitfalls

- **Overfitting.** Too many epochs on a small dataset makes the model repeat training answers. Watch the evaluation loss, not just the training loss.
- **Catastrophic forgetting.** Heavy fine-tuning can weaken general abilities. LoRA, lower learning rates and mixing in some general data reduce this.
- **The alignment tax.** Tuning hard for one behaviour can make others worse. Re-run a few general checks, not only your task.
- **Leaking test data.** If evaluation examples sneak into training, your scores will look great and mean nothing.
- **Forgetting the serving cost.** A fine-tuned model is a new artifact to version, deploy and monitor. LoRA adapters make this easier because they are small files on top of one shared base model.

## How it connects

Fine-tuning sits between [in-context learning](/blog/in-context-learning/) (adapt without training) and [LoRA and QLoRA](/blog/lora-and-qlora/) (adapt cheaply). [Distillation](/blog/model-distillation/) is a special case where the training data comes from a larger teacher model. It all builds on the [Transformer](/blog/transformer-architecture-explained/). My [Deep Learning roadmap](/roadmaps/deep-learning/) walks through SFT, DPO and RL hands-on, from a small model you train yourself.

## References

- [Training language models to follow instructions with human feedback (InstructGPT)](https://arxiv.org/abs/2203.02155) — Ouyang et al., 2022.
- [Deep reinforcement learning from human preferences](https://arxiv.org/abs/1706.03741) — Christiano et al., 2017.
- [Direct Preference Optimization](https://arxiv.org/abs/2305.18290) — Rafailov et al., 2023.
- [Tulu 3: Pushing Frontiers in Open Language Model Post-Training](https://arxiv.org/abs/2411.15124) — Lambert et al., 2024.
- [Self-Instruct: Aligning Language Models with Self-Generated Instructions](https://arxiv.org/abs/2212.10560) — Wang et al., 2022.
- [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685) — Hu et al., 2021.
- [TRL documentation](https://huggingface.co/docs/trl/index) — Hugging Face.
- [Reinforcement Learning from Human Feedback](https://rlhfbook.com/) — Nathan Lambert's free book on post-training.
