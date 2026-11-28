"""Assemble the demo: screencast frames + voiceover + captions → video/delay-button-demo.mp4 (1920×1080)."""
import json
import os
import re
import subprocess

from PIL import Image, ImageDraw, ImageFont

W, H = 1920, 1080
VX, VY, VW, VH = 192, 14, 1536, 864  # where the app recording sits
GAP = 0.6
FB = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"
F = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
font = lambda p, s: ImageFont.truetype(p, s)
dur = lambda f: float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]))
run = lambda args: subprocess.run(args, check=True, capture_output=True)

lines = [l.strip() for l in open("video/lines.txt") if l.strip()]
marks = json.load(open("video/marks.json"))
vo = [dur(f"video/vo{i + 1:02}.aiff") for i in range(len(lines))]
scene = [d + GAP for d in vo]


def frames_to_mp4(dirname, out, start_offset, length):
    frames = json.load(open(f"{dirname}/frames.json"))
    t0 = marks[f"{dirname}-t0"] + start_offset
    keep = [f for f in frames if t0 - 0.0 <= f["t"] <= t0 + length]
    before = [f for f in frames if f["t"] < t0]
    if before:  # start on the frame showing at t0
        keep = [dict(before[-1], t=t0)] + keep
    with open(f"{dirname}/list.txt", "w") as fh:
        for i, f in enumerate(keep):
            nxt = keep[i + 1]["t"] if i + 1 < len(keep) else t0 + length
            fh.write(f"file '{f['name'].split('/')[-1]}'\nduration {max(0.001, nxt - f['t']):.4f}\n")
        fh.write(f"file '{keep[-1]['name'].split('/')[-1]}'\n")
    run(["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", f"{dirname}/list.txt", "-vf", "fps=30,format=yuv420p",
         "-c:v", "libx264", "-crf", "18", "-t", f"{length:.3f}", out])


# timeline: scene 1 card, scenes 2–6 recording A, 7–8 recording B, scene 9 card
starts = [0.0]
for d in scene[:-1]:
    starts.append(starts[-1] + d)
END = starts[-1] + scene[-1] + 1.2
a_start, a_len = marks["2"]["t"], starts[6] - starts[1]
b_start, b_len = marks["7"]["t"], starts[8] - starts[6]
frames_to_mp4("video/raw-a", "video/a.mp4", a_start, a_len)
frames_to_mp4("video/raw-b", "video/b.mp4", b_start, b_len)

titles = ["", "Live grid forecast", "How it decides", "The button to press", "The impact", "Your appliances",
          "Rooftop solar mode", "Honest limits", ""]


def bg(d):
    for y in range(H):
        k = y / H
        d.line([(0, y), (W, y)], fill=(int(8 + 10 * k), int(30 + 18 * k), int(22 + 12 * k)))


def wrap(d, text, f, maxw):
    out, cur = [], ""
    for w in text.split():
        t = (cur + " " + w).strip()
        if d.textlength(t, font=f) <= maxw:
            cur = t
        else:
            out.append(cur)
            cur = w
    out.append(cur)
    return out


def card(path, big, sub, foot):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    cx, cy, r = W // 2, 300, 90  # clock icon
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline="#86efac", width=16)
    d.line([(cx, cy - 52), (cx, cy), (cx + 40, cy + 26)], fill="#86efac", width=16, joint="curve")
    d.rounded_rectangle([cx - 34, cy - r - 46, cx + 34, cy - r - 22], radius=12, fill="#86efac")
    y = 460
    for txt, f, col in [(big, font(FB, 96), "#ffffff"), *[(l, font(F, 50), "#bbf7d0") for l in sub]]:
        d.text(((W - d.textlength(txt, font=f)) / 2, y), txt, font=f, fill=col)
        y += 130 if f.size == 96 else 70
    d.text(((W - d.textlength(foot, font=font(F, 34))) / 2, 900), foot, font=font(F, 34), fill="#86efac")
    c.save(path)


def panel(path, title, caption):
    c = Image.new("RGB", (W, H)); d = ImageDraw.Draw(c); bg(d)
    d.rounded_rectangle([VX - 6, VY - 6, VX + VW + 6, VY + VH + 6], radius=18, fill="#000000", outline="#2f6b4f", width=3)
    d.text((40, 912), title.upper(), font=font(FB, 26), fill="#86efac")
    fc = font(F, 44)
    for i, l in enumerate(wrap(d, caption, fc, W - 80)[:3]):
        d.text((40, 952 + i * 56), l, font=fc, fill="#ffffff")
    c.save(path)


os.makedirs("video/panels", exist_ok=True)
segs, srt = [], []
for i, line in enumerate(lines):
    a = starts[i]
    b = starts[i + 1] if i + 1 < len(starts) else END
    shown = line.replace("E V", "EV").replace("C O 2", "CO₂").replace("delay button dot vercel dot app", "delay-button.vercel.app").replace("seven a.m.", "7am").replace("forty-eight", "48")
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", shown) if p.strip()]
    merged = []
    for p in parts:
        if merged and len(merged[-1]) + len(p) < 95:
            merged[-1] += " " + p
        else:
            merged.append(p)
    total = sum(len(p) for p in merged)
    t = a
    for j, p in enumerate(merged):
        span = vo[i] * len(p) / total if j < len(merged) - 1 else (b - t)
        path = f"video/panels/{i + 1:02}_{j}.png"
        if i == 0:
            card(path, "Delay Button", ["Your dishwasher already has a climate feature.", "It’s the Delay button."], "Green Shift Hacks 2026")
        elif i == len(lines) - 1:
            card(path, "delay-button.vercel.app", ["Press the right delay. Run on cleaner electricity."], "Free · no account · works on your phone")
        else:
            panel(path, titles[i], p)
        segs.append((path, span))
        srt.append((t, t + span, p))
        t += span

with open("video/panels/list.txt", "w") as fh:
    for p, s in segs:
        fh.write(f"file '{p.split('/')[-1]}'\nduration {s:.3f}\n")
    fh.write(f"file '{segs[-1][0].split('/')[-1]}'\n")


def ts(x):
    ms = int(round(x * 1000))
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


with open("video/delay-button-demo.srt", "w") as fh:
    for k, (a, b, p) in enumerate(srt, 1):
        fh.write(f"{k}\n{ts(a)} --> {ts(b)}\n{p}\n\n")

inputs, filt = [], []
for i in range(len(lines)):
    inputs += ["-i", f"video/vo{i + 1:02}.aiff"]
    delay = int(round((starts[i] + 0.25) * 1000))
    filt.append(f"[{i}:a]aresample=44100,adelay={delay}|{delay}[a{i}]")
filt.append("".join(f"[a{i}]" for i in range(len(lines))) + f"amix=inputs={len(lines)}:normalize=0,apad,atrim=0:{END:.3f}[aout]")
run(["ffmpeg", "-y", *inputs, "-filter_complex", ";".join(filt), "-map", "[aout]", "-ac", "2", "video/voice.wav"])

A0, B0 = starts[1], starts[6]
run([
    "ffmpeg", "-y",
    "-f", "concat", "-safe", "0", "-i", "video/panels/list.txt",
    "-itsoffset", f"{A0:.3f}", "-i", "video/a.mp4", "-itsoffset", f"{B0:.3f}", "-i", "video/b.mp4", "-i", "video/voice.wav",
    "-filter_complex",
    "[0:v]fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration=3[bg];"
    f"[1:v]scale={VW}:{VH}[va];[2:v]scale={VW}:{VH}[vb];"
    f"[bg][va]overlay=x={VX}:y={VY}:enable='between(t,{A0:.3f},{A0 + a_len:.3f})'[v1];"
    f"[v1][vb]overlay=x={VX}:y={VY}:enable='between(t,{B0:.3f},{B0 + b_len:.3f})'[v]",
    "-map", "[v]", "-map", "3:a", "-t", f"{END:.3f}",
    "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
    "video/delay-button-demo.mp4",
])
print(f"done: {END:.1f}s")
