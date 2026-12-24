"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 4.2B (Full A2 + Mobile UX)."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

from playwright.sync_api import Page, sync_playwright

from helpers.course_counts import A1_WORDS, A2_WORDS, NOUNS, PAIRS, TOTAL_WORDS

REPO_ROOT = Path(__file__).resolve().parents[1]
PORT = 4190
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-phase4-2b-verify"

A0_BUNDLE = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a0-alphabet.json").read_text(encoding="utf-8")
)
A1_STARTER = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-starter.json").read_text(encoding="utf-8")
)
A1_EXPANSION = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a1-expansion.json").read_text(encoding="utf-8")
)
A2_CORE = json.loads(
    (REPO_ROOT / "src/data/curriculum/section-a2-core.json").read_text(encoding="utf-8")
)
V2_DRILLS = json.loads(
    (REPO_ROOT / "src/data/curriculum/v2-drills.json").read_text(encoding="utf-8")
)

ALL_LEXEMES = (
    A1_STARTER["lexemes"]
    + A1_EXPANSION["lexemes"]
    + A2_CORE["lexemes"]
    + A0_BUNDLE["lexemes"]
)
BARE_TO_NOUN: dict[str, dict] = {}
for lex in ALL_LEXEMES:
    if lex.get("gender") in ("en", "ett"):
        bare = re.sub(r"^(en|ett)\s+", "", lex["sv"], flags=re.IGNORECASE).strip()
        BARE_TO_NOUN[bare] = lex

V2_BY_NEUTRAL = {d["neutralSv"]: d for d in V2_DRILLS}
RAW_I18N_KEY_RE = re.compile(
    r"\b(?:learn|review|words|profile|lesson|nav|app)\.[a-zA-Z0-9_]+\b"
)


def wait_for_server(url: str, timeout_s: float = 60.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except (URLError, OSError):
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


def assert_panel_isolation(page: Page, expected_active_path: str, label: str) -> None:
    panels = page.evaluate(
        """() => {
          return [...document.querySelectorAll('[data-tab-panel]')].map((el) => ({
            path: el.getAttribute('data-tab-panel'),
            ariaHidden: el.getAttribute('aria-hidden'),
            inert: Boolean(el.inert),
          }));
        }"""
    )
    assert len(panels) == 4, f"Expected 4 tab panels at {label}, got {panels}"
    for p in panels:
        if p["path"] == expected_active_path:
            assert p["ariaHidden"] is None and not p["inert"], (
                f"Active panel {p['path']} must NOT be aria-hidden/inert at {label}: {p}"
            )
        else:
            assert p["ariaHidden"] == "true" and p["inert"], (
                f"Inactive panel {p['path']} must have aria-hidden='true' and inert at {label}: {p}"
            )


def get_track_translate_x(page: Page) -> float:
    return float(
        page.evaluate(
            """() => {
              const track = document.querySelector('main > div');
              if (!track) throw new Error('Missing MobileShell track element');
              const tf = getComputedStyle(track).transform;
              if (!tf || tf === 'none') return 0;
              return new DOMMatrix(tf).m41;
            }"""
        )
    )


def dispatch_touch(page: Page, event_type: str, x: float, y: float) -> None:
    page.evaluate(
        """({ eventType, x, y }) => {
          const target = document.querySelector('main');
          if (!target) throw new Error('Missing main element');
          const touch = new Touch({
            identifier: 1,
            target,
            clientX: x,
            clientY: y,
            pageX: x,
            pageY: y,
          });
          const activeTouches = (eventType === 'touchend' || eventType === 'touchcancel') ? [] : [touch];
          target.dispatchEvent(new TouchEvent(eventType, {
            bubbles: true,
            cancelable: true,
            touches: activeTouches,
            targetTouches: activeTouches,
            changedTouches: [touch],
          }));
        }""",
        {"eventType": event_type, "x": x, "y": y},
    )


def run_phase4_2b_verification() -> None:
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

            # 1. LearnPage (Dark EN): Compact borderless header, A0|A1|A2 switcher, Dexie verno === 20
            page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=10000)
            assert page.locator("main section").count() == 13, "Expected 13 A1 units initially"

            # Verify Dexie native IndexedDB verno === 20
            idb_verno = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const v = req.result.version;
                      req.result.close();
                      resolve(v);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert idb_verno == 20, f"Expected Dexie native IDB verno === 20, got {idb_verno}"

            # Compact borderless TopBar checks
            header_metrics = page.evaluate(
                """() => {
                  const header = document.querySelector('header');
                  const hRect = header.getBoundingClientRect();
                  const flagSvg = header.querySelector('svg');
                  const strokeRects = flagSvg ? [...flagSvg.querySelectorAll('rect[stroke]')] : [];
                  const cefrSpan = [...header.querySelectorAll('span')].find((s) => /^(A0|A1|A2|B1)$/.test(s.innerText.trim()));
                  const cefrBorder = cefrSpan ? getComputedStyle(cefrSpan).borderTopWidth : null;
                  return {
                    height: hRect.height,
                    flagStrokeCount: strokeRects.length,
                    cefrBorder,
                  };
                }"""
            )
            assert header_metrics["height"] <= 48, (
                f"Expected compact TopBar height <= 48px, got {header_metrics['height']}"
            )
            assert header_metrics["flagStrokeCount"] == 0, (
                f"Expected borderless SwedishFlagIcon, found stroke rects: {header_metrics}"
            )
            assert header_metrics["cefrBorder"] == "0px", (
                f"Expected borderless CEFR badge, got {header_metrics['cefrBorder']}"
            )

            assert_no_horizontal_overflow(page, "Learn Dark EN")
            assert_tap_targets(page, "Learn Dark EN")
            assert_no_raw_i18n_keys(page, "Learn Dark EN")
            assert_panel_isolation(page, "/", "Learn Dark EN")

            # Switch A0 | A1 | A2 -> A2 (sec2: 10 units + A2 guidebook + visual grammar cards)
            page.get_by_role("button", name="A2", exact=True).click()
            page.get_by_text(f"{A2_WORDS} A2 words", exact=False).first.wait_for(timeout=5000)
            a2_unit_count = page.locator("main section").count()
            assert a2_unit_count == 10, f"Expected 10 A2 units in sec2, got {a2_unit_count}"
            assert_no_horizontal_overflow(page, "Learn A2 Dark EN")
            assert_tap_targets(page, "Learn A2 Dark EN")

            # Open sec2-unit2 Guidebook & verify BIFF visual grammar card
            sec2_u2 = page.locator("main section").nth(1)
            sec2_u2.scroll_into_view_if_needed()
            sec2_u2.get_by_role("button", name="Guidebook", exact=False).click()
            gb_dlg = page.locator("dialog[open]")
            gb_dlg.wait_for(timeout=5000)
            gb_dlg.get_by_text("In Subordinate Clauses, 'inte' Moves BEFORE the Verb").wait_for(
                timeout=4000
            )
            gb_dlg.locator('button[aria-label^="Play "]').first.click()
            page.wait_for_timeout(120)
            assert_no_horizontal_overflow(page, "A2 Guidebook Dark EN")
            page.screenshot(path=str(SHOT_DIR / "01-a2-guidebook-dark-en.png"))
            gb_dlg.get_by_role("button", name="Back to Path").first.click()

            # Switch back to A1 before swipe test
            page.get_by_role("button", name="A1", exact=True).click()
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=5000)

            # 2. Live 1:1 Swipe Pager: touchstart -> touchmove (20, 60, 120px) BEFORE touchend
            x0 = get_track_translate_x(page)
            dispatch_touch(page, "touchstart", 300, 420)
            move_xs: list[float] = []
            for step_dx in (20, 60, 120):
                dispatch_touch(page, "touchmove", 300 - step_dx, 420)
                move_xs.append(get_track_translate_x(page))
            assert move_xs[0] < x0 and move_xs[1] < move_xs[0] and move_xs[2] < move_xs[1], (
                f"Expected live translate3d shift during touchmove before touchend, got x0={x0}, steps={move_xs}"
            )
            assert round(move_xs[2] - x0) == -120, (
                f"Expected ~-120px live drag offset, got {move_xs[2] - x0}"
            )
            dispatch_touch(page, "touchend", 180, 420)
            page.get_by_text("Spaced Repetition Hub").wait_for(timeout=5000)
            page.wait_for_timeout(280)
            assert_panel_isolation(page, "/review", "After swipe to Review")

            # Vertical scroll gesture (dy=120, dx=8) MUST NOT shift horizontal translate3d
            settled_review_x = get_track_translate_x(page)
            dispatch_touch(page, "touchstart", 200, 300)
            dispatch_touch(page, "touchmove", 202, 330)
            dispatch_touch(page, "touchmove", 205, 375)
            dispatch_touch(page, "touchmove", 208, 420)
            during_vscroll_x = get_track_translate_x(page)
            assert abs(during_vscroll_x - settled_review_x) < 1.0, (
                f"Vertical scroll shifted horizontal track: {settled_review_x} -> {during_vscroll_x}"
            )
            dispatch_touch(page, "touchend", 208, 420)
            page.wait_for_timeout(100)
            assert_panel_isolation(page, "/review", "After vertical scroll on Review")

            # 3. ReviewPage: 2x2 grid + default-collapsed Memory Statistics accordion + 1-line hints
            assert page.locator('[data-tab-panel="/review"] .grid.grid-cols-2 > div').count() == 4, (
                "Expected 4 trainer cards in 2x2 grid on ReviewPage"
            )
            assert_no_horizontal_overflow(page, "Review Dark EN")
            assert_tap_targets(page, "Review Dark EN")
            assert_no_raw_i18n_keys(page, "Review Dark EN")

            acc_btn = page.get_by_role("button", name="Memory Statistics", exact=False)
            assert acc_btn.get_attribute("aria-expanded") == "false", (
                "Memory Statistics accordion must be collapsed by default"
            )
            acc_btn.click()
            assert acc_btn.get_attribute("aria-expanded") == "true"
            page.get_by_text("7-Day FSRS Forecast").wait_for(timeout=3000)
            page.get_by_text("Memory Distribution").wait_for(timeout=3000)
            page.get_by_text("4-Button FSRS Recall Scale").wait_for(timeout=3000)
            page.get_by_text("Daily review load projected from your current FSRS memory stability.").wait_for(timeout=3000)
            page.get_by_text("How your vocabulary is split across New, Learning, Weak, and Mastered stages.").wait_for(timeout=3000)
            page.get_by_text("Rate honestly in Flashcards — FSRS schedules the next interval for each button.").wait_for(timeout=3000)
            page.screenshot(path=str(SHOT_DIR / "02-review-accordion-dark-en.png"))

            # BottomNav click switching across Words & Profile
            page.get_by_role("link", name="Words").click()
            page.get_by_text(f"{TOTAL_WORDS} Swedish A0–A2 core words", exact=False).wait_for(timeout=5000)
            assert_panel_isolation(page, "/words", "Words Dark EN")
            assert_no_horizontal_overflow(page, "Words Dark EN")
            assert_tap_targets(page, "Words Dark EN")
            assert_no_raw_i18n_keys(page, "Words Dark EN")

            # 4. ProfilePage: Preview Cloud Sync email seam + EN/RU button overflow check
            page.evaluate(
                "() => sessionStorage.setItem('__svenskaduo_preview_cloud_email', 'test@svenskaduo.app')"
            )
            page.goto(f"{BASE_URL}/#/profile", wait_until="networkidle")
            page.reload(wait_until="networkidle")
            page.get_by_text("test@svenskaduo.app", exact=False).wait_for(timeout=5000)
            sync_now_en = page.get_by_role("button", name="Sync Now", exact=True)
            sync_now_en.wait_for(timeout=4000)
            assert_panel_isolation(page, "/profile", "Profile Dark EN")
            assert_no_horizontal_overflow(page, "Profile Dark EN")
            assert_tap_targets(page, "Profile Dark EN")
            assert_no_raw_i18n_keys(page, "Profile Dark EN")

            # Verify zero text truncation/overflow on Cloud Sync & Backup buttons in EN
            en_btn_overflows = page.evaluate(
                """() => {
                  const cards = [...document.querySelectorAll('[data-tab-panel="/profile"] .grid.grid-cols-2 button')];
                  return cards
                    .filter((b) => b.getBoundingClientRect().width > 0)
                    .map((b) => ({
                      text: b.innerText.trim(),
                      scrollWidth: b.scrollWidth,
                      clientWidth: b.clientWidth,
                    }))
                    .filter((m) => m.scrollWidth > m.clientWidth + 1);
                }"""
            )
            assert not en_btn_overflows, f"Button overflow in Profile EN: {en_btn_overflows}"

            # Switch to Light Mode + Russian (RU) and verify "Обновить" + all 4 tabs
            page.get_by_role("button", name="Light Mode").click()
            page.get_by_role("button", name="Русский").click()
            sync_now_ru = page.get_by_role("button", name="Обновить", exact=True)
            sync_now_ru.wait_for(timeout=5000)
            sync_metrics = sync_now_ru.evaluate(
                "el => ({ scrollWidth: el.scrollWidth, clientWidth: el.clientWidth, visible: el.offsetParent !== null })"
            )
            assert sync_metrics["visible"], "Expected 'Обновить' button to be visible"
            assert sync_metrics["scrollWidth"] <= sync_metrics["clientWidth"] + 1, (
                f"'Обновить' button overflowed: {sync_metrics}"
            )
            ru_btn_overflows = page.evaluate(
                """() => {
                  const cards = [...document.querySelectorAll('[data-tab-panel="/profile"] .grid.grid-cols-2 button')];
                  return cards
                    .filter((b) => b.getBoundingClientRect().width > 0)
                    .map((b) => ({
                      text: b.innerText.trim(),
                      scrollWidth: b.scrollWidth,
                      clientWidth: b.clientWidth,
                    }))
                    .filter((m) => m.scrollWidth > m.clientWidth + 1);
                }"""
            )
            assert not ru_btn_overflows, f"Button overflow in Profile RU: {ru_btn_overflows}"
            assert_no_horizontal_overflow(page, "Profile Light RU")
            assert_tap_targets(page, "Profile Light RU")
            assert_no_raw_i18n_keys(page, "Profile Light RU")
            page.screenshot(path=str(SHOT_DIR / "03-profile-ru-light.png"))

            # Check RU Light on Words, Review (accordion + 1-line hints), and Learn A2
            page.get_by_role("link", name="Слова").click()
            page.get_by_text(f"{TOTAL_WORDS} шведских слов A0–A2", exact=False).wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Words Light RU")
            assert_tap_targets(page, "Words Light RU")
            assert_no_raw_i18n_keys(page, "Words Light RU")

            page.get_by_role("link", name="Повтор").click()
            page.get_by_text(f"{PAIRS} пар готово", exact=False).wait_for(timeout=5000)
            page.get_by_text(f"{NOUNS} существительных", exact=False).wait_for(timeout=5000)
            page.get_by_text("76 заданий V2/BIFF", exact=False).wait_for(timeout=5000)
            ru_acc = page.get_by_role("button", name="Статистика памяти", exact=False)
            if ru_acc.get_attribute("aria-expanded") == "false":
                ru_acc.click()
            page.get_by_text("Прогноз FSRS на 7 дней").wait_for(timeout=3000)
            page.get_by_text("Ежедневная нагрузка повторений по текущей стабильности вашей памяти.").wait_for(timeout=3000)
            page.get_by_text("Распределение словаря по этапам: новые, в процессе, слабые и выученные.").wait_for(timeout=3000)
            page.get_by_text("Оценивайте честно в карточках — алгоритм FSRS сам подберёт следующий интервал.").wait_for(timeout=3000)
            assert_no_horizontal_overflow(page, "Review Light RU")
            assert_tap_targets(page, "Review Light RU")
            assert_no_raw_i18n_keys(page, "Review Light RU")

            page.get_by_role("link", name="Учить").click()
            page.get_by_role("button", name="A2", exact=True).click()
            page.get_by_text(f"{A2_WORDS} слов", exact=False).first.wait_for(timeout=5000)
            sec2_u2_ru = page.locator("main section").nth(1)
            sec2_u2_ru.scroll_into_view_if_needed()
            sec2_u2_ru.get_by_role("button", name="Справочник", exact=False).click()
            page.locator("dialog[open]").get_by_text(
                "В придаточном «inte» стоит ПЕРЕД глаголом"
            ).wait_for(timeout=4000)
            page.locator("dialog[open]").get_by_role("button", name="Назад к пути").first.click()
            assert_no_horizontal_overflow(page, "Learn A2 Light RU")
            assert_tap_targets(page, "Learn A2 Light RU")
            assert_no_raw_i18n_keys(page, "Learn A2 Light RU")

            # Restore Dark Mode + English for embedded practiceType flow
            page.get_by_role("link", name="Профиль").click()
            page.get_by_role("button", name="Тёмная тема").click()
            page.get_by_role("button", name="English").click()

            # 5. Embedded practiceType Preview Mode (Explore On -> sec1-unit3-node5 V2 preview=1 -> 0 XP & stays locked)
            page.get_by_role("button", name="Explore On").click()
            page.get_by_role("link", name="Learn").click()
            page.get_by_role("button", name="A1", exact=True).click()
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=5000)

            sec1_u3 = page.locator("main section").nth(2)
            sec1_u3.scroll_into_view_if_needed()
            v2_node_btn = sec1_u3.locator('button[data-practice-type="v2"]')
            v2_node_btn.click()
            preview_dlg = page.locator("dialog[open]")
            preview_dlg.wait_for(timeout=5000)
            preview_dlg.get_by_role("button", name="Start Preview").click()
            page.get_by_text("Rebuild with the new starter").wait_for(timeout=8000)

            for _ in range(8):
                neutral_sv = page.locator("main p").first.inner_text().strip()
                drill = V2_BY_NEUTRAL[neutral_sv]
                for tok in drill["targetTokens"]:
                    page.locator(f'button[aria-label="Add {tok}"]').first.click()
                page.get_by_role("button", name="Check", exact=True).click()
                page.get_by_test_id("v2-feedback-banner").wait_for(timeout=5000)
                page.get_by_role("button", name="Continue").click()

            page.get_by_text("Preview Complete!").wait_for(timeout=5000)
            page.get_by_text("+0").wait_for(timeout=3000)
            page.get_by_role("button", name="Back to Path").click()
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=8000)

            preview_idb = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['lessonProgress', 'userStats'], 'readonly');
                      const out = {};
                      tx.objectStore('lessonProgress').get('sec1-unit3-node5').onsuccess = (e) => {
                        out.node = e.target.result || null;
                      };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => {
                        out.stats = e.target.result || null;
                      };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert preview_idb["node"]["status"] == "locked", (
                f"Preview mode must leave sec1-unit3-node5 locked, got {preview_idb['node']}"
            )
            assert preview_idb["stats"]["totalXp"] == 0, (
                f"Preview mode must award 0 XP, got {preview_idb['stats']['totalXp']}"
            )

            # Turn Explore Off, then test real embedded practiceType completion cycle on sec1-unit1-node5 (en_ett)
            page.get_by_role("link", name="Profile").click()
            page.get_by_role("button", name="Explore Off").click()
            page.get_by_role("link", name="Learn").click()

            page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['lessonProgress'], 'readwrite');
                      const store = tx.objectStore('lessonProgress');
                      for (let i = 1; i <= 4; i += 1) {
                        store.put({
                          nodeId: `sec1-unit1-node${i}`,
                          unitId: 'sec1-unit1',
                          status: 'completed',
                          completedCount: 3,
                          totalSteps: 3,
                          stepsCompleted: 3,
                        });
                      }
                      store.put({
                        nodeId: 'sec1-unit1-node5',
                        unitId: 'sec1-unit1',
                        status: 'active',
                        completedCount: 0,
                        totalSteps: 1,
                        stepsCompleted: 0,
                      });
                      tx.oncomplete = () => { db.close(); resolve(true); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            page.reload(wait_until="networkidle")
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=10000)

            sec1_u1 = page.locator("main section").nth(0)
            en_ett_node_btn = sec1_u1.locator('button[data-practice-type="en_ett"]')
            en_ett_node_btn.scroll_into_view_if_needed()
            en_ett_node_btn.click()
            node_dlg = page.locator("dialog[open]")
            node_dlg.wait_for(timeout=5000)
            node_dlg.get_by_role("button", name="Launch En / Ett Sprint").click()
            page.get_by_test_id("sprint-timer").wait_for(timeout=8000)

            # Answer 3 cards accurately (3 * 2 = 6 XP)
            for _ in range(3):
                prompt_word = page.get_by_test_id("en-ett-prompt-word").inner_text().strip()
                gender = BARE_TO_NOUN[prompt_word]["gender"]
                page.get_by_role("button", name=gender.upper(), exact=True).click()
                page.get_by_test_id("en-ett-feedback").wait_for(timeout=4000)
                page.wait_for_timeout(720)

            page.get_by_role("button", name="Finish").click()
            page.get_by_text("Sprint Complete!").wait_for(timeout=5000)
            done_btn = page.get_by_role("button", name="Back to Path")
            done_btn.wait_for(timeout=5000)
            # Wait until async completion & markPracticeNodeCompleted finish enabling button
            page.wait_for_function(
                "() => { const b = [...document.querySelectorAll('button')].find(x => x.innerText.toLowerCase().includes('back to path')); return b && !b.disabled; }",
                timeout=5000,
            )
            done_btn.click()
            page.get_by_text(f"{A1_WORDS} A1 words", exact=False).first.wait_for(timeout=8000)

            real_idb = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['lessonProgress', 'userStats', 'metadata'], 'readonly');
                      const out = {};
                      tx.objectStore('lessonProgress').get('sec1-unit1-node5').onsuccess = (e) => {
                        out.node5 = e.target.result || null;
                      };
                      tx.objectStore('lessonProgress').get('sec1-unit1-node6').onsuccess = (e) => {
                        out.node6 = e.target.result || null;
                      };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => {
                        out.stats = e.target.result || null;
                      };
                      tx.objectStore('metadata').getAll().onsuccess = (e) => {
                        out.questRow = e.target.result.find((r) => r.key.startsWith('dailyQuests:')) || null;
                      };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert real_idb["node5"]["status"] == "completed", (
                f"Expected sec1-unit1-node5 completed, got {real_idb['node5']}"
            )
            assert real_idb["node6"]["status"] == "active", (
                f"Expected sec1-unit1-node6 active, got {real_idb['node6']}"
            )
            assert real_idb["stats"]["totalXp"] == 6, (
                f"Expected single-counted 6 XP (no double-XP), got {real_idb['stats']['totalXp']}"
            )
            quest_val = json.loads(real_idb["questRow"]["value"])
            assert quest_val["lessonStepsToday"] == 0, (
                f"Expected skipQuestAndStats=true (lessonStepsToday==0), got {quest_val}"
            )
            page.screenshot(path=str(SHOT_DIR / "04-practice-node-completed-dark-en.png"))

            browser.close()

        assert not console_errors, f"Console errors: {console_errors}"
        assert not page_errors, f"Page errors: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        assert len(mp3_requests) >= 2, f"Expected >= 2 MP3 requests, got {mp3_requests}"
        assert all(status in (200, 206) for _, status in mp3_requests), (
            f"Non-200/206 MP3 responses: {mp3_requests}"
        )

        print(
            f"PHASE 4.2B MOBILE VERIFICATION PASSED! "
            f"sec2_units=10, lexemes={TOTAL_WORDS}, verno=20, live_swipe=ok, "
            f"practice_node_cycle=ok, stats_accordion=ok, ru_cloud_sync_btn=ok, "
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
    run_phase4_2b_verification()
    sys.exit(0)
