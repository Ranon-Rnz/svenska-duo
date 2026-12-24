"""Steps shared by the lesson suites."""

from __future__ import annotations

from playwright.sync_api import Page


def solve_sound_choice(page: Page, answers: dict[tuple, str]) -> bool:
    """Answer one A0 sound task. The right answer is learned from the check screen.

    Returns False when the screen shows no sound task.
    """
    radios = page.locator('main [role="radiogroup"].grid-cols-2 [role="radio"]')
    if radios.count() == 0:
        return False
    options = [text.strip() for text in radios.all_inner_texts()]
    audio = ""
    if page.get_by_role("button", name="Play slowly", exact=True).count() > 0:
        page.get_by_role("button", name="Play slowly", exact=True).click()
        page.wait_for_timeout(120)
        audio = page.evaluate("() => (window.__lastPlayedAudioSrc || '').split('/').pop()")
    shown = page.locator('main p[lang="sv"]').all_inner_texts()
    key = (page.locator("main h1").first.inner_text(), tuple(sorted(options)), tuple(shown), audio)

    known = answers.get(key)
    radios.nth(options.index(known) if known in options else 0).click()
    page.get_by_role("button", name="Check", exact=True).click()
    page.locator('[role="status"]').wait_for(timeout=5000)
    right = page.locator('main [role="radio"][class*="bg-duo-green"]')
    assert right.count() == 1, f"Expected one highlighted answer, got {right.count()} for {key}"
    answers[key] = right.first.inner_text().strip()
    page.locator('button:visible', has_text="Continue").or_(
        page.locator('button:visible', has_text="Got it")
    ).last.click()
    return True
