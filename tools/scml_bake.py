#!/usr/bin/env python3
"""Bake a Spriter .scml rig into a sprite sheet (rows = animations, cols = frames) + meta json.
usage: scml_bake.py <scml> <out_prefix> <scale> <fps> <name=AnimName> [name=AnimName ...] [--flip]
All frames share one size; the Spriter origin (feet) is stored as anchor (ax, ay) in the meta."""
import sys, os, math, json
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image

def f(v, d=0.0): return d if v is None else float(v)

class Rig:
    def __init__(self, path):
        self.dir = os.path.dirname(path)
        root = ET.parse(path).getroot()
        self.files = {}
        for fo in root.findall('folder'):
            for fi in fo.findall('file'):
                self.files[(int(fo.get('id')), int(fi.get('id')))] = dict(
                    name=fi.get('name'), w=float(fi.get('width')), h=float(fi.get('height')),
                    px=f(fi.get('pivot_x'), 0), py=f(fi.get('pivot_y'), 1))
        self.ent = root.find('entity')
        self.anims = {}
        for a in self.ent.findall('animation'):
            self.anims[a.get('name').strip()] = a
        self.imgs = {}

    def img(self, key):
        if key not in self.imgs:
            im = Image.open(os.path.join(self.dir, self.files[key]['name'])).convert('RGBA')
            a = np.asarray(im).astype(np.float32) / 255.0
            a[..., :3] *= a[..., 3:4]            # premultiply
            self.imgs[key] = a
        return self.imgs[key]

    @staticmethod
    def tl_state(anim):
        tls = {}
        for t in anim.findall('timeline'):
            keys = []
            for k in t.findall('key'):
                el = k.find('object') if k.find('object') is not None else k.find('bone')
                keys.append(dict(time=f(k.get('time'), 0), spin=int(k.get('spin', '1')), curve=k.get('curve_type', 'linear'),
                                 c1=f(k.get('c1')), c2=f(k.get('c2')),
                                 x=f(el.get('x')), y=f(el.get('y')), ang=f(el.get('angle')),
                                 sx=f(el.get('scale_x'), 1), sy=f(el.get('scale_y'), 1), a=f(el.get('a'), 1),
                                 folder=el.get('folder'), file=el.get('file'),
                                 px=el.get('pivot_x'), py=el.get('pivot_y')))
            tls[int(t.get('id'))] = keys
        return tls

    def pose(self, anim, t, tls):
        """returns list of (z, key, x, y, angle, sx, sy, alpha, px, py) world transforms at time t"""
        length = float(anim.get('length'))
        looping = anim.get('looping', 'true') != 'false'
        main = anim.find('mainline').findall('key')
        mk = main[0]
        for k in main:
            if f(k.get('time'), 0) <= t: mk = k
        def interp(ref):
            keys = tls[int(ref.get('timeline'))]
            i = int(ref.get('key')); a = keys[i]
            if len(keys) == 1 or a['curve'] == 'instant':
                return a, a, 0.0
            j = i + 1
            if j >= len(keys):
                if not looping: return a, a, 0.0
                j = 0
            b = keys[j]; tb = b['time'] + (length if j <= i else 0)
            span = tb - a['time']; u = 0.0 if span <= 0 else min(1.0, max(0.0, (t - a['time']) / span))
            if a['curve'] == 'quadratic': u = u * u
            elif a['curve'] == 'cubic': u = u ** 3
            return a, b, u
        def val(ref):
            a, b, u = interp(ref)
            ang_b = b['ang']
            if a['spin'] == 0: ang_b = a['ang']
            elif a['spin'] > 0 and ang_b < a['ang']: ang_b += 360
            elif a['spin'] < 0 and ang_b > a['ang']: ang_b -= 360
            L = lambda p, q: p + (q - p) * u
            return dict(x=L(a['x'], b['x']), y=L(a['y'], b['y']), ang=L(a['ang'], ang_b),
                        sx=L(a['sx'], b['sx']), sy=L(a['sy'], b['sy']), a=L(a['a'], b['a']), key=a)
        bones = {}
        for br in mk.findall('bone_ref'):
            v = val(br); p = br.get('parent')
            bones[int(br.get('id'))] = self.unmap(v, bones[int(p)] if p is not None else None)
        out = []
        for orf in mk.findall('object_ref'):
            v = val(orf); p = orf.get('parent')
            w = self.unmap(v, bones[int(p)] if p is not None else None)
            k = w['key']
            out.append((int(orf.get('z_index', 0)), (int(k['folder']), int(k['file'])), w['x'], w['y'], w['ang'], w['sx'], w['sy'], w['a'], k['px'], k['py']))
        out.sort(key=lambda o: o[0])
        return out

    @staticmethod
    def unmap(c, p):
        c = dict(c)
        if p is None: return c
        if p['sx'] * p['sy'] < 0: c['ang'] = -c['ang']
        c['ang'] += p['ang']
        px, py = c['x'] * p['sx'], c['y'] * p['sy']
        s, co = math.sin(math.radians(p['ang'])), math.cos(math.radians(p['ang']))
        c['x'] = px * co - py * s + p['x']; c['y'] = px * s + py * co + p['y']
        c['sx'] *= p['sx']; c['sy'] *= p['sy']; c['a'] *= p['a']
        return c

    def render(self, objs, S, W, H, ox, oy):
        """canvas W x H px; Spriter origin lands at pixel (ox, oy) measured from top-left; y is up in Spriter"""
        canvas = np.zeros((H, W, 4), np.float32)
        ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
        for z, key, x, y, ang, sx, sy, al, px_o, py_o in objs:
            fi = self.files[key]; src = self.img(key)
            ph, pw = src.shape[:2]
            px = f(px_o, fi['px']); py = f(py_o, fi['py'])
            # canvas pixel -> spriter coords
            X = (xs + .5 - ox) / S; Y = (oy - ys - .5) / S
            dx, dy = X - x, Y - y
            r = math.radians(-ang)             # undo rotation (ccw positive in spriter)
            c, s = math.cos(r), math.sin(r)
            lx = (dx * c - dy * s) / (sx if sx else 1e-6); ly = (dx * s + dy * c) / (sy if sy else 1e-6)
            # local (pivot at 0,0, y up) -> image pixel
            u = (lx + px * fi['w']) * (pw / fi['w']); v = ((1 - py) * fi['h'] - ly) * (ph / fi['h'])
            m = (u >= 0) & (u < pw - 1) & (v >= 0) & (v < ph - 1)
            if not m.any(): continue
            u0 = np.floor(u[m]).astype(int); v0 = np.floor(v[m]).astype(int); fu = (u[m] - u0)[:, None]; fv = (v[m] - v0)[:, None]
            smp = (src[v0, u0] * (1 - fu) * (1 - fv) + src[v0, u0 + 1] * fu * (1 - fv) + src[v0 + 1, u0] * (1 - fu) * fv + src[v0 + 1, u0 + 1] * fu * fv) * al
            dst = canvas[m]; canvas[m] = smp + dst * (1 - smp[:, 3:4])
        return canvas

def bake(scml, out, S, fps, picks, flip=False, target_h=None):
    rig = Rig(scml)
    poses = {}
    minx = miny = 1e9; maxx = maxy = -1e9
    for name, an in picks:
        anim = rig.anims[an]; length = float(anim.get('length')); tls = rig.tl_state(anim)
        n = max(2, int(round(length / 1000 * fps)))
        lst = []
        for i in range(n):
            objs = rig.pose(anim, length * i / n, tls); lst.append(objs)
            for z, key, x, y, ang, sx, sy, al, pxo, pyo in objs:
                fi = rig.files[key]; px = f(pxo, fi['px']); py = f(pyo, fi['py'])
                for cx, cy in ((0, 0), (fi['w'], 0), (0, fi['h']), (fi['w'], fi['h'])):
                    lx = (cx - px * fi['w']) * sx; ly = (cy - py * fi['h']) * sy
                    r = math.radians(ang); wx = x + lx * math.cos(r) - ly * math.sin(r); wy = y + lx * math.sin(r) + ly * math.cos(r)
                    minx = min(minx, wx); maxx = max(maxx, wx); miny = min(miny, wy); maxy = max(maxy, wy)
        poses[name] = lst
    def dims(S):
        ox = int(math.ceil(-minx * S)) + 4; W = ox + int(math.ceil(maxx * S)) + 4
        oy = int(math.ceil(maxy * S)) + 4; H = oy + int(math.ceil(max(0, -miny) * S)) + 4
        return W, H, ox, oy
    def to8(cv):
        a = cv[..., 3:4]; rgb = np.where(a > 1e-4, cv[..., :3] / np.maximum(a, 1e-4), 0)
        return (np.concatenate([rgb, a], -1).clip(0, 1) * 255 + .5).astype(np.uint8)
    if target_h:   # scale so the first idle frame is target_h pixels tall (alpha bbox)
        W, H, ox, oy = dims(.5); t = to8(rig.render(poses[picks[0][0]][0], .5, W, H, ox, oy))
        ys = np.where(t[..., 3].max(1) > 8)[0]; S = .5 * target_h / (ys[-1] - ys[0] + 1)
    W, H, ox, oy = dims(S)
    imgs = {name: [to8(rig.render(o, S, W, H, ox, oy)) for o in lst] for name, lst in poses.items()}
    allf = np.stack([im for l in imgs.values() for im in l]); al = allf[..., 3].max(0) > 6
    ys = np.where(al.any(1))[0]; xs = np.where(al.any(0))[0]
    y0, y1, x0, x1 = max(0, ys[0] - 2), min(H, ys[-1] + 3), max(0, xs[0] - 2), min(W, xs[-1] + 3)
    cw, ch = int(x1 - x0), int(y1 - y0); ax, ay = int(ox - x0), int(oy - y0)
    if flip: ax = cw - ax
    cols = max(len(v) for v in imgs.values()); rows = len(imgs)
    sheet = Image.new('RGBA', (cols * cw, rows * ch))
    meta = dict(w=cw, h=ch, ax=ax, ay=ay, fps=fps, anims={})
    for r, (name, _) in enumerate(picks):
        for c, im in enumerate(imgs[name]):
            p = Image.fromarray(im[y0:y1, x0:x1], 'RGBA')
            if flip: p = p.transpose(Image.FLIP_LEFT_RIGHT)
            sheet.paste(p, (c * cw, r * ch))
        meta['anims'][name] = dict(row=r, n=len(imgs[name]))
    sheet.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save(out + '.png', optimize=True)
    json.dump(meta, open(out + '.json', 'w'), separators=(',', ':'))
    return meta, sheet

if __name__ == '__main__':
    a = sys.argv[1:]
    flip = '--flip' in a; th = None
    for x in a:
        if x.startswith('--h='): th = float(x[4:])
    a = [x for x in a if not x.startswith('--')]
    scml, out, S, fps = a[0], a[1], float(a[2]), int(a[3])
    picks = [tuple(p.split('=', 1)) for p in a[4:] if '=' in p]
    meta, sheet = bake(scml, out, S, fps, picks, flip, th)
    print(out, meta['w'], meta['h'], sheet.size, os.path.getsize(out + '.png') // 1024, 'KB')
