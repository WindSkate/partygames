import { z } from 'zod';
import { PlayerPublicSchema } from '../room.ts';

/** Views, inputs, settings and results of the quiz game. */

export const QUIZ_OPTION_COUNT = 4;

/** Setting ids of the quiz (see the game's manifest for labels and ranges). */
export const QuizSettingIds = {
  pack: 'pack',
  questionCount: 'questionCount',
  questionDuration: 'questionDuration',
  speedBonus: 'speedBonus',
} as const;

const answerFields = {
  questionIndex: z.number().int().min(0),
  optionIndex: z
    .number()
    .int()
    .min(0)
    .max(QUIZ_OPTION_COUNT - 1),
};

/**
 * `answer` is a confirmed answer. `pick` is the option currently selected but
 * not confirmed: when time runs out it counts as the answer, without a speed bonus.
 */
export const QuizInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer'), ...answerFields }),
  z.object({ type: z.literal('pick'), ...answerFields }),
]);
export type QuizInput = z.infer<typeof QuizInputSchema>;

export const QuizStandingSchema = z.object({
  playerId: z.string(),
  name: z.string(),
  colorIndex: z.number().int(),
  score: z.number().int(),
  /** Points earned on the last question. */
  delta: z.number().int(),
  correct: z.number().int(),
  /** 1-based; tied scores share a rank. */
  rank: z.number().int(),
  /** Left the room during the game; keeps the points earned until then. */
  left: z.boolean(),
});
export type QuizStanding = z.infer<typeof QuizStandingSchema>;

const question = {
  index: z.number().int(),
  total: z.number().int(),
  text: z.string(),
  options: z.array(z.string()).length(QUIZ_OPTION_COUNT),
  /** Media URLs (see `mediaUrl`), or null. */
  image: z.string().nullable(),
  audio: z.string().nullable(),
};
/** Epoch milliseconds on the server clock. */
const deadline = z.number();

export const QuizScreenViewSchema = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('intro'), total: z.number().int(), deadline }),
  z.object({
    phase: z.literal('question'),
    ...question,
    deadline,
    durationMs: z.number().int(),
    players: z.array(PlayerPublicSchema),
    /** Ids of players who confirmed an answer. */
    answered: z.array(z.string()),
  }),
  z.object({
    phase: z.literal('reveal'),
    ...question,
    correctIndex: z.number().int(),
    players: z.array(PlayerPublicSchema),
    /** Player ids per option, in option order. */
    picks: z.array(z.array(z.string())).length(QUIZ_OPTION_COUNT),
  }),
  z.object({
    phase: z.literal('leaderboard'),
    index: z.number().int(),
    total: z.number().int(),
    standings: z.array(QuizStandingSchema),
    deadline,
  }),
  z.object({ phase: z.literal('final'), standings: z.array(QuizStandingSchema) }),
]);
export type QuizScreenView = z.infer<typeof QuizScreenViewSchema>;

export const QuizPlayerViewSchema = z.discriminatedUnion('phase', [
  z.object({ phase: z.literal('intro'), total: z.number().int(), deadline }),
  z.object({
    phase: z.literal('question'),
    ...question,
    deadline,
    durationMs: z.number().int(),
    /** The confirmed answer, or null. */
    answeredIndex: z.number().int().nullable(),
    /** The selected, not yet confirmed option; restores the selection after a reconnect. */
    pickedIndex: z.number().int().nullable(),
    /** False for players who joined during this question. */
    canAnswer: z.boolean(),
    /** The player's total so far; a late joiner starts with the lowest score in the game. */
    score: z.number().int(),
  }),
  z.object({
    phase: z.literal('reveal'),
    ...question,
    correctIndex: z.number().int(),
    answeredIndex: z.number().int().nullable(),
    gained: z.number().int(),
    score: z.number().int(),
  }),
  z.object({
    phase: z.literal('final'),
    rank: z.number().int(),
    score: z.number().int(),
    correct: z.number().int(),
    total: z.number().int(),
    playerCount: z.number().int(),
  }),
]);
export type QuizPlayerView = z.infer<typeof QuizPlayerViewSchema>;

export const QuizResultsSchema = z.object({ standings: z.array(QuizStandingSchema) });
export type QuizResults = z.infer<typeof QuizResultsSchema>;
