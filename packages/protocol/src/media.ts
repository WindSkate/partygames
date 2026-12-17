import { z } from 'zod';

/**
 * Uploaded media (images, audio) lives in the S3 bucket and is served publicly
 * under `/media/<key>`. Keys are content-addressed, so a file never changes.
 */

export const MEDIA_URL_PREFIX = '/media';

export const MediaKindSchema = z.enum(['image', 'audio']);
export type MediaKind = z.infer<typeof MediaKindSchema>;

/** File types accepted for upload, by kind, with the extension used in the key. */
export const MEDIA_TYPES = {
  'image/jpeg': { kind: 'image', extension: 'jpg' },
  'image/png': { kind: 'image', extension: 'png' },
  'image/webp': { kind: 'image', extension: 'webp' },
  'image/gif': { kind: 'image', extension: 'gif' },
  'audio/mpeg': { kind: 'audio', extension: 'mp3' },
  'audio/ogg': { kind: 'audio', extension: 'ogg' },
  'audio/wav': { kind: 'audio', extension: 'wav' },
  'audio/mp4': { kind: 'audio', extension: 'm4a' },
  'audio/webm': { kind: 'audio', extension: 'webm' },
} as const satisfies Record<string, { kind: MediaKind; extension: string }>;
export type MediaContentType = keyof typeof MEDIA_TYPES;

export const MEDIA_MAX_BYTES: Record<MediaKind, number> = {
  image: 10 * 1024 * 1024,
  audio: 20 * 1024 * 1024,
};

/** `uploads/<sha-256 hex>.<extension>` */
export const MediaKeySchema = z
  .string()
  .regex(/^uploads\/[a-f0-9]{64}\.(jpg|png|webp|gif|mp3|ogg|wav|m4a|webm)$/);

export function mediaUrl(key: string): string {
  return `${MEDIA_URL_PREFIX}/${key}`;
}

export const MediaUploadResultSchema = z.object({
  key: MediaKeySchema,
  url: z.string(),
  kind: MediaKindSchema,
  contentType: z.string(),
  size: z.number().int(),
});
export type MediaUploadResult = z.infer<typeof MediaUploadResultSchema>;
