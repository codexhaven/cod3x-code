#!/usr/bin/env python3
"""Record Cod3x via tmux (accurate emulation) -> text-grid frames -> PNGs."""
import os, re, subprocess, sys, time
from PIL import Image, ImageDraw, ImageFont

COLS, ROWS = 72, 30
SESS = "cod3xdemo"
OUTDIR = sys.argv[1] if len(sys.argv) > 1 else "/data/data/com.termux/files/usr/tmp/opencode/demo-frames2"
os.makedirs(OUTDIR, exist_ok=True)
for f in os.listdir(OUTDIR):
    os.unlink(os.path.join(OUTDIR, f))

def tmux(*args):
    return subprocess.run(["tmux", *args], capture_output=True, text=True)

def capture(escapes=True):
    args = ["capture-pane", "-t", SESS, "-p"]
    if escapes:
        args.append("-e")
    r = tmux(*args)
    return r.stdout

def send_keys(*keys, literal=False):
    if literal:
        tmux("send-keys", "-t", SESS, "-l", keys[0])
    else:
        tmux("send-keys", "-t", SESS, *keys)

frames = []  # (t, raw_escape_text)
t0 = time.time()
last_snap = 0.0
last_text = ""

def snap(force=False):
    global last_snap, last_text
    now = time.time() - t0
    if force or now - last_snap >= 0.15:
        last_snap = now
        txt = capture(True)
        plain = capture(False)
        if txt != last_text:
            last_text = txt
            frames.append((now, txt))

def pump(seconds):
    end = time.time() + seconds
    while time.time() < end:
        snap()
        time.sleep(0.05)

def wait_for(pred, timeout):
    end = time.time() + timeout
    while time.time() < end:
        snap()
        if pred(capture(False)):
            return True
        time.sleep(0.25)
    return pred(capture(False))

def type_slow(text, per=0.07):
    for ch in text:
        send_keys(ch, literal=True)
        pump(per)

tmux("kill-session", "-t", SESS)
tmux("new-session", "-d", "-s", SESS, "-x", str(COLS), "-y", str(ROWS),
     "-c", os.path.expanduser("~/cod3x-code"),
     "node ~/cod3x-code/dist/main.js")
try:
    wait_for(lambda t: "Ask Cod3x" in t, 15)
    pump(1.5)
    type_slow("/settings")
    send_keys("Enter")
    wait_for(lambda t: "Diagnostics (doctor)" in t, 10)
    pump(2.0)
    send_keys("Escape")
    pump(1.2)
    type_slow("who are you")
    send_keys("Enter")
    def identity(t):
        lines = t.split("\n")[:24]
        return any("Cod3x" in ln and "Ask Cod3x" not in ln for ln in lines)
    wait_for(identity, 35)
    pump(2.0)
    type_slow("/new")
    send_keys("Enter")
    wait_for(lambda t: "New session S2" in t, 10)
    pump(1.5)
    type_slow("summarize ~/palscity")
    send_keys("Left", "Left", "Left")
    pump(2.0)
    send_keys("C-c")
    pump(1.2)
finally:
    tmux("kill-session", "-t", SESS)

print(f"captured {len(frames)} frames over {frames[-1][0]:.1f}s" if frames else "no frames")

# --- parse ANSI SGR capture into a cell grid ---
BASIC = {0: "#e6e6e6", 30: "#3f444a", 31: "#ff5f56", 32: "#5af78e", 33: "#f3f99d",
         34: "#57c7ff", 35: "#ff79c6", 36: "#8be9fd", 37: "#f8f8f2",
         90: "#5c6773", 91: "#ff6e67", 92: "#5af78e", 93: "#f3f99d",
         94: "#57c7ff", 95: "#ff79c6", 96: "#8be9fd", 97: "#ffffff"}
CUBE = [0, 95, 135, 175, 215, 255]
def c256(n):
    if n < 16:
        return BASIC.get([30,31,32,33,34,35,36,37,90,91,92,93,94,95,96,97][n], "#e6e6e6")
    if n >= 232:
        v = 8 + (n - 232) * 10
        return f"#{v:02x}{v:02x}{v:02x}"
    n -= 16
    return "#%02x%02x%02x" % (CUBE[n // 36], CUBE[(n // 6) % 6], CUBE[n % 6])

def parse_grid(raw):
    grid = [[(" ", "#e6e6e6", None, False, False)] * COLS for _ in range(ROWS)]
    fg, bg, bold, rev = "#e6e6e6", None, False, False
    x = y = 0
    i = 0
    while i < len(raw) and y < ROWS:
        c = raw[i]
        if c == "\x1b":
            m = re.match(r"\x1b\[([0-9;]*)m", raw[i:])
            if m:
                codes = [int(v) if v else 0 for v in m.group(1).split(";")]
                j = 0
                while j < len(codes):
                    code = codes[j]
                    if code == 0:
                        fg, bg, bold, rev = "#e6e6e6", None, False, False
                    elif code == 1:
                        bold = True
                    elif code == 7:
                        rev = True
                    elif code == 27:
                        rev = False
                    elif code == 39:
                        fg = "#e6e6e6"
                    elif code == 49:
                        bg = None
                    elif 30 <= code <= 37 or 90 <= code <= 97:
                        fg = BASIC.get(code, fg)
                    elif 40 <= code <= 47 or 100 <= code <= 107:
                        bg = BASIC.get(code - 10, None)
                    elif code == 38 and j + 2 < len(codes) and codes[j + 1] == 5:
                        fg = c256(codes[j + 2]); j += 2
                    elif code == 48 and j + 2 < len(codes) and codes[j + 1] == 5:
                        bg = c256(codes[j + 2]); j += 2
                    elif code == 38 and j + 4 < len(codes) and codes[j + 1] == 2:
                        fg = "#%02x%02x%02x" % (codes[j+2], codes[j+3], codes[j+4]); j += 4
                    elif code == 48 and j + 4 < len(codes) and codes[j + 1] == 2:
                        bg = "#%02x%02x%02x" % (codes[j+2], codes[j+3], codes[j+4]); j += 4
                    j += 1
                i += m.end()
                continue
            m = re.match(r"\x1b\[[0-9;]*[A-Za-z]", raw[i:])
            if m:
                i += m.end()
                continue
            i += 1
            continue
        if c == "\n":
            y += 1; x = 0; i += 1; continue
        if c == "\r":
            x = 0; i += 1; continue
        if x < COLS:
            grid[y][x] = (c, fg, bg, bold, rev)
            x += 1
        i += 1
    return grid

FONT_R = "/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSansMono.ttf"
FONT_B = "/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSansMono-Bold.ttf"
if not os.path.exists(FONT_B):
    FONT_B = FONT_R
font = ImageFont.truetype(FONT_R, 15)
font_b = ImageFont.truetype(FONT_B, 15)
CW, CH = 9, 18
BG = (11, 15, 20)

def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[k:k+2], 16) for k in (0, 2, 4))

prev = None
idx = 0
for t, raw in frames:
    grid = parse_grid(raw)
    key = str(grid)
    if key == prev:
        continue
    prev = key
    img = Image.new("RGB", (COLS * CW, ROWS * CH), BG)
    d = ImageDraw.Draw(img)
    for yy in range(ROWS):
        for xx in range(COLS):
            ch, fg, bgc, bold, rev = grid[yy][xx]
            fgc, bgcc = fg, bgc
            if rev:
                fgc, bgcc = (bgc or "#0b0f14"), (fg or "#0b0f14")
            if bgcc and bgcc != "#0b0f14":
                try:
                    d.rectangle([xx * CW, yy * CH, xx * CW + CW - 1, yy * CH + CH - 1], fill=hex2rgb(bgcc))
                except Exception:
                    pass
            if ch and ch != " ":
                d.text((xx * CW, yy * CH + 1), ch, font=font_b if bold else font, fill=hex2rgb(fgc or "#e6e6e6"))
    img.save(os.path.join(OUTDIR, f"frame{idx:04d}.png"))
    idx += 1
print(f"wrote {idx} unique frames to {OUTDIR}")
