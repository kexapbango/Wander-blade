#!/usr/bin/env python3
"""Pack Spriter .scml rigs for LIVE playback in the game (js/rig.js).
For every rig in RIGS below it
  - copies only the part PNGs that the kept animations use into assets/heroes/<id>/ or assets/creatures/<id>/
  - writes the animation data (compact JSON) into js/rigs_heroes.js and js/rigs_creatures.js
usage (from the project root):  python3 tools/pack_rigs.py [--only=id,id] <creature root> [<second creature root> ...]   (a rig's folder is looked up in each root in turn)
Add a creature = add one line to RIGS and run this again. Needs python3 + numpy + Pillow (only to measure the size)."""
import sys, os, json, shutil
import xml.etree.ElementTree as ET
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scml_bake as sb

# logical animation name -> candidate names in the .scml (first one that exists wins)
# (order matters: part files are numbered in the order the animations first use them, so new animations go at the END to keep old numbers)
CAND = dict(idle=['Idle', 'Front - Idle'], walk=['Walking'], run=['Running'], attack=['Attacking', 'Slashing'],
            throw=['Throwing'], hurt=['Hurt'], die=['Dying'], blink=['Idle Blinking'], taunt=['Taunt'], jump=['Jump Start'])
# more .scml animations exist (Kicking, Jump Loop, Sliding, Falling Down...): add a logical name above to pack them
# id: (kind, folder under the creature root, height of the idle pose in design units, mirror to face left, {overrides})
NPC = dict(only=['idle', 'blink', 'walk', 'taunt', 'jump'])
RIGS = {
    'ranger1': ('hero', 'forest_ranger/Forest_Ranger_1/PNG/Vector Parts', 250, False, dict(attack=['Shooting'])),
    'ranger2': ('hero', 'forest_ranger/Forest_Ranger_2/PNG/Vector Parts', 250, False, dict(attack=['Shooting'])),
    'ranger3': ('hero', 'forest_ranger/Forest_Ranger_3/PNG/Vector Parts', 250, False, dict(attack=['Slashing'])),
    'satyr1':  ('creature', 'satyr/Satyr_01/Vector Parts', 200, True, {}),
    'satyr2':  ('creature', 'satyr/Satyr_02/Vector Parts', 200, True, {}),
    'satyr3':  ('creature', 'satyr/Satyr_03/Vector Parts', 200, True, {}),
    'golem1':  ('creature', 'golemv1/Golem_01/Vector Parts', 250, True, {}),
    'golem2':  ('creature', 'golemv1/Golem_02/Vector Parts', 250, True, {}),
    'golem3':  ('creature', 'golemv1/Golem_03/Vector Parts', 250, True, {}),
    'goblin':  ('creature', 'Goblin/PNG/Vector Parts', 190, True, {}),
    'orc':     ('creature', 'Orc/PNG/Vector Parts', 235, True, {}),
    'ogre':    ('creature', 'Ogre/PNG/Vector Parts', 290, True, {}),
    # Boar King: the rig has 4 views; we use the left-facing one (so no mirror). Its Dying anim is a front view.
    'boar':    ('creature', 'Boar King/PNG/Vector Parts', 400, False,
                dict(idle=['Left - Idle'], blink=['Left - Idle Blinking'], walk=['Left - Walking'], run=['Left - Running'], attack=['Left - Attacking'], hurt=['Left - Hurt'])),
    # NPC-only creatures (never fight): idle/walk/blink + extras
    'seer1':     ('creature', 'seer/Seer_1/PNG/Vector Parts', 240, True, NPC),
    'alchemist2': ('creature', 'bloody_alchemist/Bloody_Alchemist_2/PNG/Vector Parts', 240, True, NPC),
    'oracle1':   ('creature', 'dark_oracle/Dark_Oracle_1/PNG/Vector Parts', 240, True, NPC),
    # story ally (3.10a): also attack/hurt/die/run. `num` = number the parts in the OLD animation order first, so the existing part PNGs keep their numbers.
    'valkyrie1': ('creature', 'Valkyrie/Valkyrie_1/PNG/Vector Parts', 250, True,
                  dict(only=['idle', 'blink', 'walk', 'taunt', 'jump', 'run', 'attack', 'hurt', 'die'], num=['idle', 'walk', 'blink', 'taunt', 'jump'])),
}
f = sb.f
r2 = lambda v, n=2: round(v, n) if abs(v - round(v)) > 1e-9 else int(round(v))
CURVE = {'linear': 0, 'instant': 1, 'quadratic': 2, 'cubic': 3}

def pack(rid, roots):
    kind, sub, th, mir, ov = RIGS[rid]
    src = next(os.path.join(r, sub) for r in roots if os.path.isdir(os.path.join(r, sub))); scml = os.path.join(src, 'Animations.scml')
    rig = sb.Rig(scml)
    picks = {}
    for logical, names in CAND.items():
        if 'only' in ov and logical not in ov['only']: continue       # e.g. NPC-only creatures never fight: keep the data small
        for n in ov.get(logical, names):
            if n in rig.anims: picks[logical] = n; break
    # scale: design units per Spriter unit, so that the idle pose is `th` tall (alpha bbox), like the old baker
    an = rig.anims[picks['idle']]; tls = rig.tl_state(an); objs = rig.pose(an, 0, tls)
    S0 = .5; W = H = 1600; ox = oy = 800
    cv = rig.render(objs, S0, W, H, ox, oy); al = cv[..., 3] > .03
    ys = al.any(1).nonzero()[0]; xs = al.any(0).nonzero()[0]
    s = th / ((ys[-1] - ys[0] + 1) / S0)
    bb = [round((xs[0] - ox) / S0 * s * (-1 if mir else 1)), round((xs[-1] + 1 - ox) / S0 * s * (-1 if mir else 1)), round((oy - ys[0]) / S0 * s)]
    if mir: bb[0], bb[1] = bb[1], bb[0]
    # parts used by the kept animations
    used = {}
    root_e = ET.parse(scml).getroot()
    order = [l for l in ov.get('num', []) if l in picks] + [l for l in picks if l not in ov.get('num', [])]
    for lg in order:
        n = picks[lg]
        for t in rig.anims[n].findall('timeline'):
            for k in t.findall('key'):
                o = k.find('object')
                if o is not None and o.get('folder') is not None: used.setdefault((int(o.get('folder')), int(o.get('file'))), len(used))
    out_dir = os.path.join('assets', 'heroes' if kind == 'hero' else 'creatures', rid)
    shutil.rmtree(out_dir, ignore_errors=True); os.makedirs(out_dir)
    parts = [None] * len(used)
    for key, i in used.items():
        fi = rig.files[key]; fn = '%d.png' % i
        shutil.copyfile(os.path.join(src, fi['name']), os.path.join(out_dir, fn))
        parts[i] = dict(f=fn, w=r2(fi['w']), h=r2(fi['h']), px=r2(fi['px'], 4), py=r2(fi['py'], 4))
    anims = {}
    for lg, n in picks.items():
        a = rig.anims[n]; tl = rig.tl_state(a); ids = sorted(tl)
        tls_out = [[] for _ in range(max(ids) + 1)]
        for tid in ids:
            tls_out[tid] = [[int(k['time']), k['spin'], CURVE.get(k['curve'], 0), r2(k['x']), r2(k['y']), r2(k['ang']), r2(k['sx'], 3), r2(k['sy'], 3), r2(k['a'], 3),
                             used[(int(k['folder']), int(k['file']))] if k['folder'] is not None else -1,
                             None if k['px'] is None else r2(float(k['px']), 4), None if k['py'] is None else r2(float(k['py']), 4)] for k in tl[tid]]
        ml = []
        for mk in a.find('mainline').findall('key'):
            ml.append(dict(t=int(f(mk.get('time'))),
                           b=[[int(b.get('id')), int(b.get('parent', -1)), int(b.get('timeline')), int(b.get('key'))] for b in mk.findall('bone_ref')],
                           o=[[int(o.get('id')), int(o.get('parent', -1)), int(o.get('timeline')), int(o.get('key')), int(o.get('z_index', 0))] for o in mk.findall('object_ref')]))
        names = {int(t.get('id')): t.get('name') for t in a.findall('timeline')}
        anims[lg] = dict(len=int(float(a.get('length'))), tn=[names.get(i, '') for i in range(len(tls_out))], ml=ml, tl=tls_out)
    return kind, dict(dir=out_dir.replace(os.sep, '/') + '/', s=round(s, 4), mir=mir, bb=bb, parts=parts, anims=anims), picks

if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--only=')]; only = [a[7:].split(',') for a in sys.argv[1:] if a.startswith('--only=')]
    root = args; data = {'hero': {}, 'creature': {}}
    if only:       # --only=id,id : repack just those rigs and keep every other rig's data exactly as it is in the existing js files
        for kind, fn in (('hero', 'js/rigs_heroes.js'), ('creature', 'js/rigs_creatures.js')):
            t = open(fn).read(); data[kind] = json.loads(t[t.index('Object.assign(RIGS, ') + 20:t.rindex(');')])
    for rid in RIGS:
        if only and rid not in only[0]: continue
        kind, d, picks = pack(rid, root); data[kind][rid] = d
        print(rid, kind, 'parts', len(d['parts']), 'anims', ','.join(picks), 's=%.3f' % d['s'], 'bb', d['bb'])
    for kind, fn in (('hero', 'js/rigs_heroes.js'), ('creature', 'js/rigs_creatures.js')):
        open(fn, 'w').write('// GENERATED by tools/pack_rigs.py: live Spriter rigs (%ss). Played by js/rig.js; parts are in assets/%ss/<id>/\n' % (kind, kind)
                            + 'Object.assign(RIGS, ' + json.dumps(data[kind], separators=(',', ':')) + ');\n')
        print(fn, os.path.getsize(fn) // 1024, 'KB')
