import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { workerRoleUser } from '../apps/api/src/db/e2e-worker-seed.ts';
import { seedRoleUser } from '../apps/api/src/db/seed.ts';
import { adminApi } from './support/admin-route.ts';
import { expect, horizontalOverflow, SEED_PASSWORD, signIn, test } from './support/merged-fixtures.ts';
import { resetEmpresaB, withSeedDb } from './support/reset-empresa-b.ts';
import { SYNC_CYCLE_TIMEOUT } from './support/sync.ts';

/*
 * Story 33.1 (`10-login.html`, `12-login-pausada.html`, `90-account.html`, `94-conta-pausada.html`): the
 * version the device runs, the last line of Login and of Conta. The e2e build carries no commit, so the
 * line is "Conforme · dev"; the release text is checked on a build with a commit
 * (`apps/web/src/app-version.test.ts`) and by the production smoke.
 */

const LINE = 'Conforme · dev';
const FOOT = 'Acesso fornecido pela sua empresa. Sem cadastro por aqui.';

// axe-core comes with apps/web's jest-axe, so the e2e suite adds no dependency of its own.
const fromWeb = createRequire(resolve(import.meta.dirname, '../apps/web/package.json'));
const AXE_PATH = createRequire(fromWeb.resolve('jest-axe')).resolve('axe-core/axe.min.js');

const loginLine = (page: Page) => page.locator('.login-form > .app-version');
const accountLine = (page: Page) => page.locator('.content > .app-version');

async function openAccount(page: Page): Promise<void> {
  await page.locator('.app-bar').getByRole('link', { name: 'Conta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Conta' })).toBeVisible();
}

/** The Login line: the last of the form, after the foot line. */
async function expectLoginLine(page: Page): Promise<void> {
  await expect(loginLine(page)).toHaveText(LINE);
  await expect(page.locator('.login-foot + .app-version:last-child')).toHaveCount(1);
  await expect(page.locator('.login-foot')).toHaveText(FOOT);
}

/** The Conta line: the last of the screen, after the section of "Sair". */
async function expectAccountLine(page: Page): Promise<void> {
  await expect(accountLine(page)).toHaveText(LINE);
  await expect(page.locator('.section:has(.sign-out) + .app-version:last-child')).toHaveCount(1);
  await expect(page.locator('.app-version')).toHaveCount(1);
}

/** The text a person selects on the line. */
async function selectedText(page: Page, selector: string): Promise<string> {
  await page.locator(selector).click({ clickCount: 3 });
  return page.evaluate(() => (window.getSelection()?.toString() ?? '').trim());
}

async function axeViolations(page: Page): Promise<string[]> {
  await page.addScriptTag({ path: AXE_PATH });
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: () => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } };
    const { violations } = await axe.run();
    return violations.map((violation) => `${violation.id}: ${violation.nodes.map((node) => node.html).join(' | ')}`);
  });
}

/** The line in `meta` and `ink-secondary`, inside the width, with nothing clipped and no sideways scroll. */
async function expectFits(page: Page, selector: string): Promise<void> {
  const line = page.locator(selector);
  await line.scrollIntoViewIfNeeded();
  await expect(line).toBeInViewport({ ratio: 1 });
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  const fits = await line.evaluate((element) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--ink-secondary)';
    probe.style.fontSize = 'var(--t-meta-size)';
    element.after(probe);
    const expected = { color: getComputedStyle(probe).color, size: getComputedStyle(probe).fontSize };
    probe.remove();
    const style = getComputedStyle(element);
    return {
      wide: element.scrollWidth <= element.clientWidth,
      tall: element.scrollHeight <= element.clientHeight,
      color: style.color === expected.color,
      size: style.fontSize === expected.size,
    };
  });
  expect(fits).toEqual({ wide: true, tall: true, color: true, size: true });
  // A line far longer than the width wraps instead of scrolling the page sideways.
  const text = await line.textContent();
  const height = (await line.boundingBox())!.height;
  await line.evaluate((element) => (element.textContent = `Conforme 0.18.0 · ${'1a2b3c4d'.repeat(40)}`));
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  expect(await line.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  expect((await line.boundingBox())!.height).toBeGreaterThan(height);
  await line.evaluate((element, original) => (element.textContent = original), text);
}

test('@p0 33.1-E2E-001 the version is the last line of Login and of Conta, online and offline, and is in the HTML', async ({ page, context, seed }) => {
  // The document as it is served, with no script run.
  const html = await (await page.request.get('/login')).text();
  expect(html).toContain('<meta name="app-version" content="dev" />');

  await page.goto('/login');
  await expectLoginLine(page);
  expect(await selectedText(page, '.login-form > .app-version')).toBe(LINE);
  await context.setOffline(true);
  await expect(page.locator('.login-offline')).toBeVisible();
  await expectLoginLine(page);
  await context.setOffline(false);
  await expect(page.locator('.login-offline')).toHaveCount(0);

  // A wrong password leaves it there.
  await page.getByLabel('E-mail').fill(seed.companies[0].email);
  await page.getByLabel('Senha').fill('senha-errada-123');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible({ timeout: 15_000 });
  await expectLoginLine(page);

  await signIn(page, seed.companies[0].email);
  await expect(page.locator('.app-version')).toHaveCount(0);
  await openAccount(page);
  await expectAccountLine(page);
  expect(await selectedText(page, '.content > .app-version')).toBe(LINE);

  // Offline, and opened while offline: the line reads nothing from the network.
  await context.setOffline(true);
  await expectAccountLine(page);
  await page.goBack();
  await expect(page.getByRole('group', { name: 'Relatórios por status' })).toBeVisible();
  await openAccount(page);
  await expectAccountLine(page);
  await context.setOffline(false);
});

test('@p1 33.1-E2E-002 the line fits at 390, 768 and 1280 px, light and dark, with no sideways scroll and axe clean', async ({ page, seed }) => {
  test.setTimeout(120_000);
  const each = async (selector: string) => {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      for (const width of [390, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await test.step(`${selector} at ${width} px, ${colorScheme}`, async () => {
          await expectFits(page, selector);
          expect(await axeViolations(page)).toEqual([]);
        });
      }
    }
  };
  await page.goto('/login');
  await expectLoginLine(page);
  expect(await loginLine(page).evaluate((element) => getComputedStyle(element).textAlign)).toBe('center');
  await each('.login-form > .app-version');
  await signIn(page, seed.companies[0].email);
  await openAccount(page);
  await expectAccountLine(page);
  await each('.content > .app-version');
});

/** Login in a browser with nothing on the device, as the paused user. */
async function signInPaused(context: BrowserContext, email: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(SEED_PASSWORD);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.locator('.login-form .field .login-error')).toHaveText('Conta pausada. Fale com o administrador.', { timeout: 15_000 });
  return page;
}

test('@p1 33.1-E2E-003 the paused account reads the line on Conta and on Login', async ({ page, browser, request, seed, baseURL }) => {
  test.setTimeout(120_000);
  await resetEmpresaB(seed.companies[1]);
  await withSeedDb((db, auth) => seedRoleUser(db, auth, seed.index, 'engenheiro_de_campo'));
  const campo = workerRoleUser(seed.index, 'engenheiro_de_campo');
  const admin = await adminApi(request, seed.companies[1].email);
  await signIn(page, campo.email);
  await admin.act('pause', campo.userId);
  try {
    // The boot reads the pause from the server and keeps him on the device's own screens.
    await page.reload();
    await expect(page.locator('.banner-slot .banner[data-banner="paused"]')).toBeVisible({ timeout: SYNC_CYCLE_TIMEOUT });
    await openAccount(page);
    await expectAccountLine(page);

    const fresh = await browser.newContext({ baseURL, serviceWorkers: 'block' });
    try {
      await expectLoginLine(await signInPaused(fresh, campo.email));
    } finally {
      await fresh.close();
    }
  } finally {
    await admin.act('reactivate', campo.userId);
  }
});
