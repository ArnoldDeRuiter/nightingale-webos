#!/usr/bin/env python3
"""Make one long background film from a few clips. Needs ffmpeg.

    python3 tools/background-film.py nature.mp4 clip1.mp4 clip2.webm clip3.mov

The clips fade into each other and the last one into the first, and that is repeated until the film is ten minutes long.
The sound is left out. Every clip must be longer than 4 seconds; clips that are not 16:9 are cropped."""
import math
import os
import subprocess
import sys
import tempfile

FADE = 1.5       # seconds
LONG = 600       # seconds: longer than a song, because a TV stands still for a moment when a film starts again
SAME = "settb=1/30,fps=30,setpts=PTS-STARTPTS"
SHAPE = "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,setsar=1,format=yuv420p"


def ffmpeg(*arguments):
    subprocess.run(["ffmpeg", "-v", "error", "-y", *arguments], check=True)


def seconds(path):
    found = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                           check=True, capture_output=True, text=True)
    return float(found.stdout)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    film, clips = sys.argv[1], sys.argv[2:]
    if os.path.exists(film):
        sys.exit(film + " is already there")
    with tempfile.TemporaryDirectory(dir=os.path.dirname(os.path.abspath(film))) as work:
        parts = []
        for number, clip in enumerate(clips):
            parts.append(os.path.join(work, "%d.mp4" % number))
            print("clip", number + 1, "of", len(clips), flush=True)
            ffmpeg("-i", clip, "-map", "0:v:0", "-vf", SHAPE + ",fps=30", "-c:v", "libx264", "-preset", "ultrafast",
                   "-crf", "16", parts[-1])
        lengths = [seconds(part) for part in parts]
        if min(lengths) <= 4:
            sys.exit("a clip is too short: " + clips[lengths.index(min(lengths))])

        # The film begins after the first fade of the first clip, and ends with that fade: so its end fits its start.
        steps = ["[0:v]trim=start=%s,%s[now0]" % (FADE, SAME)]
        end = lengths[0] - FADE
        for number in range(1, len(parts)):
            steps.append("[%d:v]%s[clip%d]" % (number, SAME, number))
        steps.append("[%d:v]trim=end=%s,%s[clip%d]" % (len(parts), FADE, SAME, len(parts)))
        for number in range(1, len(parts) + 1):
            steps.append("[now%d][clip%d]xfade=transition=fade:duration=%s:offset=%.3f[now%d]"
                         % (number - 1, number, FADE, end - FADE, number))
            end += (lengths[number] if number < len(parts) else FADE) - FADE
        once = os.path.join(work, "once.mp4")
        inputs = [word for part in parts + parts[:1] for word in ("-i", part)]
        print("fading them together, this takes a while", flush=True)
        ffmpeg(*inputs, "-filter_complex", ";".join(steps), "-map", "[now%d]" % len(parts), "-c:v", "libx264",
               "-preset", "veryfast", "-crf", "22", "-maxrate", "6M", "-bufsize", "12M", "-profile:v", "high", "-pix_fmt", "yuv420p",
               "-level", "4.1", "-g", "60", once)
        if abs(seconds(once) - end) > 1:
            sys.exit("something went wrong: %.0f seconds instead of %.0f" % (seconds(once), end))
        again = max(1, math.ceil(LONG / end))
        ffmpeg("-stream_loop", str(again - 1), "-i", once, "-c", "copy", "-movflags", "+faststart", film)
    print("%s: %.0f minutes, %d MB" % (film, seconds(film) / 60, os.path.getsize(film) // 1000000))


main()
