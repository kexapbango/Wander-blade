# Step 3.10d-1 test: the Valkyrie meeting (story roll, her node, the three buttons, costs, flags, the feather teaser).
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
with sync_playwright() as p:
    b, pg, errs = boot(p)
    ok = True
    def check(name, cond, extra=''):
        global ok; print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
    # 1. story roll: Arc 1 only, a day before the boss day, exactly one 'valk' node on that day and none on other days
    days = ev(pg, "(()=>{ const out=[]; for (let i=0;i<60;i++){ newRun(); const st=run.story, ad=run.arcDays; let n=0, other=0; for (let d=1; d<=ad; d++){ run.day=d; planDay(); const c=run.plan.filter(x=>x.real==='valk').length; if (d===st.day) n=c; else other+=c; } out.push([st.day, ad, n, other]); } return out; })()")
    check('story day in 1..arcDays-1, one valk node that day, none on other days', all(1 <= d <= a - 1 and n == 1 and o == 0 for d, a, n, o in days), str(days[:3]))
    check('Valkyrie no longer in the random NPC list', not ev(pg, "NPCS.some(n=>n.fx==='valkyrie1')"))
    check('no story in Arc 2', ev(pg, "(()=>{ S.arc=1; newRun(); const r=!run.story; S.arc=0; return r; })()"))
    check('old save without story: planDay adds no valk node', ev(pg, "(()=>{ newRun(); delete run.story; let n=0; for (let d=1; d<=run.arcDays; d++){ run.day=d; planDay(); n+=run.plan.filter(x=>x.real==='valk').length; } return n===0; })()"))
    ev(pg, "newRun(); S.hp=stats().maxhp; S.bag=[]; addFood('apple',2); addFood('banana',1)")
    # 2. fruit option: 3 buttons, costs the least filling fruit, flag helped, she runs off, teaser queued
    pg.evaluate("window.__shot=null")
    res, seen, log = drive(pg, "valkMeet()", pick=0)
    check('fruit: result', res == 'true', res); print('   ', seen[:2], '\n    LOG:', log[:300])
    check('fruit: flag helped, story done', ev(pg, "run.flags.valk==='helped' && run.story.done"))
    check('fruit: one fruit was taken', ev(pg, "S.bag.reduce((s,x)=>s+x.n,0)") == 2)
    check('fruit: she is gone from the screen', ev(pg, "Scene._enemy()===null"))
    check('fruit: teaser queued before the end of the arc', ev(pg, "run.cb.some(c=>c.id==='valkTeaser' && c.day>run.day && c.day<=daysInArc())"))
    # 3. the teaser plays (text only) when it is due
    ev(pg, "run.day=run.cb.find(c=>c.id==='valkTeaser').day")
    res, seen, log = drive(pg, "npcMeet()", pick=0)
    check('teaser: a feather line, no creature, callback used up', 'feather' in log.lower() and ev(pg, "!run.cb.some(c=>c.id==='valkTeaser') && Scene._enemy()===null"), log[:160])
    # 4. drain option: costs 15% of CURRENT HP, never kills
    ev(pg, "newRun(); S.bag=[]")
    res, seen, log = drive(pg, "valkMeet()", pick=0)         # no fruit -> first button is the drain
    check('no fruit in bag: first button is the drain (no fruit button)', ev(pg, "run.flags.valk")=='helped' and 'drain' in log.lower(), log[:200])
    mx = ev(pg, "stats().maxhp"); check('drain: costs 15% of current HP (floored)', ev(pg, "S.hp")==mx-int(mx*.15), '%s -> %s' % (mx, ev(pg, "S.hp")))
    ev(pg, "newRun(); S.hp=3; S.bag=[]")
    pg.evaluate("(()=>{ window.__r=null; valkMeet().then(v=>window.__r=String(v)).catch(e=>window.__r='ERR '+e); })()"); pg.wait_for_timeout(4500)
    btns = pg.evaluate("[...document.querySelectorAll('#talkBtns button')].map(b=>b.textContent+(b.disabled?' [off]':''))")
    check('low HP: the drain button is disabled (cannot kill you)', any('[off]' in x and 'strength' in x for x in btns), str(btns))
    pg.evaluate("[...document.querySelectorAll('#talkBtns button')].pop().click()"); pg.wait_for_timeout(1500)
    # 5. walk on: flag ignored, no cost, she is left lying there
    ev(pg, "newRun(); S.hp=stats().maxhp; S.bag=[]; addFood('apple',1)")
    hp0 = ev(pg, "S.hp"); res, seen, log = drive(pg, "valkMeet()", pick=9)      # last button = Walk on
    check('walk on: flag ignored, no cost, no teaser', ev(pg, "run.flags.valk")=='ignored' and ev(pg, "S.hp")==hp0 and ev(pg, "S.bag.length")==1 and ev(pg, "run.cb.length")==0, log[:200])
    # 6. screenshot of her lying wounded with the buttons
    ev(pg, "newRun(); S.hp=stats().maxhp; addFood('apple',1)")
    pg.evaluate("(()=>{ window.__r=null; valkMeet().then(v=>window.__r=String(v)).catch(e=>window.__r='ERR '+e); })()"); pg.wait_for_timeout(5000)
    pg.screenshot(path='/tmp/valk_meet.png')
    check('she is lying down while you talk', ev(pg, "Scene._enemy() && Scene._enemy().lie===true && Scene._enemy().anim==='die'"))
    pg.evaluate("[...document.querySelectorAll('#talkBtns button')].pop().click()"); pg.wait_for_timeout(1500)
    check('boss debug and normal fights unaffected: debug menu entry exists', ev(pg, "DEBUG.some(d=>d[0].startsWith('Valkyrie flag'))"))
    print('ERRORS', errs); check('no page errors', not errs); b.close()
    print('ALL PASS' if ok else 'SOME FAILED')
