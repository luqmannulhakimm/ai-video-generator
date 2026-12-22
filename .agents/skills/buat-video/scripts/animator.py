"""Frame writer for original scene scripts. Geometry, acting and camera stay in the project."""
from pathlib import Path
import json
import os
import subprocess
import uuid

from imageio_ffmpeg import get_ffmpeg_exe


def animate(plan_path, scene_number, draw):
    """Call draw(shot, seconds, progress, width, height) once per frame. Return a local source clip."""
    plan_path = Path(plan_path)
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    if not 1 <= scene_number <= len(plan["shots"]):
        raise ValueError("Check the scene number.")
    shot = plan["shots"][scene_number-1]
    width, height, fps = plan["width"], plan["height"], plan["fps"]
    clip = plan_path.parent / f"source-{scene_number}.mp4"
    partial = clip.with_name(f"frame-{uuid.uuid4()}.mp4")
    cmd = [os.environ.get("FFMPEG") or get_ffmpeg_exe(), "-v", "error", "-nostdin",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}", "-r", str(fps),
           "-i", "-", "-an", "-c:v", "libx264", "-preset", "fast", "-crf", "14",
           "-pix_fmt", "yuv420p", "-threads", "4", str(partial)]
    try:
        with subprocess.Popen(cmd, stdin=subprocess.PIPE) as writer:
            for i in range(shot["frames"]):
                image = draw(shot, i/fps, i/max(shot["frames"]-1, 1), width, height)
                if image.size != (width, height):
                    raise ValueError("Unexpected frame dimensions.")
                writer.stdin.write(image.convert("RGB").tobytes())
            writer.stdin.close()
            if writer.wait():
                raise RuntimeError("FFmpeg could not encode this clip.")
        partial.replace(clip)
    finally:
        partial.unlink(missing_ok=True)
    return clip
