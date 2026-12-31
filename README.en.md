# BotSchool · Teach your bot to lead a team

**You hired ten AI helpers, and somehow you're the busiest one?**

[中文](README.md)

BotSchool teaches an AI to lead other AIs. You talk to one lead bot. Once you approve a plan, it runs the team job by job: handing out work, checking results, and moving on to the next job. When a helper gets stuck, it asks the lead first. You only hear about it when the lead can't solve it, or when a decision is yours to make.

[Try the team-building demo](https://shiyimingcqu.github.io/botschool/#demo) (in Chinese) · Free and open source

## Enroll with one prompt

Copy this prompt and send it to an AI that can read web pages and write files in its own folder:

```
Go to https://github.com/shiyimingcqu/botschool and read ENROLL.md. Learn how to lead a team from it. When you're done, tell me what you can help me with, ask me for my first task, then build a team the way you learned and lead it through the work. Ask me before creating bots or installing anything.
```

No Orca yet? You can start with WorkBuddy or Codex. When it asks which platform you use, answer Orca, and it will [walk you through the setup](platforms/orca-setup.md) before handing over to the lead bot inside Orca. Orca is free; the work runs on the allowance of your own AI accounts.

**Orca is the recommended home for this, because it has the fullest set of team features.** Other platforms can still learn to split work, assign roles, and check results, but on most of them the helpers are temporary and disperse when the job ends:

| Team feature | Orca | Other platforms |
| --- | --- | --- |
| Split tasks, assign roles, pick models, add skills | Yes | Yes |
| Helpers stay on the team, with memory | Yes | Mostly temporary, gone after the job |
| Helpers assign work to each other; stuck helpers ask the lead | Yes | Relayed through the main conversation |
| Assign work to ChatGPT Dot and Meta Muse | Yes, Windows only for now | Not connected yet |

OpenClaw's official docs describe long-lived agents, but we haven't tried that path yet. "Yes" in this table means the platform has the feature. On every platform, full team delivery is still untested — see Status below.

### Optional: install the team-building skill yourself first

If your AI gets blocked downloading or storing the course materials, open a terminal and run this line (you need Node.js 20 or newer, which includes npx). This example is for Codex; for Claude Code replace the final `codex` with `claude-code`, for Antigravity with `antigravity`, for OpenCode with `opencode`.

```
npx https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.1.tar.gz codex
```

For Orca, install it only for the bot you choose: replace `codex` with `orca --dir "the lead bot's home folder"`, with the real path in the quotes. If you already downloaded the repository, you can also run `node scripts/install.mjs codex` inside it.

Add `--check` to verify an install, `--dry-run` to preview the files it would write, and `--uninstall` to remove it. To update, use the newest command from the repository — the version number in it changes. Updates and uninstalls keep any course materials you edited, and list them for you. If a folder with the same name already exists, the tool checks its install record first and stops if it can't confirm what it found.

**After installing, still send the enrollment prompt above to your lead AI**, and tell it `build-team` is already installed. The tool only installs the team-building skill and its supporting files; the six lessons still need reading, and the team handbook still needs filling in for your situation.

## What it can do after the course

**1. One sentence raises a team, with headcount, roles, models, and skills spelled out.**

Before building anything, the lead checks which models you've connected, how many accounts you have, and how much allowance is left. **It always asks you four things first**: whether the allowance figures look right; whether you want fast, balanced, or frugal; how far to take the work; and how much allowance it may use.

You answer, and only then does it decide how many bots there are, what each one does, how hard each job is, which model runs it, and which skills (skill packs) to install — all in a plan for you to approve.

Whether the job is a web page for one small shop or a management system covering 50 stores, the shape is the same: you approve the plan once, and the lead runs the team through it.

For context: one real project logged over 100 assignments in a single day, and most of the hand-offs and rework never reached the owner. That number comes from that project's assignment records; it is not a student result.

If you have a ChatGPT Dot or Meta Muse account, the team can grow without extra cost:

**2. It can also direct ChatGPT Dot.** (Experimental)

Dot is an assistant inside ChatGPT; you need a ChatGPT plan that includes it. Install one skill and your bot can assign work to Dot directly, opening up to 6 GPT-6.2 Astra sub-agents (temporary helpers) at once. **Dot runs on its own separate allowance, not your Codex allowance.** Dot has a daily limit; it is not unlimited.

Dot sends results back when it's done, so you don't copy and paste between windows, and every exchange is recorded. You can also keep a Dot in Orca's sidebar and chat with it yourself.

What we measured:

| What we tried | Result |
| --- | --- |
| Short question and answer | About 30 seconds round trip |
| Looking up public sources, comparing options | About 1 minute |
| A long answer comparing 20 items, 175 lines | Retrieved in full |
| Ask Dot to wait 6 minutes, disconnect in between | Retrieved afterwards by number, no redo |

To use this you need: a ChatGPT account with Dot, and a Windows computer that stays on, with Orca and the Codex CLI installed. It relies on a Codex test feature that is off by default, so an OpenAI change could break it. Dot's answers can contain mistakes; check anything important separately.

**3. It can assign work to Meta Muse, too.** (Experimental)

Muse is Meta's AI assistant, and the free personal edition can join. Put a Muse relay bot in the sidebar: tasks and results travel through a folder on your own computer. No server, and you never hand over a password. Muse picks up work on its own schedule and returns it when done.

In one test, Muse looked up the official docs of three platforms and returned in about 8.5 minutes (including a pause in the middle); all 12 quoted sentences checked out against the originals. What Muse is allowed to do on its own is something you tell it once, inside Muse.

You can build a team without Dot and Muse. Before assigning work to outside help, make sure the material is safe to send to that service, and remove anything sensitive.

## The course

Take the task → set the structure → create bots → add skills → assign and check → review

| Lesson | What it learns |
| --- | --- |
| 1. Taking tasks | Judge whether a team is needed at all; split the work and order it |
| 2. Setting the structure | Use the people already there before creating new bots |
| 3. Creating bots | Write role descriptions and get the owner's approval |
| 4. Adding skills | Choose by role, review before installing, compare after |
| 5. Assigning and checking | Write task briefs, check evidence, handle failures |
| 6. Reviewing | Keep the accounts, adjust roles, slim the team down |

## Where it runs

The course materials are written in Chinese; your AI can read them and talk to you in English.

The course teaches splitting tasks, assigning roles, picking models, adding skills, and checking work. **Full team delivery has not been tested end to end on any platform yet.** So far, trials have reached the plan: the lead asks its questions and proposes a team. Approving the plan, installing skills, and delivering finished work as a team still need testing.

Claude Code, Codex, Antigravity, and OpenCode lead the same way: temporary sub-agents that disperse when done, reusable role descriptions, and assignments and requests for help relayed through the main conversation — which has to stay open for work to continue.

| Platform | How it leads | How far trials have gone |
| --- | --- | --- |
| Orca | The full version. Bots in the sidebar stay on the team with memory, assign work to each other, and ask the lead when stuck. Dot and Muse connect only through Orca on Windows for now. | Enrollment, questions, and submitting a plan. |
| Claude Code | Temporary sub-agents, as above. | Instructions only; not tried yet. |
| Codex | Temporary sub-agents, as above. | The new prompt was tried on a local copy: platform confirmed, differences explained, lessons read, first task asked. The four questions and the plan round were not tested. An older interactive trial reached only a draft: Codex permissions blocked downloading materials and writing files, two skills weren't ready, the four questions weren't fully asked, and per-role models and skills were missing. An older non-interactive run submitted a plan with human help. |
| Antigravity | Temporary sub-agents, as above. | The live new version went from the intro-page prompt to a team plan: platform confirmed, differences explained, lessons read, task asked, all four questions asked, then a plan. No approval to start, no skill installs or delivery tested. |
| OpenCode | Temporary sub-agents, as above. | Reached a team plan on its built-in free model and could resume after an interruption; the plan ended by asking only whether to approve starting. But it mixed a skill-install question into asking about the task, and gave the plan without confirming remaining allowance. The materials have since been fixed; not retested. No skill installs or delivery tested. |
| OpenClaw | Official docs describe long-lived agents; how assignments and help requests work is untested. | Instructions only; not tried yet. |
| WorkBuddy | Can act as the Orca setup guide, or read the lessons within its own permissions. Its official materials mention parallel multi-agent work; whether sub-agents can be created by hand is unconfirmed. | Official materials checked only; not tried yet. |

## What it takes home

- `build-team`: when a task arrives, it splits it into a team, with a role library, model-choosing guidance, and skills by trade.
- Lessons from real stumbles: problems we actually hit, and what to do next time.
- A team handbook, filled in for its own team.
- `ask-dot`: optional, only if you have Dot.
- `muse`: optional, only if you have Muse.

## What it won't do

During the course, it writes only inside its own folder. Creating bots, installing skills, or changing other bots all need your agreement first.

## Status

A first-version draft. Trial results and known shortcomings are recorded in the repository's [trial log](试课记录.md) (in Chinese). In short: trials have reached the plan stage; complete delivery by a team has not been tested yet, on any platform.

## Changing things

Before submitting changes, run `node scripts/check.mjs` in the repository root; no dependencies need installing. If the check reports errors, fix them by the file names and line numbers it gives, then run it again.

If you changed the intro page, also run `node scripts/check-page.mjs` with Node.js 22.4 or newer and Edge or Chrome on your computer; add `--shots <folder>` to save screenshots.

## License

MIT. The external skills recommended in `skills-catalog/` each carry their own license; see their original repositories.
