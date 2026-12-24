"""Runtime browser integration tests for FSRS service, audio race safety, and SyncAdapter."""

from __future__ import annotations

import os
import subprocess
import sys
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

from helpers.course_counts import TOTAL_WORDS

REPO_ROOT = Path(__file__).resolve().parents[1]
PORT = 4180
DEV_URL = f"http://127.0.0.1:{PORT}"


def wait_for_server(url: str, timeout_s: float = 60.0) -> None:
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        try:
            with urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.3)
    raise RuntimeError(f"Dev server at {url} did not become ready within {timeout_s}s")


def run_tests() -> None:
    npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
    server = subprocess.Popen(
        [npx_cmd, "vite", "--host", "127.0.0.1", "--port", str(PORT), "--strictPort"],
        cwd=str(REPO_ROOT),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    try:
        wait_for_server(DEV_URL)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 390, "height": 844})
            page = context.new_page()

            console_errors: list[str] = []
            page_errors: list[str] = []
            page.on(
                "console",
                lambda msg: console_errors.append(msg.text)
                if msg.type == "error"
                else None,
            )
            page.on("pageerror", lambda err: page_errors.append(str(err)))

            # The first start bundles dependencies and can be slow.
            page.goto(f"{DEV_URL}/#/", wait_until="domcontentloaded", timeout=120000)
            page.get_by_text("Basics, Greetings & Pronouns").wait_for(timeout=60000)

            # 1. Test recordExerciseResult lifecycle against real IndexedDB + FSRS-7
            fsrs_report = page.evaluate(
                """async () => {
                  const fsrsMod = await import('/src/core/fsrs/index.ts');
                  const dbMod = await import('/src/data/db.ts');
                  const { recordExerciseResult, getWeakWords, getDueQueue } = fsrsMod;
                  const { db } = dbMod;

                  const t0 = new Date('2026-12-17T10:00:00.000Z');

                  // A) Unseen word answered correctly without hints -> Learning bucket
                  const resNewOk = await recordExerciseResult(
                    'sv-mamma',
                    { correct: true, hintsUsed: false },
                    t0,
                  );

                  // B) Unseen word answered incorrectly -> Again penalty, weakScore=1, mistakeLog
                  const resNewMiss = await recordExerciseResult(
                    'sv-pappa',
                    { correct: false, hintsUsed: false },
                    t0,
                  );

                  // C) Non-due weak word answered right 20s later -> decays weakScore without advancing due
                  const t1 = new Date('2026-12-17T10:00:20.000Z');
                  const dueBeforeDecay = resNewMiss.card.due;
                  const resDecay = await recordExerciseResult(
                    'sv-pappa',
                    { correct: true, hintsUsed: false },
                    t1,
                  );

                  // D) Reviewed word answered wrong with hints -> lapses + Relearning + weakScore++
                  const t2 = new Date(new Date(resNewOk.card.due).getTime() + 60000);
                  const resLapse = await recordExerciseResult(
                    'sv-mamma',
                    { correct: false, hintsUsed: true },
                    t2,
                  );

                  const mistakes = await db.mistakeLogs.toArray();
                  const weakList = await getWeakWords(10);
                  const dueList = await getDueQueue(20, t2);

                  return {
                    resNewOk,
                    resNewMiss,
                    dueBeforeDecay,
                    resDecay,
                    resLapse,
                    mistakes,
                    weakIds: weakList.map((w) => w.lexeme.id),
                    dueIds: dueList.map((d) => d.lexeme.id),
                  };
                }"""
            )

            assert fsrs_report["resNewOk"]["lapsed"] is False
            assert fsrs_report["resNewOk"]["card"]["bucket"] == "learning"
            assert fsrs_report["resNewOk"]["card"]["reps"] == 1
            assert fsrs_report["resNewMiss"]["lapsed"] is True
            assert fsrs_report["resNewMiss"]["card"]["weakScore"] == 1
            assert fsrs_report["resNewMiss"]["card"]["bucket"] == "weak"
            assert fsrs_report["resDecay"]["card"]["weakScore"] == 0
            assert fsrs_report["resDecay"]["card"]["due"] == fsrs_report["dueBeforeDecay"]
            assert fsrs_report["resLapse"]["lapsed"] is True
            assert fsrs_report["resLapse"]["card"]["state"] == 3
            assert fsrs_report["resLapse"]["card"]["lapses"] == 1
            assert fsrs_report["resLapse"]["card"]["weakScore"] == 1
            assert fsrs_report["resLapse"]["card"]["bucket"] == "weak"
            assert "sv-mamma" in fsrs_report["weakIds"]
            assert any(
                m["lexemeId"] == "sv-mamma" and m["hintsUsed"] is True and m["source"] == "lesson"
                for m in fsrs_report["mistakes"]
            )

            # 2. Test rapid consecutive audioService.playWord calls do not abort the newer playback
            # Simulate user gesture first so autoplay policy permits audio.play()
            page.get_by_role("link", name="Words").click()
            page.get_by_text(f"{TOTAL_WORDS} Swedish A0–A2 core words").wait_for(timeout=5000)

            audio_report = page.evaluate(
                """async () => {
                  const audioMod = await import('/src/core/audio/audioService.ts');
                  const { audioService } = audioMod;
                  const p1 = audioService.playWord('hej', 'sv-hej.mp3', { speed: 'normal' });
                  const p2 = audioService.playWord('tack', 'sv-tack.mp3', { speed: 'slow' });
                  const [r1, r2] = await Promise.all([p1, p2]);
                  await new Promise((r) => setTimeout(r, 120));
                  const stillActive = Boolean(audioService.activeAudio);
                  const activeRate = audioService.activeAudio?.playbackRate ?? null;
                  audioService.stop();
                  return { r1, r2, stillActive, activeRate };
                }"""
            )
            assert audio_report["r2"]["played"] is True, f"Second rapid audio failed: {audio_report}"
            assert audio_report["stillActive"] is True, (
                f"First call's AbortError killed second audio playback: {audio_report}"
            )
            assert abs(audio_report["activeRate"] - 0.72) < 0.01, audio_report

            # 3. Verify WordsPage remaining-time formatting shows '12h' rather than stale '5d'
            page.evaluate(
                """async () => {
                  const dbMod = await import('/src/data/db.ts');
                  const { db } = dbMod;
                  const now = new Date();
                  const twelveHoursLater = new Date(now.getTime() + 12 * 3600 * 1000).toISOString();
                  await db.fsrsCards.put({
                    id: 'card-sv-apple',
                    lexemeId: 'sv-apple',
                    due: twelveHoursLater,
                    stability: 5.5,
                    stabilityFast: 4.5,
                    difficulty: 4.2,
                    elapsedDays: 4.5,
                    scheduledDays: 5,
                    reps: 2,
                    lapses: 0,
                    learningStep: 0,
                    state: 2,
                    lastReview: new Date(now.getTime() - 4.5 * 86400 * 1000).toISOString(),
                    bucket: 'learning',
                    strengthPercent: 65,
                    weakScore: 0,
                  });
                }"""
            )
            search_box = page.get_by_placeholder("Search words, translations, or phrases...")
            search_box.fill("äpple")
            page.get_by_role("button", name="Show details for ett äpple").click()
            page.get_by_text("Next: 12h").wait_for(timeout=5000)

            # 4. Verify SyncAdapter rejects malformed dates/heatmap cleanly
            sync_report = page.evaluate(
                """async () => {
                  const syncMod = await import('/src/data/sync/SyncAdapter.ts');
                  const { validateSyncSnapshot } = syncMod;
                  const out = {};
                  try {
                    validateSyncSnapshot({
                      version: 2,
                      exportedAt: 'invalid-date',
                      fsrsCards: [],
                      reviewLogs: [],
                      lessonProgress: [],
                    });
                    out.badExportedAt = 'accepted';
                  } catch (e) {
                    out.badExportedAt = e.message;
                  }

                  try {
                    validateSyncSnapshot({
                      version: 2,
                      exportedAt: '2026-12-17T08:00:00.000Z',
                      fsrsCards: [{
                        id: 'c1', lexemeId: 'sv-hej', due: '2026-12-18T08:00:00.000Z',
                        stability: -1, difficulty: 5, reps: 1, lapses: 0
                      }],
                      reviewLogs: [],
                      lessonProgress: [],
                    });
                    out.negativeStability = 'accepted';
                  } catch (e) {
                    out.negativeStability = e.message;
                  }

                  const cleanHeatmap = validateSyncSnapshot({
                    version: 2,
                    exportedAt: '2026-12-17T08:00:00.000Z',
                    fsrsCards: [],
                    reviewLogs: [],
                    lessonProgress: [],
                    lexemes: [],
                    userStats: {
                      id: 'local-user',
                      currentCefr: 'A1',
                      streakDays: 2,
                      dailyXp: 10,
                      dailyGoalXp: 50,
                      totalXp: 20,
                      wordsLearned: 0,
                      lastActiveDate: '2026-12-17',
                      heatmap: [null],
                    },
                  });
                  out.heatmapLen = cleanHeatmap.userStats.heatmap.length;
                  return out;
                }"""
            )
            assert "valid exportedAt" in sync_report["badExportedAt"], sync_report
            assert "malformed FSRS card" in sync_report["negativeStability"], sync_report
            assert sync_report["heatmapLen"] == 49, sync_report

            # 5. Verify completeLessonSession unlocks Unit 2 Node 1 when finishing Unit 1 Trophy
            unlock_report = page.evaluate(
                """async () => {
                  const fsrsMod = await import('/src/core/fsrs/index.ts');
                  const dbMod = await import('/src/data/db.ts');
                  const res = await fsrsMod.completeLessonSession({
                    mode: 'unit_review',
                    nodeId: 'sec1-unit1-node6',
                    xpEarned: 30,
                    totalSteps: 10,
                  });
                  const unit2Node1 = await dbMod.db.lessonProgress.get('sec1-unit2-node1');
                  const unit1Trophy = await dbMod.db.lessonProgress.get('sec1-unit1-node6');
                  return {
                    unlockedNodeId: res.unlockedNodeId,
                    unit2Node1Status: unit2Node1?.status,
                    unit1TrophyStatus: unit1Trophy?.status,
                  };
                }"""
            )
            assert unlock_report["unlockedNodeId"] == "sec1-unit2-node1", unlock_report
            assert unlock_report["unit2Node1Status"] == "active", unlock_report
            assert unlock_report["unit1TrophyStatus"] == "completed", unlock_report

            browser.close()

        assert not console_errors, f"Console errors detected: {console_errors}"
        assert not page_errors, f"Page errors detected: {page_errors}"
        print("RUNTIME INTEGRATION TESTS PASSED (recordExerciseResult, audio race, Words due label, SyncAdapter)!")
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
    run_tests()
    sys.exit(0)
