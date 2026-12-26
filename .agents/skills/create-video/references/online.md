# Browser narration and transcript

Use [Oropus](https://www.oropus.com/#text-to-speech) for online narration when the user requests it or chooses it as a fallback. This uses the user's browser independently of the local studio dashboard. Keep the GUI setting unchanged. The studio commands below work locally and never upload text.

## Choose the voice

Use the video language, independent of the chat language. For Malaysian Malay choose Osman or Yasmin (Malay, Malaysia). For English choose Aria or Ava (English, United States). These are separate synthetic voices. Pronunciation, pacing and quality can differ from ElevenLabs. Confirm a change of narrator or accent when a specific one was requested. Do not silently translate an approved script.

For a new video put `"voiceSource":"browser"` and optionally `"browserVoice":"Yasmin"` in the start request. The default speaker is Aria for English or Osman for Malay (Malaysia). Preserve the ElevenLabs settings. For an existing video use the approved project directly. Never change the brief, approvals or project metadata to force a voice change.

## Produce a take

1. Check `studio status SLUG`. Resume an existing take when available. At **ready-to-produce**, run `studio online-plan SLUG [SPEAKER]`. It returns the exact approved script, language locale, speaker, target seconds, URL, token and relative destinations. A pending ElevenLabs request must be reconciled first. Do not switch providers to repeat a pending generation.
2. Explain that Oropus processes the spoken script online and keeps temporary copies. Confirm permission to send the script to Oropus if the user's instructions do not already cover it. Respect [privacy](https://www.oropus.com/privacy-policy) and [usage terms](https://www.oropus.com/terms). Only the narration goes into the site. Never send a project file, private notes, credentials or unrelated data.
3. Use the available browser tool to open the plan URL in a fresh tab. Preserve existing drafts. In **Browse voices** search for the speaker and select **Use voice**. Check both the selected name and language, especially Malay versus Malayalam. Paste the exact script into the empty script editor. Verify the full text, speaker and free generation controls before choosing **Generate audio**. Do not use a paid tier or publish a share link.
4. In **History**, identify the completed entry by speaker and script. Use **Download MP3** and **Download SRT** on that same entry. Capture the returned paths. Save or copy the two files into the plan's audio and subtitles destinations inside the studio. Preserve the original downloads. For retries use unique relative filenames. Listen to the take for missing words, pronunciation, pace and unwanted audio.
5. Run `studio online-attach SLUG TOKEN --file AUDIO --srt SUBTITLES` with the values above. If `changeOfVoice` is true, include `--confirmed` only after approval of that change. The studio validates the current revision, script, subtitle timing, audio and duration. If a take is too long or short, adjust speech rate in the browser and obtain a new matching pair. Never truncate, fabricate timings or edit the script to match a bad take.
6. Continue with `studio prepare SLUG` and [production](production.md). Review the retimed subtitles against the audio. Long phrases are divided into short lines with estimated timing inside the original cue. With **Save subtitles** enabled, deliver the SRT and plain-text transcript with the MP4. Report the actual speaker and service.

If the browser tool is unavailable in a CLI session, give the plan link and approved text or script path, then import the matching files when provided. If the site is unavailable, the language is unsupported, access is blocked or the script exceeds 5,000 characters in one take, keep the draft and offer another authorized recording route. Do not bypass site checks or silently send the script to another service.
