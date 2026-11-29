#!/usr/bin/env python3
"""Render a pixelfx effect with node, depixelate it and pack it as one sprite sheet for the game.
usage: python3 tools/fx_sheet.py <pixelfx dir> <effect id e.g. fire/campfire> <out.png> [--step 2] [--scale 2] [--crop x0,y0,x1,y1]
Depixelate = scale2x twice, Lanczos down (premultiplied), light blur, soft alpha re-threshold; then crop, keep every <step>th frame, quantize.
Needs node (for pixelfx), numpy, Pillow. Prints the frame size / columns / count to put in the game code (FX in js/scene.js)."""
import sys, os, subprocess, json, tempfile
import numpy as np
from PIL import Image, ImageFilter
a = sys.argv[1:]; pfx, fid, out = a[0], a[1], a[2]
opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
step, scale = opt('--step', 2), opt('--scale', 2)
tmp = tempfile.mkdtemp(); subprocess.run(['node', 'tools/render.mjs', fid, '--sheet', '--out', tmp], cwd=pfx, check=True, stdout=subprocess.DEVNULL)
name = fid.split('/')[-1]; d = os.path.join(tmp, fid); meta = json.load(open(os.path.join(d, name + '.json'))); sh = Image.open(os.path.join(d, name + '.png')).convert('RGBA')
fr = [f['frame'] for f in meta['frames']]; fw, fh = fr[0]['w'], fr[0]['h']
al = np.asarray(sh)[..., 3]; m = np.zeros((fh, fw), bool)
for f in fr: m |= al[f['y']:f['y'] + fh, f['x']:f['x'] + fw] > 8
ys, xs = np.where(m); crop = tuple(int(v) for v in opt('--crop', '%d,%d,%d,%d' % (max(0, xs.min() - 4), max(0, ys.min() - 3), min(fw, xs.max() + 5), min(fh, ys.max() + 3))).split(','))
def scale2x(p):
    h, w = p.shape[:2]; P = np.pad(p, ((1, 1), (1, 1), (0, 0)), mode='edge'); o = np.zeros((h * 2, w * 2, 4), p.dtype)
    A, B, C, D, E = P[0:h, 1:w + 1], P[1:h + 1, 2:w + 2], P[1:h + 1, 0:w], P[2:h + 2, 1:w + 1], p
    eq = lambda x, y: (x == y).all(-1)[..., None]
    o[0::2, 0::2] = np.where(eq(C, A) & ~eq(C, D) & ~eq(A, B), A, E); o[0::2, 1::2] = np.where(eq(A, B) & ~eq(A, C) & ~eq(B, D), B, E)
    o[1::2, 0::2] = np.where(eq(D, C) & ~eq(D, B) & ~eq(C, A), C, E); o[1::2, 1::2] = np.where(eq(B, D) & ~eq(B, A) & ~eq(D, C), D, E); return o
def depix(im, size):
    p = np.asarray(im)
    for _ in range(2): p = scale2x(p)
    im = Image.fromarray(p, 'RGBA').convert('RGBa').resize(size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6 * scale / 2)).convert('RGBA')
    q = np.asarray(im).copy(); q[..., 3] = (np.clip((q[..., 3] / 255. - .12) / .7, 0, 1) * 255).astype('uint8'); return Image.fromarray(q, 'RGBA')
keep = fr[::step]; cw, ch = (crop[2] - crop[0]) * scale, (crop[3] - crop[1]) * scale; cols = 9; rows = (len(keep) + cols - 1) // cols
S = Image.new('RGBA', (cw * cols, ch * rows))
for i, f in enumerate(keep):
    S.paste(depix(sh.crop((f['x'] + crop[0], f['y'] + crop[1], f['x'] + crop[2], f['y'] + crop[3])), (cw, ch)), ((i % cols) * cw, (i // cols) * ch))
S.quantize(256, method=Image.FASTOCTREE, dither=Image.NONE).save(out, optimize=True)
dur = sum(f['duration'] for f in meta['frames'][::step]) / 1000
print('frame %dx%d, %d cols, %d frames, loop %.2fs; crop %s of %dx%d; file %d KB' % (cw, ch, cols, len(keep), dur, crop, fw, fh, os.path.getsize(out) // 1024))
print('anchor (feet/logs bottom centre) in the frame is about x=%d y=%d' % ((xs.min() + xs.max()) / 2 * 0 + ((xs.min() + xs.max()) / 2 - crop[0]) * scale, (ys.max() - crop[1]) * scale))
