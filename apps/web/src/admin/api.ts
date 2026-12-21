import {
  AdminErrorBodySchema,
  AdminMusicSchema,
  AdminSessionSchema,
  AdminTrackSchema,
  GameMusicSwitchSchema,
  MEDIA_MAX_BYTES,
  MascotPhraseListSchema,
  MascotPhraseSchema,
  MediaUploadResultSchema,
  NEWS_GAME_ID,
  NewsAdminActions,
  QuizAdminActions,
  type AdminErrorCode,
  type AdminMusic,
  type AdminSession,
  type AdminTrack,
  type GameMusicSwitch,
  type GameMusicSwitchUpdate,
  type MascotPhrase,
  type MascotPhraseUpdate,
  type MediaKind,
  type MediaUploadResult,
  type NewsAdminAction,
  type NewsAdminPayload,
  type NewsAdminResult,
  type QuizAdminAction,
  type QuizAdminPayload,
  type QuizAdminResult,
  type TrackCreate,
  type TrackUpdate,
} from '@freepotato/protocol';

/** Client of core's admin API (`/api/admin`); the session lives in an HttpOnly cookie. */

export type AdminError = AdminErrorCode | 'NETWORK';

export class AdminApiError extends Error {
  readonly code: AdminError;
  constructor(code: AdminError) {
    super(code);
    this.code = code;
  }
}

const messages: Record<AdminError, string> = {
  ADMIN_DISABLED: 'Админка выключена: на сервере не задан пароль ADMIN_PASSWORD.',
  UNAUTHORIZED: 'Сессия закончилась. Войдите снова.',
  WRONG_PASSWORD: 'Неверный пароль.',
  TOO_MANY_ATTEMPTS: 'Слишком много попыток. Подождите несколько минут.',
  INVALID_REQUEST: 'Сервер не принял данные. Проверьте поля.',
  NOT_FOUND: 'Не найдено: возможно, это уже удалили.',
  UNSUPPORTED_MEDIA:
    'Этот формат не подходит. Картинки: JPG, PNG, WebP, GIF. Звук: MP3, OGG, WAV, M4A.',
  TOO_LARGE: 'Файл слишком большой.',
  GAME_NOT_AVAILABLE: 'Сервис игры не запущен. Попробуйте позже.',
  TIMEOUT: 'Сервер не ответил вовремя. Попробуйте ещё раз.',
  INTERNAL: 'На сервере произошла ошибка. Попробуйте ещё раз.',
  NETWORK: 'Нет связи с сервером. Проверьте подключение.',
};

export function adminErrorMessage(error: unknown): string {
  return error instanceof AdminApiError ? messages[error.code] : messages.INTERNAL;
}

/** Notified when any request finds the session gone, so the app shows the login form. */
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

async function call(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`/api/admin${path}`, { credentials: 'same-origin', ...init });
  } catch {
    throw new AdminApiError('NETWORK');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const parsed = AdminErrorBodySchema.safeParse(body);
  const code = parsed.success ? parsed.data.error : 'INTERNAL';
  if (code === 'UNAUTHORIZED') onUnauthorized();
  throw new AdminApiError(code);
}

const sendJson = (method: 'POST' | 'PATCH' | 'PUT', path: string, data: unknown) =>
  call(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
const postJson = (path: string, data: unknown) => sendJson('POST', path, data);

export async function getSession(): Promise<AdminSession> {
  return AdminSessionSchema.parse(await call('/session', { method: 'GET' }));
}

export async function login(password: string): Promise<AdminSession> {
  return AdminSessionSchema.parse(await postJson('/login', { password }));
}

export async function logout(): Promise<void> {
  await postJson('/logout', {});
}

export async function uploadMedia(file: File, kind: MediaKind): Promise<MediaUploadResult> {
  if (file.size > MEDIA_MAX_BYTES[kind]) throw new AdminApiError('TOO_LARGE');
  const result = MediaUploadResultSchema.parse(
    await call('/media', {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file,
    }),
  );
  if (result.kind !== kind) throw new AdminApiError('UNSUPPORTED_MEDIA');
  return result;
}

/** Runs a game's admin action (core relays it to the game) and returns its raw result. */
async function gameAdmin(gameId: string, action: string, payload: unknown): Promise<unknown> {
  const body = (await postJson(`/games/${gameId}`, { action, payload })) as { result?: unknown };
  return body.result;
}

/** Runs a quiz admin action; the result is validated against its schema. */
export async function quizAdmin<A extends QuizAdminAction>(
  action: A,
  payload: QuizAdminPayload<A>,
): Promise<QuizAdminResult<A>> {
  const result = await gameAdmin('quiz', action, payload);
  return QuizAdminActions[action].result.parse(result) as QuizAdminResult<A>;
}

/** Runs a Potato News admin action; the result is validated against its schema. */
export async function newsAdmin<A extends NewsAdminAction>(
  action: A,
  payload: NewsAdminPayload<A>,
): Promise<NewsAdminResult<A>> {
  const result = await gameAdmin(NEWS_GAME_ID, action, payload);
  return NewsAdminActions[action].result.parse(result) as NewsAdminResult<A>;
}

export async function listMascotPhrases(): Promise<MascotPhrase[]> {
  return MascotPhraseListSchema.parse(await call('/mascot/phrases', { method: 'GET' })).phrases;
}

export async function createMascotPhrase(text: string): Promise<MascotPhrase> {
  return MascotPhraseSchema.parse(await postJson('/mascot/phrases', { text }));
}

export async function updateMascotPhrase(
  id: string,
  change: MascotPhraseUpdate,
): Promise<MascotPhrase> {
  return MascotPhraseSchema.parse(await sendJson('PATCH', `/mascot/phrases/${id}`, change));
}

export async function deleteMascotPhrase(id: string): Promise<void> {
  await call(`/mascot/phrases/${id}`, { method: 'DELETE' });
}

export async function getMusic(): Promise<AdminMusic> {
  return AdminMusicSchema.parse(await call('/music', { method: 'GET' }));
}

export async function createTrack(track: TrackCreate): Promise<AdminTrack> {
  return AdminTrackSchema.parse(await postJson('/music/tracks', track));
}

export async function updateTrack(id: string, change: TrackUpdate): Promise<AdminTrack> {
  return AdminTrackSchema.parse(await sendJson('PATCH', `/music/tracks/${id}`, change));
}

export async function deleteTrack(id: string): Promise<void> {
  await call(`/music/tracks/${id}`, { method: 'DELETE' });
}

export async function setGameMusic(
  gameId: string,
  change: GameMusicSwitchUpdate,
): Promise<GameMusicSwitch> {
  return GameMusicSwitchSchema.parse(await sendJson('PUT', `/music/games/${gameId}`, change));
}
