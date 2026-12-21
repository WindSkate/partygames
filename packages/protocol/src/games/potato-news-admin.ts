import { z } from 'zod';
import { MediaKeySchema } from '../media.ts';
import { SpeechSchema, TTS_TEXT_MAX_LENGTH } from '../tts.ts';
import { NEWS_TUTORIAL_MAX_LINES, NewsTutorialStepIdSchema } from './potato-news.ts';

/**
 * Content management for Potato News: the admin actions core relays to the
 * game (`POST /api/admin/games/potato-news` → Redis) for interview questions,
 * newspaper sections, reserve words and the tutorial.
 */

export const NEWS_LIMITS = {
  questionLength: 100,
  sectionLength: 20,
  leadInLength: 40,
  wordLength: 20,
  reserveWords: 500,
  /** Questions added in one request (one per line in the admin panel). */
  questionsPerRequest: 100,
  tutorialTitleLength: 40,
  /** The screen text of a tutorial step, all lines together. */
  tutorialTextLength: 200,
  tutorialScriptLength: TTS_TEXT_MAX_LENGTH,
} as const;

/** The placeholder a question may contain: another random player's name. */
export const NEWS_PLAYER_PLACEHOLDER = '{player}';

/** One word as a hand shows it: letters and digits, hyphens inside («кое-что»). */
export const NEWS_WORD_PATTERN = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;

const IdSchema = z.string().regex(/^[1-9]\d{0,17}$/);

const questionText = z.string().trim().min(1).max(NEWS_LIMITS.questionLength);
const section = z.string().trim().toUpperCase().min(1).max(NEWS_LIMITS.sectionLength);
/** Empty means none. */
const leadIn = z
  .string()
  .trim()
  .max(NEWS_LIMITS.leadInLength)
  .transform((value) => (value === '' ? null : value))
  .nullable();
const word = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(NEWS_LIMITS.wordLength)
  .regex(NEWS_WORD_PATTERN);

export const NewsQuestionSchema = z.object({
  id: IdSchema,
  text: z.string(),
  enabled: z.boolean(),
});
export type NewsQuestion = z.infer<typeof NewsQuestionSchema>;

export const NewsRubricSchema = z.object({
  id: IdSchema,
  section: z.string(),
  leadIn: z.string().nullable(),
  enabled: z.boolean(),
});
export type NewsRubric = z.infer<typeof NewsRubricSchema>;

const tutorialTitle = z.string().trim().min(1).max(NEWS_LIMITS.tutorialTitleLength);
/** Lines of the screen text: trimmed, empty ones dropped, at most three. */
const tutorialText = z
  .string()
  .max(NEWS_LIMITS.tutorialTextLength)
  .transform((value) =>
    value
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '')
      .join('\n'),
  )
  .refine((value) => value !== '', 'Empty')
  .refine((value) => value.split('\n').length <= NEWS_TUTORIAL_MAX_LINES, 'Too many lines');
const tutorialScript = z.string().trim().min(1).max(NEWS_LIMITS.tutorialScriptLength);

/** A tutorial step as the admin panel edits it. */
export const NewsTutorialStepSchema = z.object({
  step: NewsTutorialStepIdSchema,
  title: z.string(),
  /** Shown on the screen and phones, one line per line. */
  text: z.string(),
  /** Read aloud. */
  script: z.string(),
  enabled: z.boolean(),
  /**
   * A recording uploaded instead of the site's voice, and the script it was
   * made for (it may be outdated after the script changes).
   */
  audio: z
    .object({ key: MediaKeySchema, durationMs: z.number().int(), script: z.string() })
    .nullable(),
});
export type NewsTutorialStep = z.infer<typeof NewsTutorialStepSchema>;

const empty = z.object({}).default({});
const nonEmpty = <T extends z.ZodRawShape>(shape: T) =>
  z
    .object(shape)
    .refine(
      (value) => Object.values(value).some((field) => field !== undefined),
      'Nothing to change',
    );

/** Payload and result schema of every admin action Potato News handles. */
export const NewsAdminActions = {
  'questions.list': {
    payload: empty,
    result: z.object({ questions: z.array(NewsQuestionSchema) }),
  },
  /** Adds questions at the end of the list, skipping ones that already exist. */
  'questions.create': {
    payload: z.object({
      texts: z.array(questionText).min(1).max(NEWS_LIMITS.questionsPerRequest),
    }),
    result: z.object({ questions: z.array(NewsQuestionSchema) }),
  },
  'questions.update': {
    payload: z
      .object({ id: IdSchema })
      .and(nonEmpty({ text: questionText.optional(), enabled: z.boolean().optional() })),
    result: NewsQuestionSchema,
  },
  'questions.delete': {
    payload: z.object({ id: IdSchema }),
    result: empty,
  },
  'rubrics.list': {
    payload: empty,
    result: z.object({ rubrics: z.array(NewsRubricSchema) }),
  },
  'rubrics.create': {
    payload: z.object({ section, leadIn: leadIn.default(null) }),
    result: NewsRubricSchema,
  },
  'rubrics.update': {
    payload: z.object({ id: IdSchema }).and(
      nonEmpty({
        section: section.optional(),
        leadIn: leadIn.optional(),
        enabled: z.boolean().optional(),
      }),
    ),
    result: NewsRubricSchema,
  },
  'rubrics.delete': {
    payload: z.object({ id: IdSchema }),
    result: empty,
  },
  'reserve.get': {
    payload: empty,
    result: z.object({ words: z.array(z.string()) }),
  },
  /** Replaces the whole list; repeats are dropped. */
  'reserve.save': {
    payload: z.object({ words: z.array(word).max(NEWS_LIMITS.reserveWords) }),
    result: z.object({ words: z.array(z.string()) }),
  },
  'tutorial.list': {
    payload: empty,
    result: z.object({ steps: z.array(NewsTutorialStepSchema) }),
  },
  /** `audio` sets a recording (made for the step's script after this change) or removes it. */
  'tutorial.update': {
    payload: z.object({ step: NewsTutorialStepIdSchema }).and(
      nonEmpty({
        title: tutorialTitle.optional(),
        text: tutorialText.optional(),
        script: tutorialScript.optional(),
        enabled: z.boolean().optional(),
        audio: z
          .object({ key: MediaKeySchema, durationMs: z.number().int().positive().max(120_000) })
          .nullable()
          .optional(),
      }),
    ),
    result: NewsTutorialStepSchema,
  },
  /** The step's script in the site's voice; null when the speech service is not running. */
  'tutorial.preview': {
    payload: z.object({ step: NewsTutorialStepIdSchema }),
    result: z.object({ speech: SpeechSchema.nullable() }),
  },
} as const;
export type NewsAdminAction = keyof typeof NewsAdminActions;
export type NewsAdminPayload<A extends NewsAdminAction> = z.input<
  (typeof NewsAdminActions)[A]['payload']
>;
export type NewsAdminResult<A extends NewsAdminAction> = z.infer<
  (typeof NewsAdminActions)[A]['result']
>;

/** The seed file: `services/game-potato-news/seed/content.json`. */
export const NewsContentFileSchema = z.object({
  questions: z.array(questionText).min(1),
  rubrics: z.array(z.object({ section, leadIn })),
  reserve: z.array(word),
  tutorial: z.array(
    z.object({
      step: NewsTutorialStepIdSchema,
      title: tutorialTitle,
      text: tutorialText,
      script: tutorialScript,
    }),
  ),
});
export type NewsContentFile = z.infer<typeof NewsContentFileSchema>;
