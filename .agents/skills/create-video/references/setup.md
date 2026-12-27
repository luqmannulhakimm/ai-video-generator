# Local studio

## Studio folder

Resolve the scripts relative to this skill. Run `studio check` first. For a known studio reuse its root. Otherwise ask **Which folder should hold your studio?** Offer the current directory with its full path or another path. Never select the disk root, home or a shared package folder automatically. A new folder can be created. Use a trusted folder because the chosen runtime, project scripts and local Codex configuration can run code.

After the root is chosen, run `studio setup --root "<absolute folder>"` to create missing directories and import legacy metadata. Repeat if folders are missing. Never overwrite conflicts or automatically move older files. For an explicit dashboard-only first run the user can also confirm initialization in the browser. Keep each future Codex session in that studio folder.

## Interface and navigation

Use `studio home PAGE` for a **browse** request. Omit PAGE for the main menu. The command selects the interface and returns `choices`. In chat, follow the table and keep following submenus in chat with `studio menu NAME`. Never start a separate dashboard process as a fallback. When the user supplies a specific edit, apply it directly and verify it with `studio check`.

| Request | PAGE | Chat actions |
| --- | --- | --- |
| Setup or settings | settings | Show the relevant current values and offer the returned settings choices. |
| Visual style | style | Offer the saved style, presets or a custom direction. Collect any requested brand assets. |
| My styles or Video Training | training | Follow [Video Training](training.md) to create, review, preview, save and reuse styles. |
| Voice & audio | voice | List the selected voice, verify or search as requested, then offer real matches. |
| Characters | characters | List `studio characters` and offer [character actions](memory.md). |
| Memory | memory | Offer [preferences and saved ideas](memory.md). |
| Project history | history | Show `studio history` with titles and stages, then offer [project actions](memory.md). |

- `studio check`, `studio menu` and `studio settings` never launch a server. `studio menu setup` and `studio menu settings` are equivalent. For **GUI (localhost)**, show `studio settings gui` and offer `studio menu gui`. Map **Open dashboard once**, **Enable GUI** and **Disable GUI** to the routes in SKILL.md.
- A new or upgraded studio starts in chat. `studio settings gui on` saves automatic dashboard startup for that studio. `studio settings gui off` disables it and stops matching local servers, including a one-time launch. Both work from chat or the terminal. **Stop dashboard** in the browser ends only that session.
- Pass `--cli` to `studio home [PAGE]` for chat only, including when a browser is unavailable. Automatic startup is skipped on SSH, CI and Linux without a display. Only an explicit request to open localhost warrants `--gui`. That flag starts or reuses a local server even on a headless host and returns its link without requiring a browser. Do not expose it beyond loopback. Skip reopening a page already visible to the user.

## Settings in chat

For setup report missing assets, folders, Node, SQLite, Git, render probe and voice verification as relevant. Distinguish unavailable, unverified and ready. Setup alone never starts a video. Use `studio settings` for current values. Use `studio settings --input FILE` with only the fields requested as new defaults. Use `studio start` overrides for a single video.

- **Video defaults** covers platform, language, width, height, fps and duration. Use even pixel dimensions, `best` for Auto or a positive number of seconds.
- **Visual style** covers style, renderer, brand, palette, font, watermark and cta. Copy user-selected fonts and watermarks into `.create-video/brand/` with unique names. Save paths relative to the studio.
- **Voice & audio** covers voiceSource, voice, model, tone, music and sfx. Follow the voice checks below.
- **Production & exports** covers mode (`ask`, `approval`, `persistence`), creditLimit, subtitle (`burn`, `sidecar`, `off`), saveSrt, saveWav, saveCover, saveCaption and output. Use an output directory within the studio.
- **Local studio** covers folder, diagnostics, repair, runtime, [backup and restore](memory.md). For a folder switch, check the new trusted root explicitly and keep its data separate.
- **Update skill** runs the update route in SKILL.md. The command applies to the active skill across studios that use that copy. It keeps the GUI preference and stops the current studio's dashboard when applying an update.

## Runtime

Use Node.js 22.13+ with node:sqlite, Python 3.9+ with venv and pip, and Git for updates. If the local render probe fails, use **Settings → Install runtime** or `studio runtime` to create .create-video/runtime with Pillow and imageio-ffmpeg. Use python3 on macOS/Linux or py -3 on Windows. CREATE_VIDEO_PYTHON and FFMPEG override the interpreter and binary. Check any additional renderer separately.

JSON inputs use UTF-8 relative to the root, slash separators and unique names such as `.create-video/requests/<uuid>.json`. Use file tools or `--input -` on stdin with argument arrays. Never interpolate user content into shell commands.

## Voice access

Use `studio settings voice-source` to check the preference and append `auto`, `browser` or `elevenlabs` to change it for future videos. In chat offer **Auto**, **Online in browser** and **ElevenLabs only**. A specific choice for one video belongs in its start request. `studio check` shows the default `narrator` and available `onlineVoices` separately from the saved ElevenLabs selection.

**Online voice & video language** lists the options from `studio settings online-voice`. For a requested default, run `studio settings online-voice Osman` or substitute Yasmin (both BM), Aria or Ava (both US English). This sets the video language and online narrator together. Existing projects and the saved ElevenLabs voice stay intact.

In Auto, when no ElevenLabs voice is available, offer the [browser workflow](online.md) before asking for account setup. For **Online in browser** skip ElevenLabs entirely. For **ElevenLabs only**, report unavailable access and offer connection help. A missing environment variable alone does not rule out MCP. Local recordings do not require an online provider.

### ElevenLabs

Use a read-only voice listing through the connected ElevenLabs tools such as creative_list_voices. Match the voice ID. If the host lacks these tools, try `studio mcp-verify` for the default or `studio mcp-verify SLUG` for a project. The dashboard's voice search and verification use the Codex CLI, a trusted workspace and an MCP server named elevenlabs. The optional command `studio mcp-search --input FILE` accepts {"search":"name or style"}. For a successful host check, record the actual result via `studio voice-verified --input FILE` with name and voice_id. A historic timestamp alone is not proof of current access.

For new users offer a few matching voices with names and styles in chat or Voice & audio. Let them choose or search again. Save the chosen name and voice_id under `voice` only when requested as a default. `studio voices` lists previously saved voices.

If disconnected, help connect [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-api/resources/mcp-server) on request. Preserve regional endpoints. For the standard server use `codex mcp add elevenlabs --url https://api.elevenlabs.io/v1/mcp` then `codex mcp login elevenlabs` and let the user complete OAuth. Avoid duplicate entries. Alternatively use `studio api-verify [SLUG]` if ELEVENLABS_API_KEY is already set in the environment. Do not store API keys in forms, chat, files, SQLite or source control. A successful listing does not test billable speech generation.
