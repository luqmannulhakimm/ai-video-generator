# Local studio

## Launch

Resolve the scripts relative to this skill. Run `studio check` first. For a known studio reuse its root. Otherwise ask **Which folder should hold your studio?** Offer the current directory with its full path or another path. Never select the disk root, home or a shared package folder automatically. A new folder can be created. Use a trusted folder because the chosen runtime, project scripts and local Codex configuration can run code.

After the root is chosen, run `studio setup --root "<absolute folder>"` to create missing directories and import legacy metadata. Repeat if folders are missing. Never overwrite conflicts or automatically move older files. For an explicit dashboard-only first run the user can also confirm initialization in the browser. Keep each future Codex session in that studio folder.

Launch `node "<skill directory>/scripts/dashboard.mjs" --root "<absolute folder>" --background --open --page overview`. Use the exact URL printed by the process. The local HTTP server binds to 127.0.0.1 and reuses the same studio when possible. If there is a port conflict choose another available port with `--port`. Do not open duplicate tabs when the current dashboard is already open. In a headless environment omit --open and provide the URL. No hosting or tunneling is needed.

| Intent | Page |
| --- | --- |
| Dashboard | overview |
| Setup, language, platform, dimensions, workflow, credit limit, output, repair, backups | settings |
| Visual style, brand, colors, font, watermark, CTA | style |
| ElevenLabs, narrator, tone, model, music, effects | voice |
| Cast library and versions | characters |
| Preferences and ideas | memory |
| Projects, exports and downloads | history |

For setup report missing assets, folders, Node, SQLite, Git, render probe and voice verification as relevant. Distinguish unavailable, unverified and ready. Setup alone never starts a video. Reload `studio check` after a save. For an explicit one-off override use `studio start` options. For explicit persistent changes use `studio settings --input FILE` with only the requested fields. Never replace a whole profile with defaults.

## Runtime

Use Node.js 22.13+ with node:sqlite, Python 3.9+ with venv and pip, and Git for updates. If the local render probe fails, use **Settings → Install runtime** or `studio runtime` to create .buat-video/runtime with Pillow and imageio-ffmpeg. Use python3 on macOS/Linux or py -3 on Windows. BUAT_VIDEO_PYTHON and FFMPEG override the interpreter and binary. Check any additional renderer separately.

JSON inputs use UTF-8 relative to the root, slash separators and unique names such as `.buat-video/requests/<uuid>.json`. Use file tools or `--input -` on stdin with argument arrays. Never interpolate user content into shell commands.

## Voice access

Use a read-only voice listing through the connected ElevenLabs tools such as creative_list_voices. Match the voice ID. If the host lacks these tools, try `studio mcp-verify` for the default or `studio mcp-verify SLUG` for a project. The dashboard's voice search and verification use the Codex CLI, a trusted workspace and an MCP server named elevenlabs. The optional command `studio mcp-search --input FILE` accepts {"search":"name or style"}. For a successful host check, record the actual result via `studio voice-verified --input FILE` with name and voice_id. A historic timestamp alone is not proof of current access.

For new users let them choose an available voice in Voice & audio. If disconnected, help connect [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-api/resources/mcp-server) on request. Preserve regional endpoints. For the standard server use `codex mcp add elevenlabs --url https://api.elevenlabs.io/v1/mcp` then `codex mcp login elevenlabs` and let the user complete OAuth. Avoid duplicate entries. Alternatively use `studio api-verify [SLUG]` if ELEVENLABS_API_KEY is already set in the environment. Do not store API keys in forms, chat, files, SQLite or source control. A successful listing does not test billable speech generation.
