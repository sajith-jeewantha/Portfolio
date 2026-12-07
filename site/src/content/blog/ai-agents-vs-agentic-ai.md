---
title: 'AI agents vs agentic AI: what is the difference?'
description: 'Workflows, AI agents and agentic AI explained: how they differ in scope, planning, memory and risk, with diagrams, a code sketch and when to use each.'
pubDate: 2026-12-07T11:34:00Z
tags: ['agents', 'agentic-ai', 'llm', 'architecture']
series: 'llm-concepts'
seriesOrder: 13
draft: false
---

An **AI agent** is a single language-model system that uses tools in a loop to complete a well-defined task. **Agentic AI** is a broader kind of system in which several agents cooperate: it breaks a big goal into tasks, assigns them to specialised agents, shares memory between them and coordinates their work. The two terms are often used as if they were the same, but they describe different levels of autonomy and complexity, and mixing them up leads to over-built systems.

## Why the distinction matters

"Let's build an agent" can mean anything from a script that calls a model twice to a team of autonomous agents running for hours. Those systems differ enormously in cost, reliability, how hard they are to debug and how much oversight they need. Naming the level you actually need is the first design decision, and it's usually a lower level than people expect.

It helps to use a three-step scale: **workflow → AI agent → agentic AI**.

## Step 1: workflows

Anthropic's widely read [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) draws the first line. **Workflows** are systems where LLMs and tools are "orchestrated through predefined code paths". **Agents** are systems where the LLM dynamically directs "its own processes and tool usage".

In a workflow, *you* decide the steps; the model fills them in. The same post describes common workflow patterns:

- **Prompt chaining:** step 1's output becomes step 2's input (draft, then check, then translate).
- **Routing:** classify the input and send it to the right specialised prompt.
- **Parallelization:** run independent sub-tasks at the same time, or run the same task several times and vote.
- **Orchestrator-workers:** a central model splits a task and delegates the pieces.
- **Evaluator-optimizer:** one model generates, another critiques, and they iterate.

Workflows are predictable, cheap and easy to test. If you can write the steps down in advance, use one.

## Step 2: AI agents

When you **can't** predict the steps, for example "fix this failing test" or "find out why this customer's invoice is wrong", you let the model choose. An AI agent is a model with tools in a loop. It decides which tool to call, reads the result, decides the next step and stops when the task is done. Mechanically it is [function calling](/blog/function-calling/) repeated until the model says it has finished.

The survey [AI Agents vs. Agentic AI (Sapkota et al., 2025)](https://arxiv.org/abs/2505.10468) characterises AI agents as **single-entity**, tool-using LLM systems built for **well-defined tasks**.

## Step 3: agentic AI

**Agentic AI**, in the same survey's terms, adds four things on top of individual agents:

1. **Multi-agent collaboration:** several agents with different roles or skills.
2. **Task decomposition:** a goal is broken into sub-tasks dynamically.
3. **Persistent memory:** shared state that outlives a single conversation.
4. **Coordinated autonomy:** an orchestrator, or the agents among themselves, decide who does what and when.

```mermaid
flowchart TB
  subgraph AGENT["AI agent"]
    direction LR
    G1["goal"] --> LOOP["LLM ⇄ tools loop"] --> R1["result"]
  end
  subgraph AGENTIC["Agentic AI"]
    direction TB
    G2["goal"] --> ORCH["orchestrator agent"]
    ORCH --> W1["research agent"]
    ORCH --> W2["coding agent"]
    ORCH --> W3["review agent"]
    W1 & W2 & W3 --> MEM[("shared memory")]
    MEM --> ORCH
    ORCH --> R2["result"]
  end
  AGENT ~~~ AGENTIC
```

## Side by side

| | **Workflow** | **AI agent** | **Agentic AI** |
| --- | --- | --- | --- |
| Who decides the steps | your code | one model | several models, coordinated |
| Scope | a fixed process | one well-defined task | a broad goal |
| Planning | none (predefined) | step by step within the task | splits the goal into tasks and assigns them |
| Memory | what you pass along | mostly the current conversation | persistent, shared across agents and sessions |
| Protocols | API calls | function calling, [MCP](/blog/model-context-protocol-mcp/) | MCP plus agent-to-agent ([A2A](/blog/a2a-agent2agent-protocol/)) |
| Typical failure | a step's output is wrong | a wrong tool call or a hallucinated answer | errors spreading between agents, hard to trace |
| Cost and latency | lowest | medium | highest |

## A code sketch of the difference

This sketch has no API calls, so it runs as is. Stub functions stand in for model calls, so you can see the *shape* of each design. A real system would replace `llm_choose_tool` and `llm_plan` with model calls and the stub tools with real ones.

```python
from __future__ import annotations

# Stub "model" decisions so the sketch runs without an API key.
def llm_choose_tool(task: str, history: list[str]) -> str | None:
    steps = ["search_docs", "run_tests"]
    return steps[len(history)] if len(history) < len(steps) else None  # None = done

def llm_plan(goal: str) -> list[tuple[str, str]]:
    return [("research", f"collect facts for: {goal}"),
            ("coding", f"implement: {goal}"),
            ("review", f"review the change for: {goal}")]

TOOLS = {
    "search_docs": lambda task: f"docs about '{task}'",
    "run_tests": lambda task: "3 passed, 0 failed",
}

# --- AI agent: one model, tools in a loop, one task -------------------------
def ai_agent(task: str) -> list[str]:
    history: list[str] = []
    while (tool := llm_choose_tool(task, history)) is not None:
        history.append(f"{tool}: {TOOLS[tool](task)}")
    return history

# --- Agentic AI: an orchestrator splits the goal across specialised agents --
def agentic_system(goal: str) -> dict[str, list[str]]:
    shared_memory: dict[str, list[str]] = {}
    for role, sub_task in llm_plan(goal):
        shared_memory[role] = ai_agent(sub_task)  # each worker is itself an agent
    return shared_memory

print(ai_agent("fix the login bug"))
for role, trace in agentic_system("add password reset").items():
    print(role, "→", trace)
```

Notice that the agentic system *contains* agents. Each worker is the same tool loop, and the new parts are the planning step and the shared memory. Those new parts are also where most new failures appear.

## Choosing the right level

My rule of thumb:

1. **Start with a workflow.** If you can write the steps down, write them down.
2. **Move to a single agent** when the path genuinely can't be predicted, and give it good tools, clear stopping conditions and limits on iterations and spend.
3. **Move to agentic AI only when one agent clearly isn't enough.** Typical reasons are work that splits naturally into independent parallel parts (for example, researching many sources at once), very different skills that would overload one agent's context, or systems owned by different teams or companies.

The industry is split on step 3. Cognition's [Don't Build Multi-Agents](https://cognition.com/blog/dont-build-multi-agents) argues that agents working in parallel lose shared context and make conflicting decisions, and favours a single agent. Anthropic's [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) describes an orchestrator-worker design that pays off for broad research tasks. Both are worth reading, because they describe the same trade-off from opposite sides: **parallelism and specialisation versus shared context and simplicity**.

## Pitfalls

- **Calling a workflow an "agent".** That's harmless as marketing, but it leads to letting a model decide steps your code could have fixed, which adds failure modes for no benefit.
- **No observability.** With several agents, you need traces of every model call, tool call and hand-off, or debugging becomes guesswork.
- **Compounding errors.** In a chain of agents, one wrong intermediate result can mislead every agent after it. Add checks between stages.
- **Unbounded autonomy.** Set budgets, timeouts and human approval for irreversible actions, especially when agents can act on external systems.

## How it connects

- [Function calling](/blog/function-calling/): the loop at the heart of every agent.
- [Model Context Protocol (MCP)](/blog/model-context-protocol-mcp/): how agents get tools and data.
- [A2A protocol](/blog/a2a-agent2agent-protocol/): how agents from different systems talk to each other.
- [Agent Skills](/blog/agent-skills/): packaged know-how an agent loads when needed.
- Roadmaps: [Harness Engineering](/roadmaps/harness-engineering/) covers agent loops, sandboxing and evaluation, and [AI Engineering](/roadmaps/ai-engineering/) covers building products on top of them.

This post is part of a series. The [map of LLM concepts](/blog/llm-concepts-transformers-to-agentic-ai/) shows how all the pieces fit together.

## References

- [AI Agents vs. Agentic AI: A Conceptual Taxonomy, Applications and Challenges](https://arxiv.org/abs/2505.10468) — Sapkota, Roumeliotis and Karkee, 2025
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) — Anthropic, 2024
- [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) — Anthropic, 2025
- [Don't Build Multi-Agents](https://cognition.com/blog/dont-build-multi-agents) — Cognition, 2025
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) — Yao et al., 2022
