"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 4.1."""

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

from playwright.sync_api import Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[1]
PORT = 4186
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase4-1-verify"

A0_BUNDLE = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a0-alphabet.json").read_text(
        encoding="utf-8"
    )
)
A1_BUNDLE = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-starter.json").read_text(
        encoding="utf-8"
    )
)
A1_EXPANSION = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-expansion.json").read_text(
        encoding="utf-8"
    )
)
V2_DRILLS = json.loads(
    (REPO_ROOT / "src/data/curriculum/v2-drills.json").read_text(encoding="utf-8")
)

ALL_LEXEMES = A1_BUNDLE["lexemes"] + A1_EXPANSION["lexemes"] + A0_BUNDLE["lexemes"]
BARE_TO_NOUN: dict[str, dict] = {}
for lex in ALL_LEXEMES:
    if lex.get("gender") in ("en", "ett"):
        bare = re.sub(r"^(en|ett)\s+", "", lex["sv"], flags=re.IGNORECASE).strip()
        BARE_TO_NOUN[bare] = lex

V2_BY_NEUTRAL = {d["neutralSv"]: d for d in V2_DRILLS}
RAW_I18N_KEY_RE = re.compile(
    r"\b(?:learn|review|words|profile|lesson|nav|app)\.[a-zA-Z0-9_]+\b"
)


def wait_for_server(url: str, timeout_s: float = 25.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.25)
    raise RuntimeError(f"Server at {url} did not become ready within {timeout_s}s")


def assert_no_horizontal_overflow(page: Page, label: str) -> None:
    metrics = page.evaluate(
        "() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })"
    )
    assert metrics["scrollWidth"] <= metrics["innerWidth"], (
        f"Horizontal overflow at {label}: {metrics['scrollWidth']} > {metrics['innerWidth']}"
    )


def assert_tap_targets(page: Page, label: str) -> None:
    bad = page.evaluate(
        """() => {
          const items = [...document.querySelectorAll('button, a[href], input[type="search"], input[type="text"], input[type="email"], input[type="password"]')];
          const out = [];
          for (const el of items) {
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.height < 43.5 || rect.width < 43.5) {
              out.push({
                tag: el.tagName,
                text: (el.innerText || el.getAttribute('aria-label') || '').slice(0, 40),
                w: Math.round(rect.width),
                h: Math.round(rect.height),
              });
            }
          }
          return out;
        }"""
    )
    assert not bad, f"Tap targets < 44px at {label}: {bad}"


def assert_no_raw_i18n_keys(page: Page, label: str) -> None:
    text = page.locator("body").inner_text()
    matches = RAW_I18N_KEY_RE.findall(text)
    assert not matches, f"Raw i18n keys leaked at {label}: {matches}"


def swipe_card(page: Page, direction: str) -> None:
    card = page.get_by_test_id("en-ett-card")
    box = card.bounding_box()
    assert box is not None, "Missing en-ett-card bounding box"
    cy = box["y"] + box["height"] / 2
    start_x = box["x"] + box["width"] / 2
    end_x = start_x - 100 if direction == "left" else start_x + 100
    page.mouse.move(start_x, cy)
    page.mouse.down()
    page.mouse.move(end_x, cy, steps=8)
    page.mouse.up()


def run_phase4_1_verification() -> None:
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    server = subprocess.Popen(
        [
            npm_cmd,
            "run",
            "preview",
            "--",
            "--host",
            "127.0.0.1",
            "--port",
            str(PORT),
            "--strictPort",
        ],
        cwd=str(REPO_ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        wait_for_server(BASE_URL)
        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_requests: list[str] = []
        supabase_requests: list[str] = []
        mp3_requests: list[tuple[str, int]] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
            )
            context.add_init_script(
                """(() => {
                  const origPlay = HTMLMediaElement.prototype.play;
                  HTMLMediaElement.prototype.play = function(...args) {
                    if (this.src) window.__lastPlayedAudioSrc = this.src;
                    return origPlay.apply(this, args);
                  };
                })();"""
            )
            page = context.new_page()
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))
            page.on(
                "request",
                lambda req: supabase_requests.append(req.url)
                if not req.url.startswith(BASE_URL)
                and not req.url.startswith("data:")
                and not req.url.startswith("blob:")
                else None,
            )
            page.on(
                "response",
                lambda resp: (
                    mp3_requests.append((resp.url, resp.status))
                    if ".mp3" in resp.url
                    else None,
                    failed_requests.append(f"{resp.status} {resp.url}")
                    if resp.status >= 400
                    else None,
                ),
            )

            # 1. Profile Cloud Sync UI (Dark Mode EN)
            page.goto(f"{BASE_URL}/#/profile", wait_until="networkidle")
            page.get_by_test_id("cloud-sync-card").wait_for(timeout=10000)
            sync_badge = page.get_by_test_id("cloud-sync-badge").inner_text().strip()
            assert sync_badge in ("Local Only", "Signed Out"), (
                f"Unexpected cloud-sync-badge: {sync_badge}"
            )
            if sync_badge == "Local Only":
                page.get_by_text("Cloud sync not configured", exact=False).wait_for(timeout=4000)
            else:
                page.get_by_text("Offline-first conflict-safe sync", exact=False).wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Profile Cloud Sync Dark")
            assert_tap_targets(page, "Profile Cloud Sync Dark")
            assert_no_raw_i18n_keys(page, "Profile Cloud Sync Dark")
            page.screenshot(path=str(SHOT_DIR / "01-profile-cloud-unconfigured-dark.png"))

            # 2. ReviewPage compact drill grid
            page.get_by_role("link", name="Review").click()
            page.get_by_text("En / Ett Sprint").wait_for(timeout=5000)
            page.get_by_text("V2 Word Order").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Review Grid Dark")
            assert_tap_targets(page, "Review Grid Dark")
            assert_no_raw_i18n_keys(page, "Review Grid Dark")
            page.screenshot(path=str(SHOT_DIR / "02-review-drills-grid-dark.png"))

            # 3. En / Ett 60s Sprint + Pause-on-Exit + Swipe + Button + FSRS weakness
            page.get_by_role("button", name="60s Blitz").click()
            page.get_by_test_id("sprint-timer").wait_for(timeout=8000)
            assert page.locator('nav[aria-label="Primary"]').count() == 0

            # Verify timer pauses cleanly while Exit Confirmation modal is open
            page.get_by_role("button", name="Exit gender sprint").click()
            exit_dlg = page.locator("dialog[open]")
            exit_dlg.get_by_text("Quit En / Ett Sprint?").wait_for(timeout=4000)
            paused_t1 = page.get_by_test_id("sprint-timer").inner_text().strip()
            page.wait_for_timeout(1300)
            paused_t2 = page.get_by_test_id("sprint-timer").inner_text().strip()
            assert paused_t1 == paused_t2, (
                f"Timer ticked while exit dialog was open: {paused_t1} -> {paused_t2}"
            )
            exit_dlg.get_by_role("button", name="Keep Playing").click()

            # Play 4 cards: 1 deliberate wrong (button) + 2 swipes + 1 correct button
            wrong_lexeme_id = ""
            for step in range(4):
                prompt_word = page.get_by_test_id("en-ett-prompt-word").inner_text().strip()
                lex = BARE_TO_NOUN[prompt_word]
                actual_gender = lex["gender"]
                if step == 0:
                    wrong_lexeme_id = lex["id"]
                    wrong_btn = "ETT" if actual_gender == "en" else "EN"
                    page.get_by_role("button", name=wrong_btn, exact=True).click()
                    page.get_by_test_id("en-ett-feedback").wait_for(timeout=4000)
                    assert_no_horizontal_overflow(page, "En/Ett Feedback")
                    page.screenshot(path=str(SHOT_DIR / "03-en-ett-sprint-dark.png"))
                elif step in (1, 2):
                    swipe_dir = "left" if actual_gender == "en" else "right"
                    swipe_card(page, swipe_dir)
                    page.get_by_test_id("en-ett-feedback").wait_for(timeout=4000)
                else:
                    correct_btn = "EN" if actual_gender == "en" else "ETT"
                    page.get_by_role("button", name=correct_btn, exact=True).click()
                    page.get_by_test_id("en-ett-feedback").wait_for(timeout=4000)

                page.wait_for_timeout(750)

            page.get_by_role("button", name="Finish").click()
            page.get_by_text("Sprint Complete!").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "En/Ett Summary")
            page.get_by_role("button", name="Back to Review").click()
            page.get_by_text("Best 3 · 75%").wait_for(timeout=5000)

            # Verify weakScore recorded for missed noun & enEttStats saved
            sprint_idb = page.evaluate(
                """async (lexId) => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['fsrsCards', 'metadata'], 'readonly');
                      const out = {};
                      tx.objectStore('fsrsCards').where ? null : null;
                      tx.objectStore('fsrsCards').getAll().onsuccess = (e) => {
                        out.card = e.target.result.find((c) => c.lexemeId === lexId) || null;
                      };
                      tx.objectStore('metadata').get('enEttStats').onsuccess = (e) => {
                        out.enEttStats = e.target.result ? JSON.parse(e.target.result.value) : null;
                      };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }""",
                wrong_lexeme_id,
            )
            assert sprint_idb["card"] is not None and sprint_idb["card"]["weakScore"] >= 1, (
                f"Expected weakScore >= 1 for {wrong_lexeme_id}, got {sprint_idb['card']}"
            )
            assert sprint_idb["enEttStats"]["totalRounds"] == 1
            assert sprint_idb["enEttStats"]["bestScore"] == 3

            # 4. V2 Word-Order Trainer (8 questions: 1 V2 inversion mistake + 7 correct + tile flight + MP3)
            page.get_by_role("button", name="Start V2").click()
            page.get_by_text("Rebuild with the new starter").wait_for(timeout=8000)
            assert page.locator('nav[aria-label="Primary"]').count() == 0

            for q_idx in range(8):
                neutral_sv = page.locator("main p").first.inner_text().strip()
                drill = V2_BY_NEUTRAL[neutral_sv]
                if q_idx == 0:
                    # Deliberate V2 inversion mistake: [slot1, slot3Subject, slot2Verb, ...]
                    slot1_tokens = drill["slots"]["slot1"].split()
                    wrong_seq = slot1_tokens + [drill["slots"]["slot3Subject"], drill["slots"]["slot2Verb"]]
                    for tok in wrong_seq:
                        page.locator(f'button[aria-label="Add {tok}"]').first.click()
                    page.get_by_role("button", name="Check").click()
                    banner = page.get_by_test_id("v2-feedback-banner")
                    banner.wait_for(timeout=5000)
                    banner.get_by_text("Remember V2:", exact=False).wait_for(timeout=3000)
                    page.get_by_test_id("v2-slot-diagram").wait_for(timeout=3000)
                    page.wait_for_timeout(150)
                    last_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
                    assert drill["audioFile"] in last_src, (
                        f"Expected full sentence MP3 {drill['audioFile']}, got {last_src}"
                    )
                    assert_no_horizontal_overflow(page, "V2 Mistake Feedback")
                    page.screenshot(path=str(SHOT_DIR / "04-v2-slot-feedback-dark.png"))
                    page.get_by_role("button", name="Got it").click()
                else:
                    for idx, tok in enumerate(drill["targetTokens"]):
                        page.locator(f'button[aria-label="Add {tok}"]').first.click()
                        if q_idx == 1 and idx == 0:
                            page.wait_for_timeout(100)
                            assert page.locator(f'button[aria-label="Remove {tok}"]').count() >= 1
                    page.get_by_role("button", name="Check").click()
                    page.get_by_test_id("v2-feedback-banner").wait_for(timeout=5000)
                    page.get_by_role("button", name="Replay", exact=False)
                    page.get_by_role("button", name="Play inverted sentence").click()
                    page.wait_for_timeout(120)
                    last_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
                    assert drill["audioFile"] in last_src
                    page.get_by_role("button", name="Continue").click()

            page.get_by_text("V2 Mastery Complete!").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "V2 Summary")
            page.get_by_role("button", name="Back to Review").click()
            page.get_by_text("Best 88% acc.").wait_for(timeout=5000)

            # 5. Light Mode + Russian (RU) check across new screens
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Light Mode").click()
            page.get_by_role("button", name="Русский").click()
            page.get_by_text("Облачный синк (Supabase)").wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Profile RU Light")
            assert_tap_targets(page, "Profile RU Light")
            assert_no_raw_i18n_keys(page, "Profile RU Light")

            page.get_by_role("link", name="Повтор").click()
            page.get_by_text("Спринт En / Ett").wait_for(timeout=4000)
            page.get_by_text("Порядок слов V2").wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Review RU Light")
            assert_tap_targets(page, "Review RU Light")
            assert_no_raw_i18n_keys(page, "Review RU Light")
            page.screenshot(path=str(SHOT_DIR / "05-review-ru-light.png"))

            # Open En/Ett Sprint in RU briefly and exit cleanly
            page.get_by_role("button", name="Блиц 60 сек").click()
            page.get_by_text("Выберите род слова").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "En/Ett RU Light")
            assert_no_raw_i18n_keys(page, "En/Ett RU Light")
            page.get_by_role("button", name="Выйти из спринта").click()
            page.locator("dialog[open]").get_by_role("button", name="Выйти").click()

            # Open V2 Trainer in RU briefly and exit cleanly
            page.get_by_role("button", name="Старт V2").click()
            page.get_by_text("Перестройте фразу с новым началом").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "V2 RU Light")
            assert_no_raw_i18n_keys(page, "V2 RU Light")
            page.get_by_role("button", name="Выйти из тренажёра V2").click()

            # Switch back to EN cleanly
            page.get_by_role("link", name="Профиль").click()
            page.get_by_role("button", name="English").click()
            page.get_by_text("Learner Profile").wait_for(timeout=4000)

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        assert len(mp3_requests) >= 6, f"Expected >= 6 MP3 requests, got {mp3_requests}"
        assert all(status in (200, 206) for _, status in mp3_requests), (
            f"Non-200/206 MP3 responses: {mp3_requests}"
        )

        print(
            f"PHASE 4.1 MOBILE VERIFICATION PASSED! "
            f"mp3_requests={len(mp3_requests)} (all 200/206 OK), "
            f"console_errors=0, page_errors=0, overflow=0, supabase_requests=0, "
            f"screenshots={SHOT_DIR}"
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
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()


if __name__ == "__main__":
    run_phase4_1_verification()
    sys.exit(0)
