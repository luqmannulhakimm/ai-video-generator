# AI Video Generator

Turn a topic into a narrated MP4 with `$create-video`. Write a prompt in chat and choose whether to review the script and storyboard before production. You can manage the whole studio in Codex chat or CLI. An optional local dashboard adds visual controls and video previews.

- **Chat and dashboard language** · English
- **Default video language** · Bahasa Melayu (Malaysia), configurable in Settings
- **Default online voice** · Osman (`ms-MY`) on Oropus. Choose Yasmin for a female voice.
- **Storage** · Local folders and SQLite, one database per studio

## 🚀 One-Prompt Setup

New here? Let Codex handle the entire installation for you.

1. Open Codex on your computer.
2. Open an empty local folder where you want to set up your project.
3. Copy and paste the prompt below into Codex.

```text
Set up AI Video Generator on my computer from scratch using
https://github.com/luqmannulhakimm/ai-video-generator

Please perform the entire installation automatically for me.

1. Detect my operating system (Windows, macOS, or Linux).
2. Check whether Git, Node.js 22.13+ with node:sqlite,
   and Python 3.9+ with pip and venv are installed.
3. Automatically install or upgrade any missing or incompatible
   dependencies using trusted installation methods.
4. Clone the repository into an "ai-video-generator" subfolder
   of the current folder.
5. Read the README and setup documentation to follow the
   latest installation requirements.
6. Install the create-video skill into Codex and initialize
   a separate "Video Studio" folder alongside the repository.
7. Install the local rendering runtime, including Pillow
   and imageio-ffmpeg, using the project's built-in installer.
8. Run the studio diagnostics and verify that SQLite, Python,
   FFmpeg, and the rendering runtime are working correctly.
9. Troubleshoot any installation errors and retry. If you're
   blocked, tell me what remains and what you need from me.
10. Show me a simple summary of what was installed, where
    my Video Studio folder is located, and how to start
    creating my first video.

Assume I have no technical knowledge. Run the commands
yourself instead of asking me to run them manually.

Only ask me when administrator permissions, authentication,
or a decision that requires my input is necessary.

Preserve any existing files, projects, and settings.
Do not require paid API keys or generate any videos during setup.
Do not report success until all required checks have passed.
```

### You're ready!

Once installation is complete, open your **Video Studio** folder in a new Codex session. Select **Create Video** and send its suggested prompt, or type

```text
$create-video start
```

This opens your local dashboard and gives you a link. For the chat menu, type `$create-video cli`.

> **Note** · You'll need Codex with skill support, local terminal access and an internet connection. Your computer may ask for permission to install software.

## Manual Installation (Advanced)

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
| `$create-video start` | Open the local dashboard or reuse the running server. Keeps your startup preference and projects unchanged. |
| `$create-video` | Create or resume a video, browse projects, manage characters, memory and settings, or open localhost. |
| `$create-video update` | Check GitHub and install the latest skill in chat. |
| `$create-video update --check` | Check for an update without installing it. |
| `$create-video history` | Browse projects and find exports in the current interface. |
| `$create-video cli` | Use chat menus for this interaction, even if GUI startup is enabled. |
| `$create-video settings gui on` | Enable automatic dashboard startup for this studio and open it on a desktop. |
| `$create-video settings gui off` | Stop this studio’s dashboard and return to chat by default. |
| `$create-video settings online-voice Osman` | Set Bahasa Melayu (Malaysia) and Osman as the online narrator for new videos. |
| `$create-video settings online-voice Yasmin` | Switch to the female Malaysian Malay voice for future videos. |
| `$create-video Explain rain in Malay using the online voice Osman` | Use the Malay browser voice for this video. |
| `$create-video Explain rainbows in English with Oropus and a transcript` | Use English browser narration and export timed subtitles and text. |
| `$create-video settings voice-source auto` | Prefer ElevenLabs and offer a browser voice when unavailable. |
| `$create-video Find trending science topics in Malaysia this week` | Suggest topics using live sources when available. |
| `$create-video Why do stars twinkle? 30 seconds, Approval` | Review the script and storyboard before production. |
| `$create-video Make a 45-second video about eclipses, Persistence` | Continue through export without creative approval pauses. |
| `$create-video Resume my eclipse project` | Continue from the last valid checkpoint. |
| `$create-video dashboard` or `$create-video localhost` | Other ways to open the same dashboard as `$create-video start`. |
| `$create-video dashboard training` | Open My styles on localhost. |
| `$create-video list my styles` | Browse versioned styles in your current studio. |
| `$create-video create style "Science explainer" from "clips/demo.mp4"` | Create a training draft in chat or CLI. |

Approval and Persistence respect provider access, authorization and credit limits. A suspended chat can resume later. Closing a chat does not schedule background video production. The dashboard never generates paid speech or publishes to social media.

## Optional localhost dashboard

Select **Open dashboard (localhost)** for one session. To make it automatic, choose **Settings → GUI (localhost) → Enable GUI** in chat or turn on **Dashboard startup** in the browser. The preference is saved separately for each studio. Direct prompts and resume commands stay in chat. On SSH, CI or Linux without a display, automatic startup is skipped. An explicit localhost request can still start a server and return its URL.

From the clone you can also run the commands below. Replace `gui off` with `gui on` to enable automatic startup on the next `home`. Use `home --cli` for chat menus or `home --gui` for a one-time dashboard.

```sh
node .agents/skills/create-video/scripts/studio.mjs settings gui off --root "../Video Studio"
node .agents/skills/create-video/scripts/studio.mjs home --root "../Video Studio"
```

For a foreground dashboard run `node dashboard.mjs --root "../Video Studio" --open`. No frontend build or npm installation is required. It listens on loopback only, normally at [127.0.0.1:4317](http://127.0.0.1:4317). Use the printed URL if another port is selected. **Settings → Stop dashboard** ends the session and keeps your startup preference.

| Page | Controls |
| --- | --- |
| Overview | Enter a topic, choose a character, visual style, platform and narrator, then select **Copy prompt**. Browse recent exports and unfinished projects below. |
| Project history | Search, filter, open an export in the video editor or resume a work in progress |
| Video editor | Click or draw on a video, manage timestamped notes, attach references, copy an edit prompt and download project files |
| Characters | Save appearance and image references, edit versions and select a default |
| Memory | Manage persistent preferences and saved ideas, export JSON and reset categories |
| Visual style | Select a preset or custom direction, brand, palette, font, watermark and closing line |
| Visual style → My styles | Add clips, analyse their style, review suggestions and approve a reusable version |
| Voice & audio | Select an online voice and video language, search and verify ElevenLabs voices, or adjust tone, music and effects |
| Settings | Change format, language, duration, workflow, spending limit, exports and studio folder. Check tools, repair missing folders and back up SQLite. |

Hover over a sidebar icon or focus it with the keyboard to see its label. On smaller screens, use **More** in the bottom bar for the full menu. Use **Ctrl+K** or **⌘K** to find a project.

Open your studio folder in an AI agent that supports this skill and paste the copied prompt into the chat. Choices in the prompt apply to that video only. To change defaults for future projects, use **Characters**, **Visual style**, **Voice & audio** or **Settings**. Existing projects keep their snapshots. Reload the dashboard after changes from chat. When you switch studios, open the new folder in your AI agent as well.

In **Overview → Character**, choose **Studio default** to use the default at project creation, **No character** to leave the cast empty even when a default exists, or a saved character to pin the version shown when you copy the prompt. You can also select **Use in prompt** on a character card to bring that character into the current draft. The narrator stays independent.

## Attach files to a new video

1. In **Overview**, click **Attach files** under the topic. You can also drop files onto the prompt or paste an image. Select a filename to preview supported media or download a copy. Use **Open folder** to find the local files.
2. Describe how to use them, then select **Copy prompt**. Paste the prompt into your AI agent with the same studio open. The prompt includes local paths and a reference ID. Only share it with a trusted agent.
3. When the agent starts the project, the studio copies the selected files to `studio/src/videos/<project>/attachments/`. Repeated names get a number. Open **Project history**, select the project and look under **Attachments**. For an exported video, select **Project files** in the editor first.

Attach up to 10 images, videos, audio files or documents per prompt, up to 256 MB each. Documents can be PDF, DOCX, TXT, Markdown or SRT. Until the project starts, files are kept in `studio/attachments/<draft>/`. The same browser and localhost address remember the attached draft across reloads. Removing a file from a draft leaves its local copy available to earlier prompts. Changes to a file after copying require a fresh prompt.

## Edit an exported video

1. Select a video in **Recent exports** or **Project history**. Use **Project files** for downloads, other available cuts and the output folder.
2. Click or tap an object in the video to pause and pin it. Drag directly on the picture to draw. A note opens at that timestamp. You can keep drawing while the note is open.
3. Describe the change, attach any references with the paperclip and select **Add**. Use the curved arrow to undo the last mark. Close the note with **×** to cancel.
4. **Edit notes** lists saved instructions in time order, with scene numbers when the matching storyboard is available. Select a note to revisit its frame, edit the drawing or text and choose **Save**. Use the trash icon to remove a note.
5. Select **Copy prompt** and paste it into an AI agent with access to the same studio. The prompt includes timestamps and paths to the marked frames. The agent runs `studio edits ID` to check the MP4 and references, then works on a new version. The original video stays intact.

Click or drag on the timeline to seek. Use the left and right arrow keys to move by 0.1 seconds, or hold **Shift** to move by a second. To add a time-only note, focus the video with **Tab** and press **Enter**. Press **Ctrl+Enter** or **⌘+Enter** to save a note.

Drafts stay in this browser for the current localhost address, studio and export. Each note can include up to five images, video clips, audio files, SRT, TXT or PDF files of up to 256 MB each. Attachments are copied into the studio when selected. Removing a note or attachment from the draft keeps local copies for previously copied prompts. Prompts include local paths. Only share them with an agent you trust.

## Video Training

Open **Visual style → My styles → New style**. Give the style a name and add a local video or an existing export. Choose up to five MP4, MOV or WebM references, each up to 256 MB. Select a segment of 0.5–60 seconds per clip. Keep as many named styles as you like. Use footage you have permission to reference.

1. Select a primary clip and the characteristics to use from each example. **Analyse clips** estimates cuts, pace, colours and low motion locally. The studio stores a silent segment and timestamped samples under `.create-video/styles/`. Your originals stay untouched.
2. Review the suggestions, resolve conflicts and edit or ignore any field. For optional AI analysis, inspect the contact sheets under **Analyse with your AI agent**. Send the prompt to your AI agent to share the selected samples and notes, then reload the draft. You can also enter rules manually without sharing anything.
3. **Preview 8s** renders a silent motion graphic on a different topic. Check movement, rhythm, colours and caption layout beside the reference. **Storyboard only** works without a media runtime. Approve the result to save a version.
4. **Use style** selects that version in the prompt composer. Paste the copied prompt into your AI agent’s chat to produce a new video. Set a studio default separately. Editing an approved style creates a new draft. Existing productions keep their saved version and earlier exports.

Try `$create-video Why does ice float? Use science-explainer@1, 30 seconds.` after saving the corresponding style. The style guides script structure, shots and visual direction. The renderer applies supported motion and subtitle settings. These profiles keep editable instructions. They do not train model weights or clone voices.

### Terminal example

From the repository with an existing studio, the same commands work without a GUI. Replace the file path with your own. In an installed copy use the absolute path to `scripts/studio.mjs`. Run the commands one at a time and inspect the results.

```sh
studio() { node .agents/skills/create-video/scripts/studio.mjs "$@"; }
studio styles create --name "Science explainer"
studio styles add science-explainer --file "clips/demo.mp4" --use pacing,colour,camera
studio styles analyse science-explainer
studio styles review science-explainer --rules '{"pace":2,"motion":"push-in","captions":"bottom","words":4}'
studio styles preview science-explainer --topic "Why does the bottle sweat?"
studio styles show science-explainer
```

After reviewing the preview, run `studio styles approve science-explainer --revision N --confirmed` with the displayed revision in place of N. See the [full CLI workflow](.agents/skills/create-video/references/training.md) for sources, override rules, cancellation, versions and deletion.

Before upgrading a v2 studio, the first run saves a SQLite backup in the backups folder of its existing data directory. Backups contain settings, project records and rules present at backup time. They exclude media. Back up your studio folder separately to retain clips, previews and exports.

## Voice and rendering

New studios start in **Bahasa Melayu (Malaysia)** with [Osman](https://www.oropus.com/?voice=ms-MY-OsmanNeural#text-to-speech) (male). [Yasmin](https://www.oropus.com/?voice=ms-MY-YasminNeural#text-to-speech) (female) also speaks Malaysian Malay (`ms-MY`). Both use Oropus online and work without an ElevenLabs account. US English voices Aria and Ava are also available.

**Already using an English studio?** Type `$create-video settings online-voice Osman` or open **Voice & audio**, choose **Online** under **Use for new videos**, pick a speaker under **Online voice & video language** and save. This changes the language and narrator for new videos only. To switch for a single video, choose a narrator on **Overview** or name the language and speaker in chat.

With permission, Codex enters the approved narration into the browser, downloads the matching audio and SRT, and checks the transcript and timing before import. [Oropus processes scripts online](https://www.oropus.com/privacy-policy). Keep confidential scripts local. In CLI sessions without browser control, import the matching downloads using the [browser workflow](.agents/skills/create-video/references/online.md). Enable **Save subtitles** to include the timed SRT and a plain-text transcript with an online take.

From the clone, run `node .agents/skills/create-video/scripts/studio.mjs settings online-voice Yasmin --root "../Video Studio"` to set a speaker and language together. Online mode preserves your saved ElevenLabs voice. Use `settings voice-source auto` to prefer that voice again or `settings voice-source elevenlabs` for ElevenLabs only.

Voice search uses [ElevenLabs MCP](https://elevenlabs.io/docs/eleven-api/resources/mcp-server) through the Codex CLI with a server named `elevenlabs`. Verification checks read access. Speech generation can consume credits. An alternative for [speech with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) is a local `ELEVENLABS_API_KEY` environment variable. Keep keys out of chat, forms, project files and Git.

Codex writes the script, creates scene-specific animation code and reviews the result. The local tools check revisions, align audio, validate frames and assemble the MP4 with FFmpeg. The Python runtime uses Pillow and imageio-ffmpeg. Set `CREATE_VIDEO_PYTHON` for an existing interpreter or `FFMPEG` to override the binary. Complex 3D work may require Blender and additional assets.

[Setup](.agents/skills/create-video/references/setup.md) · [Topic discovery](.agents/skills/create-video/references/ideas.md) · [Characters and memory](.agents/skills/create-video/references/memory.md) · [Production](.agents/skills/create-video/references/production.md)

## Files and privacy

```text
Video Studio/
├── .create-video/
│   ├── studio.sqlite
│   ├── characters/
│   ├── brand/
│   ├── edits/
│   ├── requests/
│   ├── backups/
│   └── work/
├── studio/
│   ├── attachments/<draft>/
│   ├── src/videos/<project>/attachments/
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

Companion files are optional. Cover, caption and transcript filenames use English labels in every video language. Repeat titles get a versioned folder. Back up the whole studio to preserve media. Database backups contain metadata only.

The package includes code, documentation and tests. Each user supplies their own accounts, settings and content. Local storage is separate from requests sent to Codex, search tools and voice providers. Keep studios outside shared repositories. Only use trusted studio directories on a trusted machine. The local server has no user login. Do not expose or proxy it to a network.

## Update in Codex

Type **`$create-video update`** in chat or Codex CLI. Codex checks the latest commit on [GitHub main](https://github.com/luqmannulhakimm/ai-video-generator/tree/main) and applies it if needed. Use **`$create-video update --check`** to preview availability. Both commands require Git and internet access. They work before studio setup.

Only the copy handling the command updates. All studios using that copy get the new version. The updater keeps studio settings, projects, memory and exports in place. It stops the current studio's dashboard when applying an update and keeps the startup preference. Open a fresh Codex session after an update.

- **Installed skill** — New installations use `$CODEX_HOME/skills/create-video` or `~/.codex/skills/create-video`. The updater verifies the official package and backs up the previous copy. Updates work with custom `--dest` paths even after the source clone is removed.
- **Bundled skill** — When you use the skill inside the official repository, the updater fast-forwards that checkout on `main`. Local edits, a different origin or conflicting commits stop the update. Previous versions remain available in Git.

### Older copies

Older updaters look for the original package folder. If you installed the skill before the rename, send your agent this one-time upgrade request.

> Upgrade my AI Video Generator skill from the main branch of https://github.com/luqmannulhakimm/ai-video-generator. Stop this studio’s dashboard first. For a bundled skill, fast-forward the clean official checkout on main. For a separate installation, run the latest installer with --update from a fresh clone. Include --dest only if I used a custom installation path. Preserve local edits, studio settings and projects.

The installer backs up the previous copy outside the skills directory. If you use a custom Python interpreter, set `CREATE_VIDEO_PYTHON` to its path. Open a new session and use `$create-video update` for future updates.

New studios store private files in `.create-video/`. Older studios continue using their existing data directory. Ask your agent to run the studio check and report the `dataDirectory` for your studio. Keep that directory in place.

For a manual update, run `git pull --ff-only` from the repository on `main`. For a separate installation, also run `node install.mjs --update` with the original `--dest` if you used a custom path.

## Tests

Run the tests from the clone with

```sh
node --test tests/*.test.mjs
```

For full offline media tests set `CREATE_VIDEO_PYTHON` to the absolute path of the prepared Python interpreter and `STUDIO_MEDIA_TESTS` to `1` first. Tests create temporary studios and use synthetic audio. They never call paid voice generation.

To include the video editor browser tests, install Google Chrome and the optional test dependency with `npm install --no-save --no-package-lock playwright`. Set `STUDIO_BROWSER_TESTS` to `1` and use the same Python interpreter. The tests run in a temporary browser profile with local test videos.
