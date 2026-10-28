import { test, expect, type CDPSession, type Page } from '@playwright/test';

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

async function boot(page: Page): Promise<CDPSession> {
    await page.addInitScript(() => {
        localStorage.setItem('infinite-pac-web.v1', JSON.stringify({ version: 1,
            settings: { character: 'mr', mazeSet: 'mr', difficulty: 'normal', players: 1, sound: false, vibration: false }, scores: {} }));
    });
    await page.goto('/');
    await expect(page.locator('#game')).toHaveAttribute('data-state', 'menu', { timeout: 30_000 });
    return page.context().newCDPSession(page);
}

async function swipe(page: Page, session: CDPSession, dx: number, dy: number, target = '#game canvas', cancel = false): Promise<void> {
    const bounds = await page.locator(target).boundingBox();
    if (!bounds) throw new Error(`Missing swipe target: ${target}`);
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let step = 1; step <= 6; step++) {
        await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * step / 6, y: y + dy * step / 6, id: 1 }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
}

async function selection(page: Page, index: number): Promise<void> {
    await expect(page.locator('#game')).toHaveAttribute('data-selection', String(index));
    await expect(page.locator('#game')).toHaveAttribute('data-state', 'menu');
}

test('phone swipes move Pac one row per gesture, clamp at menu ends and activate About without a tiny tap target', async ({ page }) => {
    const session = await boot(page);
    await swipe(page, session, 0, -80);
    await selection(page, 0);
    await swipe(page, session, 0, 100);
    await selection(page, 1);
    await expect(page.locator('#game')).toHaveAttribute('data-character', 'ms');
    for (let index = 2; index <= 7; index++) {
        await swipe(page, session, 0, 80);
        await selection(page, index);
    }
    await swipe(page, session, 0, 80);
    await selection(page, 7);
    await swipe(page, session, 80, 0);
    await expect(page.locator('#about-screen')).toBeVisible();
    await page.locator('#about-back').tap();
    await selection(page, 7);
    await swipe(page, session, -80, 0);
    await expect(page.locator('#about-screen')).toBeVisible();
    await session.detach();
});

test('swipes starting on buttons never also tap them, while left/right change settings in the correct direction', async ({ page }) => {
    const session = await boot(page);
    await swipe(page, session, 0, 60, '#start');
    await selection(page, 1);
    await swipe(page, session, 0, 60);
    await selection(page, 2);
    await swipe(page, session, 70, 0, '#players');
    await expect(page.locator('#players')).toHaveAttribute('aria-label', 'PLAYERS:TWO');
    await swipe(page, session, -70, 0, '#players');
    await expect(page.locator('#players')).toHaveAttribute('aria-label', 'PLAYERS:ONE');
    await swipe(page, session, 0, 60);
    await selection(page, 3);
    await swipe(page, session, 70, 0, '#difficulty');
    await expect(page.locator('#difficulty')).toHaveAttribute('aria-label', 'DIFFICULTY:HARD');
    await swipe(page, session, -70, 0, '#difficulty');
    await expect(page.locator('#difficulty')).toHaveAttribute('aria-label', 'DIFFICULTY:NORMAL');
    await page.locator('#players').tap();
    await expect(page.locator('#players')).toHaveAttribute('aria-label', 'PLAYERS:TWO');
    await selection(page, 3);
    await session.detach();
});

test('multi-touch cancels a button gesture, and a fresh mouse click still works after a swipe', async ({ page }) => {
    const session = await boot(page);
    const bounds = await page.locator('#start').boundingBox();
    if (!bounds) throw new Error('Missing start button');
    const first = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, id: 1 };
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [first, { x: first.x + 40, y: first.y + 40, id: 2 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await selection(page, 0);
    await swipe(page, session, 0, 60);
    await selection(page, 1);
    await page.locator('#players').click();
    await expect(page.locator('#players')).toHaveAttribute('aria-label', 'PLAYERS:TWO');
    await selection(page, 1);
    await session.detach();
});

for (const dx of [-70, 70]) {
    test(`a ${dx < 0 ? 'left' : 'right'} swipe starts the selected character after small or cancelled drags do nothing`, async ({ page }) => {
        const session = await boot(page);
        await swipe(page, session, 10, 10);
        await selection(page, 0);
        await swipe(page, session, 0, 60, '#game canvas', true);
        await selection(page, 0);
        await swipe(page, session, 0, 60);
        await selection(page, 1);
        await swipe(page, session, dx, 0);
        await expect(page.locator('#menu')).toBeHidden();
        await expect(page.locator('#game')).toHaveAttribute('data-character', 'ms');
        await expect(page.locator('#game')).toHaveAttribute('data-maze-set', 'ms');
        await session.detach();
    });
}
