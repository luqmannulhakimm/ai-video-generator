# AI Video Generator

**The command is now `$create-video`.** Already using `$buat-video`? Run `$buat-video update` once, open a fresh Codex session in your usual studio and type `$create-video`. Existing projects, exports, settings and memory stay in place. No new setup is needed.

A Codex skill for creating narrated videos from a topic. Write a prompt in chat, review the script and storyboard if you want, and get a finished MP4. You can manage the whole studio in Codex chat or CLI. An optional local dashboard adds visual controls and video previews.

- **Chat and dashboard language** · English
- **Default video language** · Malaysian Malay (BM Malaysia), configurable in Settings
- **Storage** · Local folders and SQLite, one database per studio

## Quick start

Install Codex with skill support, [Git](https://git-scm.com/downloads), [Node.js](https://nodejs.org/en/download) 22.13+ with `node:sqlite`, and [Python](https://www.python.org/downloads/) 3.9+ with pip and venv. Python powers local rendering. Use `python3` on macOS and Linux or `py -3` on Windows.

Run these commands in Terminal or PowerShell.

```sh
git clone https://github.com/luqmannulhakimm/ai-video-generator.git
cd ai-video-generator
node install.mjs --root "../Video Studio"
```

1. Choose a trusted studio folder. Replace `../Video Studio` to use another location. Setup creates missing directories and preserves existing settings.
2. Open the same folder in a fresh Codex session and type `$create-video`. The menu works in chat or Codex CLI without a browser or local server.
3. In **Settings**, check the local render tools and install the runtime if needed. Select your preferred video language. Under **Voice & audio**, choose ElevenLabs or online browser narration. You can also use an existing recording in chat.

## In chat

| Prompt | Result |
| --- | --- |
| `$create-video` | Create or resume a video, browse projects, manage characters, memory and settings, or open localhost. |
| `$create-video update` | Check GitHub and install the latest skill in chat. |
| `$create-video update --check` | Check for an update without installing it. |
| `$create-video history` | Browse projects and find exports in the current interface. |
| `$create-video cli` | Use chat menus for this interaction, even if GUI startup is enabled. |
| `$create-video settings gui on` | Enable automatic dashboard startup for this studio and open it on a desktop. |
| `$create-video settings gui off` | Stop this studio’s dashboard and return to chat by default. |
| `$create-video Buat video tentang hujan dalam BM, guna suara online Osman` | Use the Malay browser voice for this video. |
| `$create-video Explain rainbows in English with Oropus and a transcript` | Use English browser narration and export timed subtitles and text. |
| `$create-video settings voice-source auto` | Prefer ElevenLabs and offer a browser voice when unavailable. |
| `$create-video Find trending science topics in Malaysia this week` | Suggest topics using live sources when available. |
| `$create-video Why do stars twinkle? 30 seconds, Approval` | Review the script and storyboard before production. |
| `$create-video Make a 45-second video about eclipses, Persistence` | Continue through export without creative approval pauses. |
| `$create-video Resume my eclipse project` | Continue from the last valid checkpoint. |
| `$create-video dashboard` or `$create-video localhost` | Open the local dashboard once without changing the saved preference. |
| `$create-video dashboard training` | Open My styles on localhost. |
| `$create-video list my styles` | Browse versioned styles in your current studio. |
| `$create-video create style "Explainer BM" from "clips/demo.mp4"` | Create a training draft in chat or CLI. |

Approval and Persistence respect provider access, authorization and credit limits. A suspended chat can resume later. Closing a chat does not schedule background video production. The dashboard never generates paid speech or publishes to social media.

## Optional localhost dashboard

Select **Open dashboard (localhost)** for one session. To make it automatic, choose **Settings → GUI (localhost) → Enable GUI** in chat or turn on **Dashboard startup** in the browser. The preference is saved separately for each studio. Direct prompts and resume commands stay in chat. On SSH, CI or Linux without a display, automatic startup is skipped. An explicit localhost request can still start a server and return its URL.

From the clone you can also run the commands below. Replace `gui off` with `gui on` to enable automatic startup on the next `home`. Use `home --cli` for chat menus or `home --gui` for a one-time dashboard.

```sh
node .agents/skills/buat-video/scripts/studio.mjs settings gui off --root "../Video Studio"
node .agents/skills/buat-video/scripts/studio.mjs home --root "../Video Studio"
```

For a foreground dashboard run `node dashboard.mjs --root "../Video Studio" --open`. No frontend build or npm installation is required. It listens on loopback only, normally at [127.0.0.1:4317](http://127.0.0.1:4317). Use the printed URL if another port is selected. **Settings → Stop dashboard** ends the session and keeps your startup preference.

| Page | Controls |
| --- | --- |
| Overview | Enter a topic, pick a visual style, platform and narrator, then select **Copy prompt**. Browse recent exports and unfinished projects below. |
| Project history | Search, filter, play video, download files, open folders and copy chat prompts |
| Characters | Save appearance and image references, edit versions and select a default |
| Memory | Manage persistent preferences and saved ideas, export JSON and reset categories |
| Visual style | Select a preset or custom direction, brand, palette, font, watermark and closing line |
| Visual style → My styles | Add clips, analyse their style, review suggestions and approve a reusable version |
| Voice & audio | Search and verify a narrator, choose a model, tone, music and effects |
| Settings | Change format, language, duration, workflow, spending limit, exports and studio folder. Check tools, repair missing folders and back up SQLite. |

Hover over a sidebar icon or focus it with the keyboard to see its label. On smaller screens, use **More** in the bottom bar for the full menu. Use **Ctrl+K** or **⌘K** to find a project.

Open your studio folder in an AI agent that supports this skill and paste the copied prompt into the chat. The three choices in the prompt apply to that video only. To change defaults for future projects, use **Visual style**, **Voice & audio** or **Settings**. Existing projects keep their snapshots. Reload the dashboard after changes from chat. When you switch studios, open the new folder in your AI agent as well.

## Video Training

Open **Visual style → My styles → New style**. Give the style a name and add a local video or an existing export. Choose up to five MP4, MOV or WebM references, each up to 256 MB. Select a segment of 0.5–60 seconds per clip. Keep as many named styles as you like. Use footage you have permission to reference.

1. Select a primary clip and the characteristics to use from each example. **Analyse clips** estimates cuts, pace, colours and low motion locally. The studio stores a silent segment and timestamped samples under `.buat-video/styles/`. Your originals stay untouched.
2. Review the suggestions, resolve conflicts and edit or ignore any field. For optional AI analysis, inspect the contact sheets under **Analyse with your AI agent**. Send the prompt to your AI agent to share the selected samples and notes, then reload the draft. You can also enter rules manually without sharing anything.
3. **Preview 8s** renders a silent motion graphic on a different topic. Check movement, rhythm, colours and caption layout beside the reference. **Storyboard only** works without a media runtime. Approve the result to save a version.
4. **Use style** selects that version in the prompt composer. Paste the copied prompt into your AI agent’s chat to produce a new video. Set a studio default separately. Editing an approved style creates a new draft. Existing productions keep their saved version and earlier exports.

Try `$create-video Kenapa ais terapung? Guna gaya explainer-bm@1, 30 saat.` after saving the corresponding style. The style guides script structure, shots and visual direction. The renderer applies supported motion and subtitle settings. These profiles keep editable instructions. They do not train model weights or clone voices.

### Terminal example

From the repository with an existing studio, the same commands work without a GUI. Replace the file path with your own. In an installed copy use the absolute path to `scripts/studio.mjs`. Run the commands one at a time and inspect the results.

```sh
studio() { node .agents/skills/buat-video/scripts/studio.mjs "$@"; }
studio styles create --name "Explainer BM"
studio styles add explainer-bm --file "clips/demo.mp4" --use pacing,colour,camera
studio styles analyse explainer-bm
studio styles review explainer-bm --rules '{"pace":2,"motion":"push-in","captions":"bottom","words":4}'
studio styles preview explainer-bm --topic "Kenapa botol berpeluh?"
studio styles show explainer-bm
```

After reviewing the preview, run `studio styles approve explainer-bm --revision N --confirmed` with the displayed revision in place of N. See the [full CLI workflow](.agents/skills/buat-video/references/training.md) for sources, override rules, cancellation, versions and deletion.

The first run on an existing v2 studio saves a SQLite backup under `.buat-video/backups/` before upgrading the database. Backups contain settings, project records and rules present at backup time. They exclude media. Back up your studio folder separately to retain clips, previews and exports.

## Voice and rendering

**Without ElevenLabs**, choose **Voice & audio → Narration source → Online** or request an online voice for one video in chat. [Oropus](https://www.oropus.com/#text-to-speech) offers Malay (Malaysia) voices Osman and Yasmin and US English voices Aria and Ava. This route requires internet access, works independently of localhost and preserves the saved ElevenLabs voice. Quality and availability can vary.

With permission, Codex enters the approved narration into the browser, downloads the matching audio and SRT, and checks the transcript and timing before import. [Oropus processes scripts online](https://www.oropus.com/privacy-policy). Keep confidential scripts local. In CLI sessions without browser control, import the matching downloads using the [browser workflow](.agents/skills/buat-video/references/online.md). Enable **Save subtitles** to include the timed SRT and a plain-text transcript with an online take.

For a persistent setting in a studio, run `node .agents/skills/buat-video/scripts/studio.mjs settings voice-source browser --root "../Video Studio"` from the clone. Use `auto` to restore the default or `elevenlabs` for ElevenLabs only.

Voice search uses [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-api/resources/mcp-server) through the Codex CLI with a server named `elevenlabs`. Verification checks read access. Speech generation can consume credits. An alternative for [speech with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) is a local `ELEVENLABS_API_KEY` environment variable. Keep keys out of chat, forms, project files and Git.

Codex writes the script, creates scene-specific animation code and reviews the result. The local tools check revisions, align audio, validate frames and assemble the MP4 with FFmpeg. The Python runtime uses Pillow and imageio-ffmpeg. Set `BUAT_VIDEO_PYTHON` for an existing interpreter or `FFMPEG` to override the binary. Complex 3D work may require Blender and additional assets.

[Setup](.agents/skills/buat-video/references/setup.md) · [Topic discovery](.agents/skills/buat-video/references/ideas.md) · [Characters and memory](.agents/skills/buat-video/references/memory.md) · [Production](.agents/skills/buat-video/references/production.md)

## Files and privacy

```text
Video Studio/
├── .buat-video/
│   ├── studio.sqlite
│   ├── characters/
│   ├── brand/
│   ├── backups/
│   └── work/
├── studio/
│   ├── src/videos/<project>/
│   └── public/videos/<project>/
└── output/
    └── Video title/
        ├── Video title.mp4
        ├── Video title.srt
        ├── Video title - Transcript.txt
        ├── Narrator - Video title.wav
        ├── Video title - Cover.png
        └── Video title - Caption.md
```

Companion files are optional. Malay exports use localized cover and caption names. Repeat titles get a versioned folder. Back up the whole studio to preserve media. Database backups contain metadata only.

The package includes code, documentation and tests. Each user supplies their own accounts, settings and content. Local storage is separate from requests sent to Codex, search tools and voice providers. Keep studios outside shared repositories. Only use trusted studio directories on a trusted machine. The local server has no user login. Do not expose or proxy it to a network.

## Update in Codex

Type **`$create-video update`** in chat or Codex CLI. Codex checks the latest commit on [GitHub main](https://github.com/luqmannulhakimm/ai-video-generator/tree/main) and applies it if needed. Use **`$create-video update --check`** to preview availability. Both commands require Git and internet access. They work before studio setup.

Only the copy handling the command updates. All studios using that copy get the new version. The updater keeps studio settings, projects, memory and exports in place. It stops the current studio's dashboard when applying an update and keeps the startup preference. Open a fresh Codex session after an update.

- **Installed skill** — New installations use `$CODEX_HOME/skills/create-video` or `~/.codex/skills/create-video`. The updater verifies the official package and backs up the previous copy. Existing installations keep their original folder, including custom `--dest` paths, even if you deleted the original clone.
- **Bundled skill** — When you use the skill inside the official repository, the updater fast-forwards that checkout on `main`. Local edits, a different origin or conflicting commits stop the update. Previous versions remain available in Git.

### Older copies

The repository and older installs keep `buat-video` as a compatibility alias. The updater on those versions expects the original package path and name. Codex discovers the [new command](.agents/skills/buat-video/references/SKILL.md) in that same package. Use `$create-video update` for future updates. Keep the `.buat-video/` studio data folder at its current path.

If your copy predates the update command, paste this request into Codex once.

> Upgrade my active buat-video skill from the main branch of https://github.com/luqmannulhakimm/ai-video-generator. If it is bundled in the official clone, fast-forward that clean checkout. For a separate installation, use the latest installer with --update and --dest pointing to the current skill folder. Preserve local edits, settings and projects.

For a manual update, run `git pull --ff-only` from the repository on `main`. For a separate installation, also run `node install.mjs --update` with the original `--dest` if you used a custom path.

## Tests

Run the tests from the clone with

```sh
node --test tests/dashboard.test.mjs tests/studio.test.mjs tests/training.test.mjs tests/update.test.mjs
```

For full offline media tests set `BUAT_VIDEO_PYTHON` to the absolute path of the prepared Python interpreter and `STUDIO_MEDIA_TESTS` to `1` first. Tests create temporary studios and use synthetic audio. They never call paid voice generation.
