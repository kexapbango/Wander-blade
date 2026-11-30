# Step 3.10d-3 test: the ending after the Boar King (friend / knocked / ignored / never met / Skip), S.valk saved, no boss EXP, Day 1 + hint texts.
# Run: cd <project> && (python3 -m http.server 8123 >/tmp/srv.log 2>&1 &) ; sleep 1; timeout 280 python3 tools/test_ending.py
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 812}); pg.set_default_timeout(12000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('response', lambda r: errs.append('HTTP %d %s' % (r.status, r.url)) if r.status >= 400 else None)
    ok = True
    def check(name, cond, extra=''):
        global ok; print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
    def ev(js): return pg.evaluate(js)
    def boot():
        pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
        ev("document.querySelector('[data-p=\"adv\"]').click()"); ev("document.getElementById('start').click()"); pg.wait_for_timeout(600)
    boot()
    ev("(()=>{ const mb = makeBoss; window.makeBoss = function(){ const b = mb(); b.hp = b.maxhp = 1; b.atk = 1; return b; }; })()")
    # texts
    ev("newRun()"); log0 = ev("document.getElementById('log').innerText")
    check('Day 1 shows the raiders line', 'Boar King and his raiders' in log0)
    ev("run.plan[run.plan.length-1].real='boss'")
    check('boss hint (footprints) names the Boar King', ev("HINTS.boss0.every(t=>t.includes('Boar King')||t.includes('voice'))") and 'Boar King' in ev("FORTUNE.boss0"))
    # A. friend: helped, she survives
    ev("(()=>{ newRun(); S.hp=stats().maxhp; run.flags.valk='helped'; delete S.valk; window.__r=null; window.__xp0=run.xp; resolve({real:'boss'}).then(v=>window.__r='end:'+v).catch(e=>window.__r='ERR '+e); })()")
    pg.wait_for_timeout(1500); ev("document.getElementById('skipBtn').click()")           # skip the intro
    seen_cut = False; said = []; t = 0
    for i in range(160):
        pg.wait_for_timeout(250)
        if ev("window.__r") is not None: break
        if ev("S.valk") and ev("document.body.classList.contains('cut')"): seen_cut = True
    r = ev("window.__r")
    check('friend: boss win returns true', r == 'end:true', r)
    check('friend: ending cutscene ran and saved S.valk=friend', ev("S.valk") == 'friend' and seen_cut, ev("S.valk"))
    check('friend: no ally left on screen, cut class gone', ev("Object.keys(Scene._allies()).length") == 0 and not ev("document.body.classList.contains('cut')"))
    check('boss gave no EXP', ev("run.xp") == ev("window.__xp0"))
    # B. knocked: ending called directly with a downed ally
    ev("(()=>{ newRun(); run.flags.valk='helped'; delete S.valk; Scene.setWalking(false); Scene.showEnemy({fx:'boar',boss:true,npc:true,maxhp:1,name:'Boar King'}); Scene.addAlly(0,{fx:'valkyrie1',sc:1,off:160,hp:50,max:100}); Scene.allyDown(0); window.__r=null; bossEnding({valk:'knocked'}).then(()=>window.__r='done').catch(e=>window.__r='ERR '+e); })()")
    pg.wait_for_timeout(2900); st = ev("Scene._allies()[0] && Scene._allies()[0].down")
    check('knocked: she gets back up', st == False, str(st))
    pg.wait_for_timeout(15000); check('knocked: ending finished, S.valk=knocked, allies gone', ev("window.__r") == 'done' and ev("S.valk") == 'knocked' and ev("Object.keys(Scene._allies()).length") == 0, ev("window.__r"))
    # C. ignored: feather
    ev("(()=>{ newRun(); run.flags.valk='ignored'; delete S.valk; Scene.clearEnemy(); window.__r=null; window.__cap=''; setInterval(()=>{ const c=document.getElementById('capt'); if (c.classList.contains('on')) window.__cap=c.textContent; },300); bossEnding({}).then(()=>window.__r='done').catch(e=>window.__r='ERR '+e); })()")
    pg.wait_for_timeout(5500); pg.screenshot(path='/tmp/end_feather.png'); pg.wait_for_timeout(8000)
    check('ignored: feather caption shown, S.valk=ignored', ev("window.__r") == 'done' and ev("S.valk") == 'ignored' and 'feather' in ev("window.__cap"), ev("window.__cap"))
    # D. never met her: no ending, nothing saved
    ev("(()=>{ newRun(); delete S.valk; window.__r=null; bossEnding({}).then(()=>window.__r='done'); })()"); pg.wait_for_timeout(300)
    check('never met: no ending, no S.valk', ev("window.__r") == 'done' and ev("S.valk") is None)
    # E. skip
    ev("(()=>{ newRun(); run.flags.valk='ignored'; delete S.valk; window.__r=null; bossEnding({}).then(()=>window.__r='done'); })()"); pg.wait_for_timeout(800); ev("document.getElementById('skipBtn').click()"); pg.wait_for_timeout(600)
    check('skip: ending ends at once, result saved, UI back', ev("window.__r") == 'done' and ev("S.valk") == 'ignored' and not ev("document.body.classList.contains('cut')"))
    check('no page errors', not errs, str(errs)); print('ALL PASS' if ok else 'SOME FAILED')
