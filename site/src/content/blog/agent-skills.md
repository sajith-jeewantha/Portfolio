---
title: 'Agent Skills explained: packaging know-how for AI agents with SKILL.md'
description: 'What Agent Skills are, how SKILL.md and progressive disclosure work, how to write and validate a skill, and how skills differ from tools, MCP and prompts.'
pubDate: 2026-12-07T11:38:00Z
tags: ['agents', 'agent-skills', 'llm', 'context-engineering']
series: 'llm-concepts'
seriesOrder: 11
draft: false
---

An **Agent Skill** is a folder that teaches an AI agent how to do one kind of job: a `SKILL.md` file with instructions, plus optional scripts, reference documents and templates. Tools give an agent *abilities*, such as reading a file or calling an API. Skills give it *know-how*, such as "how our team writes release notes" or "how to fill in this PDF form". The agent loads a skill only when a task needs it, so you can install many without filling its context window.

## A short history

- **October 16, 2025:** Anthropic introduced Agent Skills in [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills).
- **December 2025:** the format was published as an [open standard](https://agentskills.io/specification).
- **October 22, 2026:** Anthropic [donated Agent Skills to the Agentic AI Foundation](https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation), the same foundation that hosts MCP and A2A. By then more than 70 platforms had integrated it, including ChatGPT, Cursor, GitHub Copilot and VS Code.

## The problem: agents that are capable but don't know your way

A modern agent can write code, call APIs and edit documents. What it doesn't know is *your* process: your release checklist, your brand rules, which internal script validates a config, the three mistakes your team always catches in code review.

The usual workarounds all have costs:

- **Put everything in the system prompt.** Every instruction for every task is loaded on every request. It's expensive, and long prompts make models worse at following any single instruction.
- **Paste instructions into each conversation.** This works, but it's manual, inconsistent and easy to forget.
- **Fine-tune.** [Fine-tuning](/blog/fine-tuning-llms/) is slow and costly, and a poor way to capture procedures that change every few weeks.

Skills solve this with a simple idea: package each procedure as files the agent can **discover cheaply and load on demand**.

## How it works: progressive disclosure

```mermaid
flowchart TB
  START["Agent starts"] --> META["Level 1: load name + description of every skill<br/>(about 100 tokens each)"]
  META --> TASK{"Does the task match a skill?"}
  TASK -- "no" --> WORK["Work normally"]
  TASK -- "yes" --> BODY["Level 2: read that skill's full SKILL.md<br/>(under 5,000 tokens)"]
  BODY --> NEED{"Needs more detail?"}
  NEED -- "yes" --> FILES["Level 3: open scripts/, references/, assets/<br/>only as needed"]
  NEED -- "no" --> DO["Do the task"]
  FILES --> DO
```

This is **progressive disclosure**, and it's the core of the design:

1. **Metadata.** At startup the agent sees only each skill's `name` and `description`: about 100 tokens per skill.
2. **Instructions.** When a task matches a description, the agent reads that skill's `SKILL.md` body. The spec recommends keeping it under 5,000 tokens (under 500 lines).
3. **Resources.** Scripts, reference documents and assets load only if the instructions point to them and the task needs them. Scripts can be *run* without their source ever entering the context.

So a hundred installed skills cost the agent roughly a hundred short descriptions until one is actually needed. It's a practical form of context engineering.

## Anatomy of a skill

A skill is a directory whose name matches the skill's `name`:

```text
release-notes/
├── SKILL.md            # required: frontmatter + instructions
├── scripts/
│   └── check_links.py  # optional: code the agent can run
├── references/
│   └── style-guide.md  # optional: loaded only when needed
└── assets/
    └── template.md     # optional: templates, images, data
```

`SKILL.md` starts with YAML frontmatter, followed by Markdown instructions:

```markdown
---
name: release-notes
description: Writes release notes for this repository from merged pull requests. Use when asked for release notes, a changelog or a GitHub release description.
---

# Release notes

1. List the pull requests merged since the last tag (`git log <tag>..HEAD --merges`).
2. Group them under: New, Changed, Fixed. Skip dependency bumps unless they matter to users.
3. Write one plain sentence per change, from the user's point of view.
4. Follow the tone rules in `references/style-guide.md`.
5. Run `scripts/check_links.py` on the draft and fix any broken links before you finish.
```

The rules from the [specification](https://agentskills.io/specification):

| Field | Required | Rules |
| --- | --- | --- |
| `name` | yes | up to 64 characters; lowercase letters, digits and hyphens; must match the folder name |
| `description` | yes | up to 1,024 characters; say **what it does and when to use it** |
| `license` | no | the licence for the skill's content |
| `compatibility` | no | environment requirements |
| `metadata` | no | extra key-value information |
| `allowed-tools` | no | experimental: tools the skill may use |

The `description` does the most work. It's the only part the agent sees before deciding to load the skill. "Helps with docs" will rarely trigger; "Writes release notes from merged pull requests. Use when asked for release notes or a changelog" will.

## Code: validate your skills before you ship them

Because skills are just files, you can check them in CI like any other code. This small script validates the frontmatter rules above using only the standard library:

```python
import re
import sys
from pathlib import Path

NAME_RE = re.compile(r"^[a-z0-9-]{1,64}$")


def frontmatter(text: str) -> dict:
    """Read simple 'key: value' pairs from the YAML frontmatter."""
    match = re.match(r"^---\n(.*?)\n---\n", text, re.DOTALL)
    if not match:
        raise ValueError("SKILL.md must start with YAML frontmatter between --- lines")
    fields = {}
    for line in match.group(1).splitlines():
        if ":" in line and not line.startswith(" "):
            key, value = line.split(":", 1)
            fields[key.strip()] = value.strip()
    return fields


def check_skill(skill_dir: Path) -> list[str]:
    problems = []
    skill_md = skill_dir / "SKILL.md"
    if not skill_md.exists():
        return [f"{skill_dir.name}: missing SKILL.md"]
    text = skill_md.read_text(encoding="utf-8")
    meta = frontmatter(text)
    name, description = meta.get("name", ""), meta.get("description", "")
    if not NAME_RE.match(name):
        problems.append(f"{skill_dir.name}: name must be 1-64 chars of a-z, 0-9 and '-'")
    if name != skill_dir.name:
        problems.append(f"{skill_dir.name}: name '{name}' must match the folder name")
    if not description or len(description) > 1024:
        problems.append(f"{skill_dir.name}: description is required and must be <= 1024 chars")
    if len(text.splitlines()) > 500:
        problems.append(f"{skill_dir.name}: SKILL.md is over 500 lines; move detail to references/")
    return problems


if __name__ == "__main__":
    root = Path(sys.argv[1] if len(sys.argv) > 1 else "skills")
    issues = [p for d in sorted(root.iterdir()) if d.is_dir() for p in check_skill(d)]
    print("\n".join(issues) or "All skills look valid.")
    sys.exit(1 if issues else 0)
```

Run it as `python check_skills.py skills/` in a pre-commit hook or CI job.

## Skills vs tools vs MCP vs system prompts

These are easy to mix up, because all of them change what an agent can do:

| | **System prompt** | **Tools / function calling** | **MCP server** | **Agent Skill** |
| --- | --- | --- | --- | --- |
| Gives the agent | standing rules and persona | abilities (actions) | abilities, shared across apps | know-how (procedures, scripts, references) |
| Loaded | always | definitions always | definitions always | only when the task matches |
| Format | text | JSON Schema per tool | a running server (JSON-RPC) | a folder of files |
| Best for | rules that apply to every task | single-app actions | reusable integrations | repeatable workflows and team conventions |

They work best together. An MCP server can give the agent a `create_release` tool, while a `release-notes` skill tells it *how your team* writes and checks release notes before calling that tool.

## Tips and pitfalls

- **One skill, one job.** "release-notes" and "changelog-format" are better than one giant "docs" skill. Small skills trigger more accurately.
- **Put the trigger in the description.** Include the words users actually say ("release notes", "changelog", "GitHub release").
- **Move detail into `references/`.** Keep `SKILL.md` a short procedure and link to longer material the agent opens only when needed.
- **Prefer scripts for exact steps.** If something must be done precisely, such as validating a schema or checking links, ship a script and tell the agent to run it, rather than describing the algorithm in prose.
- **Review third-party skills like code.** A skill can contain instructions and scripts that run with your agent's permissions. Install skills only from sources you trust, and read them first.

## How it connects

- [Function calling](/blog/function-calling/) and [MCP](/blog/model-context-protocol-mcp/) provide the actions a skill tells the agent how to use.
- [In-context learning](/blog/in-context-learning/) is what makes skills work: the model learns the procedure from the text it loads, with no training.
- [AI agents vs agentic AI](/blog/ai-agents-vs-agentic-ai/) shows how skills keep single agents capable before you reach for multi-agent systems.
- The [Prompt & Context Engineering](/roadmaps/context-engineering/) and [Harness Engineering](/roadmaps/harness-engineering/) roadmaps cover managing what goes into an agent's context.

## References

- [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) — Anthropic, 2025
- [Agent Skills specification](https://agentskills.io/specification)
- [Donating Agent Skills to the Agentic AI Foundation](https://www.anthropic.com/news/donating-agent-skills-to-the-agentic-ai-foundation) — Anthropic, 2026
- [Writing effective tools for AI agents](https://www.anthropic.com/research/writing-tools-for-agents) — Anthropic, 2025
