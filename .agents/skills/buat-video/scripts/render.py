"""Offline, subprocess-only media operations. No network or project code execution."""
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import wave

from PIL import Image, ImageFont, ImageStat
from imageio_ffmpeg import get_ffmpeg_exe

FF = os.environ.get("FFMPEG") or get_ffmpeg_exe()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def ff(*args, cwd=None, info=False):
    result = subprocess.run(
        [FF, "-nostdin", "-hide_banner", "-loglevel", "info" if info else "error", "-y", *map(str, args)],
        cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
    )
    log = result.stderr.decode(errors="replace")
    require(result.returncode == 0, log[-1400:] or "FFmpeg failed.")
    return log if info else result.stdout


def local(path):
    return ["-protocol_whitelist", "file,pipe", "-i", path]


def probe(job):
    with tempfile.TemporaryDirectory() as tmp:
        Path(tmp, "subs.srt").write_text("1\n00:00:00,000 --> 00:00:00,500\nTest\n", encoding="utf-8")
        ff("-f", "lavfi", "-i", "testsrc2=size=128x192:rate=10:duration=1",
           "-f", "lavfi", "-i", "sine=frequency=520:duration=1",
           "-vf", "subtitles=subs.srt", "-c:v", "libx264", "-c:a", "aac", "test.mp4", cwd=tmp)
        ff("-xerror", "-i", "test.mp4", "-map", "0:v", "-map", "0:a", "-f", "null", "-", cwd=tmp)
    return {"ok": True, "ffmpeg": ff("-version").decode().splitlines()[0], "python": sys.version.split()[0]}


def wav_length(path):
    with wave.open(str(path), "rb") as f:
        return f.getnframes() / f.getframerate()


def audible(path):
    report = ff(*local(path), "-vn", "-af", "volumedetect", "-f", "null", "-", info=True)
    level = re.search(r"mean_volume: ([-\d.]+) dB", report)
    require(level and float(level[1]) > -60, "Audio is silent or unreadable.")
    return float(level[1])


def record(job):
    dest = Path(job["destination"])
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        test = Path(tmp) / "raw.wav"
        ff("-xerror", *local(job["source"]), "-map", "0:a:0", "-ac", 1, "-ar", 48000, test)
        result = {"seconds": wav_length(test), "volume": audible(test)}
    shutil.copyfile(job["source"], dest)
    return result


def stamp(ms):
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"


def cues(scenes, alignment, speed, duration, group=5):
    if alignment and alignment.get("type") == "srt":
        # Keep the provider's phrase boundaries and pauses when retiming the audio.
        phrases = alignment["cues"]
        spoken = unicodedata.normalize("NFC", " ".join(s["vo"] for s in scenes))
        require(" ".join(p["text"] for p in phrases).split() == spoken.split(),
                "SRT text differs from narration.")
        subtitles = []
        for phrase in phrases:
            terms = phrase["text"].split()
            a = round(phrase["start"] / speed)
            b = min(duration, round(phrase["end"] / speed))
            require(terms and 0 <= a < b <= duration and (not subtitles or subtitles[-1][1] <= a),
                    "Check SRT timing and recording duration.")
            # Divide long phrases evenly into short lines within the measured interval.
            groups = math.ceil(len(terms) / group)
            for i in range(groups):
                start = round(len(terms) * i / groups)
                end = round(len(terms) * (i + 1) / groups)
                left = a + round((b-a) * start / len(terms))
                right = a + round((b-a) * end / len(terms))
                require(left < right, "SRT interval too short.")
                subtitles.append((left, right, " ".join(terms[start:end])))
        return subtitles
    words = []
    if alignment:
        chars = "".join(alignment["characters"])
        starts = alignment["character_start_times_seconds"]
        ends = alignment["character_end_times_seconds"]
        require(len(chars) == len(starts) == len(ends), "Incomplete word timings.")
        words = [(m[0], round(1000 * starts[m.start()] / speed), round(1000 * ends[m.end()-1] / speed))
                 for m in re.finditer(r"\S+", chars)]
        require([w[0] for w in words] == " ".join(s["vo"] for s in scenes).split(),
                "Alignment text differs from narration.")
    clock = pos = 0
    subtitles = []
    for s in scenes:
        terms = s["vo"].split()
        for start in range(0, len(terms), group):
            end = min(start + group, len(terms))
            if words:
                a, b = words[pos+start][1], min(duration, words[pos+end-1][2])
            else:
                a = clock + round(s["ms"] * start / len(terms))
                b = clock + round(s["ms"] * end / len(terms))
            require(0 <= a < b <= duration and (not subtitles or subtitles[-1][1] <= a),
                    "Check subtitle timing and recording duration.")
            subtitles.append((a, b, " ".join(terms[start:end])))
        pos += len(terms)
        clock += s["ms"]
    require(subtitles and clock == duration, "Missing subtitles or duration mismatch.")
    return subtitles


def prepare(job):
    folder = Path(job["work"])
    target = job["seconds"]
    raw = folder / "raw.wav"
    ff(*local(job["audio"]), "-vn", "-ar", 48000, "-ac", 1, raw)
    original = wav_length(raw)
    speed = original / target
    require(0.78 <= speed <= 1.25, f"Recording of {original:.2f}s is too far from the {target}s target. Adjust pauses or review the script.")
    wav = folder / "voice.wav"
    ff("-i", raw, "-af", f"atempo={speed},apad,atrim=duration={target},alimiter=limit=0.93:latency=1", wav)
    require(abs(wav_length(wav) - target) < .01, "Unexpected WAV duration.")
    volume = audible(wav)
    raw.unlink()
    rules = job["config"].get("styleProfile", {}).get("rules", {})
    lines = cues(job["scenes"], job.get("alignment"), speed, target*1000, rules.get("words", 5))
    srt = "".join(f"{i+1}\n{stamp(a)} --> {stamp(b)}\n{text}\n\n" for i, (a,b,text) in enumerate(lines))
    (folder / "subs.srt").write_text(srt, encoding="utf-8")
    timing = job["alignment"].get("type", "alignment") if job.get("alignment") else "storyboard"
    return {"recorded": original, "seconds": target, "speed": speed, "volume": volume,
            "captions": len(lines), "timing": timing}


def scene(job):
    cfg = job["config"]
    width, height, fps = cfg["width"], cfg["height"], cfg["fps"]
    count = job["frames"]
    vf = (f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},"
          f"setsar=1,fps={fps},format=yuv420p,tpad=stop_mode=clone:stop_duration=0.15")
    motion = cfg.get("styleProfile", {}).get("rules", {}).get("motion")
    if motion in ("push-in", "pull-out", "pan-left", "pan-right"):
        t = f"on/{max(1,count-1)}"
        z = {"push-in": "1+0.12*" + t, "pull-out": "1.12-0.12*" + t}.get(motion, "1.12")
        x = {"pan-right": t, "pan-left": "1-" + t}.get(motion, "0.5")
        vf += (f",zoompan=z='{z}':x='(iw-iw/zoom)*({x})':y='(ih-ih/zoom)/2':"
               f"d=1:s={width}x{height}:fps={fps}")
    dest = Path(job["destination"])
    ff("-xerror", *local(job["source"]), "-map", "0:v:0", "-an", "-vf", vf, "-frames:v", count,
       "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-threads", "4", dest)
    raw = ff("-xerror", "-i", dest, "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-")
    require(len(raw) == count, f"Clip too short. Expected {count} frames, found {len(raw)}.")
    return {"frames": count}


def export(job):
    work, dest = Path(job["work"]), Path(job["stage"])
    cfg, name = job["config"], job["name"]
    fps, width, height = cfg["fps"], cfg["width"], cfg["height"]
    movie = dest / (name + ".mp4")
    # Work-only filenames in FFmpeg's concat manifest. No shell or user text.
    (work / "clips.txt").write_text("".join(f"file 'scene-{i+1}.mp4'\n" for i in range(len(job["frames"]))), encoding="ascii")
    args = ["-f","concat","-safe","1","-i","clips.txt","-i","voice.wav"]
    filters = []
    video = "0:v"
    audio = "1:a"
    layers = []
    nxt = 2
    for key, level in (("music", .13), ("sfx", .28)):
        if cfg[key]:
            args += local(job[key])
            filters.append(f"[{nxt}:a]volume={level}[{key}]")
            layers.append(f"[{key}]")
            nxt += 1
    if layers:
        filters.append("[1:a]" + "".join(layers) + f"amix=inputs={len(layers)+1}:duration=first:normalize=0,alimiter=limit=0.94:latency=1[mix]")
        audio = "[mix]"
    if cfg["watermark"]:
        args += local(job["watermark"])
        filters.append(f"[{nxt}:v]scale={max(24,width//7)}:-1[logo]")
        filters.append("[0:v][logo]overlay=main_w-overlay_w-20:20[brand]")
        video = "[brand]"
    if cfg["subtitle"] == "burn":
        font_dir = family = ""
        if cfg["font"]:
            name_on_disk = Path(job["font"])
            face = ImageFont.truetype(str(name_on_disk), 20).getname()[0]
            require(re.fullmatch(r"[\w .-]+", face), "Unsupported subtitle font family.")
            require(name_on_disk.suffix.lower() in (".otf", ".ttf"), "Use an OTF or TTF font.")
            family = f",FontName={face}"
            # Only use a new temporary directory for the font referenced by this run.
            fonts = Path(tempfile.mkdtemp(prefix="type-", dir=work))
            shutil.copyfile(name_on_disk, fonts / ("caption" + name_on_disk.suffix))
            font_dir = f":fontsdir={fonts.name}"
        margin = 38 if height > width else 26
        rules = cfg.get("styleProfile", {}).get("rules", {})
        scale = {"small": .8, "large": 1.25}.get(rules.get("size"), 1)
        size = round((13 if height > width else 17) * scale)
        style = f"Fontsize={size},Bold=1,Outline=1,Shadow=0,MarginV={margin}"
        if rules.get("captions"):
            style += ",Alignment=" + {"top":"8", "middle":"5", "bottom":"2"}[rules["captions"]]
        if rules.get("color") and not cfg["palette"]:
            # Darken the accent for a legible border around white text.
            color = bytes.fromhex(rules["color"][1:])
            style += ",OutlineColour=&H00" + bytes(v//2 for v in reversed(color)).hex().upper()
        filters.append((video if video.startswith("[") else "[0:v]") +
                       f"subtitles=subs.srt{font_dir}:force_style='{style}{family}'[out]")
        video = "[out]"
    if filters:
        args += ["-filter_complex", ";".join(filters)]
    args += ["-map", video, "-map", audio, "-r", fps, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-threads", 4,
             "-preset", "fast", "-crf", 17, "-c:a", "aac", "-b:a", "192k", "-ac", 2, "-ar", 48000,
             "-movflags", "+faststart", "-t", job["seconds"], movie]
    try:
        ff(*args, cwd=work)
    finally:
        if cfg["subtitle"] == "burn" and font_dir:
            shutil.rmtree(fonts)
    if cfg["saveSrt"] and cfg["subtitle"] != "off":
        shutil.copyfile(work / "subs.srt", dest / (name + ".srt"))
    if cfg["saveWav"]:
        shutil.copyfile(work / "voice.wav", dest / (job["voice"] + " - " + name + ".wav"))
    if cfg["saveCover"]:
        cover = dest / (name + (" - Kulit.png" if re.match(r"^(bm|ms|malay|bahasa melayu)",cfg["language"],re.I) else " - Cover.png"))
        if job.get("cover"):
            with Image.open(job["cover"]) as im:
                require(im.size == (width, height), "Incorrect cover dimensions.")
                im.convert("RGB").save(cover)
        else:
            ff("-ss", min(.7,job["seconds"]/2), "-i", movie, "-frames:v", 1, "-update", 1, cover)
    # Decode every frame with error checking. Save one visual sample per scene for agent review.
    detection = "blackdetect=d=0.3:pix_th=0.06"
    profile = cfg.get("styleProfile")
    if profile:
        detection += ",scdet=t=10"
    log = ff("-xerror","-i", movie, "-map", "0:v:0", "-map","0:a:0", "-vf",
             detection, "-progress","pipe:2","-nostats","-f","null","-",info=True)
    count = re.findall(r"^frame=(\d+)", log, re.M)
    require(count and int(count[-1]) == sum(job["frames"]) and f"{width}x{height}" in log, "Incorrect frame count or resolution.")
    require("black_start:" not in log, "Extended black frames detected. Review the scenes.")
    level = audible(movie)
    n = len(job["frames"])
    cols = min(4, n)
    x = 176
    y = max(2, round(x*height/width))
    sheet = Image.new("RGB", (cols*x, math.ceil(n/cols)*y))
    start = 0
    for i,size in enumerate(job["frames"]):
        raw = ff("-ss",(start+size//2)/fps,"-i",movie,"-frames:v","1","-vf",f"scale={x}:{y}",
                 "-pix_fmt","rgb24","-f","rawvideo","-")
        image = Image.frombytes("RGB", (x,y), raw)
        require(max(ImageStat.Stat(image).mean) > 3, f"Review dark scene {i+1}.")
        sheet.paste(image, ((i%cols)*x,(i//cols)*y))
        start += size
    sheet.save(work / "review.jpg", quality=91)
    report = {"frames":start, "seconds":start/fps, "meanDb":level, "width":width, "height":height,
              "samples":n, "review":str(work/"review.jpg")}
    if profile:
        # Internal cuts or a dissolve can differ from the planned scene boundaries.
        cuts = [float(x) for x in re.findall(r"lavfi\.scd\.time: ([0-9.]+)", log)]
        boundaries = [0, *cuts, start/fps]
        target = profile["rules"].get("pace")
        deviations = [{"at": a, "seconds": round(b-a, 3), "target": target}
                      for a,b in zip(boundaries, boundaries[1:])
                      if target and abs(b-a-target) > target*.25]
        subtitles = (work / "subs.srt").read_text(encoding="utf-8").strip().split("\n\n")
        maximum = max(len(" ".join(c.splitlines()[2:]).split()) for c in subtitles)
        report["style"] = {"estimatedCuts":cuts, "cutDeviations":deviations,
                           "subtitleMode":cfg["subtitle"], "maxWordsPerCue":maximum,
                           "placement":profile["rules"].get("captions","bottom") if cfg["subtitle"]=="burn" else None}
    return report


if __name__ == "__main__":
    try:
        job = json.load(sys.stdin)
        task = {"probe":probe,"record":record,"prepare":prepare,"scene":scene,"export":export}[job["op"]]
        print(json.dumps(task(job)))
    except Exception as exc:
        print(str(exc),file=sys.stderr)
        sys.exit(1)
