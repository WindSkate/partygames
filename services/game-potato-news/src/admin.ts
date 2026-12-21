import type { Sql } from 'postgres';
import {
  NewsAdminActions as Actions,
  type GameAdminError,
  type GameAdminRequest,
} from '@freepotato/protocol';
import {
  createQuestions,
  createRubric,
  deleteQuestion,
  deleteRubric,
  listQuestions,
  listReserve,
  listRubrics,
  saveReserve,
  updateQuestion,
  updateRubric,
} from './content.ts';

export interface AdminOutcome {
  reply: { ok: true; result: unknown } | { ok: false; error: GameAdminError };
  /** Content changed, so games should draw from it again. */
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
    case 'questions.list':
      return ok({ questions: await listQuestions(sql) });

    case 'questions.create': {
      const payload = Actions['questions.create'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return ok({ questions: await createQuestions(sql, payload.data.texts) }, true);
    }

    case 'questions.update': {
      const payload = Actions['questions.update'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      const question = await updateQuestion(sql, payload.data);
      return question ? ok(question, true) : fail('NOT_FOUND');
    }

    case 'questions.delete': {
      const payload = Actions['questions.delete'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return (await deleteQuestion(sql, payload.data.id)) ? ok({}, true) : fail('NOT_FOUND');
    }

    case 'rubrics.list':
      return ok({ rubrics: await listRubrics(sql) });

    case 'rubrics.create': {
      const payload = Actions['rubrics.create'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return ok(await createRubric(sql, payload.data), true);
    }

    case 'rubrics.update': {
      const payload = Actions['rubrics.update'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      const rubric = await updateRubric(sql, payload.data);
      return rubric ? ok(rubric, true) : fail('NOT_FOUND');
    }

    case 'rubrics.delete': {
      const payload = Actions['rubrics.delete'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return (await deleteRubric(sql, payload.data.id)) ? ok({}, true) : fail('NOT_FOUND');
    }

    case 'reserve.get':
      return ok({ words: await listReserve(sql) });

    case 'reserve.save': {
      const payload = Actions['reserve.save'].payload.safeParse(input);
      if (!payload.success) return fail('INVALID_REQUEST');
      return ok({ words: await saveReserve(sql, payload.data.words) }, true);
    }

    default:
      return fail('INVALID_REQUEST');
  }
}
