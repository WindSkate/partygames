import { expect, test, type Page } from '@playwright/test';
import { beatWav, gradientPng, toneWav } from './media-files.ts';

/** The development default; set ADMIN_PASSWORD when testing another stack. */
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin';

/** Signs in and opens a section from the list of games and shared parts. */
async function signIn(
  page: Page,
  section: 'Наборы вопросов' | 'Треки' | 'Вопросы интервью',
): Promise<void> {
  await page.goto('/admin');
  await page.getByLabel('Пароль').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('heading', { name: 'Разделы' })).toBeVisible();
  await page.getByRole('link', { name: section }).click();
  const heading = section === 'Треки' ? 'Музыка' : section;
  await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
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
  await signIn(tv, 'Наборы вопросов');

  await tv.getByPlaceholder('Например: Кино 90-х').fill(title);
  await tv.getByRole('button', { name: 'Создать' }).click();
  await expect(tv).toHaveURL(/\/admin\/quiz\/packs\/\d+$/);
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

    // Packs are cards: on the captain's phone to pick, on the screen for everyone.
    await phone.getByRole('button', { name: /^Категория:/ }).click();
    await phone.getByRole('radio', { name: title, exact: true }).click();
    const chosenCard = tv.locator(
      '[data-testid="option-card"][aria-current="true"][aria-hidden="false"]',
    );
    await expect(tv.getByRole('heading', { name: `Категория: ${title}` })).toBeVisible();
    await expect(chosenCard).toContainText(title);
    await expect(chosenCard).toContainText('1 вопрос');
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

test('lobby music uploaded in the admin panel plays on the screen, unless the game switches it off', async ({
  browser,
}) => {
  const title = `e2e beat ${Date.now().toString(36)}`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('dialog', (dialog) => void dialog.accept());
  await signIn(page, 'Треки');

  await page.getByLabel('Треки: Музыка лобби').setInputFiles({
    name: `${title}.wav`,
    mimeType: 'audio/wav',
    buffer: beatWav(120),
  });
  const lobby = page.getByRole('list', { name: 'Музыка лобби' });
  const row = lobby
    .getByRole('listitem')
    .filter({ has: page.getByRole('button', { name: `Удалить трек «${title}»` }) });
  await expect(row).toBeVisible();
  // The tempo is detected in the browser while the file uploads.
  const bpm = Number(await row.getByLabel(/Темп трека/).inputValue());
  expect(Math.abs(bpm - 120)).toBeLessThan(2);

  const music = (await (await page.request.get('/api/admin/music')).json()) as {
    tracks: { id: string; title: string; enabled: boolean }[];
  };
  const trackId = music.tracks.find((track) => track.title === title)?.id ?? '';

  try {
    // Other lobby tracks may exist; switch them off so the new one is the only choice.
    // Only tracks that play now: ones the user turned off stay off afterwards.
    const others = music.tracks.filter((track) => track.id !== trackId && track.enabled);
    await setEnabled(page, others, false);
    try {
      await page.goto('/');
      await page.getByRole('heading', { name: 'Квиз' }).click();
      await expect(page).toHaveURL(/\/room\/[A-Z]{4}$/);
      await expect(page.getByTestId('music-track')).toHaveText(`♪ ${title}`);
      await expect(page.getByRole('button', { name: 'Включить звук' })).toHaveCount(0);

      // The same room in a fresh browser session (like a TV that starts straight in
      // the room): nobody has interacted with the site yet, so the browser blocks
      // sound and the screen offers a button. The host token comes along.
      const freshContext = await browser.newContext({ storageState: await context.storageState() });
      const fresh = await freshContext.newPage();
      await fresh.addInitScript(emulateAutoplayPolicy);
      await fresh.goto(page.url());
      const unlock = fresh.getByRole('button', { name: 'Включить звук' });
      await expect(unlock).toBeVisible();
      await unlock.click();
      await expect(unlock).toHaveCount(0);
      await expect(fresh.getByTestId('music-track')).toHaveText(`♪ ${title}`);
      await freshContext.close();
      // An empty room closes without asking; the music stops with it.
      await page.getByRole('button', { name: 'Закрыть комнату' }).click();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('music-track')).toHaveCount(0);

      // Switched off for the quiz's lobby, the same track no longer plays there.
      await page.goto('/admin/music/tracks');
      const lobbySwitch = page.getByLabel('Квиз: музыка в лобби');
      await expect(lobbySwitch).toBeChecked();
      await lobbySwitch.uncheck();
      await expect(lobbySwitch).not.toBeChecked();
      try {
        await page.reload();
        await expect(page.getByLabel('Квиз: музыка в лобби')).not.toBeChecked();
        await page.goto('/');
        await page.getByRole('heading', { name: 'Квиз' }).click();
        await expect(page).toHaveURL(/\/room\/[A-Z]{4}$/);
        await expect(page.getByRole('button', { name: 'Начать игру' })).toBeVisible();
        // The screen asks for the music as the lobby opens; give it time to answer.
        await page.waitForTimeout(2000);
        await expect(page.getByTestId('music-track')).toHaveText('');
        await page.getByRole('button', { name: 'Закрыть комнату' }).click();
      } finally {
        const response = await page.request.put('/api/admin/music/games/quiz', {
          data: { lobby: true, game: true },
        });
        expect(response.ok()).toBe(true);
      }
    } finally {
      await setEnabled(page, others, true);
    }
  } finally {
    const response = await page.request.delete(`/api/admin/music/tracks/${trackId}`);
    expect(response.ok()).toBe(true);
    await context.close();
  }
});
test('Potato News questions are added, switched off and deleted in the admin panel', async ({
  browser,
}) => {
  const tag = Date.now().toString(36);
  const first = `Что ${tag} делает по утрам?`;
  const second = `Куда {player} спрятал ${tag}?`;
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.on('dialog', (dialog) => void dialog.accept());
  try {
    await signIn(page, 'Вопросы интервью');
    await page.getByLabel('Новые вопросы — по одному на строку').fill(`${first}\n\n${second}\n`);
    await page.getByRole('button', { name: 'Добавить 2' }).click();

    const list = page.getByRole('list', { name: 'Вопросы' });
    const row = (text: string) =>
      list
        .getByRole('listitem')
        .filter({ has: page.getByRole('button', { name: `Удалить вопрос «${text}»` }) });
    await expect(row(first)).toBeVisible();
    await expect(row(second)).toBeVisible();

    // Switched off, the question stays off after a reload.
    await row(first).getByLabel('В игре').uncheck();
    await page.reload();
    await expect(row(first).getByLabel('В игре')).not.toBeChecked();
    await expect(row(second).getByLabel('В игре')).toBeChecked();

    for (const text of [first, second]) {
      await row(text)
        .getByRole('button', { name: `Удалить вопрос «${text}»` })
        .click();
      await expect(row(text)).toHaveCount(0);
    }
  } finally {
    // A test that stopped halfway leaves no questions behind for real games.
    const listed = (await (
      await page.request.post('/api/admin/games/potato-news', {
        data: { action: 'questions.list' },
      })
    ).json()) as { result?: { questions: { id: string; text: string }[] } };
    for (const question of listed.result?.questions ?? []) {
      if (!question.text.includes(tag)) continue;
      await page.request.post('/api/admin/games/potato-news', {
        data: { action: 'questions.delete', payload: { id: question.id } },
      });
    }
    await context.close();
  }
});

/** Only enabled tracks are switched off and back on; disabled ones stay as they were. */
async function setEnabled(
  page: Page,
  tracks: { id: string; enabled?: boolean }[],
  enabled: boolean,
): Promise<void> {
  for (const track of tracks.filter((entry) => entry.enabled !== false)) {
    const response = await page.request.patch(`/api/admin/music/tracks/${track.id}`, {
      data: { enabled },
    });
    expect(response.ok()).toBe(true);
  }
}

/**
 * Headless Chromium plays sound without any user gesture, whatever the flags.
 * This init script makes it behave like a real browser on a cold start: audio
 * contexts stay suspended and media refuses to play until a real click or key.
 */
function emulateAutoplayPolicy(): void {
  let activated = false;
  const activate = (event: Event) => {
    if (event.isTrusted) activated = true;
  };
  window.addEventListener('pointerdown', activate, true);
  window.addEventListener('keydown', activate, true);
  const NativeAudioContext = window.AudioContext;
  window.AudioContext = class extends NativeAudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      if (!activated) void this.suspend();
    }
    override resume(): Promise<void> {
      return activated ? super.resume() : new Promise<void>(() => {});
    }
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    return activated
      ? play.call(this)
      : Promise.reject(new DOMException('Autoplay is blocked', 'NotAllowedError'));
  };
}
