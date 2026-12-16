import { z } from 'zod';
import { PlayerPublicSchema } from '../room.ts';

/**
 * Views and inputs of the quiz game. Stage 1 ships a placeholder "tap race"
 * that exercises the core ↔ game contract; stage 2 replaces it with the quiz.
 */

export const TAP_RACE_TARGET = 20;

export const QuizInputSchema = z.object({ type: z.literal('tap') });
export type QuizInput = z.infer<typeof QuizInputSchema>;

export const QuizScreenViewSchema = z.object({
  kind: z.literal('tap-race'),
  target: z.number().int(),
  players: z.array(PlayerPublicSchema.extend({ taps: z.number().int() })),
  winnerId: z.string().nullable(),
});
export type QuizScreenView = z.infer<typeof QuizScreenViewSchema>;

export const QuizPlayerViewSchema = z.object({
  kind: z.literal('tap-race'),
  target: z.number().int(),
  taps: z.number().int(),
  finished: z.boolean(),
  won: z.boolean(),
});
export type QuizPlayerView = z.infer<typeof QuizPlayerViewSchema>;
