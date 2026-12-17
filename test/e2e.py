"""End-to-end check: loads the unpacked extension in Chromium and drives it.

Run: python test/e2e.py  (needs Playwright with its Chromium installed)
"""
import shutil, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

EXT = str(Path(__file__).resolve().parent.parent)
results = []

def check(name, ok, detail=""):
    results.append(ok)
    print(("PASS " if ok else "FAIL ") + name + (f"  ({detail})" if detail else ""))

framed = ""

class Redirect(BaseHTTPRequestHandler):
    """/go -> /bet, /fine -> /ok, betano.com -> www.betano.com; /bet/spa rewrites its own URL;
    /frame embeds `framed`."""
    def do_GET(self):
        to = {"/go": "/bet", "/fine": "/ok"}.get(self.path)
        host = self.headers["Host"]
        if host.startswith("betano.com"):
            to = f"http://www.{host}/"
        body = b"<script>setTimeout(() => history.replaceState(0, '', '/bet/spa?sid=1'), 500)</script>" if self.path == "/bet/spa" else b""
        if self.path == "/frame":
            body = f'<iframe src="http://{framed}"></iframe>'.encode()
        self.send_response(302 if to else 200)
        if to:
            self.send_header("Location", to)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass

# Threading: Chrome opens spare connections that would hang a single-threaded server.
server = ThreadingHTTPServer(("127.0.0.1", 0), Redirect)
server.handle_error = lambda *args: None  # blocked navigations drop their connection
threading.Thread(target=server.serve_forever, daemon=True).start()
local = f"http://127.0.0.1:{server.server_port}"

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(
        tempfile.mkdtemp(), channel="chromium", headless=True,
        args=[f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
              "--host-resolver-rules=MAP betano.com 127.0.0.1, MAP www.betano.com 127.0.0.1",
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

    u = visit(local + "/go")
    check("redirect to a blocked URL is blocked", u.startswith(f"chrome-extension://{ext_id}/blocked.html"), u[:80])
    u = visit(local + "/fine")
    check("redirect to an allowed URL is not blocked", u == local + "/ok", u[:80])

    # Blocked frames: only the frame goes, the page around it stays
    def frame_loads(address):
        global framed
        framed = address
        visit(local + "/frame")
        return page.url == local + "/frame" and page.frames[1].url == f"http://{address}"

    def only_frame_blocked(address):
        loaded = frame_loads(address)
        return not loaded and page.url == local + "/frame"

    port = server.server_port
    check("frame of a blocked site is blocked", only_frame_blocked(f"www.betano.com:{port}/"), page.frames[1].url)
    check("frame with a blocked word in the path is blocked", only_frame_blocked(f"localhost:{port}/x/bet"), page.frames[1].url)
    check("frame with a word inside a random id loads", frame_loads(f"localhost:{port}/?id=a1bet2"), page.frames[1].url)

    visit(local + "/ok")
    page.evaluate("location.hash = 'bet'")
    page.wait_for_timeout(1000)
    check("word after the # is blocked", "/blocked.html" in page.url, page.url[:80])

    # Camera needs consent on the block page first
    visit(f"chrome-extension://{ext_id}/verify.html?u={local}/bet")
    check("camera page without consent goes back to the block page", "/blocked.html" in page.url, page.url[:80])

    # Extension pages cannot load from outside, not even an image
    loaded = page.evaluate("(src) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = () => r('tried'); document.addEventListener('securitypolicyviolation', () => r('refused')); i.src = src; })", local + "/leak")
    check("extension page cannot request an outside image", loaded == "refused", loaded)

    # The PIN dialog says what it opens
    visit("https://www.google.com/search?q=bet")
    page.click("#pin-open")
    check("PIN dialog names what it unlocks", page.text_content("#scope") == "“bet” on google.com", page.text_content("#scope"))
    visit("https://www.betano.com/")
    check("block page shows the URL", page.text_content("#url") == "https://www.betano.com/", page.text_content("#url"))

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

    # What one unlock covers
    def unlock(url):
        visit(url)
        page.click("#pin-open"); page.fill("#pin-input", "1234"); page.keyboard.press("Enter")
        page.wait_for_timeout(2000)
        return page.url

    blocked = f"chrome-extension://{ext_id}/blocked.html"
    u = unlock(f"http://betano.com:{port}/")
    check("site unlock survives redirect to www", u == f"http://www.betano.com:{port}/", u[:80])
    u = unlock(local + "/bet/spa")
    check("word unlock survives URL rewrite", u == local + "/bet/spa?sid=1", u[:80])
    u = visit(local + "/bet/other")
    check("word unlock covers other pages on the host", u == local + "/bet/other", u[:80])
    check("pages on an unlocked host load their frames", frame_loads(f"localhost:{port}/x/bet"), page.frames[1].url)
    u = visit(local + "/bet?q=porn")
    check("word unlock does not cover another word", u.startswith(blocked), u[:80])
    u = visit(f"http://localhost:{port}/bet")
    check("word unlock does not cover another host", u.startswith(blocked), u[:80])

    # Camera flow with a fake camera (no face): must stay blocked
    visit("https://example.com/aposta")
    page.click("#check"); page.click("#accept")
    page.wait_for_selector("#back:not([hidden])", timeout=60000)
    status = page.text_content("#status")
    check("camera without face stays blocked", "stays blocked" in status, status)

    page.reload()
    page.wait_for_timeout(1000)
    check("reloading the camera page asks for consent again", "/blocked.html" in page.url, page.url[:80])

    # Three camera checks, then locked
    def camera():
        visit("https://example.com/aposta")
        page.click("#check"); page.click("#accept")
        page.wait_for_selector("#back:not([hidden])", timeout=60000)
        return page.text_content("#status")
    camera(); camera()
    status = camera()
    check("camera locks after three checks", status.startswith("Too many camera checks."), status)

    # Five wrong PINs lock it, for the right one too, also after a reload
    visit("https://example.com/cassino")
    page.click("#pin-open")
    for _ in range(5):
        page.fill("#pin-input", "0000"); page.keyboard.press("Enter")
        page.wait_for_timeout(200)
    page.reload()
    page.click("#pin-open"); page.fill("#pin-input", "1234"); page.keyboard.press("Enter")
    page.wait_for_timeout(1500)
    status = page.text_content("#pin-status") if "/blocked.html" in page.url else page.url
    check("five wrong PINs lock the right one", status.startswith("Too many wrong PINs."), status)

    ctx.close()

    # Unreadable settings: everything is blocked, with an error page instead of the usual one
    broken = Path(tempfile.mkdtemp()) / "ext"
    shutil.copytree(EXT, broken, ignore=shutil.ignore_patterns(".git"))
    (broken / "config.json").write_text("{ broken")
    ctx = p.chromium.launch_persistent_context(
        tempfile.mkdtemp(), channel="chromium", headless=True,
        args=[f"--disable-extensions-except={broken}", f"--load-extension={broken}"],
    )
    if not ctx.service_workers:
        ctx.wait_for_event("serviceworker")
    page = ctx.new_page()
    page.wait_for_timeout(1000)  # let the worker register its listeners
    u = visit(local + "/ok")
    check("broken settings block every page", "/blocked.html" in u, u[:80])
    title = page.text_content("h1")
    check("broken settings show the error page", title == "Age Gate is not working", title)
    check("error page offers only Go back", page.locator("button:visible").all_text_contents() == ["Go back"])
    ctx.close()

print(f"{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
