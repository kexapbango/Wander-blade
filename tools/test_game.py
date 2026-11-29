import io, sys; from playwright.sync_api import sync_playwright
def boot(p, w=360, h=812):
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': w, 'height': h}); pg.set_default_timeout(12000)
    errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('response', lambda r: errs.append('HTTP %d %s' % (r.status, r.url)) if r.status >= 400 else None)
    pg.goto('http://localhost:8123/index.html'); pg.evaluate('localStorage.clear()'); pg.reload(); pg.wait_for_timeout(800)
    return b, pg, errs
with sync_playwright() as p:
    b, pg, errs = boot(p)
    # UI: every hero shows its ability, rank 1, buying works and costs coins
    for i in range(4):
        pg.evaluate("document.querySelector('[data-p=\"upgrade\"]').click()")
        print(pg.evaluate("[document.getElementById('upName').textContent, document.getElementById('upAb').innerText.replace(/\\n/g,' | ')]"))
        pg.evaluate("document.getElementById('upNext').click()")
    pg.evaluate("S.hero='ranger1'; S.coins=1000; upHero=HEROES[0]; renderUp()")
    pg.evaluate("document.querySelector('#upAb .ubuy').click()")
    print('after buy', pg.evaluate("[S.coins, JSON.stringify(S.up.ranger1.ab), heroBase(HEROES[0]).eagle.mul]"))
    pg.evaluate("document.querySelector('#upAb .ub[data-a=\"-1\"]').click()")
    print('after -', pg.evaluate("[JSON.stringify(S.up.ranger1.ab), heroBase(HEROES[0]).eagle.mul]"))
    # combat: simulate fights through the real functions
    res = pg.evaluate("""(async()=>{
      const out={};
      for (const [id,ab] of [['ranger1','eagle'],['ranger2','shadow'],['ranger3','resolve']]) {
        S.hero=id; const p=heroBase(HEROES.find(h=>h.id===id)); out[id]=JSON.stringify(p[ab]);
      }
      return out; })()""")
    print(res)
    # live fights per hero
    for hid in ['ranger1','ranger2','ranger3']:
        pg.evaluate(f"S.hero='{hid}'; S.up.{hid}=S.up.{hid}||{{}}; S.up.{hid}.ab={{b:5,u:5}}; S.up.{hid}.dodge={{b:15,u:15}}; DBG.fast=1; document.querySelector('[data-p=\"adv\"]').click(); document.getElementById('start').click()")
        pg.wait_for_timeout(500)
        pg.evaluate("Scene.setSpeed && Scene.setSpeed(2); S.speed=2")
        seen=set()
        for _ in range(40):
            pg.wait_for_timeout(1500)
            txt = pg.evaluate("document.getElementById('log').innerText + ' ' + (Scene._floats ? '' : '')")
            if 'defeated' in txt: break
        print(hid, 'log tail:', pg.evaluate("document.getElementById('log').innerText").replace('\n',' | ')[-200:])
        pg.evaluate("location.reload()"); pg.wait_for_timeout(800)
    print('ERRORS', errs)
    b.close()
