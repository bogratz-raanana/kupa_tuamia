import os, sys
from playwright.sync_api import sync_playwright

URL = "http://127.0.0.1:8765/index.html?demo"
OUT = "/home/claude/tests/shots"
os.makedirs(OUT, exist_ok=True)
errors = []

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 900, "height": 1000}, locale="he-IL")
    ctx.add_init_script("window.prompt=()=>'';window.confirm=()=>true;window.alert=(m)=>console.log('ALERT '+m)")
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and errors.append(m.text) or (m.text.startswith("ALERT") and errors.append(m.text)))
    page.goto(URL)
    page.wait_for_timeout(500)
    page.screenshot(path=f"{OUT}/1_home_empty.png")

    # open evening
    page.goto(URL + "#open"); page.wait_for_timeout(400)
    page.fill("#o_r1", "הרב כהן"); page.fill("#o_r2", "הרב לוי")
    page.click("#o_go"); page.wait_for_timeout(600)
    page.screenshot(path=f"{OUT}/2_home_open.png")

    # cashier
    page.goto(URL + "#cashier"); page.wait_for_timeout(400)
    page.click("[data-s=m]"); page.wait_for_timeout(300)
    page.click("[data-pay=cash]"); page.wait_for_timeout(300)
    assert page.locator(".overlay").count()==0, "no source question for returners"
    page.click("#c_other"); page.click("[data-pay=bit]"); page.wait_for_timeout(200)
    page.click("#c_group"); page.wait_for_timeout(200)
    page.click("[data-a=plus]"); page.click("[data-p=credit]"); page.click("[data-a=ok]"); page.wait_for_timeout(200)
    page.click("[data-pay=free]"); page.wait_for_timeout(200)
    page.click("#c_undo"); page.wait_for_timeout(300)

    # kiosk in second tab (same browser storage = simulates second device sync)
    k = ctx.new_page(); k.on("pageerror", lambda e: errors.append("kiosk: " + str(e)))
    k.set_viewport_size({"width": 820, "height": 1180})
    k.goto(URL + "#kiosk"); k.wait_for_timeout(500)
    k.screenshot(path=f"{OUT}/4_kiosk_start.png")
    k.click("[data-k=gender][data-v=m]")
    k.click("[data-k=source][data-v=wa_group]")
    k.click("[data-k=region][data-v=center]")
    k.click("[data-k=age][data-v='18–21']"); k.wait_for_timeout(200)
    k.fill("#k_q", "שעל"); k.wait_for_timeout(200)
    k.screenshot(path=f"{OUT}/5_kiosk_yeshiva.png")
    k.click("[data-k=yeshiva][data-v='הסדר שעלבים']")
    k.screenshot(path=f"{OUT}/6_kiosk_pay.png")
    k.click("[data-k=pay][data-v=cash]"); k.wait_for_timeout(300)
    k.screenshot(path=f"{OUT}/7_kiosk_done.png")
    code = k.inner_text(".codebig")
    # female path with "other" -> no yeshiva step
    k.click("[data-k=restart]")
    k.click("[data-k=gender][data-v=f]"); k.click("[data-k=source][data-v=friend]")
    k.click("[data-k=region][data-v=south]"); k.click("[data-k=age][data-v='22–25']")
    assert k.locator("[data-k=pay]").count() == 3, "women should skip yeshiva"
    k.click("[data-k=pay][data-v=bit]"); k.wait_for_timeout(300)

    # phone registration
    ph = ctx.new_page(); ph.on("pageerror", lambda e: errors.append("phone: " + str(e)))
    ph.set_viewport_size({"width": 390, "height": 844})
    ph.goto(URL + "#join"); ph.wait_for_timeout(400)
    ph.click("[data-k=gender][data-v=m]"); ph.click("[data-k=source][data-v=tiktok]")
    ph.click("[data-k=region][data-v=north]"); ph.click("[data-k=age][data-v='22–25']")
    ph.click("[data-k=yeshiva][data-v='מכינה קדם צבאית']"); ph.click("[data-k=pay][data-v=credit]"); ph.wait_for_timeout(300)
    pcode = ph.inner_text(".codebig")
    ph.reload(); ph.wait_for_timeout(700)
    assert ph.inner_text(".codebig") == pcode, "phone code persists"
    ph.screenshot(path=f"{OUT}/11_phone_done.png")
    # cashier sees pending after sync
    page.bring_to_front(); page.wait_for_timeout(4800)
    page.screenshot(path=f"{OUT}/8_cashier_pending.png", full_page=True)
    pend = page.locator("[data-paid]").count()
    print("pending:", pend, "kiosk code:", code)
    page.fill("#c_find", pcode); page.wait_for_timeout(200)
    assert page.locator("[data-paid]").count()==1
    page.locator("[data-paid]").first.click(); page.wait_for_timeout(200)
    page.screenshot(path=f"{OUT}/12_pay_sheet.png")
    page.click(".sheet [data-p=credit]"); page.wait_for_timeout(300)
    page.locator("[data-paid]").first.click(); page.wait_for_timeout(200)
    page.click(".sheet [data-p=cash]"); page.wait_for_timeout(300)
    ph.bring_to_front(); ph.wait_for_timeout(4500)
    print("phone status:", ph.inner_text("#k_status"))
    page.bring_to_front()
    total = page.inner_text("#c_total"); stats = page.inner_text("#c_stats")
    print("total:", total, "|", stats.replace("\n", " "))

    # close
    page.goto(URL + "#close"); page.wait_for_timeout(600)
    page.fill("#cl_cash", "20"); page.fill("#cl_bit", "15"); page.fill("#cl_credit", "60"); page.wait_for_timeout(200)
    page.screenshot(path=f"{OUT}/9_close.png", full_page=True)
    print("recon:", page.inner_text("#cl_recon").replace("\n", " | "))
    page.click("#cl_done"); page.wait_for_timeout(200)
    page.click(".sheet [data-r='1']"); page.wait_for_timeout(200)
    page.click(".sheet [data-r='1']"); page.wait_for_timeout(800)
    print("after close hash:", page.evaluate("location.hash"))

    # demo data + report
    page.goto(URL + "#settings"); page.wait_for_timeout(400)
    page.click("#s_demo"); page.wait_for_timeout(1200)
    page.screenshot(path=f"{OUT}/10_report.png", full_page=True)
    b.close()

print("ERRORS:", errors if errors else "none")
