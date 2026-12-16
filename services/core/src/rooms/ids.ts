import { randomBytes, randomInt } from 'node:crypto';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '@freepotato/protocol';

export function generateRoomCode(): string {
  let code = '';
  for (let index = 0; index < ROOM_CODE_LENGTH; index++) {
    code += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

/** Unguessable secret for session tokens. */
export function generateToken(): string {
  return randomBytes(24).toString('base64url');
}

export function generatePlayerId(): string {
  return randomBytes(8).toString('base64url');
}
