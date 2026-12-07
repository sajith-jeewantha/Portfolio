---
title: 'MCP explained: the Model Context Protocol in 2026, with a Python server'
description: 'What the Model Context Protocol is, how hosts, clients and servers fit together, what changed in the 2026-07-28 spec, and how to build an MCP server in Python.'
pubDate: 2026-12-07T11:40:00Z
tags: ['mcp', 'agents', 'llm', 'python']
series: 'llm-concepts'
seriesOrder: 10
draft: false
---

The **Model Context Protocol (MCP)** is an open standard for connecting AI applications to tools and data. Instead of writing a custom integration for every pair of "AI app" and "system", you wrap each system **once** as an MCP *server*. Any MCP-compatible *host*, such as an IDE, a chat app or an agent, can then use it. Anthropic introduced MCP in [November 2024](https://www.anthropic.com/news/model-context-protocol). In December 2025 it was [donated to the Agentic AI Foundation](https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation) under the Linux Foundation, so today it is a vendor-neutral standard.

I work with AI agents and MCP at Choreo Labs, and MCP is the piece of the agent stack I reach for most often. This post explains how it works, what changed in the latest specification, and how to build a small server in Python.

## The problem: N apps × M tools

[Function calling](/blog/function-calling/) lets a model ask your code to run a tool. That works well inside one application. The trouble starts when you have many of each:

- 10 AI applications that each need 20 tools means **200 integrations**, each with its own schema, auth and error handling.
- Every time a tool's API changes, you update it in every application.
- Tools written for one vendor's SDK don't work in another's.

MCP turns the multiplication into an addition: 10 hosts + 20 servers. Each tool is described once, in a standard format, and works everywhere.

## How it works: hosts, clients and servers

```mermaid
flowchart TB
  subgraph HOST["Host application (IDE, chat app, agent)"]
    LLM["LLM"]
    C1["MCP client"]
    C2["MCP client"]
  end
  C1 <-->|"JSON-RPC · stdio"| S1["MCP server: files"]
  C2 <-->|"JSON-RPC · Streamable HTTP"| S2["MCP server: GitHub"]
  S1 --> R1[("local files")]
  S2 --> R2[("GitHub API")]
```

- The **host** is the application the user works in. It owns the model and decides what the model may see and do.
- Inside the host, an **MCP client** keeps one connection to one server.
- An **MCP server** exposes capabilities from a system: a filesystem, a database, a SaaS API, an internal platform.

Messages use **JSON-RPC 2.0**. There are two standard transports:

- **stdio** for local servers that the host starts as a subprocess;
- **Streamable HTTP** for remote servers you deploy.

The older HTTP+SSE transport is deprecated.

## The three primitives (and who controls each)

A server can offer three kinds of things. The useful mental model is *who decides when each is used*:

| Primitive | Controlled by | What it is | Example |
| --- | --- | --- | --- |
| **Tools** | the model | functions the model can call | `create_issue`, `run_query` |
| **Resources** | the application | data the host can read and attach as context | a file, a database row, a document |
| **Prompts** | the user | reusable templates the user picks | "Review this pull request" |

On the client side, the current spec lists **elicitation**: a way for a server to ask the user for missing input, such as a confirmation or a value it needs, during an operation.

## What changed in the 2026-07-28 specification

MCP moves fast, and a lot of tutorials online describe older revisions. The latest specification is **[2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28)** (the previous one was 2025-11-25), and its [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) includes some big changes:

- **The protocol is now stateless.** The `initialize` handshake and the `Mcp-Session-Id` header are gone, and a new `server/discover` request lets a client learn what a server offers. Stateless servers are much easier to scale behind a load balancer.
- **Server-initiated requests are replaced by multi round-trip requests.** A server that needs more input returns an `input_required` result instead of calling back into the client.
- **Sampling, roots and logging are deprecated.** If a tutorial builds on them, it was written for an older revision.
- **Tasks moved out of the core** into an official extension, alongside other extensions such as Skills over MCP and MCP Apps.

If you maintain an older server, read the changelog before upgrading; the official SDKs handle most of the protocol details for you.

## Build a server in Python

The official [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) is now at **version 2** (v2.3.0 at the time of writing). It needs Python 3.11 or newer.

```bash
uv add "mcp[cli]"      # or: pip install "mcp[cli]"
```

A server is a few type-hinted functions. This one exposes one tool and one templated resource:

```python
# server.py
from mcp.server import MCPServer

mcp = MCPServer("Weather")


@mcp.tool()
def get_weather(city: str) -> dict:
    """Current weather for a city."""
    return {"city": city, "rain_probability": 0.8}  # call a real API here


@mcp.resource("forecast://{city}")
def forecast(city: str) -> str:
    """Three-day forecast as plain text."""
    return f"{city}: rain, rain, sun"
```

Notice what isn't there: no JSON Schema, no request parsing and no validation code. The type hints (`city: str`) **are** the schema, and the docstring becomes the description the model reads. Compare this with the hand-written schema in the [function calling](/blog/function-calling/) post.

Try it in the MCP Inspector, then serve it over HTTP:

```bash
uv run mcp dev server.py                              # interactive testing in the MCP Inspector
uv run mcp run server.py --transport streamable-http  # serve over Streamable HTTP
```

The same package is also a full MCP **client**. With the server running over HTTP:

```python
import asyncio

from mcp import Client


async def main() -> None:
    async with Client("http://localhost:8000/mcp") as client:
        result = await client.call_tool("get_weather", {"city": "Colombo"})
        print(result.structured_content)


asyncio.run(main())
```

A URL means Streamable HTTP. `Client` can also launch a local server as a stdio subprocess.

## Designing good MCP tools

The protocol is the easy part. Tool design decides whether an agent actually succeeds. The lessons I keep coming back to, which match Anthropic's guide to [writing effective tools for agents](https://www.anthropic.com/research/writing-tools-for-agents):

1. **Design for tasks, not endpoints.** One tool per REST endpoint gives the model too many small choices. `find_order_by_customer_email` beats `list_orders` + `get_customer` + `filter`.
2. **Write descriptions for a new colleague.** Say what the tool does, when to use it, what each argument means, and what it returns. The model only knows what you write.
3. **Return useful, compact results.** Return the fields the model needs, not a 5,000-line JSON dump. Large outputs burn context and hide the important part.
4. **Make errors actionable.** `"Unknown city 'Colmbo'. Did you mean 'Colombo'?"` lets the model recover. `"400 Bad Request"` doesn't.
5. **Keep the tool list short.** Every tool definition costs tokens and adds a decision. Split large servers by audience.

## Security: treat tool output as untrusted

An MCP server gives a model real power, so treat it like any other integration with privileges.

- **Least privilege.** Give each server only the credentials and scopes it needs. Expose read-only tools by default, and make destructive actions separate tools that ask for confirmation (elicitation is built for this).
- **Prompt injection through tools.** Text returned by a tool, such as a web page, an email or a GitHub issue, can contain instructions. The model may follow them. Never treat tool output as trusted instructions.
- **The "lethal trifecta".** Simon Willison describes the dangerous combination as [private data + untrusted content + a way to send data out](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/). If one agent has all three, an attacker who controls the untrusted content can steal the private data. Remove at least one leg: for example, don't give an agent that reads public issues a tool that can post to arbitrary URLs.
- **Follow the official guidance.** The MCP project publishes [security best practices](https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices), including the confused-deputy problem and why servers shouldn't pass tokens through.

## When to use MCP (and when not)

**Use MCP when:**

- the same tool should work in more than one host (your IDE, a chat app, your own agent);
- you're exposing a platform or internal system for others to build agents on;
- you want to use the growing ecosystem of existing servers instead of writing integrations.

**Plain function calling is enough when:**

- the tool lives inside a single application and nobody else will reuse it;
- you need the tightest control over every request, and the extra layer adds nothing.

MCP and function calling aren't competitors. Under the hood the host still turns MCP tools into function calls for the model; MCP standardises how those tools are *discovered and connected*.

## How it connects

- [Function calling](/blog/function-calling/) is the mechanism underneath. MCP is the standard plug around it.
- [Agent Skills](/blog/agent-skills/) add *know-how* (instructions and scripts) on top of the *abilities* MCP tools provide. There is even a Skills-over-MCP extension.
- The [A2A protocol](/blog/a2a-agent2agent-protocol/) connects agents to **other agents**. MCP connects them to tools and data. The two are complementary.
- [AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/) shows where MCP sits in single-agent and multi-agent systems.
- For a study plan, see the [Harness Engineering](/roadmaps/harness-engineering/) and [AI Security & Safety](/roadmaps/ai-security-safety/) roadmaps.

## References

- [Introducing the Model Context Protocol](https://www.anthropic.com/news/model-context-protocol) — Anthropic, 2024
- [MCP specification, revision 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28) and its [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog)
- [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk)
- [Donating MCP and establishing the Agentic AI Foundation](https://www.anthropic.com/news/donating-the-model-context-protocol-and-establishing-of-the-agentic-ai-foundation) — Anthropic, 2025
- [Writing effective tools for AI agents](https://www.anthropic.com/research/writing-tools-for-agents) — Anthropic, 2025
- [MCP security best practices](https://modelcontextprotocol.io/docs/2025-11-25/tutorials/security/security_best_practices)
- [The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/) — Simon Willison, 2025
