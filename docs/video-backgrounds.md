# Your own video backgrounds

The app shows the clips that lie on your Nightingale server. You can add your own, or replace them. Nothing on the TV changes.

## Where they go

In the data folder of Nightingale (with Docker: the folder that you gave the container as `/data`), one folder per subject:

```
videos/nature/
videos/underwater/
videos/space/
videos/city/
videos/countryside/
```

Any name that ends in `.mp4` is good. Nightingale does not need a restart: the app asks for the list when you choose that
background. The five subjects are fixed, but nobody checks what is in the clips.

## What the TV can play

| | |
| --- | --- |
| Shape | 16:9, lying. The app skips portrait clips |
| Picture | H.264, 8 bits (`yuv420p`), 1920×1080, 25 or 30 frames per second |
| File | `.mp4` with `-movflags +faststart`. Not "fragmented": the TV stops halfway |
| Length | Longer than a song. The TV stands still for about 0.4 seconds when a clip starts again |

This makes a good file out of one clip, whatever it was:

```
ffmpeg -i clip.webm -an -vf "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,format=yuv420p" \
  -c:v libx264 -crf 22 -maxrate 6M -bufsize 12M -movflags +faststart nature.mp4
```

## One long film from a few clips

[`tools/background-film.py`](../tools/background-film.py) does all of that. It fades the clips into each other, the last one
into the first, and repeats them until the film is ten minutes long. It needs Python and ffmpeg:

```
python3 tools/background-film.py nature.mp4 waterfall.webm forest.mp4 beach.mov
```

A film is 300 to 600 MB. Copy it to the folder of its subject and move the old clips out of there.

You can find free clips on [Pixabay](https://pixabay.com/videos/), [Pexels](https://www.pexels.com/videos/) and
[Wikimedia Commons](https://commons.wikimedia.org). Look at the licence of a clip before you share a film.

## Nightingale can delete your clips

**Keep a copy somewhere else.** The official Nightingale image also downloads clips from Pixabay. It keeps six per subject.
Once there are six, it adds a new one every time somebody chooses that background, and deletes the one with the oldest date.
That can be yours.

To prevent it, give your clips a date far away, and have at most five per subject:

```
touch -d 2099-01-01 videos/nature/nature.mp4
```

You then see your own clips and those of Pixabay in turn. A Nightingale that was built without a Pixabay key, like ours,
downloads nothing and deletes nothing. We read this in the code of Nightingale 1.5.0, and did not try the date.

## It does not show

- **"No video to show for this background", or you see countryside:** no clip of that subject fits the TV. Make it again with
  the command above.
- **It stands still for a few seconds, again and again:** the file is fragmented. Make it again too.
- **Still nothing:** check that Nightingale may read the file (`chmod 644`).
