# Step 3.10a/3.10b test: forces fights WITH an ally (DBG.ally), counts who hits whom for each hero, checks the ally goes down / gets up, and that a fight WITHOUT an ally is untouched.
# Run: cd <project> && (python3 -m http.server 8123 >/tmp/srv.log 2>&1 &) ; sleep 1; timeout 280 python3 tools/test_ally.py        (optional: --shots writes /tmp/ally_sheet.png)
import sys, io; from playwright.sync_api import sync_playwright; from PIL import Image
def boot(p):
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 812}); pg.set_default_timeout(12000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('response', lambda r: errs.append('HTTP %d %s' % (r.status, r.url)) if r.status >= 400 else None)
    pg.on('console', lambda m: errs.append('console ' + m.text) if m.type == 'error' else None)
    pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('[data-p=\"adv\"]').click()"); pg.evaluate("document.getElementById('start').click()"); pg.wait_for_timeout(600)
    pg.evaluate("S.speed=3; Scene.setSpeed(3)")
    pg.evaluate("""window.__c={}; const inc=k=>window.__c[k]=(window.__c[k]||0)+1;
      const oa=Scene.attack; Scene.attack=(w,r)=>{ inc('atk_'+w); return oa(w,r); };
      const oh=Scene.hurt; Scene.hurt=(w,b)=>{ if(w!=='enemy') inc('hit_'+w); return oh(w,b); };
      const of=Scene.float; Scene.float=(t,c,w,b)=>{ if(t==='Guard!'||t==='Down!') inc(t+w); return of(t,c,w,b); };""")
    return b, pg, errs
def fightOnce(pg, ally, key='orc', hp=None, shots=None):
    pg.evaluate("window.__c={}; window.__r=null; S.hp=stats().maxhp; DBG.ally=%s" % ("'valkyrie'" if ally else 'null'))
    if hp is not None: pg.evaluate("ALLIES.valkyrie.hp=%s" % hp)
    pg.evaluate("(()=>{ fight(makeEnemy('%s','fight')).then(v=>window.__r=String(v)).catch(e=>window.__r='ERR '+e); })()" % key)
    for i in range(400):
        pg.wait_for_timeout(120)
        if shots is not None and i % 5 == 2 and len(shots) < 8: shots.append(Image.open(io.BytesIO(pg.screenshot(clip={'x': 0, 'y': 200, 'width': 360, 'height': 260}))))
        if pg.evaluate("document.getElementById('cardOv').classList.contains('on')"): pg.evaluate("document.querySelector('#cardList .card').click()")
        r = pg.evaluate("window.__r")
        if r is not None: break
    return r, pg.evaluate("window.__c"), pg.evaluate("[...document.querySelectorAll('#log p')].map(p=>p.textContent).filter(t=>/Valkyrie|defeated/.test(t)).slice(-3).join(' | ')")
with sync_playwright() as p:
    b, pg, errs = boot(p); orig_hp = pg.evaluate('ALLIES.valkyrie.hp'); shots = [] if '--shots' in sys.argv else None
    print('NO ALLY  :', fightOnce(pg, False))
    for hid in ('ranger1', 'ranger2', 'ranger3'):
        pg.evaluate("S.hero='%s'; applyHero(); S.hp=stats().maxhp" % hid)
        tot = {}
        for i in range(6):
            r, c, log = fightOnce(pg, True, 'ogre' if hid == 'ranger3' and i == 0 else 'orc', shots=shots if hid == 'ranger3' and i == 0 else None)
            for k, v in c.items(): tot[k] = tot.get(k, 0) + v
            if r != 'true': print('  fight result', r)
            if pg.evaluate("S.hp<=0"): pg.evaluate("S.hp=stats().maxhp")
        print(hid, 'x6 fights with ally:', tot)
    pg.evaluate("S.hero='ranger3'; applyHero()")
    for i in range(10):          # a very weak ally must go down at some point, then get back up and leave after the win
        r, c, log = fightOnce(pg, True, 'ogre', hp=.02)
        if c.get('Down!ally0'): break
    print('WEAK ALLY: down seen =', bool(c.get('Down!ally0')), 'fight result', r, '|', log)
    pg.wait_for_timeout(2500); print('allies left on screen after the fight (must be 0):', pg.evaluate("Object.keys(Scene._allies).length"))
    pg.evaluate("ALLIES.valkyrie.hp=%s" % orig_hp)
    r, c, log = fightOnce(pg, False); print('NO ALLY AGAIN:', r, c)
    pg.wait_for_timeout(2500); print('allies left after the last fights (must be 0):', pg.evaluate("Object.keys(Scene._allies).length"))
    # Step 3.10b: boss abilities. A boss fight must show 'Winds up...' (heavy blow, every 4th round) and 'Enraged!' (under 50% HP); a normal fight must show neither.
    pg.evaluate("S.hero='ranger3'; applyHero(); window.__f=[]; const of2=Scene.float; Scene.float=(t,c,w,b)=>{ if(t==='Winds up...'||t==='Enraged!'||t==='Backup!') window.__f.push(t); return of2(t,c,w,b); };")
    for label, key, ally in (('normal orc', 'orc', True), ('BOSS with ally', None, True), ('BOSS solo', None, False)):
        pg.evaluate("window.__f=[]; window.__r=null; S.hp=stats().maxhp; DBG.ally=%s" % ("'valkyrie'" if ally else 'null'))
        pg.evaluate("window.NO_INTRO = true")        # the boss intro cutscene is tested in test_intro.py
        pg.evaluate("(()=>{ fight(%s).then(v=>window.__r=String(v)).catch(e=>window.__r='ERR '+e); })()" % ("makeEnemy('orc','fight')" if key else "makeBoss()"))
        for i in range(600):
            pg.wait_for_timeout(120)
            if pg.evaluate("document.getElementById('cardOv').classList.contains('on')"): pg.evaluate("document.querySelector('#cardList .card').click()")
            if pg.evaluate("window.__r") is not None: break
        print(label, 'result', pg.evaluate("window.__r"), '| ability floats:', pg.evaluate("window.__f"))
        pg.wait_for_timeout(2500); print('   minions left on screen (must be 0):', pg.evaluate("Object.keys(Scene._minions()).length"))
        if pg.evaluate("S.hp<=0"): pg.evaluate("S.hp=stats().maxhp")
    if shots:
        w, h = shots[0].size; sheet = Image.new('RGB', (w * 4, h * 2));
        for i, im in enumerate(shots[:8]): sheet.paste(im, ((i % 4) * w, (i // 4) * h))
        sheet.save('/tmp/ally_sheet.png'); print('sheet saved')
    print('ERRORS', errs); b.close()
