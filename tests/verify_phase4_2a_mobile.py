"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 4.2A (Full A1)."""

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
PORT = 4188
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase4-2a-verify"

A0_BUNDLE = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a0-alphabet.json").read_text(encoding="utf-8")
)
A1_STARTER = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-starter.json").read_text(encoding="utf-8")
)
A1_EXPANSION = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-expansion.json").read_text(encoding="utf-8")
)
V2_DRILLS = json.loads(
    (REPO_ROOT / "src/data/curriculum/v2-drills.json").read_text(encoding="utf-8")
)

ALL_LEXEMES = A1_STARTER["lexemes"] + A1_EXPANSION["lexemes"] + A0_BUNDLE["lexemes"]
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


def run_phase4_2a_verification() -> None:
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
        mp3_requests: list[tuple[str, int]] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                has_touch=True,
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
                    mp3_requests.append((resp.url, resp.status))
                    if ".mp3" in resp.url
                    else None,
                    failed_requests.append(f"{resp.status} {resp.url}")
                    if resp.status >= 400
                    else None,
                ),
            )

            # 1. LearnPage (Dark EN): Verify all 13 A1 units & 436 words
            page.goto(f"{BASE_URL}/#/learn", wait_until="networkidle")
            page.get_by_text("436 A1 words", exact=False).first.wait_for(timeout=10000)
            unit_sections = page.locator("main section")
            assert unit_sections.count() == 13, (
                f"Expected 13 A1 unit sections, got {unit_sections.count()}"
            )
            page.get_by_text("Sweden, Nature & A1 Capstone").scroll_into_view_if_needed()
            page.get_by_text("Sweden, Nature & A1 Capstone").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Learn 13 Units Dark EN")
            assert_tap_targets(page, "Learn 13 Units Dark EN")
            assert_no_raw_i18n_keys(page, "Learn 13 Units Dark EN")
            page.screenshot(path=str(SHOT_DIR / "01-learn-unit13-dark-en.png"))

            # 2. Switch to Russian + Light Mode and verify bilingual RU Guidebook on Unit 6
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Light Mode").click()
            page.get_by_role("button", name="Русский").click()
            page.get_by_role("link", name="Учить").click()
            page.get_by_text("436 слов A1", exact=False).first.wait_for(timeout=5000)

            gb_btn = page.get_by_role(
                "button", name="Справочник — Numbers, Time & Daily Routine"
            )
            gb_btn.scroll_into_view_if_needed()
            gb_btn.click()
            dlg = page.locator("dialog[open]")
            dlg.wait_for(timeout=5000)
            # Verify Russian visual grammar & guidebook tip + example translation
            dlg.get_by_text("'Halv sju' — это 6:30", exact=False).wait_for(timeout=4000)
            assert_no_horizontal_overflow(page, "Guidebook RU Light Unit 6")
            assert_no_raw_i18n_keys(page, "Guidebook RU Light Unit 6")
            # Play normal + slow MP3 from guidebook
            dlg.locator('button[aria-label^="Озвучить"]').first.click()
            page.wait_for_timeout(150)
            dlg.locator('button[aria-label^="Медленно"]').first.click()
            page.wait_for_timeout(150)
            page.screenshot(path=str(SHOT_DIR / "02-guidebook-ru-light-u6.png"))
            dlg.get_by_role("button", name="Назад к пути").first.click()

            # 3. Enable Explore Mode and preview a lesson step inside new Unit 5
            page.get_by_role("link", name="Профиль").click()
            page.get_by_role("button", name="Обзор вкл.").click()
            page.get_by_role("link", name="Учить").click()
            u5_banner = page.get_by_text("Identity, Work & Everyday Bag")
            u5_banner.scroll_into_view_if_needed()
            u5_section = page.locator("main section").nth(4)
            u5_section.locator("button").nth(1).click()  # node 1 inside unit 5
            preview_dlg = page.locator("dialog[open]")
            preview_dlg.wait_for(timeout=5000)
            preview_dlg.get_by_role("button", name="Начать обзор").click()
            page.get_by_text("Режим обзора", exact=False).wait_for(timeout=8000)
            assert_no_horizontal_overflow(page, "Lesson Preview Unit 5 RU Light")
            page.screenshot(path=str(SHOT_DIR / "03-lesson-u5-preview-ru.png"))
            page.get_by_role("button", name="Выйти из урока").click()
            if page.locator("dialog[open]").count() > 0:
                page.locator("dialog[open]").get_by_role("button", name="Выйти").click()
            page.wait_for_timeout(200)

            # 4. Words Bank shows all 457 lexemes (A0+A1)
            page.get_by_role("link", name="Слова").click()
            page.get_by_text("457 базовых шведских слов", exact=False).wait_for(timeout=6000)
            assert_no_horizontal_overflow(page, "Words 457 RU Light")
            assert_no_raw_i18n_keys(page, "Words 457 RU Light")

            # 5. Review trainers: En/Ett (218 nouns), V2 (40 drills), Minimal Pairs (28 pairs)
            page.get_by_role("link", name="Повтор").click()
            page.get_by_text("28 пар готово", exact=False).wait_for(timeout=5000)
            page.get_by_text("218 существительных", exact=False).wait_for(timeout=5000)
            page.get_by_text("40 заданий V2", exact=False).wait_for(timeout=5000)

            # Launch Minimal Pairs round
            page.get_by_role("button", name="Тренировать слух").click()
            page.get_by_role("button", name="Слушать").wait_for(timeout=6000)
            assert_no_horizontal_overflow(page, "Minimal Pairs RU Light")
            page.get_by_role("button", name="Выйти из тренажёра", exact=True).click()

            # Launch En / Ett Sprint (with Explore Mode active -> full 218 noun pool)
            page.get_by_role("button", name="Блиц 60 сек").click()
            prompt_word = page.get_by_test_id("en-ett-prompt-word").inner_text().strip()
            assert prompt_word in BARE_TO_NOUN, f"Unknown noun in En/Ett: {prompt_word}"
            gender = BARE_TO_NOUN[prompt_word]["gender"]
            page.get_by_role("button", name=gender.upper(), exact=True).click()
            page.get_by_test_id("en-ett-feedback").wait_for(timeout=4000)
            page.get_by_role("button", name="Готово").click()
            page.get_by_role("button", name="Назад в Повтор").click()

            # Launch V2 Trainer
            page.get_by_role("button", name="Старт V2").click()
            page.get_by_text("Перестройте фразу с новым началом").wait_for(timeout=8000)
            neutral_sv = page.locator("main p").first.inner_text().strip()
            assert neutral_sv in V2_BY_NEUTRAL, f"Unknown V2 drill: {neutral_sv}"
            drill = V2_BY_NEUTRAL[neutral_sv]
            for tok in drill["targetTokens"]:
                page.locator(f'button[aria-label="Добавить {tok}"]').first.click()
            page.get_by_role("button", name="Проверить").click()
            page.get_by_test_id("v2-feedback-banner").wait_for(timeout=5000)
            page.screenshot(path=str(SHOT_DIR / "04-v2-ru-light.png"))
            page.get_by_role("button", name="Выйти из тренажёра V2").click()
            if page.locator("dialog[open]").count() > 0:
                page.locator("dialog[open]").get_by_role("button", name="Выйти").click()

            # Restore EN + Dark Mode + Explore off
            page.get_by_role("link", name="Профиль").click()
            page.get_by_role("button", name="Обзор выкл.").click()
            page.get_by_role("button", name="Тёмная тема").click()
            page.get_by_role("button", name="English").click()
            page.get_by_text("Learner Profile").wait_for(timeout=4000)

            browser.close()

        assert not console_errors, f"Console errors: {console_errors}"
        assert not page_errors, f"Page errors: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        assert len(mp3_requests) >= 3, f"Expected >= 3 MP3 requests, got {mp3_requests}"
        assert all(status in (200, 206) for _, status in mp3_requests), (
            f"Non-200/206 MP3 responses: {mp3_requests}"
        )

        print(
            f"PHASE 4.2A MOBILE VERIFICATION PASSED! "
            f"units=13, lexemes=457, mp3_requests={len(mp3_requests)}, "
            f"console_errors=0, page_errors=0, overflow=0, screenshots={SHOT_DIR}"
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
    run_phase4_2a_verification()
    sys.exit(0)
