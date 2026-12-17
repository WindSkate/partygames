import { describe, expect, it } from 'vitest';
import { sniffMediaType } from './media.ts';

const file = (head: number[] | string, size = 32) => {
  const bytes = Buffer.alloc(size);
  (typeof head === 'string' ? Buffer.from(head, 'latin1') : Buffer.from(head)).copy(bytes);
  return bytes;
};

describe('sniffMediaType', () => {
  it.each([
    [file([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'],
    [file('\x89PNG\r\n\x1a\n'), 'image/png'],
    [file('GIF89a'), 'image/gif'],
    [file('RIFF\0\0\0\0WEBPVP8 '), 'image/webp'],
    [file('RIFF\0\0\0\0WAVEfmt '), 'audio/wav'],
    [file('ID3\x04'), 'audio/mpeg'],
    [file([0xff, 0xfb, 0x90, 0x44]), 'audio/mpeg'],
    [file('OggS'), 'audio/ogg'],
    [file('\0\0\0\x20ftypM4A '), 'audio/mp4'],
    [file([0x1a, 0x45, 0xdf, 0xa3]), 'audio/webm'],
  ])('detects %#', (bytes, type) => {
    expect(sniffMediaType(bytes)).toBe(type);
  });

  it('rejects everything else, whatever it claims to be', () => {
    expect(sniffMediaType(file('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniffMediaType(file('<!DOCTYPE html><script>'))).toBeNull();
    expect(sniffMediaType(file('RIFF\0\0\0\0AVI LIST'))).toBeNull();
    expect(sniffMediaType(Buffer.from('tiny'))).toBeNull();
  });
});
