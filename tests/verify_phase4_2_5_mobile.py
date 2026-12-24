"""End-to-end 390x844 verification for Phase 4.2.5: levels, tile audio, word filters, feedback."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import Browser, Page, Route, sync_playwright

from helpers.course_counts import A1_WORDS, BUNDLES, LEXEMES, TOTAL_WORDS, CURRICULUM_DIR
from helpers.lesson_steps import solve_sound_choice

REPO_ROOT = Path(__file__).resolve().parents[1]
PORT = 4192
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase4-2-5-verify"
RAW_I18N_KEY_RE = re.compile(
    r"\b(?:learn|review|words|profile|lesson|nav|app|feedback|common)\.[a-zA-Z0-9_]+\b"
)
SV_TO_EN = {lex["sv"]: lex["en"] for lex in LEXEMES}
WORD_AUDIO = json.loads((CURRICULUM_DIR / "word-audio-map.json").read_text(encoding="utf-8"))

UI = {
    "en": {"verbs": "Verbs", "report": "Report a problem with this task", "send": "Send", "close": "Close"},
    "ru": {"verbs": "Глаголы", "report": "Сообщить о проблеме в задании", "send": "Отправить", "close": "Закрыть"},
}

RECORD_AUDIO = """(() => {
  window.__played = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    window.__lastPlayedAudioSrc = this.src;
    window.__played.push(this.src.split('/').pop());
    return play.apply(this, args);
  };
})();"""

SMALL_TARGETS = """() => {
  const root = document.querySelector('dialog[open]') || document.body;
  return [...root.querySelectorAll('button, a[href], input:not([type="file"]), textarea')]
    .map((el) => ({ el, r: el.getBoundingClientRect(), s: getComputedStyle(el) }))
    .filter(({ r, s }) => r.width && r.height && s.visibility !== 'hidden')
    .filter(({ r }) => r.width < 43.5 || r.height < 43.5)
    .map(({ el, r }) => [(el.innerText || el.ariaLabel || '').slice(0, 40), r.width, r.height]);
}"""


class App:
    """One fresh browser profile. Nothing it does ever leaves this computer."""

    def __init__(self, browser: Browser, lang: str = "en", theme: str = "dark") -> None:
        self.lang = lang
        self.ui = UI[lang]
        self.errors: list[str] = []
        self.feedback_rows: list[dict] = []
        self.server_online = False
        self.context = browser.new_context(viewport={"width": 390, "height": 844})
        self.context.add_init_script(RECORD_AUDIO)
        self.context.route("**/*", self._route)
        self.page = self.context.new_page()
        self.page.on("pageerror", lambda err: self.errors.append(str(err)))
        self.page.on("console", self._on_console)
        self.page.on(
            "response",
            lambda r: self.errors.append(f"{r.status} {r.url}")
            if r.status >= 400 and r.url.startswith(BASE_URL)
            else None,
        )
        self.page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
        self.page.evaluate(
            """([language, theme]) => localStorage.setItem('svenskaduo-prefs',
                 JSON.stringify({ state: { language, theme, exploreMode: true }, version: 0 }))""",
            [lang, theme],
        )
        self.page.reload(wait_until="networkidle")
        is_dark = self.page.evaluate("document.documentElement.classList.contains('dark')")
        assert is_dark == (theme == "dark"), f"Theme {theme} was not applied"

    def _route(self, route: Route) -> None:
        url = route.request.url
        if url.startswith((BASE_URL, "data:", "blob:")):
            route.continue_()
        elif self.server_online and "/rest/v1/feedback" in url:
            if route.request.method == "POST":
                self.feedback_rows.append(json.loads(route.request.post_data or "{}"))
            route.fulfill(
                status=201,
                headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"},
            )
        else:
            route.abort()

    def _on_console(self, message) -> None:
        # The browser itself reports the requests this suite blocks on purpose.
        blocked = "net::ERR_FAILED" in message.text and BASE_URL not in message.location["url"]
        if message.type == "error" and not blocked:
            self.errors.append(message.text)

    def open(self, route: str) -> None:
        self.page.goto(f"{BASE_URL}/#{route}")
        self.page.wait_for_timeout(700)

    def check(self, label: str) -> None:
        # Sheets open with a short scale animation; measure the settled layout.
        self.page.wait_for_timeout(300)
        widths = self.page.evaluate("[document.documentElement.scrollWidth, innerWidth]")
        assert widths[0] <= widths[1], f"Horizontal overflow at {label}: {widths}"
        small = self.page.evaluate(SMALL_TARGETS)
        assert not small, f"Tap targets < 44px at {label}: {small}"
        raw = RAW_I18N_KEY_RE.findall(self.page.locator("body").inner_text())
        assert not raw, f"Raw i18n keys at {label}: {raw}"
        self.page.screenshot(path=str(SHOT_DIR / f"{re.sub(r'[^a-z0-9]+', '-', label.lower())}.png"))

    def played(self) -> list[str]:
        return self.page.evaluate("window.__played")

    def close(self) -> None:
        self.context.close()
        assert not self.errors, f"Browser errors: {self.errors}"


def dialog(page: Page):
    return page.locator("dialog[open]")


def verify_screens(browser: Browser, lang: str, theme: str) -> None:
    app = App(browser, lang, theme)
    page = app.page
    for level in ("A0", "A1", "A2"):
        page.get_by_role("button", name=level, exact=True).click()
        page.wait_for_timeout(350)
        app.check(f"{lang} {theme} learn {level}")
    for route in (
        "/words",
        "/review",
        "/profile",
        "/lesson/sec0-unit1-node1?preview=1",
        "/lesson/sec2-unit1-node1?preview=1",
        "/review/en-ett-sprint",
        "/review/v2-trainer",
        "/review/minimal-pairs",
        "/review/flashcards?mode=ahead",
    ):
        app.open(route)
        app.check(f"{lang} {theme} {route}")

    app.open("/lesson/sec0-unit1-node1?preview=1")
    page.get_by_role("button", name=app.ui["report"]).click()
    dialog(page).wait_for(timeout=4000)
    app.check(f"{lang} {theme} feedback")
    dialog(page).get_by_role("button", name=app.ui["close"]).click()

    # Level and category work together, and the button shows that a filter is on.
    app.open("/words")
    page.locator('button[aria-haspopup="dialog"]:visible').click()
    dialog(page).get_by_role("button", name="A2", exact=True).click()
    dialog(page).get_by_role("button", name=app.ui["verbs"], exact=True).click()
    app.check(f"{lang} {theme} words filter")
    a2_verbs = sum(lex["cefr"] == "A2" and lex["partOfSpeech"] == "verb" for lex in LEXEMES)
    dialog(page).get_by_role("button", name=re.compile(rf"\b{a2_verbs}$")).click()
    assert dialog(page).count() == 0
    assert page.get_by_test_id("words-filter-dot").is_visible()
    cards = page.locator('[data-tab-panel="/words"] li')
    assert 0 < cards.count() < a2_verbs, "The list must be rendered in portions"
    for _ in range(12):
        cards.last.scroll_into_view_if_needed()
        page.wait_for_timeout(120)
    assert cards.count() == a2_verbs, f"Scrolling showed {cards.count()} of {a2_verbs} words"
    app.close()


def verify_a0_never_asks_to_type(browser: Browser) -> None:
    app = App(browser)
    page = app.page
    app.open("/lesson/sec0-unit1-node1?preview=1")
    answers: dict[tuple, str] = {}
    sound_tasks = 0
    for _ in range(14):
        if page.locator("main h1").count() == 0:
            break
        assert page.locator('main input[type="text"]').count() == 0, "A0 asks to type"
        app.check("a0 lesson step")
        if solve_sound_choice(page, answers):
            sound_tasks += 1
        else:
            answer_anything(app)
        page.wait_for_timeout(250)
    assert sound_tasks >= 4, f"Too few sound tasks in the first A0 lesson: {sound_tasks}"
    app.close()


def check_tile_audio(app: App) -> None:
    """A Swedish tile plays its own word; taking it back plays no word at all."""
    page = app.page
    tile = page.locator('main button[aria-label^="Add "]').first
    word = (tile.get_attribute("aria-label") or "").removeprefix("Add ")
    before = len(app.played())
    tile.click()
    page.wait_for_timeout(200)
    played = app.played()[before:]
    key = word.strip(".,!?;:\"'()—–-").lower()
    if key in WORD_AUDIO:
        assert played == [WORD_AUDIO[key]], f"Tile {word!r} played {played}"
    else:
        assert len(played) == 1, f"Tile {word!r} played {played}"
    page.locator(f'main button[aria-label="Remove {word}"]').first.click()
    page.wait_for_timeout(200)
    assert len(app.played()) == before + 1, f"Removing {word!r} played a word"


def answer_anything(app: App) -> str:
    """Move one exercise forward without caring whether the answer is right."""
    page = app.page
    heading = page.locator("main h1").first.inner_text().strip()
    if page.get_by_text("New Word", exact=True).count() > 0:
        page.get_by_role("button", name="Got it").click()
        return "New Word"
    if heading == "Tap the matching pairs":
        columns = page.locator("main .grid.grid-cols-2 > div")
        for index in range(columns.nth(0).locator("button").count()):
            left = columns.nth(0).locator("button").nth(index)
            meaning = SV_TO_EN[left.inner_text().strip()]
            left.click()
            columns.nth(1).get_by_role("button", name=meaning, exact=True).click()
            page.wait_for_timeout(60)
    else:
        if page.locator('main button[aria-label^="Add "]').count() > 0:
            if heading == "Build this sentence in Swedish":
                check_tile_audio(app)
            page.locator('main button[aria-label^="Add "]').first.click()
        elif page.locator('main [role="radio"]').count() > 0:
            page.locator('main [role="radio"]').first.click()
        else:
            page.locator('main input[type="text"], main textarea').first.fill("xx")
        page.get_by_role("button", name="Check", exact=True).click()
    page.locator('[role="status"]').wait_for(timeout=5000)
    page.locator("button:visible", has_text=re.compile("^(Continue|Got it)$", re.I)).last.click()
    return heading


def verify_a2_lessons(browser: Browser) -> None:
    app = App(browser)
    seen: list[str] = []
    for node in ("sec2-unit1-node1", "sec2-unit1-node2", "sec2-unit2-node1"):
        app.open(f"/lesson/{node}?preview=1")
        for _ in range(16):
            if app.page.locator("main h1").count() == 0:
                break
            app.check("a2 lesson step")
            seen.append(answer_anything(app))
            app.page.wait_for_timeout(250)
    assert "Build this sentence in Swedish" in seen, f"Tile audio was not checked: {set(seen)}"
    assert any(h in seen for h in ("Type this in Swedish", "Complete the Swedish sentence")), (
        f"A2 must include typing: {set(seen)}"
    )
    app.close()


def verify_feedback(browser: Browser) -> bool:
    """Returns False when this build has no server configured."""
    app = App(browser)
    page = app.page
    queue = "JSON.parse(localStorage.getItem('svenskaduo-feedback-queue') || '[]').length"
    app.open("/review/en-ett-sprint")
    page.get_by_role("button", name="Report a problem with this task").click()
    timer = page.get_by_test_id("sprint-timer")
    paused_at = timer.inner_text()
    dialog(page).get_by_role("textbox").fill("Automated check")
    page.wait_for_timeout(2200)
    assert timer.inner_text() == paused_at, "The sprint must pause while the form is open"

    dialog(page).get_by_role("button", name="Send", exact=True).click()
    dialog(page).get_by_role("status").wait_for(timeout=15000)
    message = dialog(page).get_by_role("status").inner_text()
    assert "saved on this device" in message, f"Misleading offline message: {message}"
    assert page.evaluate(queue) == 1
    configured = "not set up" not in message
    dialog(page).get_by_role("button", name="Close").last.click()

    if configured:
        app.server_online = True
        page.evaluate("window.dispatchEvent(new Event('online'))")
        page.wait_for_function(f"{queue} === 0", timeout=10000)
        assert len(app.feedback_rows) == 1, app.feedback_rows
        row = app.feedback_rows[0]
        version = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))["version"]
        assert row["screen"] == "en_ett_sprint" and row["app_version"] == version
        assert row["lexeme_id"] in {lex["id"] for lex in LEXEMES}
        assert row["user_id"] is None
    app.close()
    return configured


def verify_upgrade_keeps_progress(browser: Browser) -> None:
    """Data left by v0.4.5 survives the new course version, including a moved word."""
    app = App(browser)
    page = app.page
    page.evaluate(
        """async () => {
          const db = await new Promise((ok, no) => {
            const r = indexedDB.open('SvenskaDuoDB'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
          });
          const tx = db.transaction(['fsrsCards', 'lexemes', 'metadata', 'lessonProgress', 'userStats'], 'readwrite');
          const store = (name) => tx.objectStore(name);
          store('fsrsCards').getAll().onsuccess = (e) => {
            store('fsrsCards').put({ ...e.target.result[0], id: 'card-sv-villa', lexemeId: 'sv-villa', reps: 7, stability: 21 });
          };
          store('lexemes').get('sv-villa').onsuccess = (e) => store('lexemes').put({ ...e.target.result, cefr: 'A0' });
          store('lexemes').delete('sv-ko');
          store('lessonProgress').put({ nodeId: 'sec1-unit1-node1', unitId: 'sec1-unit1', status: 'completed', completedCount: 3, totalSteps: 3, stepsCompleted: 3 });
          store('userStats').get('local-user').onsuccess = (e) => store('userStats').put({ ...e.target.result, totalXp: 777 });
          store('metadata').put({ key: 'curriculumVersion', value: '2026-phase4_2b-v1', updatedAt: new Date().toISOString() });
          await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
          db.close();
        }"""
    )
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(1200)
    state = page.evaluate(
        """async () => {
          const db = await new Promise((ok, no) => {
            const r = indexedDB.open('SvenskaDuoDB'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
          });
          const get = (name, key) => new Promise((ok) => {
            const s = db.transaction(name).objectStore(name);
            (key ? s.get(key) : s.count()).onsuccess = (e) => ok(e.target.result);
          });
          const out = {
            dbVersion: db.version, words: await get('lexemes'), villa: await get('lexemes', 'sv-villa'),
            card: await get('fsrsCards', 'card-sv-villa'), node: await get('lessonProgress', 'sec1-unit1-node1'),
            stats: await get('userStats', 'local-user'),
          };
          db.close();
          return out;
        }"""
    )
    villa = next(lex for lex in LEXEMES if lex["id"] == "sv-villa")
    assert state["dbVersion"] == 20, "The Dexie schema must stay at version 2"
    assert state["words"] == TOTAL_WORDS
    assert state["villa"]["cefr"] == villa["cefr"] != "A0"
    assert state["card"]["reps"] == 7 and state["card"]["stability"] == 21
    assert state["node"]["status"] == "completed"
    assert state["stats"]["totalXp"] == 777
    page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=5000)
    app.close()


def wait_for_server(url: str, timeout_s: float = 60.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError(f"Server at {url} did not become ready within {timeout_s}s")


def main() -> None:
    assert len(BUNDLES) == 4
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    server = subprocess.Popen(
        [npm_cmd, "run", "preview", "--", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        cwd=str(REPO_ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        wait_for_server(BASE_URL)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            for lang in ("en", "ru"):
                for theme in ("dark", "light"):
                    verify_screens(browser, lang, theme)
            verify_a0_never_asks_to_type(browser)
            verify_a2_lessons(browser)
            configured = verify_feedback(browser)
            verify_upgrade_keeps_progress(browser)
            browser.close()
        print(
            f"PHASE 4.2.5 MOBILE VERIFICATION PASSED! words={TOTAL_WORDS}, en+ru, dark+light, "
            f"console_errors=0, page_errors=0, overflow=0, small_targets=0, "
            f"feedback_server_configured={configured}, upgrade=ok, screenshots={SHOT_DIR}"
        )
    finally:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/F", "/T", "/PID", str(server.pid)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            server.terminate()


if __name__ == "__main__":
    main()
    sys.exit(0)
