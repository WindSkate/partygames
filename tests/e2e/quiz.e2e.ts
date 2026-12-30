import { expect, test, type Browser, type Page } from '@playwright/test';

const QUESTIONS = 5;

async function openPhone(browser: Browser, code: string, name: string): Promise<Page> {
  // A separate context per phone: its own storage, like a separate device.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto(`/join?code=${code}`);
  await page.getByLabel('Ваше имя').fill(name);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(new RegExp(`/play/${code}$`));
  return page;
}

/** `last`: the final answer ends the question at once, so it skips the waiting state. */
async function answer(
  phone: Page,
  questionNumber: number,
  option: number,
  last = false,
): Promise<void> {
  await expect(phone.getByText(`Вопрос ${questionNumber} из ${QUESTIONS}`)).toBeVisible();
  await phone
    .getByRole('radiogroup', { name: 'Варианты ответа' })
    .getByRole('radio')
    .nth(option)
    .click();
  await phone.getByRole('button', { name: 'Подтвердить ответ' }).click();
  if (!last) await expect(phone.getByText('Ответ принят')).toBeVisible();
}

test('a full quiz: lobby, settings, five questions, results, back to lobby', async ({
  browser,
}) => {
  const tvContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvContext.newPage();
  await tv.goto('/');
  await expect(tv.getByRole('link', { name: 'Подключитесь к лобби' })).toBeVisible();
  await tv.getByRole('heading', { name: 'Квиз' }).click();
  await expect(tv).toHaveURL(/\/room\/[A-Z]{4}$/);
  const code = tv.url().slice(-4);
  await expect(tv.getByTestId('room-code')).toHaveText(code);

  const anna = await openPhone(browser, code, 'Аня');
  const borya = await openPhone(browser, code, 'Боря');
  await expect(tv.getByText('Игроки: 2 из 12')).toBeVisible();
  await expect(anna.getByText('капитан', { exact: true })).toBeVisible();
  await expect(borya.getByText('Капитан Аня начнёт игру')).toBeVisible();

  // A player renames in the lobby; names stay unique and the screen follows.
  await borya.getByRole('button', { name: 'Изменить имя' }).click();
  await borya.getByLabel('Новое имя').fill('аня');
  await borya.getByRole('button', { name: 'Сохранить' }).click();
  await expect(borya.getByText('Это имя уже занято')).toBeVisible();
  await borya.getByLabel('Новое имя').fill('Борис');
  await borya.getByRole('button', { name: 'Сохранить' }).click();
  await expect(borya.getByText('Борис (вы)')).toBeVisible();
  await expect(tv.getByText('Борис', { exact: true })).toBeVisible();

  // The captain picks the seed pack (a stack may hold other packs) and a short game;
  // the screen mirrors the setting.
  await anna.getByRole('button', { name: /^Категория:/ }).click();
  await anna.getByRole('radio', { name: 'Обо всём понемногу', exact: true }).click();
  await expect(tv.getByRole('heading', { name: 'Категория: Обо всём понемногу' })).toBeVisible();
  await anna.getByRole('radio', { name: String(QUESTIONS), exact: true }).click();
  await expect(tv.getByText(String(QUESTIONS), { exact: true })).toBeVisible();
  await anna.getByRole('button', { name: 'Начать игру' }).click();
  await expect(tv.getByText('Приготовьтесь!')).toBeVisible();

  for (let question = 1; question <= QUESTIONS; question++) {
    await answer(anna, question, 0);
    await answer(borya, question, 1, true);
    // Everyone answered, so the correct answer is revealed before the timer ends.
    await expect(tv.getByText('Правильный ответ')).toBeVisible();
    await expect(anna.getByText(/^(\+\d+ очк|Мимо)/)).toBeVisible();
  }

  await expect(tv.getByRole('heading', { name: /^(Победа|Ничья)/ })).toBeVisible({
    timeout: 30_000,
  });
  await expect(tv.getByText('верных:').first()).toBeVisible();
  await expect(anna.getByRole('heading', { name: /место|Вы победили/ })).toBeVisible();
  await expect(anna.getByRole('button', { name: 'Играть ещё' })).toBeVisible();
  await expect(borya.getByText('Капитан решает, что дальше')).toBeVisible();

  await tv.getByRole('button', { name: 'В лобби' }).click();
  await expect(tv.getByTestId('room-code')).toHaveText(code);
  await expect(anna.getByRole('button', { name: 'Начать игру' })).toBeVisible();

  // Closing the room asks first, then sends everyone away.
  await tv.getByRole('button', { name: 'Закрыть комнату' }).click();
  const dialog = tv.getByRole('alertdialog');
  await expect(dialog).toContainText(`Закрыть комнату ${code}?`);
  await dialog.getByRole('button', { name: 'Остаться' }).click();
  await expect(dialog).toBeHidden();
  await tv.getByRole('button', { name: 'Закрыть комнату' }).click();
  await tv.getByRole('alertdialog').getByRole('button', { name: 'Закрыть комнату' }).click();
  await expect(tv).toHaveURL(/\/$/);
  await expect(tv.getByRole('heading', { name: 'Во что играем?' })).toBeVisible();
  await expect(anna.getByRole('heading', { name: 'Комната закрыта' })).toBeVisible();
  await expect(borya.getByRole('heading', { name: 'Комната закрыта' })).toBeVisible();
});

test('a phone opening the main menu goes straight to joining', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/join$/);
  await expect(page.getByLabel('Код комнаты')).toBeVisible();
});
