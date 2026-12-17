import { createHash } from 'node:crypto';
import { PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import {
  MEDIA_MAX_BYTES,
  MEDIA_TYPES,
  mediaUrl,
  type MediaContentType,
  type MediaUploadResult,
} from '@freepotato/protocol';

/** The largest upload of any kind; the HTTP body limit. */
export const MEDIA_BODY_LIMIT = Math.max(...Object.values(MEDIA_MAX_BYTES));

const ascii = (bytes: Buffer, start: number, end: number) =>
  bytes.subarray(start, end).toString('latin1');

/**
 * Detects the file type from its leading bytes. The declared content type is
 * ignored, so a file cannot pose as an image and be served as something else.
 */
export function sniffMediaType(bytes: Buffer): MediaContentType | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(bytes, 0, 4) === 'RIFF') {
    const format = ascii(bytes, 8, 12);
    if (format === 'WEBP') return 'image/webp';
    if (format === 'WAVE') return 'audio/wav';
    return null;
  }
  if (ascii(bytes, 0, 3) === 'ID3') return 'audio/mpeg';
  // An MPEG audio frame header: 11 sync bits, then MPEG version / layer bits.
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0 && ((bytes[1] ?? 0) & 0x06) !== 0) {
    return 'audio/mpeg';
  }
  if (ascii(bytes, 0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(bytes, 4, 8) === 'ftyp') return 'audio/mp4';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return 'audio/webm';
  }
  return null;
}

export type StoreMediaResult =
  { ok: true; media: MediaUploadResult } | { ok: false; error: 'UNSUPPORTED_MEDIA' | 'TOO_LARGE' };

/** Stores a file under a key derived from its content; uploading it again is a no-op. */
export async function storeMedia(
  s3: S3Client,
  bucket: string,
  bytes: Buffer,
): Promise<StoreMediaResult> {
  const contentType = sniffMediaType(bytes);
  if (!contentType) return { ok: false, error: 'UNSUPPORTED_MEDIA' };
  const { kind, extension } = MEDIA_TYPES[contentType];
  if (bytes.length > MEDIA_MAX_BYTES[kind]) return { ok: false, error: 'TOO_LARGE' };

  const hash = createHash('sha256').update(bytes).digest('hex');
  const key = `uploads/${hash}.${extension}`;
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: bytes,
      ContentType: contentType,
      CacheControl: 'public, max-age=31536000, immutable',
    }),
  );
  return {
    ok: true,
    media: { key, url: mediaUrl(key), kind, contentType, size: bytes.length },
  };
}
