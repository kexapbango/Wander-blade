# Step 3.10d-2 fix pass test: a talking creature stays planted until it scrolls off; resting sends it away; minions face left; two DEF numbers in the HUD; full stat sheets.
import sys; sys.path.insert(0, 'tools')
from playwright.sync_api import sync_playwright
def ev(pg, js): return pg.evaluate(js)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 812}); pg.set_default_timeout(12000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
    pg.evaluate("document.querySelector('[data-p=\"adv\"]').click()"); pg.evaluate("document.getElementById('start').click()"); pg.wait_for_timeout(600)
    ok = True
    def check(name, cond, extra=''):
        global ok; print(('PASS ' if cond else 'FAIL ') + name, extra); ok = ok and bool(cond)
    # 2. a creature you talked to stays planted when the next one appears, then scrolls out
    ev(pg, "Scene.showEnemy({fx:'seer1', npc:true, maxhp:1}); Scene.showEnemy({fx:'goblin', maxhp:10}); Scene.setWalking(true)")
    check('left-behind creature is kept while the next one appears', ev(pg, "Scene._gone().length")==1)
    pg.wait_for_timeout(300); pg.screenshot(path='/tmp/fix_gone.png')
    pg.wait_for_timeout(16000)
    check('and is removed once it has scrolled off', ev(pg, "Scene._gone().length")==0)
    # 3. resting sends a visitor away
    ev(pg, "Scene.clearEnemy(); Scene.showEnemy({fx:'seer1', npc:true, maxhp:1}); Scene.setWalking(false); Scene.dismissNpc()"); pg.wait_for_timeout(5000)
    check('dismissNpc: the creature walks off and is removed', ev(pg, "Scene._enemy()===null"))
    # 8. minions face left (towards the hero)
    ev(pg, "Scene.clearEnemy(); Scene.showEnemy({fx:'boar', boss:true, maxhp:100, name:'Boar King', sc:1.3}); Scene.setWalking(true)"); pg.wait_for_timeout(100)
    ev(pg, "Scene.approach()"); pg.wait_for_timeout(3500)
    ev(pg, "Scene.addMinion(0, {fx:'goblin', sc:.9, off:-190, hp:20, max:20}); Scene.setWalking(false)"); pg.wait_for_timeout(1200)
    pg.screenshot(path='/tmp/fix_minion.png')
    # HUD + sheets
    ev(pg, "showStats()"); check('two defense numbers in the HUD', ev(pg, "document.getElementById('sDef').textContent!=='' && document.getElementById('sMdef').textContent!==''"))
    check('stat sheet: 8 core stats + the Archer\'s own special (Opening)', ev(pg, "document.querySelectorAll('#stats span').length")==9 and 'Wind' not in ev(pg, "document.getElementById('stats').textContent"))
    ev(pg, "document.querySelector('[data-p=\"upgrade\"]').click()"); pg.wait_for_timeout(300)
    check('upgrade tab: Warden shows Block / Last Stand / 2nd Wind, Archer does not', ev(pg, "(()=>{ const n=h=>{ upHero=h; renderUp(); return document.getElementById('upStats').textContent; }; return n(HEROES[2]).includes('2nd Wind') && !n(HEROES[0]).includes('2nd Wind'); })()"))
    # Iron Resolve revamp: a hit taken = hybrid DEF; DEF above 8 = +10% ATK per point, capped at the old full-stack bonus
    ev(pg, "S.hero='ranger3'; S.up.ranger3={ab:{b:5,u:5}}")
    ir = ev(pg, "(()=>{ const p=stats(); return [p.resolve.cap, resolveAtk(p,{resolve:0}), resolveAtk(p,{resolve:7}), (()=>{ const q=Object.assign({},p,{def:60,mdef:60}); return resolveAtk(q,{resolve:0}); })()]; })()")
    check('Iron Resolve rank 5: cap 70%, none at base DEF, ~old full-stack bonus after 7 hits, insane DEF = exactly the cap', abs(ir[0]-.7)<1e-9 and ir[1]==0 and .6 < ir[2] <= .7 and abs(ir[3]-.7)<1e-9, str(ir))
    ev(pg, "S.up.ranger3={}; S.hero='ranger1'")
    print('ERRORS', errs); check('no page errors', not errs); b.close(); print('ALL PASS' if ok else 'SOME FAILED')
