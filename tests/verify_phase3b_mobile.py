"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 3B."""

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
PORT = 4185
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase3b-verify"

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
ALL_LEXEMES = A1_BUNDLE["lexemes"] + A1_EXPANSION["lexemes"] + A0_BUNDLE["lexemes"]
SV_TO_EN = {l["sv"]: l["en"] for l in ALL_LEXEMES}
EN_TO_SV = {l["en"]: l["sv"] for l in ALL_LEXEMES}
AUDIO_TO_SV: dict[str, str] = {}
CHUNK_SV_TO_EN: dict[str, str] = {}
CHUNK_EN_TO_SV_LIST: dict[str, list[str]] = {}
for lex in ALL_LEXEMES:
    AUDIO_TO_SV[lex["audioFile"]] = lex["sv"]
    for ch in lex["chunks"]:
        AUDIO_TO_SV[ch["audioFile"]] = ch["sv"]
        CHUNK_SV_TO_EN[ch["sv"]] = ch["en"]
        CHUNK_EN_TO_SV_LIST.setdefault(ch["en"], []).append(ch["sv"])

EDGE_PUNCT_RE = re.compile(r'^[.,!?;:"\'()—–-]+|[.,!?;:"\'()—–-]+$')
RAW_I18N_KEY_RE = re.compile(r"\b(?:learn|review|words|profile|lesson|nav|app)\.[a-zA-Z0-9_]+\b")


def tokenize(sentence: str) -> list[str]:
    out: list[str] = []
    for part in sentence.strip().split():
        cleaned = EDGE_PUNCT_RE.sub("", part)
        if cleaned:
            out.append(cleaned)
    return out


def wait_for_server(url: str, timeout_s: float = 60.0) -> None:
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
          const items = [...document.querySelectorAll('button, a[href], input[type="search"], input[type="text"]')];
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


def dispatch_horizontal_swipe(
    page: Page, start_x: int, end_x: int, start_y: int = 420, end_y: int = 422
) -> None:
    page.evaluate(
        """({ sx, ex, sy, ey }) => {
          const target = document.querySelector('main');
          if (!target) throw new Error('Missing main element');
          const makeTouch = (x, y) => new Touch({
            identifier: 1,
            target,
            clientX: x,
            clientY: y,
            pageX: x,
            pageY: y,
          });
          const tStart = makeTouch(sx, sy);
          target.dispatchEvent(new TouchEvent('touchstart', {
            bubbles: true,
            cancelable: true,
            touches: [tStart],
            targetTouches: [tStart],
            changedTouches: [tStart],
          }));
          const tEnd = makeTouch(ex, ey);
          target.dispatchEvent(new TouchEvent('touchend', {
            bubbles: true,
            cancelable: true,
            touches: [],
            targetTouches: [],
            changedTouches: [tEnd],
          }));
        }""",
        {"sx": start_x, "ex": end_x, "sy": start_y, "ey": end_y},
    )


def solve_current_exercise(
    page: Page,
    deliberate_mistake: bool = False,
    verify_tile_flight: bool = False,
) -> bool:
    heading = page.locator("main h1").first.inner_text().strip()
    assert_no_horizontal_overflow(page, f"exercise:{heading}")

    # Intro
    if page.get_by_text("New Word", exact=True).count() > 0:
        page.get_by_role("button", name="Got it").click()
        return False

    # Multiple Choice
    if heading in ("Select the English meaning", "Select the Swedish translation"):
        prompt = page.locator("main p").first.inner_text().strip()
        expected = SV_TO_EN[prompt] if heading == "Select the English meaning" else EN_TO_SV[prompt]
        radios = page.locator('[role="radio"]')
        if deliberate_mistake:
            wrong_idx = next(
                i
                for i in range(radios.count())
                if radios.nth(i).locator("span").nth(1).inner_text().strip() != expected
            )
            radios.nth(wrong_idx).click()
            page.get_by_role("button", name="Check", exact=True).click()
            page.get_by_text("Correct solution:").wait_for(timeout=5000)
            page.get_by_role("button", name="Got it").click()
            return True
        correct_idx = next(
            i
            for i in range(radios.count())
            if radios.nth(i).locator("span").nth(1).inner_text().strip() == expected
        )
        radios.nth(correct_idx).click()
        page.get_by_role("button", name="Check", exact=True).click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return False

    # Tile Assembly
    if heading in ("Translate this sentence to English", "Build this sentence in Swedish"):
        prompt = page.locator("main p").first.inner_text().strip()
        if heading == "Translate this sentence to English":
            target_sentence = CHUNK_SV_TO_EN[prompt]
        else:
            candidates = CHUNK_EN_TO_SV_LIST[prompt]
            target_sentence = candidates[0]
            if len(candidates) > 1:
                for cand in candidates:
                    toks = tokenize(cand)
                    if all(page.locator(f'button[aria-label="Add {t}"]').count() > 0 for t in toks):
                        target_sentence = cand
                        break
        tokens = tokenize(target_sentence)
        if deliberate_mistake:
            # Submit reverse/wrong token
            first_btn = page.locator('button[aria-label^="Add "]').last
            first_btn.click()
            page.get_by_role("button", name="Check", exact=True).click()
            page.get_by_text("Correct solution:").wait_for(timeout=5000)
            page.get_by_role("button", name="Got it").click()
            return True
        for idx, tok in enumerate(tokens):
            add_btn = page.locator(f'button[aria-label="Add {tok}"]').first
            before_add_cnt = page.locator(f'button[aria-label="Add {tok}"]').count()
            add_btn.click()
            if verify_tile_flight and idx == 0:
                page.wait_for_timeout(120)
                assert page.locator(f'button[aria-label="Remove {tok}"]').count() >= 1
                assert page.locator(f'button[aria-label="Add {tok}"]').count() == before_add_cnt - 1
        page.get_by_role("button", name="Check", exact=True).click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return False

    # Listening
    if heading in ("What did you hear?", "Tap what you hear"):
        page.get_by_role("button", name="Play slowly 0.72x").click()
        page.wait_for_timeout(120)
        last_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
        last_mp3 = last_src.split("/")[-1].split("?")[0]
        expected_sv = AUDIO_TO_SV[last_mp3]
        if deliberate_mistake:
            if heading == "What did you hear?":
                radios = page.locator('[role="radio"]')
                wrong_idx = next(
                    i
                    for i in range(radios.count())
                    if radios.nth(i).locator("span").nth(1).inner_text().strip() != expected_sv
                )
                radios.nth(wrong_idx).click()
            else:
                page.locator('button[aria-label^="Add "]').last.click()
            page.get_by_role("button", name="Check", exact=True).click()
            page.get_by_text("Correct solution:").wait_for(timeout=5000)
            page.get_by_role("button", name="Got it").click()
            return True
        if heading == "What did you hear?":
            radios = page.locator('[role="radio"]')
            for i in range(radios.count()):
                if radios.nth(i).locator("span").nth(1).inner_text().strip() == expected_sv:
                    radios.nth(i).click()
                    break
        else:
            for tok in tokenize(expected_sv):
                page.locator(f'button[aria-label="Add {tok}"]').first.click()
        page.get_by_role("button", name="Check", exact=True).click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return False

    # Match Pairs
    if heading == "Tap the matching pairs":
        cols = page.locator("main .grid.grid-cols-2 > div")
        left_btns = cols.nth(0).locator("button")
        right_btns = cols.nth(1).locator("button")
        for i in range(left_btns.count()):
            sv_text = left_btns.nth(i).inner_text().strip()
            expected_en = SV_TO_EN[sv_text]
            left_btns.nth(i).click()
            for j in range(right_btns.count()):
                if right_btns.nth(j).inner_text().strip() == expected_en:
                    right_btns.nth(j).click()
                    break
            page.wait_for_timeout(40)
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return False

    # Type Answer
    if heading in ("Type this in Swedish", "Complete the Swedish sentence"):
        prompt_en = page.locator("main p").first.inner_text().strip()
        inp = page.get_by_label("Your Swedish answer")
        if deliberate_mistake:
            inp.fill("zzzzz")
            inp.press("Enter")
            page.get_by_text("Correct solution:").wait_for(timeout=5000)
            inp.press("Enter")
            return True
        if heading == "Type this in Swedish":
            answer = EN_TO_SV[prompt_en]
        else:
            cloze_p = page.locator("main p").nth(1).inner_text().strip()
            before_after = cloze_p.split("____")
            before = before_after[0]
            after = before_after[1] if len(before_after) > 1 else ""
            candidates = CHUNK_EN_TO_SV_LIST[prompt_en]
            full_sv = next(
                (
                    c
                    for c in candidates
                    if c.startswith(before)
                    and c.endswith(after)
                    and len(c) > len(before) + len(after)
                ),
                candidates[0],
            )
            answer = full_sv[len(before) : len(full_sv) - len(after)]
        inp.fill(answer)
        inp.press("Enter")
        page.locator('[role="status"]').wait_for(timeout=5000)
        inp.press("Enter")
        return False

    raise AssertionError(f"Unrecognized exercise heading: {heading}")


def run_phase3b_verification() -> None:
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
                "response",
                lambda resp: failed_requests.append(f"{resp.status} {resp.url}")
                if resp.status >= 400
                else None,
            )

            # 1. Tab Swipes + Edge Deadzone Guard (Dark Mode)
            page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=10000)
            assert_no_raw_i18n_keys(page, "Learn EN")

            # Edge deadzone swipe (starts at x=12 < 24px) must NOT switch tab
            dispatch_horizontal_swipe(page, start_x=12, end_x=220)
            page.wait_for_timeout(200)
            assert page.url.endswith("#/") or page.url.endswith("#"), (
                f"Edge swipe leaked tab navigation: {page.url}"
            )

            # Valid horizontal swipes: Learn -> Review -> Words -> Profile -> Learn
            dispatch_horizontal_swipe(page, start_x=320, end_x=90)
            page.get_by_text("Spaced Repetition Hub").wait_for(timeout=4000)
            dispatch_horizontal_swipe(page, start_x=320, end_x=90)
            page.get_by_text("Word Bank").wait_for(timeout=4000)
            dispatch_horizontal_swipe(page, start_x=320, end_x=90)
            page.get_by_text("Learner Profile").wait_for(timeout=4000)
            dispatch_horizontal_swipe(page, start_x=90, end_x=320)
            page.get_by_text("Word Bank").wait_for(timeout=4000)
            dispatch_horizontal_swipe(page, start_x=90, end_x=320)
            page.get_by_text("Spaced Repetition Hub").wait_for(timeout=4000)
            dispatch_horizontal_swipe(page, start_x=90, end_x=320)
            page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=4000)

            # 2. Explore / Preview Mode (non-destructive preview on a locked node)
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Explore On").click()
            page.get_by_role("link", name="Learn").click()
            page.get_by_text("Explore Mode active").wait_for(timeout=4000)

            page.get_by_role("button", name="Pronouns & People — Preview").click()
            preview_dlg = page.locator("dialog[open]")
            preview_dlg.get_by_text("Preview Mode").wait_for(timeout=4000)
            preview_dlg.get_by_role("button", name="Start Preview").click()
            page.get_by_text("Preview Mode").wait_for(timeout=5000)

            guard = 0
            while guard < 20:
                if page.get_by_text("Preview Complete!").count() > 0:
                    break
                solve_current_exercise(page)
                guard += 1
                page.wait_for_timeout(120)
            page.get_by_text("Preview Complete!").wait_for(timeout=5000)
            page.get_by_role("button", name="Continue").click()

            # Verify Explore Preview made 0 DB mutations
            preview_idb = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['lessonProgress', 'userStats'], 'readonly');
                      const out = {};
                      tx.objectStore('lessonProgress').get('sec1-unit1-node2').onsuccess = (e) => { out.node2 = e.target.result; };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => { out.stats = e.target.result; };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert preview_idb["node2"]["status"] == "locked"
            assert preview_idb["stats"]["totalXp"] == 0

            # Turn off Explore Mode
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Explore Off").click()
            page.get_by_role("link", name="Learn").click()

            # 3. 3-Step Node (Step 1/3 with 2 mistakes + Mistakes Review Progress Bar Fix + Tile Flight)
            page.get_by_role("button", name="First Greetings — START").click()
            step1_dlg = page.locator("dialog[open]")
            step1_dlg.get_by_text("Step 1 of 3").wait_for(timeout=4000)
            step1_dlg.get_by_role("button", name="Start Lesson").click()
            page.get_by_role("button", name="Exit lesson").wait_for(timeout=8000)

            mistakes_made = 0
            verified_tile_flight = False
            guard = 0
            while guard < 20:
                if page.get_by_text("Let's review the exercises you missed!").count() > 0:
                    break
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                h = page.locator("main h1").first.inner_text().strip()
                want_miss = (
                    mistakes_made < 2
                    and h in ("Select the English meaning", "Select the Swedish translation")
                )
                want_tile_check = (
                    not verified_tile_flight
                    and h in ("Translate this sentence to English", "Build this sentence in Swedish")
                )
                if solve_current_exercise(page, deliberate_mistake=want_miss, verify_tile_flight=want_tile_check):
                    mistakes_made += 1
                if want_tile_check:
                    verified_tile_flight = True
                guard += 1
                page.wait_for_timeout(120)

            assert mistakes_made == 2, f"Expected 2 deliberate mistakes, got {mistakes_made}"
            assert verified_tile_flight, "Did not verify Tile Flight in Step 1"
            page.get_by_role("button", name="Review Mistakes").click()

            # In Mistakes Review: verify progress bar stays 0 -> 2 (never inflates or duplicates)
            pb = page.get_by_role("progressbar", name="Lesson progress")
            assert pb.get_attribute("aria-valuemax") == "2"
            assert pb.get_attribute("aria-valuenow") == "0"
            # Re-miss first retry -> aria-valuemax MUST stay "2" and valuenow MUST stay "0"
            solve_current_exercise(page, deliberate_mistake=True)
            assert pb.get_attribute("aria-valuemax") == "2"
            assert pb.get_attribute("aria-valuenow") == "0"

            retry_guard = 0
            while retry_guard < 8:
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                solve_current_exercise(page, deliberate_mistake=False)
                retry_guard += 1
                page.wait_for_timeout(120)

            page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
            page.get_by_role("button", name="Continue").click()
            page.get_by_text("Step 1/3").wait_for(timeout=5000)

            # Complete Step 2/3 & Step 3/3 (verifying NO intro cards on Steps 2 & 3)
            for step_num in (2, 3):
                page.get_by_role("button", name="First Greetings — START").click()
                dlg = page.locator("dialog[open]")
                dlg.get_by_text(f"Step {step_num} of 3").wait_for(timeout=4000)
                dlg.get_by_role("button", name=f"Continue Step {step_num}/3").click()
                page.get_by_role("button", name="Exit lesson").wait_for(timeout=8000)
                g = 0
                while g < 20:
                    if page.get_by_text("Lesson Complete!").count() > 0:
                        break
                    assert page.get_by_text("New Word", exact=True).count() == 0, (
                        f"Step {step_num} must skip Intro cards"
                    )
                    solve_current_exercise(page, deliberate_mistake=False)
                    g += 1
                    page.wait_for_timeout(120)
                page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
                page.get_by_role("button", name="Continue").click()
                if step_num == 2:
                    page.get_by_text("Step 2/3").wait_for(timeout=5000)

            page.get_by_role("button", name="First Greetings — Completed").wait_for(timeout=5000)
            page.get_by_role("button", name="Pronouns & People — START").wait_for(timeout=5000)

            # 4. Profile: Daily XP Goal (20 XP), Interactive Heatmap, Light Mode & EN/RU Switcher
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Light Mode").click()
            page.get_by_role("button", name="20 XP").click()
            page.get_by_text("/ 20 XP").wait_for(timeout=4000)

            # Tap an earlier heatmap cell (index 0) and verify tooltip updates
            cells = page.locator('[role="gridcell"]')
            assert cells.count() == 49
            first_label = cells.nth(0).get_attribute("aria-label") or ""
            cells.nth(0).click()
            assert page.get_by_test_id("heatmap-tooltip").inner_text().strip() == first_label

            # 5. Review: Daily Solo Quests + 7-Day FSRS Forecast (Light Mode EN)
            page.get_by_role("link", name="Review").click()
            page.get_by_text("Daily Solo Quests").wait_for(timeout=4000)
            page.get_by_text("2/3 complete").wait_for(timeout=4000)
            page.get_by_role("button", name="Memory Statistics", exact=False).click()
            page.get_by_text("7-Day FSRS Forecast").wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Review Light Quests Forecast")
            assert_tap_targets(page, "Review Light Quests Forecast")
            page.screenshot(path=str(SHOT_DIR / "01-review-quests-forecast-light.png"))

            # 6. Switch to Russian (RU) and verify all tabs + Visual Grammar + 0 raw keys
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Русский").click()
            page.get_by_text("Профиль ученика").wait_for(timeout=4000)
            page.get_by_text("Дневная цель XP").wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Profile RU Light")
            assert_tap_targets(page, "Profile RU Light")
            assert_no_raw_i18n_keys(page, "Profile RU")
            page.screenshot(path=str(SHOT_DIR / "02-profile-ru-light.png"))

            page.get_by_role("link", name="Повтор").click()
            page.get_by_text("Ежедневные квесты").wait_for(timeout=4000)
            page.get_by_text("Прогноз FSRS на 7 дней").wait_for(timeout=4000)
            assert_no_raw_i18n_keys(page, "Review RU")

            page.get_by_role("link", name="Слова").click()
            page.get_by_text("Словарь").wait_for(timeout=4000)
            assert_no_raw_i18n_keys(page, "Words RU")

            page.get_by_role("link", name="Учить").click()
            page.get_by_text("Раздел 1: A1 Базовый уровень").first.wait_for(timeout=4000)
            assert_no_raw_i18n_keys(page, "Learn RU")
            page.get_by_role("button", name="Справочник — Basics, Greetings & Pronouns").click()
            ru_guide = page.locator("dialog[open]")
            ru_guide.get_by_text("Наглядная грамматика").wait_for(timeout=4000)
            ru_guide.get_by_text("Глагол всегда на 2-м месте").wait_for(timeout=4000)
            assert_no_raw_i18n_keys(page, "Guidebook RU")
            ru_guide.get_by_role("button", name="Назад к пути").last.click()

            # Switch back to EN cleanly
            page.get_by_role("link", name="Профиль").click()
            page.get_by_role("button", name="English").click()
            page.get_by_text("Learner Profile").wait_for(timeout=4000)

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        print(
            f"PHASE 3B MOBILE VERIFICATION PASSED! "
            f"console_errors=0, page_errors=0, overflow=0, dark+light+RU=OK, screenshots={SHOT_DIR}"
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
    run_phase3b_verification()
    sys.exit(0)
