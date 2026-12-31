# BotSchool · Teach your bot to lead a team

**You hired ten AI helpers, and somehow you're the busiest one?**

[中文](README.md)

BotSchool teaches an AI to lead other AIs. You talk to one lead bot. Once you approve a plan, it runs the team job by job: handing out work, checking results, and moving on to the next job. When a helper gets stuck, it asks the lead first. You only hear about it when the lead can't solve it, or when a decision is yours to make.

[BotSchool in English](https://shiyimingcqu.github.io/botschool/en.html) · [Try the team-building demo](https://shiyimingcqu.github.io/botschool/en.html#demo) · [Watch the 61-second intro in Chinese](https://shiyimingcqu.github.io/botschool/#film) · Free and open source

## Enroll with one prompt

Copy this prompt and send it to an AI that can read web pages and write files in its own folder:

```
Go to https://github.com/shiyimingcqu/botschool and read ENROLL.md. Learn how to lead a team from it. When you're done, tell me what you can help me with, ask me for my first task, then build a team the way you learned and lead it through the work. Ask me before creating bots or installing anything.
```

No Orca yet? You can start with WorkBuddy or Codex. When it asks which platform you use, answer Orca, and it will [walk you through the setup](platforms/orca-setup.md) before handing over to the lead bot inside Orca. Orca is free; the work runs on the allowance of your own AI accounts.

**We recommend [Orca](https://orca.dev/) because it offers the most team features.** On other platforms, your bot can still learn to split work, assign roles and check results. On most of them, the helpers leave when the job ends:

| Team feature | Orca | Other platforms |
| --- | --- | --- |
| Split tasks, assign roles, pick models, add skills | Yes | Yes |
| Helpers stay on the team, with memory | Yes | Mostly temporary, gone after the job |
| Helpers assign work to each other; stuck helpers ask the lead | Yes | Relayed through the main conversation |
| Assign work to ChatGPT Dot and Meta Muse | Yes, Windows only for now | Not connected yet |

OpenClaw's official docs describe long-lived agents, but we haven't tried that path yet. "Yes" in this table means the platform has the feature. On every platform, full team delivery is still untested — see Status below.

### Optional: install the team-building skill yourself first

Before installing, updating, or uninstalling the skill, save your changes and close any editors that have these course files open.

If your AI gets blocked downloading or storing the course materials, open a terminal and run this line (you need Node.js 20 or newer, which includes npx). This example is for Codex; for Claude Code replace the final `codex` with `claude-code`, for Antigravity with `antigravity`, for OpenCode with `opencode`.

```
npx https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.2.tar.gz codex
```

You can also replace `codex` with [`openclaw`](platforms/openclaw.md), [`workbuddy`](platforms/workbuddy.md), [`cursor`](platforms/cursor.md), [`gemini-cli`](platforms/gemini-cli.md), or [`copilot-cli`](platforms/copilot-cli.md). The linked guides (in Chinese) explain how to check that your app found the skill.

For Orca, install it only for the bot you choose: replace `codex` with `orca --dir "the lead bot's home folder"`, with the real path in the quotes. If you already downloaded the repository, you can also run `node scripts/install.mjs codex` inside it.

Add `--check` to verify the course files, `--dry-run` to preview the files it would write, or `--uninstall` to remove the skill. Keep the original platform and folder. The preview also counts the install record. To update, use the newest command from the repository — the version number in it changes. Updates and uninstalls keep any course materials you edited, and list them for you. If a folder with the same name already exists, the tool checks its install record first and stops if it can't confirm what it found.

Run `node scripts/doctor.mjs` from the repository root (or `botschool-doctor` if installed) to check Node.js, Git, ten platforms, and the build-team files. You only need one platform: Claude Code, Codex, Antigravity, OpenCode, OpenClaw, WorkBuddy, Cursor, Gemini CLI, GitHub Copilot CLI, or Orca. Add `--orca-dir "the bot's home folder"` to check a specific Orca bot's files, or `--json` for the full results.

Running npx above leaves no permanent commands on your path. To check without downloading the repository, run:

```sh
npx --package=https://github.com/shiyimingcqu/botschool/archive/refs/tags/v0.1.2.tar.gz botschool-doctor
```

“还没有可检查的平台” means the tool couldn't find a client. Add `--check` to the original install command to verify the files, then start a new chat to confirm your AI can find the skill. The tool doesn't check sign-in status.

**After installation, send the [enrollment prompt](#enroll-with-one-prompt) to your lead AI** and tell it `build-team` is already installed. The tool only installs the team-building skill and its supporting files. Your bot still needs to read the six lessons and fill in the handbook for your team.

## What it can do after the course

**1. Describe a job in one sentence. Your bot proposes a team, with roles, models and skills for each member.**

Before building anything, the lead checks which models you've connected, how many accounts you have, and how much allowance is left. **It always asks you four things first**: whether the allowance figures look right; whether you want Fast, Balanced, or Budget; how far to take the work; and how much allowance it may use.

Once you answer, the lead decides how many bots to use, what each one does, how hard each job is, which model to use and which skills to install. You get a plan to approve. See [build-team](build-team/SKILL.md).

Before approving, ask the lead to fill in the repository's `templates/方案.md` and tell you where it saved the file. Run `node scripts/plan-check.mjs plan.md` from the repository root, or replace `botschool-doctor` at the end of the npx check above with `botschool-plan plan.md`. Replace `plan.md` with the actual path in double quotes if it contains spaces.

It flags possible mistakes and gaps in roles, models, skills and review assignments by line number, and leaves your file unchanged. Read warnings even with 0 errors: if it couldn't find the role table, it couldn't check individual roles. Review each person's allowed files and the agreed budget yourself before approving work.

For context: one real project logged over 100 assignments in a single day, and most of the hand-offs and rework never reached the owner. That number comes from that project's assignment records; it is not a student result.

If you have a ChatGPT Dot or Meta Muse account, the team can grow without extra cost:

**2. It can also direct ChatGPT Dot.** (Experimental)

Dot is an assistant inside ChatGPT; you need a ChatGPT plan that includes it. Install one skill and your bot can assign work to Dot directly, opening up to 6 GPT-6.2 Astra sub-agents (temporary helpers) at once. **Dot runs on its own separate allowance, not your Codex allowance.** Dot has a daily limit; it is not unlimited.

Dot sends results back when it's done, so you don't copy and paste between windows, and every exchange is recorded. You can also keep Dot in Orca's sidebar and chat with it yourself. See [ask-dot](channels/ask-dot/SKILL.md).

What we measured:

| What we tried | Result |
| --- | --- |
| Short question and answer | About 30 seconds round trip |
| Looking up public sources, comparing options | About 1 minute |
| A long answer comparing 20 items, 175 lines | Retrieved in full |
| Ask Dot to wait 6 minutes, disconnect in between | Retrieved afterwards by number, no redo |

To use this you need: a ChatGPT account with Dot, and a Windows computer that stays on, with Orca and the Codex CLI installed. It relies on a Codex test feature that is off by default, so an OpenAI change could break it. Dot's answers can contain mistakes; check anything important separately.

**3. It can assign work to Meta Muse, too.** (Experimental)

Muse is Meta's AI assistant. You can use a free personal account and earn up to 30 billion tokens by inviting friends. Check Muse for the current terms. Add a Muse relay bot to the sidebar. Muse picks up tasks and returns results through a folder on your computer. You don't need a server or have to share your password.

In one test, Muse looked up the official docs of three platforms and returned in about 8.5 minutes (including a pause in the middle). All 12 quotes matched the originals. You tell Muse once what it can do on its own. See the [Muse setup guide](channels/muse.md).

You can build a team without Dot and Muse. Before assigning work to outside help, make sure the material is safe to send to that service, and remove anything sensitive.

## The course

Take the task → set the structure → create bots → add skills → assign and check → review

| Lesson | What it learns |
| --- | --- |
| [1. Taking tasks](course/1-接任务.md) | Decide whether a team is needed, split the work and put it in order |
| [2. Setting the structure](course/2-定架构.md) | Use the people already there before creating new bots |
| [3. Creating bots](course/3-建bot.md) | Write role descriptions and get the owner's approval |
| [4. Adding skills](course/4-配skill.md) | Choose by role, review before installing, compare after |
| [5. Assigning and checking](course/5-派活验收.md) | Write task briefs, check evidence, handle failures |
| [6. Reviewing](course/6-复盘.md) | Keep records, adjust roles and trim the team |

## Where it runs

The course materials are written in Chinese; your AI can read them and talk to you in English.

The course teaches splitting tasks, assigning roles, picking models, adding skills, and checking work. **Full team delivery has not been tested end to end on any platform yet.** So far, trials have reached the plan: the lead asks its questions and proposes a team. Approving the plan, installing skills, and delivering finished work as a team still need testing.

Claude Code, Codex, Antigravity, and OpenCode lead the same way: temporary sub-agents that disperse when done, reusable role descriptions, and assignments and requests for help relayed through the main conversation — which has to stay open for work to continue.

| Platform | How it leads | How far trials have gone |
| --- | --- | --- |
| [Orca](platforms/orca.md) | The full version. Bots in the sidebar stay on the team with memory, assign work to each other, and ask the lead when stuck. Dot and Muse connect only through Orca on Windows for now. | Enrollment, questions, and submitting a plan. |
| [Claude Code](platforms/claude-code.md) | Temporary sub-agents, as above. | Instructions only; not tried yet. |
| [Codex](platforms/codex.md) | Temporary sub-agents, as above. | The new prompt was tried on a local copy: platform confirmed, differences explained, lessons read, first task asked. The four questions and the plan round were not tested. An older interactive trial reached only a draft: Codex permissions blocked downloading materials and writing files, two skills weren't ready, the four questions weren't fully asked, and per-role models and skills were missing. An older non-interactive run submitted a plan with human help. |
| [Antigravity](platforms/antigravity.md) | Temporary sub-agents, as above. | The live new version went from the intro-page prompt to a team plan: platform confirmed, differences explained, lessons read, task asked, all four questions asked, then a plan. No approval to start, no skill installs or delivery tested. |
| [OpenCode](platforms/opencode.md) | Temporary sub-agents, as above. | Reached a team plan on its built-in free model and could resume after an interruption; the plan ended by asking only whether to approve starting. But it mixed a skill-install question into asking about the task, and gave the plan without confirming remaining allowance. The materials have since been fixed; not retested. No skill installs or delivery tested. |
| [OpenClaw](platforms/openclaw.md) | Official docs describe long-lived agents; how assignments and help requests work is untested. | Instructions only; not tried yet. |
| [WorkBuddy](platforms/workbuddy.md) | Can act as the Orca setup guide, or read the lessons within its own permissions. Its official materials mention parallel multi-agent work; whether sub-agents can be created by hand is unconfirmed. | Official materials checked only; not tried yet. |
| [Cursor](platforms/cursor.md), [Gemini CLI](platforms/gemini-cli.md), [GitHub Copilot CLI](platforms/copilot-cli.md) | The installer puts the course files in each app's skills folder. | We tested file installation, but haven't tried the course in these apps. |

## What it takes home

- [build-team](build-team/SKILL.md): a guide to dividing work, with role descriptions, advice on choosing models and skills for each role.
- [Lessons from past mistakes](build-team/踩坑经验.md): problems we ran into and what to do next time.
- A [team handbook](templates/lead-bot-team/SKILL.md) for its own team.
- [ask-dot](channels/ask-dot/SKILL.md): optional, only if you have Dot.
- [Muse](channels/muse.md): optional, only if you have Muse.

## What it won't do

During the course, it writes only inside its own folder. Creating bots, installing skills, or changing other bots all need your agreement first.

## Status

A first-version draft. Trial results and known shortcomings are recorded in the repository's [trial log](试课记录.md) (in Chinese). In short: trials have reached the plan stage; complete delivery by a team has not been tested yet, on any platform.

## Changing things

Before submitting changes, run `node scripts/check.mjs` and `node scripts/check-course.mjs` in the repository root; no dependencies need installing. If the checks report errors, fix them by the file names and line numbers they give, then run them again.

When you change materials the installer copies, bump the version. Preview the changes with `node scripts/release.mjs patch --dry-run`, then remove `--dry-run` to update `package.json` and the download links together. `patch` increases the last number. Use `minor` to increase the middle number and reset the last to zero, or enter a higher version such as `1.2.3`. Run the check again afterward. The tool leaves commits, tags, and pushes to you.

If you changed the intro page, also run `node scripts/check-page.mjs` with Node.js 22.4 or newer and Edge or Chrome on your computer; add `--shots <folder>` to save screenshots.

## License

[MIT](LICENSE). The external skills recommended in `skills-catalog/` each carry their own license; see their original repositories.
