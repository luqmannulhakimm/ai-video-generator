"""Local reference processing. Never execute source text or retain source audio."""
import json
import math
from pathlib import Path
import re
from statistics import median
import subprocess
import sys
import textwrap

from PIL import Image, ImageChops, ImageColor, ImageDraw, ImageFont, ImageStat
from render import ff, FF, local, require


def ingest(job):
    # Normalize autorotation, pixel aspect, variable frame rate and containers.
    # Restrict the demuxer so a renamed playlist cannot request other resources.
    source, dest = job["source"], job["destination"]
    args = ["-protocol_whitelist", "file,pipe", "-format_whitelist", "mov,matroska,webm",
            "-ss", job["start"], "-i", source, "-t", job["length"]]
    filters = ("fps=24,scale=w='min(iw,960)':h='min(ih,960)':"
               "force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,format=yuv420p")
    try:
        report = ff("-xerror", "-threads", 2, *args, "-map", "0:V:0", "-an", "-sn", "-dn",
                    "-map_metadata", "-1", "-map_chapters", "-1", "-vf", filters, "-c:v", "libx264",
                    "-threads", 2, "-preset", "veryfast", "-crf", 20, "-maxrate", "5M",
                    "-bufsize", "10M", "-movflags", "+faststart", "-progress", "pipe:2",
                    "-nostats", dest, info=True)
    except ValueError as exc:
        raise ValueError("Cannot decode this reference. Check the format and trim range.") from exc
    count = re.findall(r"^frame=(\d+)", report, re.M)
    require(count and int(count[-1]) >= 12, "Select at least half a second of playable video.")
    dims = re.search(r"(\d+)x(\d+)[ ,]", report.split("Output #0")[-1])
    require(dims, "Cannot read clip dimensions.")
    width, height = map(int, dims.groups())
    ff(*local(dest), "-frames:v", 1, "-vf", "scale=240:-2", "-update", 1, job["thumb"])
    return {"width":width, "height":height, "duration":round(int(count[-1])/24, 3)}


def frame_at(path, at, width, height):
    data = ff("-ss", at, *local(path), "-frames:v", 1, "-vf", f"scale={width}:{height}",
              "-pix_fmt", "rgb24", "-f", "rawvideo", "-")
    return Image.frombytes("RGB", (width, height), data)


def analyse(job):
    path, duration = job["source"], job["duration"]
    # At most 480 small RGB frames. Distances are estimates, not semantic labels.
    rate, width, height = 8, 96, 54
    raw = ff(*local(path), "-vf", f"fps={rate},scale={width}:{height}", "-pix_fmt",
             "rgb24", "-f", "rawvideo", "-")
    size = width*height*3
    count = len(raw)//size
    require(count >= 3, "Too few frames. Select another segment.")
    strip = Image.new("RGB", (width, height*count))
    last = None
    distances = []
    for n in range(count):
        frame = Image.frombytes("RGB", (width,height), raw[n*size:(n+1)*size])
        strip.paste(frame, (0,n*height))
        if last is not None:
            dist = ImageStat.Stat(ImageChops.difference(last, frame)).mean
            distances.append(sum(dist)/3)
        last = frame
    baseline = median(distances)
    cuts = []
    for n, dist in enumerate(distances, start=1):
        at = n/rate
        if dist > max(28, 3*baseline) and at - (cuts[-1] if cuts else 0) >= .375 and duration-at >= .25:
            cuts.append(at)
    boundaries = [0, *cuts, duration]
    shots = [b-a for a,b in zip(boundaries, boundaries[1:])]
    palette = strip.resize((48,count*18)).quantize(colors=6)
    colors = palette.getpalette()
    swatches = ["#" + bytes(colors[i*3:i*3+3]).hex() for _,i in sorted(palette.getcolors(),reverse=True)[:4]]
    # Six evenly spaced samples, explicitly labelled in clip-relative seconds.
    tw = 200
    th = min(356, max(72, round(tw*job["height"]/job["width"])))
    sheet = Image.new("RGB", (3*tw, 2*(th+24)), "#0d1320")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=14)
    times = []
    for n in range(6):
        at = round((n+.5)/6*duration, 3)
        at = min(at, max(0,duration-.08))
        times.append(at)
        x,y = n%3*tw, n//3*(th+24)
        sheet.paste(frame_at(path, at, tw, th), (x,y))
        draw.text((x+6,y+th+4), f"{at:.2f}s", fill="white", font=font)
    sheet.save(job["sheet"], quality=90)
    suggestion = {"color":swatches[0]}
    if cuts:
        suggestion["pace"] = min(12,max(.5,round(median(shots),2)))
    if baseline < 2:
        suggestion["motion"] = "steady"
    return {"cuts":cuts, "samples":times, "palette":swatches, "motionChange":round(baseline,1),
            "medianShot":round(median(shots),3) if cuts else None, "suggestions":suggestion}


def preview(job):
    rules, topic = job["rules"], job["topic"]
    landscape = "16:9" in job["platform"]
    width,height = (640,360) if landscape else (360,640)
    accent = ImageColor.getrgb(rules.get("color","#4885ff"))
    # Ensure dark source colours remain readable against the preview background.
    bright = tuple(round(110+c*.56) for c in accent)
    bg = tuple(round(10+c*.12) for c in accent)
    fps = 24
    font = ImageFont.load_default(size=15)
    big = ImageFont.load_default(size=26)
    capsize = {"small":16,"large":24}.get(rules.get("size"),20)
    caption = ImageFont.load_default(size=capsize)
    group = rules.get("words", 5)
    words = topic.split()
    groups = [" ".join(words[i:i+group]) for i in range(0,len(words),group)]
    pos = {"bottom":.8, "middle":.5, "top":.21}.get(rules.get("captions"),.8)
    motion = rules.get("motion","steady")
    bottle = re.search(r"\b(botol|bottle)\b",topic,re.I)
    frames = job["shots"]
    cmd = [FF, "-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
           "-s", f"{width}x{height}", "-r", str(fps), "-i", "-", "-an", "-c:v", "libx264",
           "-threads", "2", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
           "-movflags", "+faststart", job["destination"]]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as encoder:
        try:
            idx = 0
            for frame in range(8*fps):
                t = frame/fps
                if idx+1 < len(frames) and t*1000 >= frames[idx+1]["start"]:
                    idx += 1
                shot = frames[idx]
                frac = (t*1000-shot["start"])/shot["ms"]
                im = Image.new("RGB",(width,height),bg)
                draw = ImageDraw.Draw(im)
                zoom = {"push-in":frac, "pull-out":1-frac}.get(motion,0)
                dx = {"pan-left":frac-.5, "pan-right":.5-frac}.get(motion,0)
                cx = width*(.5+.24*dx)
                cy = height*(.41 if pos > .5 else .68)
                r = min(width,height)*(.165 if landscape else .22)*(1+.2*zoom+.13*(idx%3))
                for ring in range(3):
                    rr = r*(1.1+ring*.23+.05*math.sin(3*t))
                    draw.ellipse((cx-rr,cy-rr,cx+rr,cy+rr),outline=tuple(c+24 for c in bg),width=2)
                if bottle:
                    def rect(x,y,w,h,fill,radius=5):
                        draw.rounded_rectangle((cx+x*r,cy+y*r,cx+(x+w)*r,cy+(y+h)*r),radius,fill)
                    rect(-.22,-.96,.44,.48,bright)
                    rect(-.25,-1.1,.5,.24,accent)
                    rect(-.44,-.65,.88,1.65,bright,18)
                    rect(-.37,-.06,.74,.98,accent,12)
                    rect(-.31,-.45,.08,.86,"white")
                    for j in range(7):
                        x = cx+(-1 if j%2 else 1)*(.55+.12*(j%3))*r
                        y = cy+(((t*.32+j*.27)%1)-.5)*r*1.8
                        draw.ellipse((x-4,y-6,x+4,y+6),"white")
                else:
                    a = idx*math.pi/6 + t*.4
                    pts = [(cx+math.cos(a+q*math.pi/3)*r,cy+math.sin(a+q*math.pi/3)*r) for q in range(6)]
                    draw.polygon(pts,fill=accent,outline=bright,width=3)
                    draw.text((cx,cy), f"{idx+1:02}",font=big,fill="white",anchor="mm",stroke_width=1,stroke_fill=bg)
                draw.text((18,16), f"STYLE TEST    /    {idx+1:02} OF {len(frames):02}",font=font,fill=bright)
                phrase = groups[min(len(groups)-1,int(t/8*len(groups)))]
                lines = textwrap.wrap(phrase, max(10,int(width*.84/capsize/0.65)))[:2]
                for n,line in enumerate(lines):
                    y = height*pos+(n-(len(lines)-1)*.5)*(capsize+6)
                    while draw.textlength(line,font=caption)>width-30:
                        line = line[:-1]
                    draw.text((width/2,y),line,anchor="mm",font=caption,fill="white",stroke_width=2,stroke_fill=bg)
                draw.rectangle((0,height-5,width*(frame+1)/(fps*8),height),bright)
                if frame == fps:
                    im.save(job["thumb"],quality=90)
                encoder.stdin.write(im.tobytes())
        finally:
            encoder.stdin.close()
        require(encoder.wait() == 0, "Preview encoding failed.")
    return {"seconds":8,"width":width,"height":height}


if __name__ == "__main__":
    try:
        job = json.load(sys.stdin)
        print(json.dumps({"add":ingest, "analyse":analyse, "preview":preview}[job["op"]](job)))
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
