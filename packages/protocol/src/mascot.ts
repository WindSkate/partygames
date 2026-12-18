import { z } from 'zod';

/**
 * Phrases the mascot says now and then in the lobby, written in the admin
 * panel. Core stores them; the screen reads the enabled ones.
 */

/** Long enough for a joke, short enough for two lines next to the mascot. */
export const MASCOT_PHRASE_MAX_LENGTH = 80;

const PhraseTextSchema = z.string().trim().min(1).max(MASCOT_PHRASE_MAX_LENGTH);

export const MascotPhraseSchema = z.object({
  id: z.string(),
  text: z.string(),
  /** Off: kept in the list but never said. */
  enabled: z.boolean(),
});
export type MascotPhrase = z.infer<typeof MascotPhraseSchema>;

/** `GET /api/admin/mascot/phrases`, oldest first. */
export const MascotPhraseListSchema = z.object({ phrases: z.array(MascotPhraseSchema) });

/** `POST /api/admin/mascot/phrases`; answers with the new `MascotPhrase`. */
export const MascotPhraseCreateSchema = z.object({ text: PhraseTextSchema });
export type MascotPhraseCreate = z.infer<typeof MascotPhraseCreateSchema>;

/** `PATCH /api/admin/mascot/phrases/:id`; answers with the changed `MascotPhrase`. */
export const MascotPhraseUpdateSchema = z
  .object({ text: PhraseTextSchema, enabled: z.boolean() })
  .partial()
  .refine((change) => change.text !== undefined || change.enabled !== undefined);
export type MascotPhraseUpdate = z.infer<typeof MascotPhraseUpdateSchema>;

/** `GET /api/mascot/lines` (public): the texts of the enabled phrases. */
export const MascotLinesSchema = z.object({ lines: z.array(z.string()) });
export type MascotLines = z.infer<typeof MascotLinesSchema>;
