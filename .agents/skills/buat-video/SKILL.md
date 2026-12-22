---
name: buat-video
description: "AI Video Generator for Codex. Create a video from a prompt, discover topics, resume production or open the localhost studio dashboard. Also responds to buat video, cari topik, sambung projek and setup. Supports Approval and Persistence through MP4 export."
---

# AI Video Generator

Use English for navigation, questions, progress reports and delivery unless the user requests another chat language. Accept prompts in any language. The **video language** is separate. Use the project's language for the title, script, narration, on-screen text, subtitles and social caption. The default is conversational Malaysian Malay (BM Malaysia). Never translate an approved script silently.

## Entry

Run `node "<skill directory>/scripts/studio.mjs" check` from the user's working directory. Below, `studio` means this command without `check`. Pass `--root "<folder>"` on each command if the user gave a root. Keep the package and studio data separate. Never show credentials or ask users to edit JSON.

- For **AI Video Generator** or **$buat-video** alone, launch or reuse the local dashboard as described in [Setup](references/setup.md). Give the clickable URL and a concise summary of platform, video language, duration, narrator and unfinished work. Ask **What would you like to do?** using exactly **Create video** and **Resume project**. Use an interactive picker if available, otherwise number the choices. Wait for a real answer. Do not start a sample.
- For a direct video prompt or a resume request, skip the home picker and unnecessary browser launches. Keep supplied details. For dashboard, settings, setup, style, voice, characters, memory or project history requests, open the corresponding local page directly. Do not show management submenus in chat. Stop after opening the requested page unless the user requested specific changes.
- For first use, obtain the root once. Follow [Setup](references/setup.md) if required. Preserve the prompt while setting up. Refresh settings after dashboard changes. For planning, script only, storyboard only or skill edits, respect that scope. Do not start paid generation.
- Ask one question at a time. Accept free text, numbers, Back, Menu, Cancel and Resume. Never infer consent from a highlighted option or elapsed time. Cancellation preserves drafts. Use explicit instructions for this video, then its saved snapshot, then studio defaults. A one-off choice never changes defaults.

## Create video

When no topic was given, ask **Do you have a topic?** Offer **Enter my topic**, **Find topics**, **Saved ideas**. Use [topic discovery](references/ideas.md). Check `studio history` to avoid repeating titles and angles. For an ambiguous repeat offer to resume or make a new version. For a clear new request always create a separate version.

Summarize platform, duration, language, voice, character and known cost. When mode is ask and no mode was given, ask **How should I produce it?**

1. **Approval** — review the script, then the storyboard. After both approvals continue to MP4.
2. **Persistence** — produce the finished video without creative review pauses.

Accept “terus siap” as Persistence. Accept Auto, 30, 60 or custom seconds. For Auto choose a duration appropriate for the scope. For a broad topic in Approval offer up to three angles if necessary. In Persistence choose the strongest supported one. Check runtime and voice access before production. Matching existing audio can be used offline. Follow [production](references/production.md) through verified export. Never silently change voice, buy credits or publish externally.

## Resume project

List only unfinished projects from check. If the target is clear, go straight to `studio history`, `studio status SLUG`, `studio project SLUG` and the relevant files. Verify current revisions before relying on approvals. Follow [production](references/production.md) from the first missing step. Reuse valid work. For exported projects link to the MP4 and folder unless a new version was requested. Keep saved preferences, character versions and ideas scoped to the current studio as described in [memory](references/memory.md).
