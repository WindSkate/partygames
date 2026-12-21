import { z } from 'zod';
import { MediaKeySchema } from '../media.ts';
import { QUIZ_OPTION_COUNT } from './quiz.ts';

/**
 * Content management for the quiz: the admin actions core relays to the game
 * (`POST /api/admin/games/quiz` → Redis) for question packs, and the pack file
 * format used by seed packs and import/export. Music is shared by all games
 * and lives in core (see music.ts).
 */

export const QUIZ_LIMITS = {
  titleLength: 80,
  descriptionLength: 300,
  questionLength: 300,
  optionLength: 120,
  questionsPerPack: 500,
} as const;

const trimmed = (max: number) => z.string().trim().min(1).max(max);

export const QuizQuestionDataSchema = z.object({
  text: trimmed(QUIZ_LIMITS.questionLength),
  options: z.array(trimmed(QUIZ_LIMITS.optionLength)).length(QUIZ_OPTION_COUNT),
  /** Index of the right option. */
  correct: z
    .number()
    .int()
    .min(0)
    .max(QUIZ_OPTION_COUNT - 1),
  /** Media keys (see `mediaUrl`); the image is shown and the audio played on the screen. */
  image: MediaKeySchema.nullable().default(null),
  audio: MediaKeySchema.nullable().default(null),
});
export type QuizQuestionData = z.infer<typeof QuizQuestionDataSchema>;

const packFields = {
  title: trimmed(QUIZ_LIMITS.titleLength),
  description: z.string().trim().max(QUIZ_LIMITS.descriptionLength).default(''),
  questions: z.array(QuizQuestionDataSchema).max(QUIZ_LIMITS.questionsPerPack),
};

/** A pack as a JSON file: seed packs in `services/game-quiz/seed`, import/export. */
export const QuizPackFileSchema = z.object({
  /** Stable id used in lobby settings; generated when missing. */
  slug: z
    .string()
    .regex(/^[a-z0-9-]{1,60}$/)
    .optional(),
  ...packFields,
  questions: packFields.questions.min(1),
});
export type QuizPackFile = z.infer<typeof QuizPackFileSchema>;

export const QuizPackIdSchema = z.string().regex(/^\d{1,18}$/);

export const QuizPackSummarySchema = z.object({
  id: QuizPackIdSchema,
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  questionCount: z.number().int(),
  /** ISO timestamp. */
  updatedAt: z.string(),
});
export type QuizPackSummary = z.infer<typeof QuizPackSummarySchema>;

export const QuizPackSchema = z.object({ id: QuizPackIdSchema, slug: z.string(), ...packFields });
export type QuizPack = z.infer<typeof QuizPackSchema>;

const empty = z.object({}).default({});

/** Payload and result schema of every admin action the quiz handles. */
export const QuizAdminActions = {
  'packs.list': {
    payload: empty,
    result: z.object({ packs: z.array(QuizPackSummarySchema) }),
  },
  'packs.get': {
    payload: z.object({ id: QuizPackIdSchema }),
    result: QuizPackSchema,
  },
  /** Creates an empty pack, or a full one when importing a file. */
  'packs.create': {
    payload: z.object({ ...packFields, questions: packFields.questions.default([]) }),
    result: QuizPackSummarySchema,
  },
  /** Replaces the title, description and every question of a pack. */
  'packs.save': {
    payload: z.object({ id: QuizPackIdSchema, ...packFields }),
    result: QuizPackSummarySchema,
  },
  'packs.delete': {
    payload: z.object({ id: QuizPackIdSchema }),
    result: empty,
  },
} as const;
export type QuizAdminAction = keyof typeof QuizAdminActions;
export type QuizAdminPayload<A extends QuizAdminAction> = z.input<
  (typeof QuizAdminActions)[A]['payload']
>;
export type QuizAdminResult<A extends QuizAdminAction> = z.infer<
  (typeof QuizAdminActions)[A]['result']
>;

export function isQuizAdminAction(action: string): action is QuizAdminAction {
  return Object.hasOwn(QuizAdminActions, action);
}
