import { useEffect, useState } from 'react';
import { request } from './socket.ts';

/** Difference between the server clock and this device's clock, in ms. */
let offsetMs = 0;

export function serverNow(): number {
  return Date.now() + offsetMs;
}

/** Estimates the offset from one round trip; call after every (re)connect. */
export async function syncClock(): Promise<void> {
  const sentAt = Date.now();
  const result = await request('clock:sync', {});
  const receivedAt = Date.now();
  if (result.ok) offsetMs = result.now - (sentAt + receivedAt) / 2;
}

/** Milliseconds left until a server-clock deadline, refreshed several times a second. */
export function useCountdown(deadline: number | null): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    if (deadline === null) return;
    const timer = setInterval(() => setNow(serverNow()), 200);
    return () => clearInterval(timer);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, deadline - now);
}
