"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 3A."""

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
PORT = 4183
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase3a-verify"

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
ALL_PAIRS = A1_BUNDLE["minimalPairs"] + A1_EXPANSION["minimalPairs"] + A0_BUNDLE["minimalPairs"]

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

MP_AUDIO_TO_WORD: dict[str, str] = {}
for pair in ALL_PAIRS:
    MP_AUDIO_TO_WORD[pair["audioA"]] = pair["wordA"]
    MP_AUDIO_TO_WORD[pair["audioB"]] = pair["wordB"]

EDGE_PUNCT_RE = re.compile(r'^[.,!?;:"\'()—–-]+|[.,!?;:"\'()—–-]+$')


def tokenize(sentence: str) -> list[str]:
    out: list[str] = []
    for part in sentence.strip().split():
        cleaned = EDGE_PUNCT_RE.sub("", part)
        if cleaned:
            out.append(cleaned)
    return out


def wait_for_server(url: str, timeout_s: float = 25.0) -> None:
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


def introduce_one_char_typo(word: str) -> str:
    """Create a guaranteed 1-char typo for a target word of length >= 4."""
    bare = re.sub(r"^(en|ett|att)\s+", "", word.strip(), flags=re.IGNORECASE)
    if len(bare) < 4:
        return word
    # Swap or replace char at index 2 so it isn't equal to original or simple accent-fold
    chars = list(bare)
    chars[2] = "q" if chars[2].lower() != "q" else "z"
    prefix = word[: len(word) - len(bare)]
    return prefix + "".join(chars)


def verify_match_pairs_alignment(page: Page) -> None:
    rows = page.evaluate(
        """() => {
          const cols = document.querySelectorAll('main .grid.grid-cols-2 > div');
          if (cols.length !== 2) return null;
          const left = [...cols[0].querySelectorAll('button')];
          const right = [...cols[1].querySelectorAll('button')];
          if (left.length !== right.length || left.length === 0) return null;
          return left.map((lBtn, idx) => {
            const lRect = lBtn.getBoundingClientRect();
            const rRect = right[idx].getBoundingClientRect();
            return {
              idx,
              lY: lRect.y,
              rY: rRect.y,
              lH: lRect.height,
              rH: rRect.height,
            };
          });
        }"""
    )
    assert rows is not None, "Could not measure Match Pairs grid columns"
    for row in rows:
        assert abs(row["lY"] - row["rY"]) <= 1.5, f"Row {row['idx']} Y drift: {row}"
        assert abs(row["lH"] - row["rH"]) <= 1.5, f"Row {row['idx']} height drift: {row}"


def solve_exercise_with_phase3a_checks(
    page: Page,
    flags: dict[str, bool],
) -> None:
    heading = page.locator("main h1").first.inner_text().strip()
    assert_no_horizontal_overflow(page, f"exercise:{heading}")
    assert_tap_targets(page, f"exercise:{heading}")

    # Intro
    if page.get_by_text("New Word", exact=True).count() > 0:
        page.get_by_role("button", name="Got it").click()
        return

    # Multiple Choice
    if heading in ("Select the English meaning", "Select the Swedish translation"):
        prompt = page.locator("main p").first.inner_text().strip()
        expected = SV_TO_EN[prompt] if heading == "Select the English meaning" else EN_TO_SV[prompt]
        radios = page.locator('[role="radio"]')

        # Verify EN -> SV tap-to-speak even on a wrong Swedish distractor
        if heading == "Select the Swedish translation" and not flags["mc_tap_audio"]:
            wrong_idx = next(
                i
                for i in range(radios.count())
                if radios.nth(i).locator("span").nth(1).inner_text().strip() != expected
            )
            before_count = page.evaluate("() => window.__playedAudioUrls.length")
            radios.nth(wrong_idx).click()
            page.wait_for_timeout(140)
            after_count = page.evaluate("() => window.__playedAudioUrls.length")
            assert after_count > before_count, (
                "Tapping wrong Swedish MC option did not trigger tap-to-speak MP3"
            )
            flags["mc_tap_audio"] = True

        correct_idx = next(
            i
            for i in range(radios.count())
            if radios.nth(i).locator("span").nth(1).inner_text().strip() == expected
        )
        radios.nth(correct_idx).click()
        page.get_by_role("button", name="Check").click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return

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
        for idx, tok in enumerate(tokens):
            btn = page.locator(f'button[aria-label="Add {tok}"]').first
            if heading == "Build this sentence in Swedish" and idx == 0 and not flags["tile_tap_audio"]:
                before_count = page.evaluate("() => window.__playedAudioUrls.length")
                btn.click()
                page.wait_for_timeout(140)
                after_count = page.evaluate("() => window.__playedAudioUrls.length")
                assert after_count > before_count, (
                    f"Tapping Swedish word bank tile '{tok}' did not trigger tap-to-speak MP3"
                )
                flags["tile_tap_audio"] = True
            else:
                btn.click()
        page.get_by_role("button", name="Check").click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return

    # Listening
    if heading in ("What did you hear?", "Tap what you hear"):
        page.get_by_role("button", name="Play slowly 0.72x").click()
        page.wait_for_timeout(150)
        last_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
        last_mp3 = last_src.split("/")[-1].split("?")[0]
        expected_sv = AUDIO_TO_SV[last_mp3]
        if heading == "What did you hear?":
            radios = page.locator('[role="radio"]')
            for i in range(radios.count()):
                if radios.nth(i).locator("span").nth(1).inner_text().strip() == expected_sv:
                    radios.nth(i).click()
                    break
        else:
            for tok in tokenize(expected_sv):
                page.locator(f'button[aria-label="Add {tok}"]').first.click()
        page.get_by_role("button", name="Check").click()
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return

    # Match Pairs
    if heading == "Tap the matching pairs":
        verify_match_pairs_alignment(page)
        # Also verify alignment & zero overflow at narrow 360px viewport
        page.set_viewport_size({"width": 360, "height": 800})
        page.wait_for_timeout(80)
        verify_match_pairs_alignment(page)
        assert_no_horizontal_overflow(page, "Match Pairs 360x800")
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(60)
        flags["match_aligned"] = True

        cols = page.locator("main .grid.grid-cols-2 > div")
        left_btns = cols.nth(0).locator("button")
        right_btns = cols.nth(1).locator("button")
        total = left_btns.count()

        before_count = page.evaluate("() => window.__playedAudioUrls.length")
        for i in range(total):
            sv_text = left_btns.nth(i).inner_text().strip()
            expected_en = SV_TO_EN[sv_text]
            left_btns.nth(i).click()
            if i == 0:
                page.wait_for_timeout(120)
                after_count = page.evaluate("() => window.__playedAudioUrls.length")
                assert after_count > before_count, (
                    "Tapping left Swedish tile in Match Pairs did not trigger MP3"
                )
                flags["match_tap_audio"] = True
            for j in range(right_btns.count()):
                if right_btns.nth(j).inner_text().strip() == expected_en:
                    right_btns.nth(j).click()
                    break
            page.wait_for_timeout(50)
        page.locator('[role="status"]').wait_for(timeout=5000)
        page.get_by_role("button", name="Continue").click()
        return

    # Type Answer (test 1-char typo tolerance when bare length >= 4)
    if heading in ("Type this in Swedish", "Complete the Swedish sentence"):
        prompt_en = page.locator("main p").first.inner_text().strip()
        inp = page.get_by_label("Your Swedish answer")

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

        bare_len = len(re.sub(r"^(en|ett|att)\s+", "", answer.strip(), flags=re.IGNORECASE))
        tested_typo = False
        if not flags["typo_tip"] and bare_len >= 4:
            typed_answer = introduce_one_char_typo(answer)
            tested_typo = True
        else:
            typed_answer = answer

        inp.fill(typed_answer)
        inp.press("Enter")
        status = page.locator('[role="status"]')
        status.wait_for(timeout=5000)
        if tested_typo:
            assert "Watch the typo" in status.inner_text(), (
                f"Expected typo tip for '{typed_answer}' -> '{answer}', got: {status.inner_text()}"
            )
            flags["typo_tip"] = True
        inp.press("Enter")
        return

    raise AssertionError(f"Unrecognized exercise heading: {heading}")


def run_phase3a_verification() -> None:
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
        console_errors: list[str] = []
        page_errors: list[str] = []
        failed_requests: list[str] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 390, "height": 844})
            context.add_init_script(
                """(() => {
                  window.__playedAudioUrls = [];
                  const origPlay = HTMLMediaElement.prototype.play;
                  HTMLMediaElement.prototype.play = function(...args) {
                    if (this.src) {
                      window.__lastPlayedAudioSrc = this.src;
                      window.__playedAudioUrls.push(this.src);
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
                lambda resp: failed_requests.append(f"{resp.status} {resp.url}")
                if resp.status >= 400
                else None,
            )

            # 1. Section Switcher + Section A0 + Upgraded Guidebooks (Dark Mode)
            page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=10000)
            assert_no_horizontal_overflow(page, "Learn A1 Dark")
            assert_tap_targets(page, "Learn A1 Dark")

            # Verify Unit 1 Visual Grammar Card
            page.get_by_role(
                "button", name="Guidebook — Basics, Greetings & Pronouns"
            ).click()
            guide = page.locator("dialog[open]")
            guide.get_by_text("Visual Grammar").wait_for(timeout=5000)
            guide.get_by_text("The Verb Always Takes Slot #2").wait_for(timeout=5000)
            guide.get_by_role("button", name="Back to Path").last.click()
            page.wait_for_timeout(150)

            # Switch to Section 0 (A0 Alphabet & Sounds)
            page.get_by_role("button", name="A0", exact=True).click()
            page.get_by_text("Special Vowels (Å, Ä, Ö) & Length").wait_for(timeout=5000)
            page.get_by_text("Soft vs Hard Vowels & Clusters").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Learn A0 Dark")
            assert_tap_targets(page, "Learn A0 Dark")
            page.screenshot(path=str(SHOT_DIR / "01-learn-a0-dark.png"))

            # Open A0 Unit 0.1 Guidebook + Visual Grammar + Audio
            page.get_by_role(
                "button", name="Guidebook — Special Vowels (Å, Ä, Ö) & Length"
            ).click()
            guide_a0 = page.locator("dialog[open]")
            guide_a0.get_by_text("Å, Ä & Ö Are Unique Letters").wait_for(timeout=5000)
            guide_a0.get_by_text("1 Consonant = Long · 2 Consonants = Short").wait_for(
                timeout=5000
            )
            guide_a0.get_by_role("button", name="Play Vi åker båt till ön.").click()
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOT_DIR / "02-guidebook-a0-dark.png"))
            guide_a0.get_by_role("button", name="Back to Path").last.click()
            page.wait_for_timeout(150)

            # 2. Complete A0 Lesson 1 (testing Match Pairs alignment, tap-to-speak, typo tolerance)
            page.get_by_role("button", name="Long vs Short Vowels — START").click()
            page.locator("dialog[open]").get_by_role("button", name="Start Lesson").click()
            page.get_by_role("button", name="Exit lesson").wait_for(timeout=10000)

            flags = {
                "mc_tap_audio": False,
                "tile_tap_audio": False,
                "match_aligned": False,
                "match_tap_audio": False,
                "typo_tip": False,
            }
            steps = 0
            while steps < 20:
                if page.get_by_text("Lesson Complete!").count() > 0:
                    break
                solve_exercise_with_phase3a_checks(page, flags)
                steps += 1
                page.wait_for_timeout(220)

            page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
            assert flags["match_aligned"], "Did not verify Match Pairs alignment"
            assert flags["match_tap_audio"], "Did not verify Match Pairs tap-to-speak"
            assert flags["mc_tap_audio"], "Did not verify MC EN->SV tap-to-speak"
            assert flags["tile_tap_audio"], "Did not verify Tile Assembly tap-to-speak"
            assert flags["typo_tip"], "Did not verify typo tolerance tip"
            page.get_by_role("button", name="Continue").click()
            page.get_by_text("Step 1/3").wait_for(timeout=5000)
            for extra_step in (2, 3):
                page.get_by_role("button", name="Long vs Short Vowels — START").click()
                p_dlg = page.locator("dialog[open]")
                p_dlg.get_by_role("button", name=f"Continue Step {extra_step}/3").click()
                page.get_by_role("button", name="Exit lesson").wait_for(timeout=10000)
                guard = 0
                while guard < 20:
                    if page.get_by_text("Lesson Complete!").count() > 0:
                        break
                    solve_exercise_with_phase3a_checks(page, flags)
                    guard += 1
                    page.wait_for_timeout(180)
                page.get_by_text("Lesson Complete!").wait_for(timeout=5000)
                page.get_by_role("button", name="Continue").click()

            page.get_by_role("button", name="Long vs Short Vowels — Completed").wait_for(
                timeout=5000
            )
            page.get_by_role("button", name="Å, Ä & Ö Vowels — START").wait_for(
                timeout=5000
            )

            # 3. Instant-Rate Anki Flashcards (1-tap rating before Show Answer + tap-to-flip)
            page.get_by_role("link", name="Review").click()
            page.get_by_text("Minimal Pairs Ear Trainer").wait_for(timeout=5000)
            page.get_by_text("28 pairs ready").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Review Dark")
            assert_tap_targets(page, "Review Dark")
            page.screenshot(path=str(SHOT_DIR / "03-review-hub-dark.png"))

            page.get_by_role("button", name="FSRS Flashcards (Anki Mode)").click()
            # Verify 4 FSRS rating buttons AND Show Answer are BOTH visible immediately
            page.get_by_role("button", name="Again").wait_for(timeout=5000)
            page.get_by_role("button", name="Good").wait_for(timeout=5000)
            page.get_by_role("button", name="Show Answer").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Flashcards Instant Dock")
            assert_tap_targets(page, "Flashcards Instant Dock")

            # Card 1: Instant 1-tap grade WITHOUT clicking Show Answer
            page.get_by_role("button", name="Good").click()
            page.get_by_text("2 / 10").wait_for(timeout=5000)

            # Card 2: Tap card surface / Show Answer -> reveals back -> rate Easy
            page.get_by_role("button", name="Show Answer").click()
            page.get_by_text("Natural Phrase Chunks").wait_for(timeout=5000)
            page.get_by_role("button", name="Easy").click()
            page.get_by_text("3 / 10").wait_for(timeout=5000)

            page.get_by_role("button", name="Finish").click()
            page.get_by_text("Session Complete!").wait_for(timeout=5000)
            page.get_by_role("button", name="Done").click()

            # 4. Minimal Pairs Ear Trainer (/review/minimal-pairs) in Light Mode
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Light Mode").click()
            page.wait_for_timeout(150)

            page.get_by_role("link", name="Review").click()
            page.get_by_role("button", name="Train Your Ear").click()
            page.get_by_text("Which Swedish word did you hear?").wait_for(timeout=10000)
            assert page.locator('nav[aria-label="Primary"]').count() == 0
            assert_no_horizontal_overflow(page, "Minimal Pairs Light")
            assert_tap_targets(page, "Minimal Pairs Light")

            for q_idx in range(10):
                page.get_by_role("button", name="Slow 0.72x").click()
                page.wait_for_timeout(140)
                last_src = page.evaluate("() => window.__lastPlayedAudioSrc || ''")
                last_mp3 = last_src.split("/")[-1].split("?")[0]
                target_word = MP_AUDIO_TO_WORD[last_mp3]

                choice_btns = page.locator("main .grid.grid-cols-2 button")
                assert choice_btns.count() == 2
                w0 = choice_btns.nth(0).inner_text().strip()
                w1 = choice_btns.nth(1).inner_text().strip()

                if q_idx == 0:
                    # Deliberate mistake on Q1 to verify coral feedback + IPA + rule
                    wrong_idx = 1 if w0 == target_word else 0
                    choice_btns.nth(wrong_idx).click()
                    page.get_by_text("Listen closely — it was:").wait_for(timeout=5000)
                    page.screenshot(path=str(SHOT_DIR / "04-minimal-pairs-wrong-light.png"))
                    # Verify exit confirmation triggers even on Q1 once an answer was recorded
                    page.get_by_role("button", name="Exit ear trainer").click()
                    mp_exit = page.locator("dialog[open]")
                    mp_exit.get_by_text("Quit ear training?").wait_for(timeout=3000)
                    mp_exit.get_by_role("button", name="Keep Training").click()
                    page.get_by_role("button", name="Got it").click()
                else:
                    correct_idx = 0 if w0 == target_word else 1
                    choice_btns.nth(correct_idx).click()
                    page.get_by_text("Spot on!").wait_for(timeout=5000)
                    if q_idx == 1:
                        page.screenshot(path=str(SHOT_DIR / "05-minimal-pairs-correct-light.png"))
                    page.get_by_role("button", name="Continue").click()
                page.wait_for_timeout(200)

            page.get_by_text("Ear Training Complete!").wait_for(timeout=5000)
            page.get_by_text("90%").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Minimal Pairs Complete Light")
            assert_tap_targets(page, "Minimal Pairs Complete Light")
            page.get_by_role("button", name="Back to Review").click()

            # Verify persisted accuracy appears on ReviewPage card
            page.get_by_text("28 pairs · 90% accuracy").wait_for(timeout=5000)

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        print(
            f"PHASE 3A MOBILE VERIFICATION PASSED! "
            f"console_errors=0, page_errors=0, overflow=0, dark+light=OK, screenshots={SHOT_DIR}"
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
    run_phase3a_verification()
    sys.exit(0)
