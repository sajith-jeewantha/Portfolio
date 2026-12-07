---
title: 'A2A explained: how AI agents talk to each other with the Agent2Agent protocol'
description: 'What the A2A (Agent2Agent) protocol is, how Agent Cards, tasks, messages and artifacts work in v1.0, and how A2A complements MCP.'
pubDate: 2026-12-07T11:36:00Z
tags: ['a2a', 'agents', 'multi-agent', 'protocols']
series: 'llm-concepts'
seriesOrder: 12
draft: false
---

The **Agent2Agent (A2A) protocol** is an open standard that lets AI agents discover each other and work together, even when they were built by different companies, with different frameworks, on different clouds. An agent publishes a description of what it can do, and other agents can send it tasks and get results back over plain HTTP. Where [MCP](/blog/model-context-protocol-mcp/) connects an agent to **tools and data**, A2A connects an agent to **other agents**.

## A short history

- **April 2025:** Google launched A2A.
- **June 2025:** the [Linux Foundation launched the Agent2Agent project](https://linuxfoundation.org/press/linux-foundation-launches-the-agent2agent-protocol-project-to-enable-secure-intelligent-communication-between-ai-agents) to give it vendor-neutral governance.
- **March 2026:** version **1.0** shipped, adding multi-protocol bindings, version negotiation, multi-tenancy and signed Agent Cards.
- **August 2026:** A2A [joined the Agentic AI Foundation](https://aaif.io/blog/a2a-joins-aaif), the same foundation that hosts MCP, with backing from more than 150 organisations.

## The problem: agents as black boxes

Imagine a travel assistant. It needs flights from an airline's agent, hotels from a booking company's agent, and visa rules from a government service's agent. Each of those agents:

- is built and run by a different organisation;
- uses its own framework and model;
- won't expose its internal tools, prompts or memory.

You can't wire them together with [function calling](/blog/function-calling/), because you don't get their tools; you only get the agent. You need a way to *ask another agent to do a job*: describe the job, follow its progress, answer its follow-up questions and receive the result. That's what A2A standardises.

## How it works

```mermaid
flowchart TB
  U["User"] --> TA["Travel agent (A2A client)"]
  TA <-->|"A2A"| FA["Flight agent<br/>(another company)"]
  TA <-->|"A2A"| HA["Hotel agent"]
  TA -->|"MCP"| CAL["Calendar tools"]
  FA -->|"MCP"| AIR[("airline APIs")]
```

Every interaction has two sides. The **client** agent sends work, and the **remote** agent (the server) does it. The remote agent stays *opaque*: the client sees what the agent advertises, never how it works inside. Notice that each agent can still use MCP for its own tools. The [specification](https://a2a-protocol.org/latest/specification/) calls the two protocols complementary.

### 1. Discovery with the Agent Card

Every A2A agent publishes an **Agent Card**, a JSON "business card", at a well-known URL:

```text
https://<agent-host>/.well-known/agent-card.json
```

The spec makes these fields required: `name`, `description`, `supportedInterfaces`, `version`, `capabilities`, `defaultInputModes`, `defaultOutputModes` and `skills`. Here is a valid card for a ticket-triage agent:

```json
{
  "name": "Ticket Triage Agent",
  "description": "Classifies support tickets and drafts first replies.",
  "version": "1.0.0",
  "supportedInterfaces": [
    { "url": "https://agents.example.com/triage/a2a/v1", "protocolBinding": "HTTP+JSON", "protocolVersion": "1.0" }
  ],
  "capabilities": { "streaming": true, "pushNotifications": false },
  "defaultInputModes": ["text/plain"],
  "defaultOutputModes": ["text/plain", "application/json"],
  "skills": [
    {
      "id": "triage",
      "name": "Ticket triage",
      "description": "Labels a ticket as BUG, BILLING or FEATURE with a confidence score.",
      "tags": ["support", "classification"],
      "examples": ["Triage: 'I was charged twice this month.'"]
    }
  ]
}
```

- `supportedInterfaces` is an ordered list; the first entry is the preferred way to connect. v1.0 lets one agent offer several protocol bindings.
- `skills` is the agent's menu. Other agents (and their LLMs) read these descriptions to decide whether to delegate a job here.
- Optional fields include `provider`, `securitySchemes` and `signatures` (JSON Web Signatures, so a client can check the card hasn't been tampered with).

These A2A *skills* are capability descriptions. They're not the same thing as [Agent Skills](/blog/agent-skills/), which are packaged instructions an agent loads for itself.

### 2. Work as tasks, messages, parts and artifacts

The data model is small:

| Object | What it is |
| --- | --- |
| **Message** | one turn of communication, with a `messageId`, a `role` (`ROLE_USER` from the client, `ROLE_AGENT` from the remote agent) and `parts` |
| **Part** | the smallest piece of content: exactly one of `text`, `raw` (bytes), `url` (a file link) or `data` (structured JSON) |
| **Task** | the unit of work, with an id, a context id, a status, a history and artifacts |
| **Artifact** | an output of a task, made of parts, e.g. a report or a JSON result |

A task moves through clear states. It is `TASK_STATE_SUBMITTED`, then `TASK_STATE_WORKING`, and ends as `TASK_STATE_COMPLETED`, `TASK_STATE_FAILED`, `TASK_STATE_CANCELED` or `TASK_STATE_REJECTED`. Two **interrupted** states let the remote agent pause and ask for help: `TASK_STATE_INPUT_REQUIRED` (it needs more information) and `TASK_STATE_AUTH_REQUIRED` (it needs credentials).

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED
  SUBMITTED --> WORKING
  WORKING --> INPUT_REQUIRED
  INPUT_REQUIRED --> WORKING
  WORKING --> COMPLETED
  WORKING --> FAILED
  WORKING --> CANCELED
  SUBMITTED --> REJECTED
  COMPLETED --> [*]
  FAILED --> [*]
```

This lifecycle is what makes A2A suitable for long-running work: a remote agent can take minutes or hours, stream progress updates, ask a question halfway, and deliver artifacts at the end.

### 3. Sending a message

With the HTTP+JSON binding, a client sends a message like this (adapted from the spec's example):

```text
POST /message:send HTTP/1.1
Host: agents.example.com
Content-Type: application/a2a+json
Authorization: Bearer <token>
```

```json
{
  "message": {
    "messageId": "6f1c2b9e-1d2f-4a51-9a39-6f9b8d0f2c11",
    "role": "ROLE_USER",
    "parts": [{ "text": "Triage: 'The export button crashes the app.'" }]
  }
}
```

The response is either a direct message or a **Task** that you can follow until it reaches a terminal state.

## A small Python example: discovering an agent

Discovery is just an HTTP GET, so you can explore A2A agents with the standard library. This script fetches an Agent Card, picks the preferred interface and lists the skills:

```python
import json
import sys
from urllib.request import urlopen


def discover(base_url: str) -> dict:
    """Fetch and summarise an A2A Agent Card."""
    with urlopen(f"{base_url.rstrip('/')}/.well-known/agent-card.json", timeout=10) as resp:
        card = json.load(resp)

    required = ["name", "description", "supportedInterfaces", "version",
                "capabilities", "defaultInputModes", "defaultOutputModes", "skills"]
    missing = [field for field in required if field not in card]
    if missing:
        raise ValueError(f"Not a valid Agent Card, missing: {missing}")

    preferred = card["supportedInterfaces"][0]
    print(f"{card['name']} v{card['version']}: {card['description']}")
    print(f"Connect via {preferred['protocolBinding']} at {preferred['url']}")
    for skill in card["skills"]:
        print(f"  - {skill['name']}: {skill['description']}")
    return card


if __name__ == "__main__":
    discover(sys.argv[1])  # e.g. python discover.py https://agents.example.com
```

For real projects, use an official A2A SDK rather than raw HTTP, so you get streaming, push notifications and authentication handled for you.

## Practical tips and pitfalls

- **Start with one remote agent.** Multi-agent systems add cost, latency and new ways to fail. Add a second agent only when one clearly isn't enough.
- **Write skill descriptions for an LLM reader.** Another agent's model decides whether to delegate based on your `skills[].description` and `examples`. Vague descriptions mean wrong or missed delegations.
- **Authenticate both ways.** Declare `securitySchemes` in your card, require auth on your endpoint, and verify card signatures when you rely on a third-party agent.
- **Treat remote output as untrusted.** An artifact from another organisation's agent is data, not instructions. Prompt injection can travel between agents, so validate before acting on it.
- **Design for interruptions.** Handle `INPUT_REQUIRED` and `AUTH_REQUIRED` properly instead of treating everything that isn't `COMPLETED` as failure.

## When to use A2A

**Use A2A when** you need to delegate work to an agent you don't control or can't see inside: a partner's agent, another team's service, or a specialised agent you want to reuse across many products.

**You don't need A2A when** everything lives in one codebase. Calling your own sub-agent as a function, or exposing its capabilities as [MCP tools](/blog/model-context-protocol-mcp/), is simpler. A2A earns its keep at organisation and team boundaries.

## How it connects

- [MCP](/blog/model-context-protocol-mcp/) is the agent-to-tools half of the stack. A2A is the agent-to-agent half.
- [AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/) explains why multi-agent ("agentic") systems need protocols like A2A.
- [Function calling](/blog/function-calling/) is how each individual agent uses its own tools.
- The [AI Engineering](/roadmaps/ai-engineering/) and [Harness Engineering](/roadmaps/harness-engineering/) roadmaps cover building and operating agents.

## References

- [A2A protocol specification](https://a2a-protocol.org/latest/specification/)
- [Linux Foundation launches the Agent2Agent protocol project](https://linuxfoundation.org/press/linux-foundation-launches-the-agent2agent-protocol-project-to-enable-secure-intelligent-communication-between-ai-agents) — Linux Foundation, 2025
- [A2A joins AAIF's open agentic stack](https://aaif.io/blog/a2a-joins-aaif) — Agentic AI Foundation, 2026
- [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol) — Anthropic, 2024
