"""Optional Playwright tests.

Set VISTASIM_BROWSER=1 for the workbench. Set VISTASIM_TEST_DATA to a local
dataset root with scenes 018, 070 and 103 to test HD and walking starts.
"""

import math
import os
import threading
import time
import unittest

from vistasim_studio.catalog import catalog
from vistasim_studio.server import Server


def launch_browser(pw):
    # Headless Linux hosts can opt into hardware WebGL via ANGLE/Vulkan.
    args = []
    if os.getenv("VISTASIM_VULKAN") == "1":
        args = [
            "--use-angle=vulkan",
            "--use-gl=angle",
            "--enable-features=Vulkan",
            "--disable-vulkan-surface",
            "--ignore-gpu-blocklist",
        ]
    return pw.chromium.launch(channel=os.getenv("VISTASIM_CHROME"), args=args)


@unittest.skipUnless(os.getenv("VISTASIM_BROWSER") == "1", "Optional Playwright test")
class BrowserTests(unittest.TestCase):
    def test_g1_teleoperation(self):
        from playwright.sync_api import sync_playwright

        with Server(catalog(), port=0) as server, sync_playwright() as pw:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                browser = launch_browser(pw)
                for route in ("?lang=en#demo", "simple.html#demo"):
                    with self.subTest(route=route):
                        page = browser.new_page(viewport={"width": 1440, "height": 900})
                        try:
                            self.check_controls(page, f"http://127.0.0.1:{server.server_port}/{route}")
                        finally:
                            page.close()
                browser.close()
            finally:
                server.shutdown()
                thread.join()

    def check_controls(self, page, url):
        from playwright.sync_api import expect

        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))

        def act(match, perform):
            def matches(response):
                return response.url.endswith("/api/action") and match(response.request.post_data_json)

            with page.expect_response(matches) as result:
                perform()
            self.assertTrue(result.value.ok, result.value.text())
            return result.value.json()

        initial = act(lambda cmd: cmd["op"] == "start", lambda: page.goto(url))["frame"]
        self.assertEqual(initial["model"], "g1brainco")
        expect(page.locator(".tele-head h2")).to_have_text("Teleoperation")
        expect(page.locator("#right")).to_have_attribute("aria-pressed", "true")
        page.click("#left")
        expect(page.locator("#left")).to_have_attribute("aria-pressed", "true")
        for side, other in (("left", "right"), ("right", "left")):
            page.click("#" + side)
            for finger in ("thumb", "index", "middle", "ring", "pinky"):
                moved = act(
                    lambda cmd, digit=finger: digit in cmd.get("fingers", {}),
                    lambda digit=finger: page.press("#" + digit, "ArrowRight"),
                )
                self.assertAlmostEqual(moved["controls"][side]["fingers"][finger], 0.01)
                self.assertEqual(moved["controls"][other]["closure"], 0)
            act(lambda cmd: cmd.get("grip") == 1, lambda: page.press("#closure", "Home"))
            expect(page.locator("#thumb")).to_have_value("0")
        page.click("#left")
        xy = act(lambda cmd: "move" in cmd, lambda: page.press("#xy", "ArrowLeft"))
        self.assertLess(xy["tips"]["left"][0], initial["tips"]["left"][0])
        self.assertEqual(xy["tips"]["right"], initial["tips"]["right"])
        expect(page.locator("#xyTarget")).to_be_hidden()
        z = act(lambda cmd: cmd.get("move", [0, 0, 0])[2] > 0, lambda: page.press("#height", "ArrowUp"))
        self.assertGreater(z["tips"]["left"][2], xy["tips"]["left"][2])

        page.click("#right")
        expect(page.locator("#right")).to_have_attribute("aria-pressed", "true")
        wrist = act(lambda cmd: "wrist" in cmd, lambda: page.press("#roll", "ArrowRight"))
        self.assertAlmostEqual(wrist["controls"]["right"]["wrist"][0], math.radians(1), places=4)
        expect(page.locator("#rollValue")).to_have_text("1°")
        hand = act(lambda cmd: cmd.get("grip") == 0, lambda: page.click("#toggleHand"))
        self.assertAlmostEqual(hand["controls"]["right"]["closure"], 1)
        expect(page.locator("#closureValue")).to_have_text("100%")
        expect(page.locator("#toggleHand")).to_have_text("Open hand")

        page.click("#body")
        expect(page.locator("#armControls")).to_be_hidden()
        body = act(lambda cmd: "walk" in cmd, lambda: page.click('[data-key="w"]'))
        self.assertGreater(body["q"][0], initial["q"][0])
        lean = act(lambda cmd: "lean" in cmd, lambda: page.press("#lean", "ArrowRight"))
        self.assertGreater(lean["controls"]["body"]["lean"], 0)
        for slider, command in (("twist", "twist"), ("waistRoll", "roll"), ("crouch", "crouch")):
            response = act(
                lambda cmd, key=command: key in cmd,
                lambda name=slider: page.press("#" + name, "ArrowRight"),
            )
            self.assertGreater(response["controls"]["body"][command], 0)
        page.click("#upright")
        for selector in ("#leanValue", "#twistValue", "#waistRollValue", "#crouchValue"):
            expect(page.locator(selector)).to_have_text("0 cm" if selector == "#crouchValue" else "0°")
        expect(page.locator("#gaitStatus")).to_have_text("Both feet")
        home = act(lambda cmd: cmd["op"] == "home", lambda: page.click("#home"))
        self.assertEqual(home["controls"], initial["controls"])
        self.assertEqual(home["tips"], initial["tips"])
        expect(page.locator("#leanValue")).to_have_text("0°")
        if "simple.html" not in url:
            walk_url = url.replace("#demo", "&mode=walk#demo")
            page.goto(walk_url)
            expect(page.locator("#body")).to_have_attribute("aria-pressed", "true")
            expect(page.locator("#follow")).to_have_attribute("aria-pressed", "true")
            step = act(lambda cmd: "walk" in cmd, lambda: page.keyboard.press("s"))
            self.assertLess(step["q"][0], 0)
            expect(page.locator("#gaitStatus")).to_have_text("Both feet")
            toolbar = page.locator(".scene-bar")
            expect(toolbar.locator("#viewReset")).to_have_count(0)
            page.keyboard.press("r")
            expect(toolbar.locator("#free")).to_have_attribute("aria-pressed", "true")
            toolbar.locator("#top").click()
            toolbar.locator("#free").click()
            expect(page.locator("#viewport")).to_be_focused()
            expect(toolbar.locator("#count")).to_have_text("4 movable")
            expect(toolbar.locator("#step")).not_to_have_text("0")
            act(
                lambda cmd: cmd["op"] == "select" and cmd["key"] == "chalk",
                lambda: toolbar.locator("#object").select_option("chalk"),
            )
            toolbar.locator("#focus").click()
            expect(page.locator("#viewport")).to_be_focused()
            toolbar.locator("#camera").select_option("1")
            expect(page.locator("#free")).to_have_attribute("aria-pressed", "true")
            act(lambda cmd: cmd["op"] == "reset", lambda: toolbar.locator("#reset").click())
            expect(toolbar.locator("#step")).to_have_text("0")
            self.check_panel_fit(page)
            for width in (1440, 1024, 390):
                page.set_viewport_size({"width": width, "height": 720})
                self.assertTrue(toolbar.evaluate("bar => bar.scrollWidth <= bar.clientWidth"))
                self.assertTrue(
                    toolbar.evaluate("""bar => [...bar.querySelectorAll('select')].every(s => {
                    const box = s.getBoundingClientRect()
                    const arrow = s.nextElementSibling.getBoundingClientRect()
                    return box.right - arrow.right >= 8 &&
                        Math.abs((box.top + box.bottom - arrow.top - arrow.bottom) / 2) < 1
                })""")
                )
        self.assertEqual(errors, [])

    def check_panel_fit(self, page):
        from playwright.sync_api import expect

        def fits():
            return page.locator("#sidebar").evaluate("""pane => {
                const panel = pane.querySelector('#panel')
                const box = panel.getBoundingClientRect()
                return pane.scrollHeight <= pane.clientHeight + 1 &&
                    panel.scrollHeight <= panel.clientHeight + 1 &&
                    box.bottom <= pane.getBoundingClientRect().bottom &&
                    [...panel.querySelectorAll('button,input,select,summary,#xy')]
                    .filter(el => el.matches('summary') || !el.closest('details:not([open])'))
                    .every(el => {
                        const r = el.getBoundingClientRect()
                        return !r.height || (r.top >= box.top && r.bottom <= box.bottom)
                    })
            }""")

        for width, height in ((1440, 678), (960, 600), (1280, 800)):
            with self.subTest(viewport=(width, height)):
                page.set_viewport_size({"width": width, "height": height})
                page.click("#body")
                page.click(".joints summary")
                expect(page.locator("#joint")).to_be_visible()
                self.assertTrue(fits())
                page.click("#left")
                page.click(".fine summary")
                expect(page.locator("#jog")).to_be_visible()
                expect(page.locator("#joint")).to_be_hidden()
                self.assertTrue(fits())
                page.click("#right")
                page.click(".joints summary")
                expect(page.locator("#jog")).to_be_hidden()
                self.assertTrue(fits())
                page.click(".joints summary")


@unittest.skipUnless(os.getenv("VISTASIM_TEST_DATA"), "Set VISTASIM_TEST_DATA to the sample root")
class HDTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright

        cls.server = Server(catalog(os.environ["VISTASIM_TEST_DATA"]), port=0)
        cls.addClassCleanup(cls.server.server_close)
        thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        thread.start()
        cls.addClassCleanup(thread.join)
        cls.addClassCleanup(cls.server.shutdown)
        pw = sync_playwright().start()
        cls.addClassCleanup(pw.stop)
        cls.browser = launch_browser(pw)
        cls.addClassCleanup(cls.browser.close)

    def check_scene(self, scene, target, compact=False):
        from playwright.sync_api import expect

        errors, loads = [], set()
        page = self.browser.new_page(viewport={"width": 1440, "height": 920})
        self.addCleanup(page.close)
        page.set_default_timeout(120000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        def record(response):
            if not response.ok:
                errors.append(f"{response.status} {response.url}")
            loads.add(response.url.split("?")[0])

        page.on("response", record)
        route = "simple.html" if compact else ""
        url = f"http://127.0.0.1:{self.server.server_port}/{route}?lang=en&light=hd"
        if not compact:
            url += "&sample=1"

        def command(op):
            return lambda r: r.url.endswith("/api/action") and r.request.post_data_json["op"] == op

        with page.expect_response(command("place")) as placed:
            page.goto(f"{url}#{scene}", wait_until="domcontentloaded")
            if compact:
                page.click("#recommended")
        initial = placed.value.json()
        self.assertTrue(initial.get("robot"))
        product = "Playground" if compact else "Studio"
        title = "VistaSim: An Agentic World Compiler for Physical AI"
        expect(page).to_have_title(f"{title} · {product}")
        expect(page.locator("header .brand")).to_be_visible()
        expect(page.locator("header .brand small")).to_have_text(title.split(": ")[1])
        expect(page.locator('link[rel="icon"]')).to_have_attribute("href", "/media/vistasim.svg")
        command_data = placed.value.request.post_data_json
        self.assertEqual(command_data["key"], target)
        self.assertLess(math.dist(initial["q"][:3], command_data["pose"]), 1e-6)
        self.assertEqual(initial["controls"]["body"]["support"], "both")
        expect(page.locator("#health")).to_have_text("HD · MuJoCo")
        expect(page.locator("#remove")).to_be_visible()
        page.wait_for_function("""() => performance.getEntriesByType('resource')
            .some(r => r.name.includes('/fit/hd/') && r.name.endsWith('.jpg'))""")
        self.assertTrue(any(u.endswith("/hd/exterior.glb") for u in loads))
        self.assertEqual(sum(u.endswith(".deflate") for u in loads), 5)
        if scene == "070":
            page.wait_for_function("() => window.s3Glass?.stats().ready")
        page.click("#body")
        origin = initial["q"][:3]
        token = command_data["token"]
        sim, _ = self.server.sessions[token]

        def frame():
            with sim.lock:
                return sim.frame()

        def wait_until(condition):
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                state = frame()
                if condition(state):
                    return state
                page.wait_for_timeout(100)
            self.fail(f"{scene} control timed out: {state['controls']}")

        # Queue discrete inputs through Studio, without injecting a custom driver.
        button = page.locator('[data-key="w"]')
        expect(button).to_be_visible()
        button.evaluate("(b) => { for (let i=0; i<24; i++) b.click() }")
        final = wait_until(
            lambda f: math.dist(origin[:2], f["q"][:2]) > 0.15 and not f["controls"]["body"]["walking"]
        )
        expect(page.locator("#gaitStatus")).to_have_text("Both feet", timeout=30000)
        page.click("#right")
        for closed in (True, False):
            page.click("#toggleHand")
            wait_until(
                lambda f, value=int(closed): abs(f["controls"]["right"]["closure"] - value) < 0.01
            )
        moved = math.dist(origin[:2], final["q"][:2])
        self.assertAlmostEqual(moved, 0.1536, places=4)
        self.assertFalse(final["controls"]["body"]["blocked"])
        self.assertEqual(final["controls"]["body"]["support"], "both")
        self.assertTrue(
            page.eval_on_selector(
                "#viewport",
                """canvas => {
            const gl = canvas.getContext('webgl2')
            return !gl.isContextLost() && gl.getError() === gl.NO_ERROR
        }""",
            )
        )
        # Operate the scene through the normal controls with G1 still present.
        fixture, material = {
            "018": ("faucet", "sponge"),
            "070": ("tap", "runner"),
            "103": ("entry_switch", "dry_sponge"),
        }[scene]
        page.select_option("#fixtures", fixture)
        page.click("#locateFixture")
        page.click("#actuate")
        wait_until(lambda f: f["switches"][fixture] and not f["actuating"])
        if scene != "103":
            self.assertGreater(frame()["water"][fixture]["flow_lpm"], 5)
        page.click("#actuate")
        wait_until(lambda f: not f["switches"][fixture] and not f["actuating"])
        if scene != "103":
            self.assertEqual(frame()["water"][fixture]["flow_lpm"], 0)
        page.select_option("#object", material)
        page.click("#focus")
        wait_until(lambda f: material in f["flex"])
        rect = page.locator("#viewport").bounding_box()
        x, y = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        try:
            page.mouse.move(x + 16, y - 35, steps=6)
            wait_until(lambda f: sim.deform.pull is not None and sim.deform.pull[0] == material)
        finally:
            page.mouse.up()
        page.click("#remove")
        expect(page.locator("#recommended")).to_be_visible(timeout=30000)
        self.assertEqual(errors, [])
        print(f"{scene} {route or 'Studio'} walk {moved:.3f} m, hands and HD OK", flush=True)

    def test_018(self):
        self.check_scene("018", "tissue")

    def test_070(self):
        self.check_scene("070", "tea_carton2")

    def test_103(self):
        self.check_scene("103", "green_ball")

    def test_compact(self):
        self.check_scene("018", "tissue", compact=True)

    def test_coffee_cup(self):
        """Check the actual browser volume readout, including packet transport."""
        page = self.browser.new_page(viewport={"width": 1440, "height": 920})
        self.addCleanup(page.close)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.set_default_timeout(90000)
        page.goto(f"http://127.0.0.1:{self.server.server_port}/?lang=en#018")
        page.select_option("#fixtures", "coffee_maker")
        page.click("#locateFixture")
        page.click("#actuate")
        page.wait_for_function("()=>parseInt(document.querySelector('#volume').value)>3")
        page.click("#actuate")
        page.wait_for_timeout(900)
        page.select_option("#object", "coffee_cup")
        page.click("#focus")
        box = page.locator("#viewport").bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.wait_for_timeout(300)
        for _ in range(9):
            page.mouse.wheel(0, -100)
        page.wait_for_timeout(1100)
        page.mouse.move(x + 140, y - 300, steps=14)
        page.wait_for_timeout(800)
        self.assertGreater(int(page.locator("#volume").text_content().split()[0]), 0)
        page.keyboard.down("Alt")
        for _ in range(14):
            page.mouse.wheel(0, 100)
        page.keyboard.up("Alt")
        page.wait_for_function("()=>document.querySelector('#volume').value==='0 mL'", timeout=15000)
        page.mouse.up()
        self.assertEqual(errors, [])
