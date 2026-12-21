import { useCallback, useState } from 'react';
import { errorMessage, type ClientError } from './errors.ts';

type ActionResult = { ok: true } | { ok: false; error: ClientError };

/** Runs one server request at a time and keeps its error message for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async <R extends ActionResult>(action: () => Promise<R>) => {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (!result.ok) setError(errorMessage(result.error));
      return result;
    } finally {
      setBusy(false);
    }
  }, []);

  const reset = useCallback(() => setError(null), []);

  return { busy, error, run, reset };
}
