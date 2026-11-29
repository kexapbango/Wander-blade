# Step 3.9 test: forces every talking role and place, clicks through them, prints the log lines they produced.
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
with sync_playwright() as p:
    b, pg, errs = boot(p)
    roles = pg.evaluate("NPC_ROLES.map(r=>r[0]).concat(CB_ROLES)"); places = pg.evaluate("Object.keys(PLACE_H)")
    for r in roles:
        pg.evaluate("run.cb=[]; run.recent=[]; run.plan=run.plan.map(n=>n); run.node=0")
        res, seen, log = drive(pg, "npcMeet('%s')" % r, pick=0)       # first button
        print('ROLE', r, '->', res, '|', ' // '.join(seen)[:200], '\n    LOG:', log[:300])
        if res is None or res.startswith('ERR') or res == 'false': pg.evaluate("S.hp=stats().maxhp; run=S.run; if(!run){newRun&&0}")
        if not pg.evaluate("!!run"): print('  run ended (lost a fight?), restarting'); pg.evaluate("document.getElementById('msgOv').classList.remove('on'); document.getElementById('start').click()"); pg.wait_for_timeout(500)
    for pl in places:
        pg.evaluate("run.recent=[]; run.node=0")
        for pk in (0, 1):
            res, seen, log = drive(pg, "place('%s')" % pl, pick=pk)
            print('PLACE', pl, pk, '->', res, '|', ' // '.join(seen)[:160], '\n    LOG:', log[:300])
            if not pg.evaluate("!!run"): pg.evaluate("document.getElementById('msgOv').classList.remove('on'); document.getElementById('start').click()"); pg.wait_for_timeout(500)
    print('ERRORS', errs); b.close()
