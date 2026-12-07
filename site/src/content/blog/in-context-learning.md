---
title: 'In-context learning: how LLMs learn from examples in the prompt'
description: 'What in-context learning is, zero-shot vs few-shot prompting, chain-of-thought, why it works without training, and when to switch to fine-tuning.'
pubDate: 2026-12-07T11:54:00Z
tags: ['ai', 'llm', 'prompting', 'in-context-learning']
series: 'llm-concepts'
seriesOrder: 3
draft: false
---

**In-context learning (ICL)** is a large language model's ability to pick up a new task from instructions and examples placed *inside the prompt*, with no change to its weights. You show the model a few input–output pairs, and it continues the pattern for a new input. It is the reason a single model can classify tickets, translate, extract data and write SQL without being retrained for each job.

## The surprise that started it

Before 2020, adapting a model to a task meant [fine-tuning](/blog/fine-tuning-llms/): collect labelled data, update the weights, deploy a new model. Then OpenAI's GPT-3 paper, [Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165), showed that a large enough model could do many tasks with the task and demonstrations "specified purely via text interaction with the model", with no gradient updates at all. GPT-3 had 175B parameters, and the effect grew stronger with scale.

That changed how we build with AI. For many problems, the "training data" became a well-written prompt.

## Zero-shot, one-shot and few-shot

The names describe how many examples you include:

**Zero-shot:** only an instruction.

```text
Classify the support ticket as BUG, BILLING or FEATURE.
Ticket: "My invoice shows the wrong company name."
Label:
```

**Few-shot:** an instruction plus a handful of worked examples.

```text
Classify the support ticket as BUG, BILLING or FEATURE.

Ticket: "I was charged twice this month."          -> BILLING
Ticket: "The export button crashes the app."       -> BUG
Ticket: "Please add dark mode to the dashboard."   -> FEATURE
Ticket: "My invoice shows the wrong company name." ->
```

Few-shot examples do more than show the answer. They fix the **output format**, show the **label set**, and demonstrate **edge cases** in a way that instructions alone often can't.

## Why does it work?

```mermaid
flowchart TB
  P["prompt: instruction + examples + new input"] --> M["frozen LLM<br/>(weights never change)"]
  M --> O["output that follows the pattern"]
  O -. "next request starts fresh" .-> P
```

A decoder [Transformer](/blog/transformer-architecture-explained/) predicts the next token given everything before it. During pre-training on huge amounts of text, it saw countless documents with repeating structure: question–answer lists, tables, translated sentence pairs. Recognising a pattern and continuing it is exactly what next-token prediction rewards. Attention lets each new token look back at the examples and copy their structure.

The important consequence is that **nothing is remembered**. The "learning" lives only in the context window for that one request. Remove the examples and the skill disappears.

## Chain-of-thought: examples of reasoning, not just answers

A powerful variant is to include examples that show the *reasoning steps* before the answer. [Chain-of-Thought Prompting (Wei et al., 2022)](https://arxiv.org/abs/2201.11903) showed this greatly improves multi-step problems such as arithmetic and logic. [Self-Consistency (Wang et al., 2022)](https://arxiv.org/abs/2203.11171) goes further: sample several reasoning paths and take the majority answer.

```text
Q: A shop has 23 apples. It sells 9 and buys 12 more. How many now?
A: It starts with 23. After selling 9 it has 23 - 9 = 14. Buying 12 gives 14 + 12 = 26. The answer is 26.

Q: A server handles 40 requests per second. Traffic grows by 25%. How many per second now?
A:
```

Modern reasoning models do much of this "thinking" on their own, but showing the expected reasoning style is still useful for consistent output.

## Running few-shot prompts in code

With the Anthropic Python SDK, few-shot examples can be written as earlier conversation turns, which keeps them cleanly separated from the real input:

```python
import anthropic

client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from the environment

examples = [
    ("I was charged twice this month.", "BILLING"),
    ("The export button crashes the app.", "BUG"),
    ("Please add dark mode to the dashboard.", "FEATURE"),
]

messages = []
for ticket, label in examples:
    messages.append({"role": "user", "content": ticket})
    messages.append({"role": "assistant", "content": label})
messages.append({"role": "user", "content": "My invoice shows the wrong company name."})

response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=16000,
    system="Classify each support ticket. Reply with exactly one word: BUG, BILLING or FEATURE.",
    messages=messages,
)
print(next(b.text for b in response.content if b.type == "text"))
```

The same idea works with any chat API or open model: the examples are just context.

## Tips for good in-context examples

- **Cover the label space.** Include at least one example of every class, especially rare ones.
- **Use realistic inputs.** Examples should look like your real data: same length, same messiness, same language.
- **Vary the examples.** If every positive example is short and every negative one is long, the model may learn length instead of meaning.
- **Mind the order.** Models can be biased towards the last examples. Shuffle them when you test.
- **Specify the format exactly.** Say "one word" or "valid JSON with keys x and y", and make every example follow it.
- **Measure, don't guess.** Keep a small evaluation set of real inputs with expected outputs, and re-run it whenever you change the prompt.

[A Survey on In-context Learning](https://arxiv.org/abs/2301.00234) and [The Prompt Report](https://arxiv.org/abs/2406.06608) collect many more techniques and the evidence behind them.

## Dynamic few-shot: choose examples per request

A fixed set of examples works for small tasks, but with many categories or very different inputs you can't fit every useful example into one prompt. A common pattern is **dynamic few-shot**: keep a library of good, reviewed examples, and for each new input retrieve the handful most similar to it, using the same embedding search that powers [RAG](/blog/retrieval-augmented-generation-rag/). The prompt stays short, and every request gets the examples most likely to help.

This also gives you a simple improvement loop. When the model gets an input wrong, you correct the answer, add the pair to the library, and similar inputs in future pick it up automatically, with no retraining. Over time the library becomes a valuable dataset of its own, and if you later decide to [fine-tune](/blog/fine-tuning-llms/), it is ready-made training data.

## Limits: when to move beyond the prompt

In-context learning is the cheapest way to adapt a model, but it has real limits:

| Limit | What happens | Better tool |
| --- | --- | --- |
| Context size and cost | every request pays for every example | [fine-tuning](/blog/fine-tuning-llms/) or [LoRA](/blog/lora-and-qlora/) |
| Facts the model doesn't know | examples can't teach a whole knowledge base | [RAG](/blog/retrieval-augmented-generation-rag/) |
| Strict, repeated behaviour at scale | outputs drift between requests | fine-tuning, plus structured outputs |
| Actions in the real world | text alone can't call your systems | [function calling](/blog/function-calling/) |

A practical rule: **start with zero-shot, add few-shot examples, add retrieval, and only fine-tune when you've measured that prompting isn't enough.**

## How it connects

In-context learning is what made modern prompt and context engineering possible. It sits between the [Transformer](/blog/transformer-architecture-explained/) (the ability comes from scale) and [fine-tuning](/blog/fine-tuning-llms/) (the next step when prompts aren't enough). [RAG](/blog/retrieval-augmented-generation-rag/) is in-context learning with retrieved documents, and the [Prompt & Context Engineering roadmap](/roadmaps/context-engineering/) goes deeper into designing what goes into the context window.

## References

- [Language Models are Few-Shot Learners](https://arxiv.org/abs/2005.14165) — Brown et al., 2020 (GPT-3).
- [A Survey on In-context Learning](https://arxiv.org/abs/2301.00234) — Dong et al., 2022.
- [Chain-of-Thought Prompting Elicits Reasoning in Large Language Models](https://arxiv.org/abs/2201.11903) — Wei et al., 2022.
- [Self-Consistency Improves Chain of Thought Reasoning in Language Models](https://arxiv.org/abs/2203.11171) — Wang et al., 2022.
- [The Prompt Report: A Systematic Survey of Prompt Engineering Techniques](https://arxiv.org/abs/2406.06608) — Schulhoff et al., 2024.
- [Prompt engineering overview](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/overview) — Anthropic documentation.
