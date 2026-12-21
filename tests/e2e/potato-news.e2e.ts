import { expect, test, type Browser, type Page } from '@playwright/test';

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

/** Answers both interview questions. */
async function interview(phone: Page, words: [string, string]): Promise<void> {
  for (const [index, text] of words.entries()) {
    await expect(phone.getByText(`Вопрос ${String(index + 1)} из 2`)).toBeVisible();
    await phone.locator('#news-answer').fill(text);
    await phone.getByRole('button', { name: 'Ответить' }).click();
  }
}

/** Lays out «word вдруг word!» from the first two words of the hand. */
async function layout(phone: Page): Promise<void> {
  const hand = phone.getByRole('list', { name: 'Ваши слова' }).getByRole('button');
  await expect(hand.first()).toBeVisible();
  await hand.nth(0).click();
  await phone.getByRole('button', { name: 'вдруг', exact: true }).click();
  await hand.nth(1).click();
  await phone.getByRole('button', { name: 'Знак !' }).click();
  await phone.getByRole('button', { name: 'Сдать в печать' }).click();
}

/**
 * Uses the whole composer: lays out «first вдруг second!», moves «second»
 * left, gives it the ending «-ом», drags «first» to the end and submits
 * «secondом вдруг ! first». Returns the changed word.
 */
async function composeWithEdits(phone: Page): Promise<string> {
  const hand = phone.getByRole('list', { name: 'Ваши слова' }).getByRole('button');
  await expect(hand.first()).toBeVisible();
  const first = (await hand.nth(0).textContent()) ?? '';
  const second = (await hand.nth(1).textContent()) ?? '';
  await hand.nth(0).click();
  await phone.getByRole('button', { name: 'вдруг', exact: true }).click();
  await hand.nth(1).click();
  await phone.getByRole('button', { name: 'Знак !' }).click();

  const headline = phone.getByLabel('Заголовок', { exact: true });
  const tiles = headline.getByRole('button');
  await tiles.nth(2).click();
  await expect(tiles.nth(2)).toHaveAttribute('aria-pressed', 'true');
  await phone.getByRole('button', { name: 'Сдвинуть влево' }).click();
  await expect(tiles).toHaveText([first, second, 'вдруг', '!']);

  await phone.getByRole('button', { name: 'Окончание' }).click();
  const ending = phone.getByLabel(/Окончание слова/);
  await ending.fill(`${await ending.inputValue()}ом`);
  await phone.getByRole('button', { name: 'Готово' }).click();
  const changed = `${second}ом`;
  await expect(tiles).toHaveText([first, changed, 'вдруг', '!']);

  await tiles.nth(0).dragTo(tiles.nth(3));
  await expect(tiles).toHaveText([changed, 'вдруг', '!', first]);
  await phone.getByRole('button', { name: 'Сдать в печать' }).click();
  return changed;
}

/** Votes for the first headline offered. */
async function vote(phone: Page): Promise<void> {
  const options = phone.getByRole('radiogroup', { name: 'Заголовки' }).getByRole('radio');
  await expect(options).toHaveCount(2, { timeout: 40_000 });
  await options.first().click();
  await phone.getByRole('button', { name: 'Отдать голос' }).click();
}

test('Potato News: two rounds from the lobby to the front page', async ({ browser }) => {
  const tvContext = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const tv = await tvContext.newPage();
  await tv.goto('/');
  await tv.getByRole('heading', { name: 'Потато ньюз' }).click();
  await expect(tv).toHaveURL(/\/room\/[A-Z]{4}$/);
  const code = tv.url().slice(-4);

  const anna = await openPhone(browser, code, 'Аня');
  const borya = await openPhone(browser, code, 'Боря');
  const vera = await openPhone(browser, code, 'Вера');
  const phones = [anna, borya, vera];
  await expect(tv.getByText('Игроки: 3 из 8')).toBeVisible();

  // Two rounds, the shortest timers: the second round is the final one.
  await anna.getByRole('button', { name: 'Раунды: меньше' }).click();
  await anna.getByRole('button', { name: 'Начать игру' }).click();
  await expect(tv.getByRole('heading', { name: 'ПОТАТО НЬЮЗ' })).toBeVisible();

  const answers: [string, string][] = [
    ['синий кит съел маршрутку', 'боюсь пауков и налогов'],
    ['бабушка танцует танго', 'огромный пельмень в космосе'],
    ['кот играет на балалайке', 'депутат украл луну'],
  ];

  for (const round of [1, 2]) {
    await expect(tv.getByRole('heading', { name: 'Интервью' })).toBeVisible({ timeout: 20_000 });
    for (const [index, phone] of phones.entries()) {
      await interview(phone, answers[index] ?? ['', '']);
    }
    // Everyone answered, so the layout starts before the timer ends.
    await expect(tv.getByRole('heading', { name: 'Вёрстка' })).toBeVisible();
    if (round === 2) await expect(tv.getByText('ГЛАВНАЯ НОВОСТЬ')).toBeVisible();
    let changed = '';
    for (const phone of phones) {
      if (phone === anna && round === 1) changed = await composeWithEdits(phone);
      else await layout(phone);
    }
    await expect(tv.getByRole('heading', { name: 'В печать!' })).toBeVisible();
    await expect(tv.getByText('Заголовок 1 из 3')).toBeVisible();
    await expect(anna.getByText('Ваш заголовок')).toBeVisible();
    if (changed) await expect(anna.getByText(changed).first()).toBeVisible();

    for (const phone of phones) await vote(phone);
    await expect(tv.getByText('Слова подсвечены цветом их авторов')).toBeVisible();
    await expect(anna.getByText(/как автору|В этом раунде без заголовка/)).toBeVisible();
    if (round === 1) {
      await expect(tv.getByText('Раунд 1 из 2')).toBeVisible({ timeout: 20_000 });
    }
  }

  // The front page of the issue, with the newsroom's standings.
  await expect(tv.getByRole('heading', { name: 'Редакция' })).toBeVisible({ timeout: 20_000 });
  await expect(tv.getByText(/Свежий номер/)).toBeVisible();
  await expect(tv.getByText('Главный редактор').first()).toBeVisible();
  await expect(anna.getByRole('heading', { name: /место|Вы победили/ })).toBeVisible();
  await expect(anna.getByRole('button', { name: 'Играть ещё' })).toBeVisible();

  await tv.getByRole('button', { name: 'В лобби' }).click();
  await expect(tv.getByTestId('room-code')).toHaveText(code);
});
