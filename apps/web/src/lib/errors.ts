import type { ErrorCode } from '@freepotato/protocol';

export type ClientError = ErrorCode | 'TIMEOUT';

const messages: Record<ClientError, string> = {
  INVALID_REQUEST: 'Проверьте введённые данные.',
  ROOM_NOT_FOUND: 'Комнаты с таким кодом нет. Проверьте код на экране телевизора.',
  SESSION_NOT_FOUND: 'Вы больше не в этой комнате. Зайдите заново.',
  NAME_TAKEN: 'Это имя уже занято в комнате. Выберите другое.',
  ROOM_FULL: 'В комнате нет свободных мест.',
  GAME_NOT_AVAILABLE: 'Игра сейчас недоступна: её сервис не запущен.',
  NOT_ENOUGH_PLAYERS: 'Чтобы начать, нужно больше игроков.',
  NOT_ALLOWED: 'Это может сделать только капитан.',
  WRONG_STATE: 'Сейчас это действие недоступно.',
  INTERNAL: 'На сервере произошла ошибка. Попробуйте ещё раз.',
  TIMEOUT: 'Сервер не ответил. Проверьте подключение к интернету.',
};

export function errorMessage(error: ClientError): string {
  return messages[error];
}
