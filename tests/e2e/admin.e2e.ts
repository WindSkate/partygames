import { expect, test, type Page } from '@playwright/test';
import { gradientPng, toneWav } from './media-files.ts';

/** The development default; set ADMIN_PASSWORD when testing another stack. */
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin';

async function signIn(page: Page): Promise<void> {
  await page.goto('/admin');
  await page.getByLabel('Пароль').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Наборы вопросов' })).toBeVisible();
}

test('the admin panel rejects a wrong password', async ({ page }) => {
  await page.goto('/admin');
  await page.getByLabel('Пароль').fill('definitely-not-the-password');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('alert')).toHaveText('Неверный пароль.');
  const response = await page.request.post('/api/admin/games/quiz', {
    data: { action: 'packs.list' },
  });
  expect(response.status()).toBe(401);
});

test('a pack made in the admin panel, with an image and a sound, is played on the screen', async ({
  browser,
}) => {
  // "Я…" sorts after the seed pack, so other tests keep their default pack.
  const title = `Я e2e ${Date.now().toString(36)}`;
  const tvContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvContext.newPage();
  tv.on('dialog', (dialog) => void dialog.accept());
  await signIn(tv);

  await tv.getByPlaceholder('Например: Кино 90-х').fill(title);
  await tv.getByRole('button', { name: 'Создать' }).click();
  await expect(tv).toHaveURL(/\/admin\/quiz\/\d+$/);
  const packId = tv.url().split('/').pop() ?? '';

  try {
    await tv.getByRole('button', { name: '+ Добавить вопрос' }).click();
    const question = tv.getByRole('listitem', { name: 'Вопрос 1' });
    await question.getByPlaceholder('Текст вопроса').fill('Какого цвета этот градиент?');
    for (const [index, letter] of ['А', 'Б', 'В', 'Г'].entries()) {
      await question
        .getByLabel(`Вариант ${letter} вопроса 1`)
        .fill(['Синий', 'Оранжевый', 'Зелёный', 'Серый'][index] ?? '');
    }
    await question.getByLabel('Вариант Б правильный').check();
    await question.getByLabel('Картинка для вопроса 1').setInputFiles({
      name: 'gradient.png',
      mimeType: 'image/png',
      buffer: gradientPng(),
    });
    await expect(question.getByRole('img', { name: 'Картинка вопроса 1' })).toBeVisible();
    await question.getByLabel('Звук для вопроса 1').setInputFiles({
      name: 'tone.wav',
      mimeType: 'audio/wav',
      buffer: toneWav(),
    });
    await expect(question.getByLabel('Звук вопроса 1')).toBeAttached();

    await tv.getByRole('button', { name: 'Сохранить' }).click();
    await expect(tv.getByRole('status')).toContainText('Сохранено');

    // The saved pack survives a reload.
    await tv.reload();
    await expect(tv.getByRole('img', { name: 'Картинка вопроса 1' })).toBeVisible();
    await expect(tv.getByLabel('Вариант Б правильный')).toBeChecked();

    // Play it: the screen creates a room, the captain picks the new pack.
    await tv.goto('/');
    await tv.getByRole('heading', { name: 'Квиз' }).click();
    await expect(tv).toHaveURL(/\/room\/[A-Z]{4}$/);
    const code = tv.url().slice(-4);

    const phoneContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const phone = await phoneContext.newPage();
    await phone.goto(`/join?code=${code}`);
    await phone.getByLabel('Ваше имя').fill('Аня');
    await phone.getByRole('button', { name: 'Войти' }).click();
    await expect(phone).toHaveURL(new RegExp(`/play/${code}$`));

    const packLabel = `${title} (1)`;
    const packSelect = phone.locator('select', {
      has: phone.locator('option', { hasText: packLabel }),
    });
    if ((await packSelect.count()) > 0) await packSelect.selectOption({ label: packLabel });
    else await phone.getByRole('radio', { name: packLabel }).click();
    await expect(tv.getByText(title)).toBeVisible();
    await phone.getByRole('button', { name: 'Начать игру' }).click();

    const image = tv.getByRole('img', { name: 'Иллюстрация к вопросу' });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth))
      .toBe(640);
    await expect(tv.getByRole('button', { name: /Звучит|Ещё раз|Включить звук/ })).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'Какого цвета этот градиент?' })).toBeVisible();
    await tv.screenshot({ path: test.info().outputPath('screen-question.png') });

    await phone.getByRole('radio', { name: /Оранжевый/ }).click();
    await phone.getByRole('button', { name: 'Подтвердить ответ' }).click();
    await expect(tv.getByText('Правильный ответ')).toBeVisible();
    await expect(image).toBeVisible();
    await expect(phone.getByText(/^\+\d+ очк/)).toBeVisible();
    await expect(tv.getByRole('heading', { name: 'Победа: Аня!' })).toBeVisible({
      timeout: 15_000,
    });
    await phoneContext.close();
  } finally {
    const response = await tv.request.post('/api/admin/games/quiz', {
      data: { action: 'packs.delete', payload: { id: packId } },
    });
    expect(response.ok()).toBe(true);
    await tvContext.close();
  }
});
