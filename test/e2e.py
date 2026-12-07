"""End-to-end check: loads the unpacked extension in Chromium and drives it.

Run: python test/e2e.py  (needs Playwright with its Chromium installed)
"""
import sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

EXT = str(Path(__file__).resolve().parent.parent)
results = []

def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        tempfile.mkdtemp(), channel="chromium", headless=True,
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
              "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
    )
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
    ext_id = sw.url.split("/")[2]
    page = ctx.new_page()

    def visit(url):
        try:
            page.goto(url, timeout=15000)
        except Exception:
            pass  # the redirect aborts the original navigation
        page.wait_for_timeout(1500)
        return page.url

    for name, url in [
        ("word in search", "https://www.google.com/search?q=site+de+aposta"),
        ("variant bet365", "https://www.bet365.com/"),
        ("leet p0rn", "https://www.google.com/search?q=p0rn"),
        ("listed site subdomain", "https://www.betano.com/"),
    ]:
        u = visit(url)
        check(name + " is blocked", u.startswith(f"chrome-extension://{ext_id}/blocked.html"), u[:80])

    for name, url in [
        ("alfabeto", "https://example.com/?q=alfabeto"),
        ("beta", "https://example.com/?q=beta"),
    ]:
        u = visit(url)
        check(name + " is not blocked", not u.startswith("chrome-extension://"), u[:80])

    # Wrong then right PIN
    visit("https://example.com/bet")
    page.click("#pin-open"); page.fill("#pin-input", "0000"); page.keyboard.press("Enter")
    page.wait_for_timeout(500)
    check("wrong PIN rejected", page.text_content("#pin-status") == "Wrong PIN.")
    page.fill("#pin-input", "1234"); page.keyboard.press("Enter")
    page.wait_for_timeout(3000)
    check("right PIN opens page", page.url.startswith("https://example.com/bet"), page.url)
    u = visit("https://example.com/bet")
    check("unlock persists", u.startswith("https://example.com/bet"), u)

    # Camera flow with a fake camera (no face): must stay blocked
    visit("https://example.com/aposta")
    page.click("#check"); page.click("#accept")
    page.wait_for_selector("#back:not([hidden])", timeout=30000)
    status = page.text_content("#status")
    check("camera without face stays blocked", "stays blocked" in status, status)

    ctx.close()

print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
