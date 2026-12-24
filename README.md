# AI Video Generator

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
2. Open the same folder in a fresh Codex session and type `$buat-video`. The menu works in chat or Codex CLI without a browser or local server.
3. In **Settings**, check the local render tools and install the runtime if needed. Select your preferred video language. Under **Voice & audio**, choose ElevenLabs or online browser narration. You can also use an existing recording in chat.

## In chat

| Prompt | Result |
| --- | --- |
| `$buat-video` | Create or resume a video, browse projects, manage characters, memory and settings, or open localhost. |
| `$buat-video history` | Browse projects and find exports in the current interface. |
| `$buat-video cli` | Use chat menus for this interaction, even if GUI startup is enabled. |
| `$buat-video settings gui on` | Enable automatic dashboard startup for this studio and open it on a desktop. |
| `$buat-video settings gui off` | Stop this studio’s dashboard and return to chat by default. |
| `$buat-video Buat video tentang hujan dalam BM, guna suara online Osman` | Use the Malay browser voice for this video. |
| `$buat-video Explain rainbows in English with Oropus and a transcript` | Use English browser narration and export timed subtitles and text. |
| `$buat-video settings voice-source auto` | Prefer ElevenLabs and offer a browser voice when unavailable. |
| `$buat-video Find trending science topics in Malaysia this week` | Suggest topics using live sources when available. |
| `$buat-video Why do stars twinkle? 30 seconds, Approval` | Review the script and storyboard before production. |
| `$buat-video Make a 45-second video about eclipses, Persistence` | Continue through export without creative approval pauses. |
| `$buat-video Resume my eclipse project` | Continue from the last valid checkpoint. |
| `$buat-video dashboard` or `$buat-video localhost` | Open the local dashboard once without changing the saved preference. |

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
| Overview | Active style, narrator, video language, review mode, recent exports and unfinished projects |
| Project history | Search, filter, play video, download files, open folders and copy chat prompts |
| Characters | Save appearance and image references, edit versions and select a default |
| Memory | Manage persistent preferences and saved ideas, export JSON and reset categories |
| Visual style | Select a preset or custom direction, brand, palette, font, watermark and closing line |
| Voice & audio | Search and verify a narrator, choose a model, tone, music and effects |
| Settings | Change format, language, duration, workflow, spending limit, exports and studio folder. Check tools, repair missing folders and back up SQLite. |

Use **Ctrl+K** or **⌘K** to find a project. Defaults apply to new projects. Existing projects keep their snapshots. Reload the dashboard after changes from chat. A studio switch opens a separate workspace. Use that folder in Codex as well.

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

## Update and test

The installer copies the package to `$CODEX_HOME/skills/buat-video` or `~/.codex/skills/buat-video`. Use `--dest` for an alternate installation. For project-only use, open the clone in Codex with its bundled skill.

Stop any running dashboard and open a terminal in the repository on `main`. For the bundled project skill, pull the latest changes and start a new Codex session.

```sh
git pull --ff-only
```

If you installed the skill separately with `install.mjs`, also run the installer from the updated repository. Reuse your original `--dest` if you chose a custom installation path.

```sh
node install.mjs --update
```

The installer backs up the previous skill and leaves your studio data in place. Reopen your studio in a new Codex session. To run tests from the clone use

```sh
node --test tests/dashboard.test.mjs tests/studio.test.mjs
```

For full offline media tests set `BUAT_VIDEO_PYTHON` to the absolute path of the prepared Python interpreter and `STUDIO_MEDIA_TESTS` to `1` first. Tests create temporary studios and use synthetic audio. They never call paid voice generation.
