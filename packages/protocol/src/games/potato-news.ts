import { z } from 'zod';
import { PlayerPublicSchema } from '../room.ts';
import { SpeechSchema } from '../tts.ts';

/**
 * Views, inputs, settings and results of Potato News («Потато ньюз»): players
 * answer interview questions, get hands of each other's words and lay out
 * tabloid headlines. Rules: docs/POTATO_NEWS.md.
 */

export const NEWS_GAME_ID = 'potato-news';

/** Setting ids (see the game's manifest for labels and ranges). */
export const NewsSettingIds = {
  rounds: 'rounds',
  interviewDuration: 'interviewDuration',
  layoutDuration: 'layoutDuration',
  voice: 'voice',
  tutorial: 'tutorial',
} as const;

/**
 * Steps of the tutorial, in the order they come up: each is told once, right
 * before the moment it explains. Their texts and audio are edited in the
 * admin panel; the steps themselves are fixed.
 */
export const NEWS_TUTORIAL_STEPS = [
  'welcome',
  'interview',
  'layout',
  'vote',
  'scoring',
  'final',
] as const;
export const NewsTutorialStepIdSchema = z.enum(NEWS_TUTORIAL_STEPS);
export type NewsTutorialStepId = z.infer<typeof NewsTutorialStepIdSchema>;

/** Up to this many lines of a tutorial step are shown on the screen and phones. */
export const NEWS_TUTORIAL_MAX_LINES = 3;

export const NEWS_QUESTIONS_PER_ROUND = 2;
export const NEWS_ANSWER_MAX_LENGTH = 80;
export const NEWS_HAND_SIZE = 12;
export const NEWS_FINAL_HAND_SIZE = 16;
export const NEWS_HEADLINE_MIN_TILES = 2;
export const NEWS_HEADLINE_MAX_TILES = 14;
export const NEWS_HEADLINE_MAX_LENGTH = 90;

/** Words everyone may use any number of times; they never come into a hand. */
export const NEWS_GLUE_WORDS = [
  'и',
  'а',
  'но',
  'или',
  'в',
  'на',
  'с',
  'по',
  'за',
  'из',
  'у',
  'к',
  'о',
  'от',
  'до',
  'для',
  'без',
  'под',
  'не',
  'ни',
  'что',
  'как',
  'это',
  'был',
  'была',
  'были',
  'стал',
  'стала',
  'всё',
  'очень',
  'снова',
  'уже',
  'вдруг',
  'теперь',
  'опять',
  'даже',
] as const;

export const NEWS_PUNCTUATION = [',', '!', '?', ':', '—', '…'] as const;

const round = z.number().int().min(0);

/** A tile of a headline as the phone sends it. `wordId` points into the player's hand. */
export const NewsTileSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('hand'), wordId: z.string().min(1).max(8) }),
  z.object({ kind: z.literal('glue'), text: z.string().max(10) }),
  z.object({ kind: z.literal('punct'), text: z.string().max(2) }),
]);
export type NewsTile = z.infer<typeof NewsTileSchema>;

const tiles = z.array(NewsTileSchema).max(NEWS_HEADLINE_MAX_TILES);
const answerFields = {
  round,
  questionIndex: z
    .number()
    .int()
    .min(0)
    .max(NEWS_QUESTIONS_PER_ROUND - 1),
  text: z.string().max(NEWS_ANSWER_MAX_LENGTH),
};

/**
 * `answer` sends an interview answer for good; `answer-draft` keeps the text
 * being typed, so it comes back after a reconnect and is sent when time runs
 * out. `draft` and `submit` do the same for the headline.
 */
export const NewsInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('answer'), ...answerFields }),
  z.object({ type: z.literal('answer-draft'), ...answerFields }),
  z.object({ type: z.literal('draft'), round, tiles }),
  z.object({ type: z.literal('submit'), round, tiles }),
  z.object({ type: z.literal('vote'), round, headlineId: z.string().min(1).max(16) }),
  /** The captain ends the current tutorial step, or skips every remaining one. */
  z.object({ type: z.literal('tutorial'), action: z.enum(['next', 'skip']) }),
]);
export type NewsInput = z.infer<typeof NewsInputSchema>;

/**
 * A printed word of a headline. `sourceId` is the player who wrote it: null
 * for glue words, punctuation and reserve words, and for every word until the
 * round result, so authorship cannot be guessed before the vote.
 */
export const NewsWordSchema = z.object({
  text: z.string(),
  punct: z.boolean(),
  sourceId: z.string().nullable(),
});
export type NewsWord = z.infer<typeof NewsWordSchema>;

export const NewsHeadlineSchema = z.object({
  id: z.string(),
  leadIn: z.string().nullable(),
  words: z.array(NewsWordSchema),
});
export type NewsHeadline = z.infer<typeof NewsHeadlineSchema>;

/** Punctuation that sticks to the word before it. The dash stands alone. */
const STICKY_PUNCTUATION = new Set([',', '!', '?', ':', '…']);

/** The headline as one line of text: lead-in, then the words with their punctuation. */
export function headlineText(headline: { leadIn: string | null; words: { text: string }[] }) {
  let text = headline.leadIn ?? '';
  for (const word of headline.words) {
    text += STICKY_PUNCTUATION.has(word.text) || text === '' ? word.text : ` ${word.text}`;
  }
  return text;
}

export const NewsSectionSchema = z.object({
  section: z.string(),
  leadIn: z.string().nullable(),
  /** The last round: the main story of the issue, double points. */
  final: z.boolean(),
});
export type NewsSection = z.infer<typeof NewsSectionSchema>;

export const NewsStandingSchema = z.object({
  playerId: z.string(),
  name: z.string(),
  colorIndex: z.number().int(),
  score: z.number().int(),
  /** Points earned in the last round. */
  delta: z.number().int(),
  /** Points over the game earned as a source of other players' headlines. */
  sourcePoints: z.number().int(),
  /** 1-based; tied scores share a rank. */
  rank: z.number().int(),
  /** Left the room during the game; keeps the points earned until then. */
  left: z.boolean(),
});
export type NewsStanding = z.infer<typeof NewsStandingSchema>;

/** A headline at the round result: sources revealed, votes counted. */
export const NewsResultHeadlineSchema = NewsHeadlineSchema.extend({
  authorId: z.string(),
  voterIds: z.array(z.string()),
  /** Most votes in the round (ties share it). */
  mainStory: z.boolean(),
  /** Points the author got for it. */
  points: z.number().int(),
});
export type NewsResultHeadline = z.infer<typeof NewsResultHeadlineSchema>;

/** A main story on the front page of the issue. */
export const NewsStorySchema = NewsResultHeadlineSchema.extend({
  round: z.number().int(),
  section: z.string(),
});
export type NewsStory = z.infer<typeof NewsStorySchema>;

/** Epoch milliseconds on the server clock. */
const deadline = z.number();
const progress = { round: z.number().int(), rounds: z.number().int() };
const timed = { deadline, durationMs: z.number().int() };

const tutorialStep = {
  step: NewsTutorialStepIdSchema,
  title: z.string(),
  lines: z.array(z.string()),
};

export const NewsScreenViewSchema = z.discriminatedUnion('phase', [
  z.object({
    phase: z.literal('tutorial'),
    ...tutorialStep,
    /** The step read aloud; null without voice. The step lasts at least its duration. */
    speech: SpeechSchema.nullable(),
    ...timed,
  }),
  z.object({
    phase: z.literal('intro'),
    rounds: z.number().int(),
    /** Headlines are read aloud: the screen credits the voice. */
    voice: z.boolean(),
    deadline,
  }),
  z.object({
    phase: z.literal('interview'),
    ...progress,
    ...timed,
    /** Players who give an interview this round. */
    players: z.array(PlayerPublicSchema),
    /** Ids of players who answered every question. */
    done: z.array(z.string()),
  }),
  z.object({
    phase: z.literal('layout'),
    ...progress,
    ...timed,
    ...NewsSectionSchema.shape,
    players: z.array(PlayerPublicSchema),
    submitted: z.array(z.string()),
  }),
  z.object({ phase: z.literal('printing'), ...progress, ...NewsSectionSchema.shape, deadline }),
  z.object({
    phase: z.literal('press'),
    ...progress,
    ...NewsSectionSchema.shape,
    /** 0-based position of the headline being read, out of `total`. */
    index: z.number().int(),
    total: z.number().int(),
    headline: NewsHeadlineSchema,
    /** The headline read aloud; null without voice. The press lasts at least its duration. */
    speech: SpeechSchema.nullable(),
    deadline,
  }),
  z.object({
    phase: z.literal('vote'),
    ...progress,
    ...timed,
    ...NewsSectionSchema.shape,
    /** In press order; the screen numbers them from 1. */
    headlines: z.array(NewsHeadlineSchema),
    /** Players who may vote. */
    players: z.array(PlayerPublicSchema),
    voted: z.array(z.string()),
  }),
  z.object({
    phase: z.literal('result'),
    ...progress,
    ...NewsSectionSchema.shape,
    /** Most votes first. */
    headlines: z.array(NewsResultHeadlineSchema),
    /** Everyone in the game, including players who left, for names and colours. */
    players: z.array(PlayerPublicSchema),
    deadline,
  }),
  z.object({
    phase: z.literal('standings'),
    ...progress,
    standings: z.array(NewsStandingSchema),
    deadline,
  }),
  z.object({
    phase: z.literal('final'),
    /** The issue number, once the issue is stored (null before, or when storing failed). */
    issue: z.number().int().positive().nullable().default(null),
    standings: z.array(NewsStandingSchema),
    /** Main stories, the final round first. */
    stories: z.array(NewsStorySchema),
    players: z.array(PlayerPublicSchema),
    /** «Главный редактор»: the most points. «Лучший источник»: the most source points. */
    editorIds: z.array(z.string()),
    bestSourceIds: z.array(z.string()),
  }),
]);
export type NewsScreenView = z.infer<typeof NewsScreenViewSchema>;

export const NewsHandWordSchema = z.object({ id: z.string(), text: z.string() });
export type NewsHandWord = z.infer<typeof NewsHandWordSchema>;

export const NewsPlayerViewSchema = z.discriminatedUnion('phase', [
  z.object({
    phase: z.literal('tutorial'),
    ...tutorialStep,
    /** The captain may end the step or skip the tutorial. */
    captain: z.boolean(),
  }),
  z.object({ phase: z.literal('intro'), rounds: z.number().int(), deadline }),
  z.object({
    phase: z.literal('interview'),
    ...progress,
    ...timed,
    /** False for players who joined during this round; they play from the next one. */
    canPlay: z.boolean(),
    questions: z.array(z.string()),
    /** Sent answers by question; null until sent. */
    answers: z.array(z.string().nullable()),
    /** Text being typed for the first unanswered question. */
    draft: z.string(),
  }),
  z.object({
    phase: z.literal('layout'),
    ...progress,
    ...timed,
    ...NewsSectionSchema.shape,
    canPlay: z.boolean(),
    hand: z.array(NewsHandWordSchema),
    /** The draft, or the submitted headline. */
    tiles: z.array(NewsTileSchema),
    submitted: z.boolean(),
  }),
  /** Printing, press and standings: everything happens on the screen. */
  z.object({
    phase: z.literal('watch'),
    ...progress,
    /** The player's own headline this round, if any. */
    headline: NewsHeadlineSchema.nullable(),
  }),
  z.object({
    phase: z.literal('vote'),
    ...progress,
    ...timed,
    canVote: z.boolean(),
    /** The other players' headlines, in press order (numbered from 1 like on the screen). */
    options: z.array(NewsHeadlineSchema.extend({ number: z.number().int() })),
    votedId: z.string().nullable(),
  }),
  z.object({
    phase: z.literal('result'),
    ...progress,
    headline: NewsHeadlineSchema.nullable(),
    votes: z.number().int(),
    mainStory: z.boolean(),
    authorPoints: z.number().int(),
    sourcePoints: z.number().int(),
    score: z.number().int(),
  }),
  z.object({
    phase: z.literal('final'),
    rank: z.number().int(),
    score: z.number().int(),
    playerCount: z.number().int(),
    editor: z.boolean(),
    bestSource: z.boolean(),
  }),
]);
export type NewsPlayerView = z.infer<typeof NewsPlayerViewSchema>;

export const NewsResultsSchema = z.object({
  standings: z.array(NewsStandingSchema),
  stories: z.array(NewsStorySchema),
});
export type NewsResults = z.infer<typeof NewsResultsSchema>;
