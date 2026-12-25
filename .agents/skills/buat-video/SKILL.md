---
name: buat-video
description: "Compatibility alias for existing $buat-video prompts and $buat-video update. Use $create-video for new requests."
---

# Create Video compatibility alias

Load [Create Video](references/SKILL.md) and follow it for the original request. Treat a leading `$buat-video` exactly like `$create-video`. Use the same arguments, studio folder, project state and permissions. The package root contains this file, `manifest.json` and `scripts/`.

If you just reloaded this file after a successful update, tell the user to start a fresh Codex session and use `$create-video`. Do not repeat the update. Keep using the existing studio without running setup again.
