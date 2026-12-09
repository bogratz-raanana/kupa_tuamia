import os
from playwright.sync_api import sync_playwright
URL = "http://127.0.0.1:8765/index.html?demo"
OUT = "/home/claude/tests/shots2"; os.makedirs(OUT, exist_ok=True)
errors = []
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="he-IL", device_scale_factor=2, has_touch=False)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("cashier: " + str(e)))
    pg.goto(URL); pg.evaluate("localStorage.clear()"); pg.reload(); pg.wait_for_timeout(300)
    pg.goto(URL + "#open"); pg.wait_for_timeout(300)
    pg.fill("#o_r1", "הרב א׳"); pg.fill("#o_r2", "הרב ב׳"); pg.click("#o_go"); pg.wait_for_timeout(400)
    pg.screenshot(path=f"{OUT}/1_home.png")
    pg.goto(URL + "#cashier"); pg.wait_for_timeout(300); pg.click("[data-s=m]"); pg.wait_for_timeout(200)
    for pay in ["cash", "bit", "credit", "cash"]:
        pg.click(f"[data-pay={pay}]"); pg.wait_for_timeout(80)
    # undo via toast
    pg.click("#toast button"); pg.wait_for_timeout(200)
    assert pg.inner_text("#c_total") == "3", pg.inner_text("#c_total")
    # other side mode
    pg.click("#c_other"); pg.wait_for_timeout(100)
    assert "otherside" in pg.get_attribute("#cw", "class")
    pg.screenshot(path=f"{OUT}/2_cashier_otherside.png")
    pg.click("[data-pay=bit]"); pg.wait_for_timeout(200)
    assert "otherside" not in pg.get_attribute("#cw", "class")
    # long press -> quick group
    btn = pg.locator("[data-pay=credit]"); box = btn.bounding_box()
    pg.mouse.move(box["x"] + 20, box["y"] + 20); pg.mouse.down(); pg.wait_for_timeout(650)
    pg.screenshot(path=f"{OUT}/3_quickgroup.png"); pg.mouse.up(); pg.wait_for_timeout(100)
    pg.click(".quick [data-n='4']"); pg.wait_for_timeout(200)
    print("total after group:", pg.inner_text("#c_total"))
    # kiosk tab
    k = ctx.new_page(); k.on("pageerror", lambda e: errors.append("kiosk: " + str(e)))
    k.set_viewport_size({"width": 768, "height": 1024})
    k.goto(URL + "#kiosk"); k.wait_for_timeout(400); k.screenshot(path=f"{OUT}/4_kiosk_start.png")
    k.click("[data-k=start]"); k.click("[data-k=gender][data-v=m]"); k.wait_for_timeout(150)
    k.screenshot(path=f"{OUT}/5_kiosk_source.png")
    k.click("[data-k=source][data-v=wa_group]"); k.click("[data-k=region][data-v=center]"); k.click("[data-k=age][data-v='18–21']")
    k.fill("#k_q", "קרית שמונה"); k.wait_for_timeout(150)
    vis = k.locator("#k_yl .kopt:not(.hide)").all_inner_texts(); print("fuzzy:", vis)
    k.fill("#k_q", ""); k.click("[data-k=yeshiva][data-v='הסדר שעלבים']"); k.click("[data-k=pay][data-v=cash]"); k.wait_for_timeout(200)
    code1 = k.inner_text(".codebig"); k.click("[data-k=restart]"); k.wait_for_timeout(150)
    k.click("[data-k=start]"); k.click("[data-k=gender][data-v=m]"); k.click("[data-k=source][data-v=friend]"); k.click("[data-k=region][data-v=north]"); k.click("[data-k=age][data-v='22–25']"); k.wait_for_timeout(150)
    k.screenshot(path=f"{OUT}/6_kiosk_yeshiva_top.png")
    assert k.locator("#k_top").count() == 1, "popular section"
    k.click("[data-k=yeshiva][data-v='הסדר שעלבים']"); k.click("[data-k=pay][data-v=bit]"); k.wait_for_timeout(200)
    # phone
    ph = ctx.new_page(); ph.on("pageerror", lambda e: errors.append("phone: " + str(e)))
    ph.goto(URL + "#join"); ph.wait_for_timeout(300)
    ph.click("[data-k=gender][data-v=f]"); ph.click("[data-k=source][data-v=tiktok]"); ph.click("[data-k=region][data-v=south]"); ph.click("[data-k=age][data-v='18–21']"); ph.click("[data-k=pay][data-v=credit]"); ph.wait_for_timeout(200)
    pcode = ph.inner_text(".codebig")
    # cashier keypad
    pg.bring_to_front(); pg.wait_for_timeout(4500)
    pg.screenshot(path=f"{OUT}/7_cashier_pending.png", full_page=True)
    pg.click("#c_keypad"); pg.wait_for_timeout(150)
    for d in "000": pg.click(f".keypad [data-d='{d}']")
    pg.wait_for_timeout(100); pg.screenshot(path=f"{OUT}/8_keypad_miss.png")
    for d in pcode: pg.click(f".keypad [data-d='{d}']")
    pg.wait_for_timeout(200); pg.click(".sheet [data-p=credit]"); pg.wait_for_timeout(300)
    # live
    pg.goto(URL + "#live"); pg.wait_for_timeout(500)
    pg.screenshot(path=f"{OUT}/9_live.png", full_page=True)
    # dark mode cashier
    pg.goto(URL + "#cashier"); pg.wait_for_timeout(300)
    pg.click("text=מצב כהה"); pg.wait_for_timeout(300)
    pg.screenshot(path=f"{OUT}/10_cashier_dark.png")
    pg.click("text=מצב בהיר"); pg.wait_for_timeout(200)
    # offline banner: block storage writes? simulate by forcing online=false
    pg.evaluate("S.online=false;refresh()"); pg.wait_for_timeout(100)
    pg.screenshot(path=f"{OUT}/11_offline.png")
    pg.evaluate("S.online=true;refresh()"); pg.wait_for_timeout(100)
    print("netbar:", pg.inner_text("#netbar"))
    b.close()
print("ERRORS:", errors or "none")
