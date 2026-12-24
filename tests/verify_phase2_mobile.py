"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 2."""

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
PORT = 4181
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase2-verify"

CURRICULUM = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-starter.json").read_text(
        encoding="utf-8"
    )
)
A0_CURRICULUM = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a0-alphabet.json").read_text(
        encoding="utf-8"
    )
)
A1_EXPANSION = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-expansion.json").read_text(
        encoding="utf-8"
    )
)
LEXEMES = CURRICULUM["lexemes"] + A1_EXPANSION["lexemes"] + A0_CURRICULUM["lexemes"]
SV_TO_EN = {l["sv"]: l["en"] for l in LEXEMES}
EN_TO_SV = {l["en"]: l["sv"] for l in LEXEMES}
AUDIO_TO_SV: dict[str, str] = {}
CHUNK_SV_TO_EN: dict[str, str] = {}
CHUNK_EN_TO_SV_LIST: dict[str, list[str]] = {}
for lex in LEXEMES:
    AUDIO_TO_SV[lex["audioFile"]] = lex["sv"]
    for ch in lex["chunks"]:
        AUDIO_TO_SV[ch["audioFile"]] = ch["sv"]
        CHUNK_SV_TO_EN[ch["sv"]] = ch["en"]
        CHUNK_EN_TO_SV_LIST.setdefault(ch["en"], []).append(ch["sv"])

EDGE_PUNCT_RE = re.compile(r'^[.,!?;:"\'()—–-]+|[.,!?;:"\'()—–-]+$')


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
            time.sleep(0.3)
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


def solve_current_exercise(
    page: Page,
    mp3_history: list[str],
    make_deliberate_mistake: bool,
    screenshot_prefix: str | None = None,
    double_misclick_match: bool = False,
    test_accent_tip: bool = False,
) -> tuple[bool, bool]:
    """Solve (or deliberately miss once) the currently visible exercise.

    Returns (advanced_to_next, made_mistake).
    """
    heading_text = page.locator("main h1").first.inner_text().strip()
    assert_no_horizontal_overflow(page, f"exercise:{heading_text}")
    assert_tap_targets(page, f"exercise:{heading_text}")

    # 1. Intro Card
    if page.get_by_text("New Word", exact=True).count() > 0:
        if screenshot_prefix:
            page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-intro.png"))
        page.get_by_role("button", name="Got it").click()
        return True, False

    # 2. Multiple Choice
    if heading_text in (
        "Select the English meaning",
        "Select the Swedish translation",
    ):
        prompt = page.locator("main p").first.inner_text().strip()
        expected = (
            SV_TO_EN[prompt]
            if heading_text == "Select the English meaning"
            else EN_TO_SV[prompt]
        )
        radios = page.locator('[role="radio"]')
        count = radios.count()
        assert count == 4, f"Expected 4 options, got {count}"

        chosen_idx = 0
        if make_deliberate_mistake:
            for i in range(count):
                opt_text = radios.nth(i).locator("span").nth(1).inner_text().strip()
                if opt_text != expected:
                    chosen_idx = i
                    break
        else:
            for i in range(count):
                opt_text = radios.nth(i).locator("span").nth(1).inner_text().strip()
                if opt_text == expected:
                    chosen_idx = i
                    break

        radios.nth(chosen_idx).click()
        page.get_by_role("button", name="Check", exact=True).click()
        if make_deliberate_mistake:
            page.get_by_text("Correct solution:").wait_for(timeout=5000)
            if screenshot_prefix:
                page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-coral-drawer.png"))
            page.get_by_role("button", name="Got it").click()
            return True, True
        else:
            page.locator('[role="status"]').wait_for(timeout=5000)
            page.get_by_role("button", name="Continue").click()
            return True, False

    # 3. Tile Assembly
    if heading_text in (
        "Translate this sentence to English",
        "Build this sentence in Swedish",
    ):
        prompt = page.locator("main p").first.inner_text().strip()
        if heading_text == "Translate this sentence to English":
            target_sentence = CHUNK_SV_TO_EN[prompt]
        else:
            candidates = CHUNK_EN_TO_SV_LIST[prompt]
            target_sentence = candidates[0]
            if len(candidates) > 1:
                for cand in candidates:
                    toks = tokenize(cand)
                    if all(
                        page.locator(f'button[aria-label="Add {t}"]').count() > 0
                        for t in toks
                    ):
                        target_sentence = cand
                        break
        tokens = tokenize(target_sentence)
        for tok in tokens:
            btn = page.locator(f'button[aria-label="Add {tok}"]').first
            btn.click()
        if screenshot_prefix:
            page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-tiles.png"))
        page.get_by_role("button", name="Check", exact=True).click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return True, False

    # 4. Listening
    if heading_text in ("What did you hear?", "Tap what you hear"):
        # Trigger slow 0.72x playback to verify audio interaction (and reliably capture URL even if cached)
        page.get_by_role("button", name="Play slowly 0.72x").click()
        page.wait_for_timeout(150)
        last_audio_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
        last_mp3 = (
            last_audio_src.split("/")[-1].split("?")[0]
            if last_audio_src
            else mp3_history[-1]
        )
        expected_sv = AUDIO_TO_SV[last_mp3]

        if heading_text == "What did you hear?":
            radios = page.locator('[role="radio"]')
            for i in range(radios.count()):
                opt_text = radios.nth(i).locator("span").nth(1).inner_text().strip()
                if opt_text == expected_sv:
                    radios.nth(i).click()
                    break
        else:
            for tok in tokenize(expected_sv):
                page.locator(f'button[aria-label="Add {tok}"]').first.click()

        if screenshot_prefix:
            page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-listening.png"))
        page.get_by_role("button", name="Check", exact=True).click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return True, False

    # 5. Match Pairs
    if heading_text == "Tap the matching pairs":
        cols = page.locator("main .grid.grid-cols-2 > div")
        left_btns = cols.nth(0).locator("button")
        right_btns = cols.nth(1).locator("button")
        total = left_btns.count()
        assert 4 <= total <= 5, f"Expected 4-5 pairs, got {total}"

        if double_misclick_match:
            # Deliberately mismatch left[0] TWICE with a wrong right item to verify Edge Case 2
            sv0 = left_btns.nth(0).inner_text().strip()
            expected_en0 = SV_TO_EN[sv0]
            wrong_j = next(
                j
                for j in range(right_btns.count())
                if right_btns.nth(j).inner_text().strip() != expected_en0
            )
            for _ in range(2):
                left_btns.nth(0).click()
                right_btns.nth(wrong_j).click()
                page.wait_for_timeout(560)

        for i in range(total):
            sv_text = left_btns.nth(i).inner_text().strip()
            expected_en = SV_TO_EN[sv_text]
            left_btns.nth(i).click()
            for j in range(right_btns.count()):
                if right_btns.nth(j).inner_text().strip() == expected_en:
                    right_btns.nth(j).click()
                    break
            page.wait_for_timeout(60)
        page.locator('[role="status"]').wait_for(timeout=5000)
        if screenshot_prefix:
            page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-match-pairs.png"))
        page.get_by_role("button", name="Continue").click()
        return True, False

    # 6. Type Answer
    if heading_text in ("Type this in Swedish", "Complete the Swedish sentence"):
        prompt_en = page.locator("main p").first.inner_text().strip()
        inp = page.get_by_label("Your Swedish answer")

        if heading_text == "Type this in Swedish":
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
                    if c.startswith(before) and c.endswith(after) and len(c) > len(before) + len(after)
                ),
                candidates[0],
            )
            answer = full_sv[len(before) : len(full_sv) - len(after)]

        # Verify Edge Case 4: å/ä/ö quick-insert preserves focus, inserts at cursor mid-word, and doesn't jump caret backwards
        inp.fill("ab")
        inp.evaluate("el => { el.focus(); el.setSelectionRange(1, 1); }")
        page.get_by_role("button", name="Insert Swedish letter å").click()
        inp.type("c")
        mid_state = page.evaluate(
            "() => ({ tag: document.activeElement?.tagName, val: document.activeElement?.value })"
        )
        assert mid_state == {"tag": "INPUT", "val": "aåcb"}, (
            f"Quick-insert å lost focus or jumped caret: {mid_state}"
        )

        # Clear and enter the real answer (using quick-insert buttons for å/ä/ö or folded ASCII if testing accent tip)
        inp.fill("")
        if test_accent_tip:
            folded = (
                answer.replace("å", "a")
                .replace("ä", "a")
                .replace("ö", "o")
                .replace("Å", "A")
                .replace("Ä", "A")
                .replace("Ö", "O")
            )
            inp.type(folded)
        else:
            for ch in answer:
                if ch in ("å", "ä", "ö"):
                    page.get_by_role("button", name=f"Insert Swedish letter {ch}").click()
                else:
                    inp.type(ch)

        if screenshot_prefix:
            page.screenshot(path=str(SHOT_DIR / f"{screenshot_prefix}-type-answer.png"))

        # Verify Enter submits answer, then Enter advances drawer
        inp.press("Enter")
        status = page.locator('[role="status"]')
        status.wait_for(timeout=5000)
        if test_accent_tip and any(c in answer.lower() for c in ("å", "ä", "ö")):
            assert "Watch the accents" in status.inner_text(), (
                f"Expected accent tip in feedback drawer, got: {status.inner_text()}"
            )
        inp.press("Enter")
        return True, False

    raise AssertionError(f"Unrecognized exercise heading: {heading_text}")


def run_phase2_verification() -> None:
    SHOT_DIR.mkdir(parents=True, exist_ok=True)
    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    server = subprocess.Popen(
        [npm_cmd, "run", "preview", "--", "--host", "127.0.0.1", "--port", str(PORT)],
        cwd=str(REPO_ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        wait_for_server(BASE_URL)
        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_requests: list[str] = []
        mp3_history: list[str] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 390, "height": 844})
            context.add_init_script(
                """(() => {
                  const origPlay = HTMLMediaElement.prototype.play;
                  HTMLMediaElement.prototype.play = function(...args) {
                    if (this.src) {
                      window.__lastPlayedAudioSrc = this.src;
                    }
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
                lambda resp: (
                    mp3_history.append(resp.url.split("/")[-1].split("?")[0])
                    if ".mp3" in resp.url
                    else None,
                    failed_requests.append(f"{resp.status} {resp.url}")
                    if resp.status >= 400
                    else None,
                ),
            )

            # 1. Start Lesson 1 from LearnPage -> LessonPreviewModal -> /lesson/sec1-unit1-node1
            page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            page.get_by_role("button", name="First Greetings — START").click()
            preview_dialog = page.locator("dialog[open]")
            preview_dialog.get_by_role("button", name="Start Lesson").click()
            page.get_by_role("button", name="Exit lesson").wait_for(timeout=10000)
            assert page.locator('nav[aria-label="Primary"]').count() == 0, (
                "BottomNav must not appear in full-screen LessonRunnerPage"
            )

            # 2. Complete Step 1/3 cleanly (testing mid-lesson Exit Confirmation dialog & accent tip)
            tested_exit_dialog = False
            steps = 0
            while steps < 20:
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                if not tested_exit_dialog and steps == 1:
                    page.get_by_role("button", name="Exit lesson").click()
                    exit_dialog = page.locator("dialog[open]")
                    exit_dialog.get_by_text("Quit this lesson?").wait_for(timeout=3000)
                    exit_dialog.get_by_role("button", name="Keep Learning").click()
                    assert page.locator("dialog[open]").count() == 0
                    tested_exit_dialog = True
                solve_current_exercise(
                    page,
                    mp3_history,
                    make_deliberate_mistake=False,
                    screenshot_prefix="01-dark" if steps in (0, 3, 5, 8) else None,
                    test_accent_tip=(steps >= 8),
                )
                steps += 1
                page.wait_for_timeout(120)

            assert tested_exit_dialog, "Expected to verify mid-lesson Exit Confirmation dialog"
            page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
            page.get_by_role("button", name="Continue").click()

            # 3. Verify Node 1 is at Step 1/3, complete Step 2/3 cleanly, then trigger 1 deliberate mistake on Step 3/3
            page.get_by_text("Step 1/3").wait_for(timeout=5000)
            page.get_by_role("button", name="First Greetings — START").click()
            p_dlg = page.locator("dialog[open]")
            p_dlg.get_by_role("button", name="Continue Step 2/3").click()
            page.get_by_role("button", name="Exit lesson").wait_for(timeout=10000)
            guard = 0
            while guard < 20:
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                solve_current_exercise(page, mp3_history, make_deliberate_mistake=False)
                guard += 1
                page.wait_for_timeout(120)
            page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
            page.get_by_role("button", name="Continue").click()

            # Step 3/3 with 1 deliberate mistake -> Mistakes Review pass -> Lesson Complete!
            page.get_by_text("Step 2/3").wait_for(timeout=5000)
            page.get_by_role("button", name="First Greetings — START").click()
            p_dlg = page.locator("dialog[open]")
            p_dlg.get_by_role("button", name="Continue Step 3/3").click()
            page.get_by_role("button", name="Exit lesson").wait_for(timeout=10000)

            made_mistake = False
            step3_guard = 0
            while step3_guard < 20:
                if page.get_by_text("Let's review the exercises you missed!").count() > 0:
                    break
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                heading = page.locator("main h1").first.inner_text().strip()
                should_miss = (
                    not made_mistake
                    and heading
                    in (
                        "Select the English meaning",
                        "Select the Swedish translation",
                    )
                )
                _, missed = solve_current_exercise(
                    page,
                    mp3_history,
                    make_deliberate_mistake=should_miss,
                )
                if missed:
                    made_mistake = True
                step3_guard += 1
                page.wait_for_timeout(120)

            assert made_mistake, "Expected to trigger 1 deliberate mistake in Step 3/3"
            page.get_by_text("Let's review the exercises you missed!").wait_for(
                timeout=5000
            )
            page.screenshot(path=str(SHOT_DIR / "02-mistakes-intro-dark.png"))
            page.get_by_role("button", name="Review Mistakes").click()

            # Complete Mistakes Review pass -> Lesson Complete!
            retry_steps = 0
            while retry_steps < 5:
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                solve_current_exercise(page, mp3_history, make_deliberate_mistake=False)
                retry_steps += 1
                page.wait_for_timeout(120)

            page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
            page.get_by_text("Words Practiced").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Lesson Complete Dark")
            assert_tap_targets(page, "Lesson Complete Dark")
            page.screenshot(path=str(SHOT_DIR / "03-lesson-complete-dark.png"))
            page.get_by_role("button", name="Continue").click()

            page.get_by_role("button", name="First Greetings — Completed").wait_for(
                timeout=5000
            )
            page.get_by_role("button", name="Pronouns & People — START").wait_for(
                timeout=5000
            )

            # Verify Dexie state: XP > 0, Node 1 completed, Node 2 active, >=1 weak/lapsed card
            idb_after_lesson = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['lessonProgress', 'userStats', 'fsrsCards', 'mistakeLogs'], 'readonly');
                      const out = {};
                      tx.objectStore('lessonProgress').getAll().onsuccess = (e) => { out.progress = e.target.result; };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => { out.stats = e.target.result; };
                      tx.objectStore('fsrsCards').getAll().onsuccess = (e) => { out.cards = e.target.result; };
                      tx.objectStore('mistakeLogs').getAll().onsuccess = (e) => { out.mistakes = e.target.result; };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            prog_map = {p["nodeId"]: p for p in idb_after_lesson["progress"]}
            assert prog_map["sec1-unit1-node1"]["status"] == "completed"
            assert prog_map["sec1-unit1-node2"]["status"] == "active"
            assert idb_after_lesson["stats"]["totalXp"] >= 15
            assert len(idb_after_lesson["mistakes"]) == 1, (
                f"Expected exactly 1 mistakeLog (no double-penalty on retry), got {idb_after_lesson['mistakes']}"
            )
            assert any(
                c.get("weakScore", 0) >= 1 or c.get("lapses", 0) >= 1
                for c in idb_after_lesson["cards"]
            )

            # 5. Switch to Light Mode & verify SFX toggle on ProfilePage
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="SFX Off").click()
            page.get_by_role("button", name="SFX On").click()
            page.get_by_role("button", name="Light Mode").click()
            page.wait_for_timeout(150)
            assert not page.evaluate(
                "() => document.documentElement.classList.contains('dark')"
            )
            assert_no_horizontal_overflow(page, "Profile Light SFX")
            assert_tap_targets(page, "Profile Light SFX")

            # 6. Navigate to ReviewPage -> Weak Words Drill (/review/weak-drill) in Light Mode
            page.get_by_role("link", name="Review").click()
            page.get_by_text("1 weak").wait_for(timeout=5000)
            page.get_by_role("button", name="Weak Words Drill 1 weak").click()
            page.get_by_text("Weak Words Drill", exact=True).wait_for(timeout=5000)

            drill_steps = 0
            saw_tile = False
            saw_type = False
            tested_match_dedup = False
            while drill_steps < 15:
                if page.get_by_text("Weak Words Drill Complete!").count() > 0:
                    break
                heading = page.locator("main h1").first.inner_text().strip()
                assert page.get_by_text("New Word", exact=True).count() == 0, (
                    "Weak Words Drill must skip intro cards"
                )
                if heading in (
                    "Translate this sentence to English",
                    "Build this sentence in Swedish",
                ):
                    saw_tile = True
                if heading in (
                    "Type this in Swedish",
                    "Complete the Swedish sentence",
                ):
                    saw_type = True
                do_double_misclick = heading == "Tap the matching pairs" and not tested_match_dedup
                solve_current_exercise(
                    page,
                    mp3_history,
                    make_deliberate_mistake=False,
                    screenshot_prefix="04-light-drill" if drill_steps in (0, 6, 8) else None,
                    double_misclick_match=do_double_misclick,
                )
                if do_double_misclick:
                    tested_match_dedup = True
                drill_steps += 1
                page.wait_for_timeout(120)

            assert saw_tile, "Weak Words Drill did not include tile assembly"
            assert saw_type, "Weak Words Drill did not include type answer"
            assert tested_match_dedup, "Weak Words Drill did not test Match Pairs double-misclick dedup"
            page.get_by_text("Weak Words Drill Complete!").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Weak Drill Complete Light")
            page.screenshot(path=str(SHOT_DIR / "05-weak-drill-complete-light.png"))
            page.get_by_role("button", name="Continue").click()
            page.get_by_text("Spaced Repetition Hub").wait_for(timeout=5000)

            # Verify Edge Case 2 in IndexedDB: Lesson 1 had 1 mistake + Match Pairs double-misclick had at most 1 mistakeLog (total <= 2)
            drill_mistakes_count = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['mistakeLogs'], 'readonly');
                      tx.objectStore('mistakeLogs').count().onsuccess = (e) => resolve(e.target.result);
                      tx.oncomplete = () => db.close();
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert drill_mistakes_count == 2, (
                f"Expected exactly 2 mistakeLogs (1 from Lesson 1 + 1 deduplicated from double-misclick Match Pairs), got {drill_mistakes_count}"
            )

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        print(
            f"PHASE 2 MOBILE VERIFICATION PASSED! "
            f"mp3_requests={len(mp3_history)}, console_errors=0, page_errors=0, "
            f"dark+light=OK, screenshots={SHOT_DIR}"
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
    run_phase2_verification()
    sys.exit(0)
