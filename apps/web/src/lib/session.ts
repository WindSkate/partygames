/** Session secrets and preferences kept in this browser. */

const hostKey = (code: string) => `freepotato.host.${code}`;
const playerKey = (code: string) => `freepotato.player.${code}`;
const leftKey = (code: string) => `freepotato.left.${code}`;
const NAME_KEY = 'freepotato.name';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be unavailable in private modes; the session then lasts until reload.
  }
}

export const session = {
  getHostToken: (code: string) => read(hostKey(code)),
  setHostToken: (code: string, token: string | null) => write(hostKey(code), token),
  getPlayerToken: (code: string) => read(playerKey(code)),
  setPlayerToken: (code: string, token: string | null) => write(playerKey(code), token),
  /** Token of a seat this browser left: joining the room again brings the player back as before. */
  getLeftToken: (code: string) => read(leftKey(code)),
  setLeftToken: (code: string, token: string | null) => write(leftKey(code), token),
  getName: () => read(NAME_KEY) ?? '',
  setName: (name: string) => write(NAME_KEY, name),
};
