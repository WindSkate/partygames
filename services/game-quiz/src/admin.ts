import type { Sql } from 'postgres';
import {
  QuizAdminActions as Actions,
  type GameAdminError,
  type GameAdminRequest,
} from '@freepotato/protocol';
import { createTrack, deleteTrack, listTracks, updateTrack } from './music.ts';
import { createPack, deletePack, getPack, listAllPacks, savePack } from './packs.ts';

export interface AdminOutcome {
  reply: { ok: true; result: unknown } | { ok: false; error: GameAdminError };
  /** Packs or music changed, so the manifest should be refreshed. */
  changed: boolean;
}

const ok = (result: unknown, changed = false): AdminOutcome => ({
  reply: { ok: true, result },
  changed,
});
const fail = (error: GameAdminError): AdminOutcome => ({
  reply: { ok: false, error },
  changed: false,
});

/** Handles one admin request relayed by core; payloads are validated here. */
export async function handleAdminRequest(
  sql: Sql,
  request: GameAdminRequest,
): Promise<AdminOutcome> {
  const input = request.payload ?? {};
  switch (request.action) {
    case 'packs.list':
      return ok({ packs: await listAllPacks(sql) });

    case 'packs.get': {
      const payload = Actions['packs.get'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      const pack = await getPack(sql, payload.data.id);
      return pack ? ok(pack) : fail('NOT_FOUND');
    }

    case 'packs.create': {
      const payload = Actions['packs.create'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      // A random slug collision is practically impossible; retry once anyway.
      const created =
        (await createPack(sql, payload.data)) ?? (await createPack(sql, payload.data));
      return created ? ok(created, true) : fail('INTERNAL');
    }

    case 'packs.save': {
      const payload = Actions['packs.save'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      const { id, ...content } = payload.data;
      const saved = await savePack(sql, id, content);
      return saved ? ok(saved, true) : fail('NOT_FOUND');
    }

    case 'packs.delete': {
      const payload = Actions['packs.delete'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return (await deletePack(sql, payload.data.id)) ? ok({}, true) : fail('NOT_FOUND');
    }

    case 'music.list':
      return ok({ tracks: await listTracks(sql) });

    case 'music.create': {
      const payload = Actions['music.create'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return ok(await createTrack(sql, payload.data), true);
    }

    case 'music.update': {
      const payload = Actions['music.update'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      const { id, ...changes } = payload.data;
      const updated = await updateTrack(sql, id, changes);
      return updated ? ok(updated, true) : fail('NOT_FOUND');
    }

    case 'music.delete': {
      const payload = Actions['music.delete'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return (await deleteTrack(sql, payload.data.id)) ? ok({}, true) : fail('NOT_FOUND');
    }

    default:
      return fail('INVALID_REQUEST');
  }
}
