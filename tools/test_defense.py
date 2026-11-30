# Step 3.8b tests: hybrid DEF bundle, attack types, upgrade lock. Run: python3 -m http.server 8123 (in the project folder), then python3 tools/test_defense.py
from playwright.sync_api import sync_playwright
ok = True
def check(name, cond, info=''):
    global ok; ok &= bool(cond); print(('PASS ' if cond else 'FAIL ') + name, info)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 360, 'height': 812}); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
    ev = pg.evaluate
    # base stats: Physical / Magical per hero
    check('base DEF Archer 5.7/6, Scout 6/6, Warden 7.7/7.7', ev("HEROES.slice(0,3).map(h=>{const b=heroBase(h);return b.def+'/'+b.mdef}).join(' ')") == '5.7/6 6/6 7.7/7.7')
    # one purchase gives both sides +8% of base; each side adjustable separately
    ev("S.hero='ranger1'; S.coins=5000; upHero=HEROES[0]; renderUp()")
    for _ in range(10): ev("document.querySelector('#upCore .ubuy[data-k=\"def\"]').click()")
    check('10 DEF levels: both sides +80% of base', ev("(()=>{const b=heroBase(HEROES[0]);return b.def.toFixed(1)+'/'+b.mdef.toFixed(1)})()") == '10.3/10.8', ev("JSON.stringify(S.up.ranger1.def)"))
    ev("document.querySelector('#upCore .ub[data-f=\"m\"][data-a=\"-1\"]').click()"); ev("document.querySelector('#upCore .ub[data-f=\"m\"][data-a=\"-1\"]').click()")
    check('lower Magical only', ev("(()=>{const b=heroBase(HEROES[0]);return b.def.toFixed(1)+'/'+b.mdef.toFixed(1)})()") == '10.3/9.8')
    # Warden: ATK upgrade also gives hybrid DEF
    ev("S.up.ranger3={atk:{b:10,u:10}}"); check('Warden ATK 10 -> +2 hybrid DEF on top of base 7.7', ev("(()=>{const b=heroBase(HEROES[2]);return b.def+'/'+b.mdef})()") == '9.7/9.7')
    # old save format {b,u} (no m): m follows u
    ev("S.up.ranger2={def:{b:5,u:5}}"); check('old save: m = u', ev("JSON.stringify(upOf('ranger2','def'))") == '{"b":5,"u":5,"m":5}')
    # cards are hybrid: Guard Up (+4 DEF) raises both sides
    ev("S.hero='ranger2'; run={id:1,day:1,node:0,lv:1,xp:0,cards:{guard:1},effects:[],coins:0,junk:0,plan:[]}")
    check('card +4 hybrid DEF on both sides', ev("(()=>{const p=stats();return (p.def-p.mdef)})()") == 0 and abs(ev("stats().def") - (6 * (1 + .08 * 5) + 4)) < .001)
    # damage types: magic uses Magical DEF, physical uses Physical DEF, hybrid is half and half
    ev("S.up.ranger2={def:{b:20,u:20,m:0}}; run=null")
    r = ev("(()=>{const p=heroBase(HEROES[1]);const f=t=>reduceT(100,p.def,p.mdef,t,0);return [f('phys'),f('mag'),f('hyb')].map(x=>Math.round(x))})()")
    check('phys < hyb < mag damage when only Physical DEF is raised', r[0] < r[2] < r[1], r)
    # lock: buying is allowed during a run, switching is not
    ev("S.coins=5000; S.hero='ranger1'; upHero=HEROES[0]; S.up.ranger1={def:{b:10,u:10,m:10}}; startOrContinue(); renderUp()")
    check('run active: lock note shown, - / + disabled', ev("document.getElementById('upLock').style.display") == '' and ev("[...document.querySelectorAll('#upPanel .ub')].every(b=>b.disabled)"))
    ev("document.querySelector('#upCore .ubuy[data-k=\"def\"]').click()")
    check('buying during a run still works and is switched on', ev("JSON.stringify(S.up.ranger1.def)") == '{"b":11,"u":11,"m":11}')
    ev("run=S.run=null; renderUp()")
    check('run over: unlocked', ev("document.getElementById('upLock').style.display") == 'none' and ev("[...document.querySelectorAll('#upCore .ub')].some(b=>!b.disabled)"))
    print('ERRORS', errs); ok &= not errs; b.close()
print('ALL PASS' if ok else 'SOME FAILED')
