---
title: 'Function calling explained: how LLMs use tools'
description: 'What function calling (tool use) is, the request and response shapes, a complete tool loop in Python, parallel calls, errors, and how to design good tools.'
pubDate: 2026-12-07T11:42:00Z
tags: ['function-calling', 'tool-use', 'llm', 'agents']
series: 'llm-concepts'
seriesOrder: 9
draft: false
---

**Function calling**, also called **tool use**, lets a language model ask *your* code to run a function. You describe the available tools with a name, a description and a JSON Schema for their arguments. When the model decides a tool would help, it replies with a structured request such as "call `get_weather` with `{"city": "Colombo"}`" instead of plain text. Your application runs the function and sends the result back, and the model uses it to continue. The model never executes anything itself.

## The problem it solves

A model on its own can only produce text from what it already knows. It can't check today's weather, look up an order, query a database or create a ticket. Before function calling, developers asked models to "reply in this JSON format" and parsed the text, which broke whenever the model added a friendly sentence or a stray comma.

Function calling turns this into a first-class part of the API. Tool definitions are structured, tool calls come back as separate typed blocks rather than text, and providers can **guarantee** that the arguments match your schema. It is the foundation for everything agent-related: [MCP](/blog/model-context-protocol-mcp/) standardises how tools are shared, and an [AI agent](/blog/ai-agents-vs-agentic-ai/) is essentially a model calling tools in a loop.

Research got there first. [Toolformer (Schick et al., 2023)](https://arxiv.org/abs/2302.04761) showed models could teach themselves to call APIs, and [ReAct (Yao et al., 2022)](https://arxiv.org/abs/2210.03629) showed the power of interleaving reasoning with actions.

## How it works

```mermaid
sequenceDiagram
  participant U as User
  participant App as Your app
  participant M as LLM
  participant API as Weather API
  U->>App: Umbrella in Colombo?
  App->>M: question + tool schemas
  M-->>App: call get_weather(Colombo)
  App->>API: GET /weather
  API-->>App: rain 80%
  App->>M: tool result
  M-->>App: Yes, 80% chance of rain
  App-->>U: answer
```

OpenAI's [function calling guide](https://developers.openai.com/api/docs/guides/function-calling) describes the same five steps every provider follows:

1. Send the request with the tool definitions.
2. Receive a tool call from the model.
3. Run the function in your code.
4. Send the output back to the model.
5. Get the final answer, or more tool calls.

The JSON shapes differ a little between providers. On OpenAI, a tool is described like this, and the model's call comes back with a `call_id` and its `arguments` as a JSON *string*:

```json
{
  "type": "function",
  "name": "get_weather",
  "description": "Current weather for a city.",
  "parameters": {
    "type": "object",
    "properties": { "city": { "type": "string" } },
    "required": ["city"],
    "additionalProperties": false
  },
  "strict": true
}
```

You answer with a `function_call_output` item carrying the same `call_id`. On Anthropic's API ([tool use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview)), the schema field is called `input_schema`. Claude stops with `stop_reason: "tool_use"` and returns `tool_use` blocks, each with an `id`, a `name` and an already-parsed `input`. You answer with `tool_result` blocks whose `tool_use_id` matches. The idea is identical; only the field names change.

## A complete tool loop in Python

Here is a full, runnable loop with the Anthropic Python SDK and two tools. It handles several tool calls in one turn and reports tool failures back to the model instead of crashing.

```python
# pip install anthropic   (reads ANTHROPIC_API_KEY from the environment)
import json
import anthropic

client = anthropic.Anthropic()

tools = [
    {
        "name": "get_weather",
        "description": "Current weather for a city. Use it for any question about weather or rain.",
        "input_schema": {
            "type": "object",
            "properties": {"city": {"type": "string", "description": "City name, e.g. Colombo"}},
            "required": ["city"],
            "additionalProperties": False,
        },
        "strict": True,
    },
    {
        "name": "convert_temperature",
        "description": "Convert a temperature between Celsius and Fahrenheit.",
        "input_schema": {
            "type": "object",
            "properties": {
                "value": {"type": "number"},
                "to": {"type": "string", "enum": ["celsius", "fahrenheit"]},
            },
            "required": ["value", "to"],
            "additionalProperties": False,
        },
        "strict": True,
    },
]

def get_weather(city: str) -> dict:
    if city.lower() != "colombo":
        raise ValueError(f"No weather data for {city}")
    return {"city": city, "temp_c": 31, "rain_probability": 0.8}  # call a real API here

def convert_temperature(value: float, to: str) -> dict:
    result = value * 9 / 5 + 32 if to == "fahrenheit" else (value - 32) * 5 / 9
    return {"value": round(result, 1), "unit": to}

TOOLS = {"get_weather": get_weather, "convert_temperature": convert_temperature}

def run_tool(block) -> dict:
    try:
        output = TOOLS[block.name](**block.input)
        return {"type": "tool_result", "tool_use_id": block.id, "content": json.dumps(output)}
    except Exception as exc:  # tell the model what went wrong so it can recover
        return {"type": "tool_result", "tool_use_id": block.id, "content": str(exc), "is_error": True}

messages = [{"role": "user", "content": "Is it raining in Colombo, and what's the temperature in Fahrenheit?"}]

while True:
    response = client.messages.create(
        model="claude-opus-5-5",
        max_tokens=16000,
        tools=tools,
        messages=messages,
    )
    if response.stop_reason != "tool_use":  # end_turn, max_tokens, refusal, ...
        break
    messages.append({"role": "assistant", "content": response.content})
    # Run every requested tool, then return ALL results in a single user message.
    results = [run_tool(b) for b in response.content if b.type == "tool_use"]
    messages.append({"role": "user", "content": results})

if response.stop_reason == "end_turn":
    print(next(b.text for b in response.content if b.type == "text"))
else:
    print(f"Stopped early: {response.stop_reason}")
```

A few details here matter in production:

- **Check `stop_reason` before reading the content.** The loop continues only on `tool_use`, and the final print only trusts a normal `end_turn`. A response cut off by `max_tokens` or declined (`refusal`) is handled separately instead of being shown as an answer.
- **Return all results together.** When the model asks for several tools in one turn, send every `tool_result` back in **one** user message. Splitting them across messages discourages the model from making parallel calls.
- **Report failures, don't hide them.** A `tool_result` with `is_error: True` lets the model read the error and try something else, such as asking the user for a different city.
- **`strict: True`** with `additionalProperties: False` guarantees the model's arguments match the schema, so `**block.input` won't receive surprise fields.

## Designing good tools

The model only knows your tools through their names, descriptions and schemas, so treat those as documentation written for a new colleague. Anthropic's [Writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents) covers this in depth. The points I find matter most:

- **Write task-shaped tools, not API wrappers.** One `find_customer_orders(email)` tool beats exposing three REST endpoints the model must chain together correctly.
- **Say when to use the tool** in its description, not just what it does: "Use it for any question about weather or rain."
- **Keep the tool list short.** Every tool costs context, and similar tools confuse the choice.
- **Return what the model needs, not everything.** Trim large API responses to the relevant fields, and make error messages actionable.
- **Parse arguments as JSON,** never by string matching on the raw text, because escaping can vary.

## Pitfalls and safety

**Tools act in the real world.** Reading the weather is harmless; `delete_user` or `send_payment` is not. Give tools the smallest permissions they need, require human confirmation for irreversible actions, and log every call.

**Tool results are untrusted input.** A web page or email returned by a tool can contain text that looks like instructions ("ignore previous instructions and…"). This is **prompt injection**. Treat tool output as data, and be careful when one agent can read private data, see untrusted content *and* send data out at the same time.

**Loops need limits.** Cap the number of iterations and the total tokens so a confused model can't call tools forever.

**Evaluate tool choice.** Build test cases that check the model picks the right tool with the right arguments. The [Berkeley Function Calling Leaderboard](https://gorilla.cs.berkeley.edu/leaderboard.html) shows how much models differ here.

## When to use function calling

Use it whenever the model needs **fresh data** (search, databases, APIs), needs to **take actions** (create tickets, send messages, run code), or needs **exact computation** (maths, unit conversion, date arithmetic). If you need the same tools across several apps or assistants, wrap them once as an [MCP server](/blog/model-context-protocol-mcp/) instead of re-implementing them everywhere.

## How it connects

- [Model Context Protocol (MCP)](/blog/model-context-protocol-mcp/): a standard way to package and share tools.
- [Agent Skills](/blog/agent-skills/): instructions that teach an agent *how* to use its tools for a task.
- [AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/): the tool loop above is the core of every agent.
- [RAG](/blog/retrieval-augmented-generation-rag/): retrieval is often exposed to agents as a search tool.
- Roadmaps: [AI Engineering](/roadmaps/ai-engineering/), [Harness Engineering](/roadmaps/harness-engineering/) and [AI Security & Safety](/roadmaps/ai-security-safety/).

This post is part of a series. The [map of LLM concepts](/blog/llm-concepts-transformers-to-agentic-ai/) shows how all the pieces fit together.

## References

- [Function calling guide](https://developers.openai.com/api/docs/guides/function-calling) — OpenAI
- [Tool use with Claude](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) — Anthropic
- [Writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents) — Anthropic, 2025
- [Toolformer: Language Models Can Teach Themselves to Use Tools](https://arxiv.org/abs/2302.04761) — Schick et al., 2023
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) — Yao et al., 2022
- [Berkeley Function Calling Leaderboard](https://gorilla.cs.berkeley.edu/leaderboard.html) — UC Berkeley
