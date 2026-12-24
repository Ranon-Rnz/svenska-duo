"""End-to-end 390x844 mobile browser verification for SvenskaDuo Phase 1."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import Page, sync_playwright

from helpers.course_counts import TOTAL_WORDS

REPO_ROOT = Path(__file__).resolve().parents[1]
PORT = 4179
BASE_URL = f"http://127.0.0.1:{PORT}"
SHOT_DIR = Path(tempfile.gettempdir()) / "svenskaduo-verify"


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


def assert_no_horizontal_overflow(page: Page, context_label: str) -> None:
    metrics = page.evaluate(
        "() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })"
    )
    assert metrics["scrollWidth"] <= metrics["innerWidth"], (
        f"Horizontal overflow at {context_label}: "
        f"scrollWidth={metrics['scrollWidth']} > innerWidth={metrics['innerWidth']}"
    )


def assert_tap_targets(page: Page, context_label: str) -> None:
    small_targets = page.evaluate(
        """() => {
          const items = [...document.querySelectorAll('button, a[href], input[type="search"]')];
          const bad = [];
          for (const el of items) {
            const style = getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden') continue;
            const rect = el.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            if (rect.height < 43.5 || rect.width < 43.5) {
              bad.push({
                tag: el.tagName,
                text: (el.innerText || el.getAttribute('aria-label') || '').slice(0, 40),
                w: Math.round(rect.width),
                h: Math.round(rect.height),
              });
            }
          }
          return bad;
        }"""
    )
    assert not small_targets, f"Tap targets < 44px at {context_label}: {small_targets}"


def assert_shell_chrome(page: Page, context_label: str) -> None:
    chrome = page.evaluate(
        """() => {
          const header = document.querySelector('header');
          const nav = document.querySelector('nav[aria-label="Primary"]');
          if (!header || !nav) return null;
          const hRect = header.getBoundingClientRect();
          const nRect = nav.getBoundingClientRect();
          return {
            headerTop: hRect.top,
            headerHeight: hRect.height,
            navTop: nRect.top,
            navBottom: nRect.bottom,
            innerHeight: window.innerHeight,
          };
        }"""
    )
    assert chrome is not None, f"Missing TopBar or BottomNav at {context_label}"
    assert chrome["headerTop"] >= 0 and chrome["headerTop"] <= 1
    assert chrome["navBottom"] <= chrome["innerHeight"] + 1


def run_verification() -> None:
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
        mp3_requests: list[tuple[str, int]] = []

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(
                viewport={"width": 390, "height": 844},
                accept_downloads=True,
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

            # 1. Learn tab (/): 4 units + Guidebook + Lesson Preview
            page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=10000)
            page.get_by_text("Food, Drink & En/Ett Nouns").wait_for(timeout=5000)
            page.get_by_text("Everyday Verbs & V2 Word Order").wait_for(timeout=5000)
            page.get_by_text("People, Family, Time & Questions").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Learn Dark")
            assert_tap_targets(page, "Learn Dark")
            assert_shell_chrome(page, "Learn Dark")
            page.screenshot(path=str(SHOT_DIR / "01-learn-dark.png"))

            # Open Unit 2 Guidebook and verify tips + audio playback
            page.get_by_role(
                "button", name="Guidebook — Food, Drink & En/Ett Nouns"
            ).click()
            guide_dialog = page.locator("dialog[open]")
            guide_dialog.get_by_role(
                "heading", name="Food, Drink & En/Ett Nouns"
            ).wait_for(timeout=5000)
            guide_dialog.get_by_role(
                "button", name="Play Osten och brödet ligger på bordet."
            ).click()
            page.wait_for_timeout(300)
            guide_dialog.get_by_role(
                "button", name="Play slowly Osten och brödet ligger på bordet."
            ).click()
            page.wait_for_timeout(200)
            page.screenshot(path=str(SHOT_DIR / "02-guidebook-dark.png"))
            guide_dialog.get_by_role("button", name="Back to Path").last.click()
            page.wait_for_timeout(200)

            # Open Unit 1 active node preview
            page.get_by_role("button", name="First Greetings — START").click()
            preview_dialog = page.locator("dialog[open]")
            preview_dialog.get_by_text("Words in this lesson").wait_for(timeout=5000)
            preview_dialog.get_by_role("button", name="Start Lesson").wait_for(timeout=5000)
            preview_dialog.get_by_role("button", name="Close").click()
            page.wait_for_timeout(200)

            # 2. Review tab (/review) -> Flashcards (/review/flashcards)
            page.get_by_role("link", name="Review").click()
            page.get_by_text("10 cards due").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Review Dark")
            assert_tap_targets(page, "Review Dark")
            assert_shell_chrome(page, "Review Dark")

            page.get_by_role("button", name="FSRS Flashcards (Anki Mode)").click()
            page.get_by_role("button", name="Show Answer").wait_for(timeout=10000)
            assert page.locator('nav[aria-label="Primary"]').count() == 0, (
                "BottomNav must not appear in full-screen flashcards mode"
            )
            assert_no_horizontal_overflow(page, "Flashcards Front")

            # Card 1: Normal + Slow audio -> Show Answer -> verify live FSRS labels -> Good
            page.get_by_role("button", name="Listen").click()
            page.wait_for_timeout(200)
            page.get_by_role("button", name="Slow 0.72x").click()
            page.wait_for_timeout(200)
            page.get_by_role("button", name="Show Answer").click()
            page.get_by_role("button", name="Again").wait_for(timeout=5000)
            # Ensure live interval labels (not placeholder dash) rendered on rating buttons
            rating_labels = page.evaluate(
                """() => [...document.querySelectorAll('button')].filter(b =>
                    /^(Again|Hard|Good|Easy)/i.test(b.innerText.trim())
                  ).map(b => b.innerText.trim())"""
            )
            assert len(rating_labels) == 4, f"Expected 4 rating buttons, got {rating_labels}"
            assert all("—" not in txt for txt in rating_labels), (
                f"Expected real interval labels, got {rating_labels}"
            )
            assert_no_horizontal_overflow(page, "Flashcards Back")
            assert_tap_targets(page, "Flashcards Back")
            page.screenshot(path=str(SHOT_DIR / "03-flashcards-back-dark.png"))
            page.get_by_role("button", name="Good").click()

            # Card 2: Toggle gender hint if present -> Show Answer -> Easy
            page.get_by_role("button", name="Show Answer").wait_for(timeout=5000)
            hint_btn = page.get_by_role("button", name="Show en/ett hint")
            if hint_btn.count() > 0:
                hint_btn.click()
                page.get_by_role("button", name="Hide hint").wait_for(timeout=3000)
            page.get_by_role("button", name="Show Answer").click()
            page.get_by_role("button", name="Easy").click()

            # Card 3: Show Answer -> Again (triggers lapse & weak word)
            page.get_by_role("button", name="Show Answer").wait_for(timeout=5000)
            page.get_by_role("button", name="Show Answer").click()
            page.get_by_role("button", name="Again").click()

            # Card 4: Show Answer -> Hard
            page.get_by_role("button", name="Show Answer").wait_for(timeout=5000)
            page.get_by_role("button", name="Show Answer").click()
            page.get_by_role("button", name="Hard").click()

            # Finish session to verify summary
            page.get_by_role("button", name="Finish").click()
            page.get_by_text("Session Complete!").wait_for(timeout=5000)
            page.get_by_text("+35").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Flashcards Summary")

            # Verify IndexedDB state directly
            idb_state = page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onerror = () => reject(req.error);
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(['fsrsCards', 'reviewLogs', 'mistakeLogs', 'userStats', 'lexemes'], 'readonly');
                      const out = {};
                      tx.objectStore('fsrsCards').getAll().onsuccess = (e) => { out.cards = e.target.result; };
                      tx.objectStore('reviewLogs').getAll().onsuccess = (e) => { out.logs = e.target.result; };
                      tx.objectStore('mistakeLogs').getAll().onsuccess = (e) => { out.mistakes = e.target.result; };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => { out.stats = e.target.result; };
                      tx.objectStore('lexemes').count().onsuccess = (e) => { out.lexemeCount = e.target.result; };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                  });
                }"""
            )
            assert idb_state["lexemeCount"] == TOTAL_WORDS, f"Expected {TOTAL_WORDS} lexemes, got {idb_state['lexemeCount']}"
            assert len(idb_state["logs"]) == 4, f"Expected 4 reviewLogs, got {len(idb_state['logs'])}"
            assert len(idb_state["mistakes"]) == 1, f"Expected 1 mistakeLog, got {len(idb_state['mistakes'])}"
            assert idb_state["stats"]["totalXp"] == 35, f"Expected totalXp 35, got {idb_state['stats']}"
            assert idb_state["stats"]["streakDays"] == 1, f"Expected streakDays 1, got {idb_state['stats']}"
            assert idb_state["stats"]["wordsLearned"] == 4, f"Expected wordsLearned 4, got {idb_state['stats']}"
            reviewed_cards = [c for c in idb_state["cards"] if c["reps"] > 0]
            assert len(reviewed_cards) == 4
            for card in reviewed_cards:
                assert card["stability"] > 0, f"Card missing stability: {card}"
                assert card["stabilityFast"] > 0, f"Card missing stabilityFast: {card}"

            page.get_by_role("button", name="Done").click()
            page.get_by_text("1 weak").wait_for(timeout=5000)

            # Verify Weak Words Drill navigates directly to /review/weak-drill
            page.get_by_role("button", name="Weak Words Drill 1 weak").click()
            page.get_by_text("Weak Words Drill", exact=True).wait_for(timeout=5000)
            page.get_by_role("button", name="Exit lesson").click()
            page.get_by_role("button", name="Weak Words Drill 1 weak").wait_for(timeout=5000)

            # 3. Words tab (/words): count, search, filter, audio, expand
            page.get_by_role("link", name="Words").click()
            page.get_by_text(f"{TOTAL_WORDS} Swedish A0–A2 core words").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Words Dark")
            assert_shell_chrome(page, "Words Dark")

            search_box = page.get_by_placeholder("Search words, translations, or phrases...")
            search_box.fill("äpple")
            page.get_by_text("ett äpple").wait_for(timeout=5000)
            page.get_by_role("button", name="Play ett äpple").click()
            page.wait_for_timeout(300)
            page.get_by_role("button", name="Show details for ett äpple").click()
            page.get_by_text("äpplet", exact=True).wait_for(timeout=5000)
            assert page.get_by_text("Kelly #").count() == 0, "Word rank must stay hidden"
            assert_no_horizontal_overflow(page, "Words Expanded")
            page.screenshot(path=str(SHOT_DIR / "04-words-expanded-dark.png"))

            search_box.fill("")
            page.get_by_role("button", name="Weak", exact=True).click()
            page.wait_for_timeout(200)
            page.get_by_role("button", name="All", exact=True).click()

            # 4. Profile tab (/profile): live stats, Export JSON, Import JSON, Light Mode
            page.get_by_role("link", name="Profile").click()
            page.get_by_text("35 of 50 XP today").wait_for(timeout=5000)
            assert_no_horizontal_overflow(page, "Profile Dark")
            assert_tap_targets(page, "Profile Dark")
            assert_shell_chrome(page, "Profile Dark")

            with tempfile.TemporaryDirectory() as tmpdir:
                with page.expect_download() as dl_info:
                    page.get_by_role("button", name="Export JSON").click()
                download = dl_info.value
                export_path = Path(tmpdir) / download.suggested_filename
                download.save_as(str(export_path))
                exported = json.loads(export_path.read_text(encoding="utf-8"))
                assert exported["version"] == 2
                assert len(exported["lexemes"]) == TOTAL_WORDS
                assert len(exported["reviewLogs"]) == 4
                assert exported["userStats"]["totalXp"] == 35
                page.get_by_text(f"Exported {download.suggested_filename}").wait_for(
                    timeout=5000
                )

                # Test Import JSON restore
                page.locator('input[type="file"]').set_input_files(str(export_path))
                page.get_by_text("Restored 10 cards and 4 reviews (35 XP).").wait_for(
                    timeout=5000
                )

                # Test corrupted JSON rejection does not crash or overwrite progress
                bad_path = Path(tmpdir) / "corrupted.json"
                bad_payload = dict(exported)
                bad_payload["fsrsCards"] = [
                    {
                        "id": "card-sv-hej",
                        "lexemeId": "sv-hej",
                        "due": "not-a-valid-date",
                        "stability": 1,
                        "difficulty": 5,
                        "reps": 1,
                        "lapses": 0,
                    }
                ]
                bad_path.write_text(json.dumps(bad_payload), encoding="utf-8")
                page.locator('input[type="file"]').set_input_files(str(bad_path))
                page.get_by_text("Backup failed:").wait_for(timeout=5000)

            # Switch to Light Mode and verify all 4 tabs
            page.get_by_role("button", name="Light Mode").click()
            page.wait_for_timeout(200)
            is_dark = page.evaluate(
                "() => document.documentElement.classList.contains('dark')"
            )
            assert not is_dark, "Light Mode toggle did not remove .dark class"
            page.screenshot(path=str(SHOT_DIR / "05-profile-light.png"))

            for nav_label, route_name in [
                ("Learn", "Learn Light"),
                ("Review", "Review Light"),
                ("Words", "Words Light"),
                ("Profile", "Profile Light"),
            ]:
                page.get_by_role("link", name=nav_label).click()
                page.wait_for_timeout(250)
                assert_no_horizontal_overflow(page, route_name)
                assert_tap_targets(page, route_name)
                assert_shell_chrome(page, route_name)

            # 5. Test Phase 0 IndexedDB v1 -> v2 upgrade in a fresh browser context
            v1_context = browser.new_context(viewport={"width": 390, "height": 844})
            v1_page = v1_context.new_page()
            v1_page.on(
                "console",
                lambda msg: console_errors.append(f"[v1-upgrade] {msg.text}")
                if msg.type == "error"
                else None,
            )
            v1_page.on(
                "pageerror",
                lambda err: page_errors.append(f"[v1-upgrade] {err}"),
            )
            v1_page.route(
                "**/v1-seed-helper",
                lambda route: route.fulfill(
                    status=200,
                    content_type="text/html",
                    body="<!doctype html><html><body>v1 seed helper</body></html>",
                ),
            )
            v1_page.goto(f"{BASE_URL}/v1-seed-helper", wait_until="domcontentloaded")
            # Seed a Phase 0 v1 database before the React app boots and opens Dexie v2
            v1_page.evaluate(
                """async () => {
                  await new Promise((resolve, reject) => {
                    const del = indexedDB.deleteDatabase('SvenskaDuoDB');
                    del.onsuccess = resolve;
                    del.onerror = () => reject(del.error);
                  });
                  await new Promise((resolve, reject) => {
                    // Dexie version(1) uses IndexedDB version 10 (1 * 10)
                    const req = indexedDB.open('SvenskaDuoDB', 10);
                    req.onupgradeneeded = () => {
                      const db = req.result;
                      const lex = db.createObjectStore('lexemes', { keyPath: 'id' });
                      lex.createIndex('unitId', 'unitId');
                      lex.createIndex('cefr', 'cefr');
                      lex.createIndex('partOfSpeech', 'partOfSpeech');
                      lex.createIndex('gender', 'gender');
                      const cards = db.createObjectStore('fsrsCards', { keyPath: 'id' });
                      cards.createIndex('lexemeId', 'lexemeId');
                      cards.createIndex('due', 'due');
                      cards.createIndex('state', 'state');
                      cards.createIndex('bucket', 'bucket');
                      const logs = db.createObjectStore('reviewLogs', { keyPath: 'id', autoIncrement: true });
                      logs.createIndex('cardId', 'cardId');
                      logs.createIndex('lexemeId', 'lexemeId');
                      logs.createIndex('reviewedAt', 'reviewedAt');
                      const prog = db.createObjectStore('lessonProgress', { keyPath: 'nodeId' });
                      prog.createIndex('unitId', 'unitId');
                      prog.createIndex('status', 'status');
                      db.createObjectStore('userStats', { keyPath: 'id' });
                    };
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(
                        ['lexemes', 'fsrsCards', 'lessonProgress', 'userStats'],
                        'readwrite'
                      );
                      tx.objectStore('lexemes').put({
                        id: 'sv-hund',
                        swedish: 'en hund',
                        english: 'a dog',
                        gender: 'en',
                        partOfSpeech: 'noun',
                        cefr: 'A1',
                        unitId: 'sec1-unit1',
                      });
                      tx.objectStore('fsrsCards').put({
                        id: 'card-sv-hund',
                        lexemeId: 'sv-hund',
                        due: '2026-12-17T08:00:00.000Z',
                        stability: 18.4,
                        difficulty: 3.1,
                        elapsedDays: 5,
                        scheduledDays: 18,
                        reps: 5,
                        lapses: 0,
                        state: 2,
                        lastReview: '2026-12-10T08:00:00.000Z',
                        bucket: 'mastered',
                        strengthPercent: 88,
                      });
                      tx.objectStore('lessonProgress').put({
                        nodeId: 'node-1',
                        unitId: 'sec1-unit1',
                        status: 'completed',
                        completedCount: 4,
                        totalSteps: 4,
                      });
                      tx.objectStore('lessonProgress').put({
                        nodeId: 'node-3',
                        unitId: 'sec1-unit1',
                        status: 'active',
                        completedCount: 1,
                        totalSteps: 4,
                      });
                      tx.objectStore('userStats').put({
                        id: 'local-user',
                        currentCefr: 'A1',
                        streakDays: 4,
                        dailyXp: 25,
                        dailyGoalXp: 50,
                        totalXp: 340,
                        wordsLearned: 1,
                        lastActiveDate: '2026-12-01',
                        heatmap: [],
                      });
                      tx.oncomplete = () => { db.close(); resolve(); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            v1_page.goto(f"{BASE_URL}/#/", wait_until="networkidle")
            v1_page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=10000)
            # Legacy node-3 should migrate cleanly to sec1-unit1-node3 (START badge visible!)
            v1_page.get_by_role("button", name="En & Ett Nouns — START").wait_for(
                timeout=5000
            )
            migrated_idb = v1_page.evaluate(
                """async () => {
                  return await new Promise((resolve, reject) => {
                    const req = indexedDB.open('SvenskaDuoDB');
                    req.onsuccess = () => {
                      const db = req.result;
                      const tx = db.transaction(
                        ['fsrsCards', 'lessonProgress', 'userStats', 'lexemes'],
                        'readonly'
                      );
                      const out = { version: db.version };
                      tx.objectStore('fsrsCards').get('card-sv-hund').onsuccess = (e) => {
                        out.hundCard = e.target.result;
                      };
                      tx.objectStore('fsrsCards').count().onsuccess = (e) => {
                        out.cardCount = e.target.result;
                      };
                      tx.objectStore('lessonProgress').getAll().onsuccess = (e) => {
                        out.progress = e.target.result;
                      };
                      tx.objectStore('userStats').get('local-user').onsuccess = (e) => {
                        out.stats = e.target.result;
                      };
                      tx.objectStore('lexemes').get('sv-hund').onsuccess = (e) => {
                        out.hundLex = e.target.result;
                      };
                      tx.oncomplete = () => { db.close(); resolve(out); };
                      tx.onerror = () => reject(tx.error);
                    };
                    req.onerror = () => reject(req.error);
                  });
                }"""
            )
            assert migrated_idb["version"] == 20, (
                f"Expected Dexie v2 (IDB version 20), got {migrated_idb['version']}"
            )
            assert migrated_idb["hundCard"]["stabilityFast"] == 18.4, (
                f"Expected backfilled stabilityFast=18.4, got {migrated_idb['hundCard']}"
            )
            assert migrated_idb["hundCard"]["learningStep"] == 0
            assert migrated_idb["hundCard"]["weakScore"] == 0
            assert migrated_idb["hundLex"]["sv"] == "en hund"
            assert migrated_idb["cardCount"] >= 11
            progress_ids = {p["nodeId"] for p in migrated_idb["progress"]}
            assert "node-1" not in progress_ids
            assert "sec1-unit1-node1" in progress_ids
            assert migrated_idb["stats"]["streakDays"] == 0, (
                f"Stale streakDays should reset to 0 on missed days, got {migrated_idb['stats']}"
            )
            assert migrated_idb["stats"]["dailyXp"] == 0
            v1_context.close()

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        assert not failed_requests, f"Failed HTTP requests: {failed_requests}"
        assert len(mp3_requests) >= 4, f"Expected >= 4 MP3 requests, got {mp3_requests}"
        assert all(status in (200, 206) for _, status in mp3_requests), (
            f"Non-200/206 MP3 responses: {mp3_requests}"
        )

        print(
            f"MOBILE VERIFICATION PASSED! "
            f"mp3_requests={len(mp3_requests)} (all 200/206 OK), "
            f"console_errors=0, page_errors=0, overflow=0, dark+light verified, "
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
    run_verification()
    sys.exit(0)
