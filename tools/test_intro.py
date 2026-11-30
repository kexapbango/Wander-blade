# Step 3.10d-2 test: the Boar King intro cutscene (helped / ignored / Skip), with screenshots in /tmp/intro_*.png.
# Run: cd <project> && (python3 -m http.server 8123 >/tmp/srv.log 2>&1 &) ; sleep 1; timeout 280 python3 tools/test_encounters.py
import sys, json; from playwright.sync_api import sync_playwright
def boot(p):
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 812}); pg.set_default_timeout(12000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('response', lambda r: errs.append('HTTP %d %s' % (r.status, r.url)) if r.status >= 400 else None)
    pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('[data-p=\"adv\"]').click()"); pg.evaluate("document.getElementById('start').click()"); pg.wait_for_timeout(600)
    pg.evaluate("S.speed=2; Scene.setSpeed(2); S.coins=300; addFood('apple',2); addFood('banana',1)")
    return b, pg, errs
def drive(pg, call, tmax=60, pick=None):
    pg.evaluate("window.__r=null; document.getElementById('log').innerHTML=''; S.hp=stats().maxhp")
    pg.evaluate("(()=>{ %s.then(v=>window.__r=String(v)).catch(e=>window.__r='ERR '+e); })()" % call)
    seen = []
    for _ in range(tmax * 4):
        pg.wait_for_timeout(250)
        r = pg.evaluate("window.__r")
        if r is not None: break
        s = pg.evaluate("""(()=>{ if (document.getElementById('cardOv').classList.contains('on')) { document.querySelector('#cardList .card').click(); return 'card'; }
          if (document.body.classList.contains('talk')) { const bs=[...document.querySelectorAll('#talkBtns button')].filter(b=>!b.disabled); const t=document.getElementById('talkTx').innerText; const i=%s; bs[Math.min(i,bs.length-1)].click(); return 'talk: '+t.slice(0,90)+' -> '+bs[Math.min(i,bs.length-1)].innerText; } return null; })()""" % (pick if pick is not None else 'Math.floor(Math.random()*bs.length)'))
        if s: seen.append(s)
    log = pg.evaluate("[...document.querySelectorAll('#log p')].map(p=>p.textContent).join(' | ')")
    return r, seen, log


def ev(pg, js): return pg.evaluate(js)
def start(pg, allies):
    ev(pg, "(()=>{ window.__rec={host:false,ally:0,cutOff:false}; setInterval(()=>{ const e=Scene._enemy(); if (e && e.npc===false) window.__rec.host=true; window.__rec.ally=Math.max(window.__rec.ally, Object.keys(Scene._allies()).length); if (window.__rec.host && !document.body.classList.contains('cut')) window.__rec.cutOff=true; }, 50); })()")
    ev(pg, "(()=>{ newRun(); S.hp=stats().maxhp; window.__done=null; fight(makeBoss(), false, %s).then(v=>window.__done='end:'+v).catch(e=>window.__done='ERR '+e); })()" % allies)
with sync_playwright() as p:
    b, pg, errs = boot(p)
    ok = True
    def check(name, cond, extra=''):
        global ok; print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
    # A. helped: she bolts in
    start(pg, "['valkyrie']"); t = 0; shots = []
    for i in range(70):
        pg.wait_for_timeout(500); t += .5; pg.screenshot(path='/tmp/intro_h_%02d.png' % i)
        st = ev(pg, "({cut:document.body.classList.contains('cut'), ally:!!Object.keys(Scene._allies ? Scene._allies() : {}).length, hostile: Scene._enemy() && Scene._enemy().npc===false})")
        shots.append(st)
        if ev(pg, "window.__rec.host"): break
    check('helped: skip button shown during the intro', shots[3]['cut'])
    pg.wait_for_timeout(300)
    check('helped: intro ends and the fight starts (boss turns hostile, button gone)', ev(pg, "window.__rec.host && window.__rec.cutOff"), 'after ~%d loops' % len(shots))
    check('helped: Valkyrie was on the team in the fight', ev(pg, "window.__rec.ally")==1)
    pg.wait_for_timeout(500)
    # B. ignored: no ally, boss intro plays and the fight starts
    pg.reload(); pg.wait_for_timeout(1500)
    start(pg, "[]"); t = 0
    for i in range(70):
        pg.wait_for_timeout(500); t += .5
        if i in (4, 8): pg.screenshot(path='/tmp/intro_i_%02d.png' % i)
        if ev(pg, "window.__rec.host"): break
    pg.wait_for_timeout(300)
    check('ignored: intro ends and the fight starts', ev(pg, "window.__rec.host && window.__rec.cutOff"))
    check('ignored: no ally', ev(pg, "window.__rec.ally")==0)
    # C. skip at once (helped): fight starts quickly, Valkyrie still joins
    pg.reload(); pg.wait_for_timeout(1500)
    start(pg, "['valkyrie']"); pg.wait_for_timeout(1500); ev(pg, "document.getElementById('skipBtn').click()"); pg.wait_for_timeout(1500)
    check('skip: fight started, boss hostile, button gone', ev(pg, "window.__rec.host && window.__rec.cutOff"))
    check('skip: Valkyrie still joins', ev(pg, "window.__rec.ally")==1)
    pg.screenshot(path='/tmp/intro_skip.png')
    print('ERRORS', errs); check('no page errors', not errs); b.close()
    print('ALL PASS' if ok else 'SOME FAILED')
