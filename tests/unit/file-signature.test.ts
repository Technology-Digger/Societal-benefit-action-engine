import { describe, expect, it } from 'vitest';
import {
  bytesToAttachmentInput,
  validateAttachmentBytes,
} from '@/shared/validation/file-signature';
import { REQUEST_LIMITS } from '@/shared/validation/limits';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
const PDF_BYTES = Buffer.from('%PDF-1.7\n1 0 obj\n', 'latin1');
const WAV_BYTES = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1');
const MP3_BYTES = Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1');
const OGG_BYTES = Buffer.from('OggS\x00\x02\x00\x00', 'latin1');
const WEBM_BYTES = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);

describe('File signature & attachment validation', () => {
  it.each([
    ['photo.png', 'image/png', PNG_BYTES],
    ['photo.jpg', 'image/jpeg', JPEG_BYTES],
    ['photo.webp', 'image/webp', WEBP_BYTES],
    ['notice.pdf', 'application/pdf', PDF_BYTES],
    ['clip.wav', 'audio/wav', WAV_BYTES],
    ['clip.mp3', 'audio/mpeg', MP3_BYTES],
    ['clip.ogg', 'audio/ogg', OGG_BYTES],
    ['clip.webm', 'audio/webm', WEBM_BYTES],
  ] as const)('accepts valid %s (%s)', (filename, declaredMime, bytes) => {
    const res = validateAttachmentBytes({ filename, declaredMime, bytes });
    expect(res.valid).toBe(true);
    expect(res.detectedMime).toBe(declaredMime);
  });

  it('rejects spoofed MIME types and extension/signature mismatches', () => {
    const spoofedMime = validateAttachmentBytes({
      filename: 'notice.pdf',
      declaredMime: 'application/pdf',
      bytes: PNG_BYTES,
    });
    expect(spoofedMime.valid).toBe(false);
    expect(spoofedMime.statusCode).toBe(415);

    const extMismatch = validateAttachmentBytes({
      filename: 'fake.jpg',
      declaredMime: 'image/png',
      bytes: PNG_BYTES,
    });
    expect(extMismatch.valid).toBe(false);
    expect(extMismatch.statusCode).toBe(415);
    expect(extMismatch.errorCode).toBe('EXTENSION_SIGNATURE_MISMATCH');
  });

  it('rejects empty, truncated, malformed, random binary, and unsupported files', () => {
    expect(
      validateAttachmentBytes({
        filename: 'empty.png',
        declaredMime: 'image/png',
        bytes: new Uint8Array(0),
      }),
    ).toMatchObject({ valid: false, statusCode: 400, errorCode: 'EMPTY_ATTACHMENT' });

    expect(
      validateAttachmentBytes({
        filename: 'trunc.png',
        declaredMime: 'image/png',
        bytes: new Uint8Array([0x89, 0x50]),
      }),
    ).toMatchObject({ valid: false, statusCode: 415 });

    expect(
      validateAttachmentBytes({
        filename: 'bad.webp',
        declaredMime: 'image/webp',
        bytes: Buffer.from('RIFF\x00\x00\x00\x00XXXX', 'latin1'),
      }),
    ).toMatchObject({ valid: false, statusCode: 415 });

    expect(
      validateAttachmentBytes({
        filename: 'bad.pdf',
        declaredMime: 'application/pdf',
        bytes: Buffer.from('%PDF', 'latin1'),
      }),
    ).toMatchObject({ valid: false, statusCode: 415 });

    expect(
      validateAttachmentBytes({
        filename: 'rand.bin',
        declaredMime: 'application/octet-stream',
        bytes: new Uint8Array([0x12, 0x34, 0x56, 0x78, 0x9a]),
      }),
    ).toMatchObject({ valid: false, statusCode: 415, errorCode: 'UNSUPPORTED_MEDIA_TYPE' });
  });

  it('enforces per-file size limits and filename edge cases', () => {
    expect(
      validateAttachmentBytes({
        filename: '   ',
        declaredMime: 'image/png',
        bytes: PNG_BYTES,
      }),
    ).toMatchObject({ valid: false, statusCode: 400, errorCode: 'INVALID_FILENAME' });

    expect(
      validateAttachmentBytes({
        filename: `${'a'.repeat(256)}.png`,
        declaredMime: 'image/png',
        bytes: PNG_BYTES,
      }),
    ).toMatchObject({ valid: false, statusCode: 400, errorCode: 'FILENAME_TOO_LONG' });

    const oversized = new Uint8Array(REQUEST_LIMITS.maxAttachmentBytes + 1);
    oversized.set(PNG_BYTES, 0);
    expect(
      validateAttachmentBytes({
        filename: 'huge.png',
        declaredMime: 'image/png',
        bytes: oversized,
      }),
    ).toMatchObject({ valid: false, statusCode: 400, errorCode: 'ATTACHMENT_TOO_LARGE' });
  });

  it('converts validated bytes to AttachmentInput with accurate byteSize', () => {
    const att = bytesToAttachmentInput({
      id: 'att-1',
      filename: ' photo.png ',
      mimeType: 'image/png',
      bytes: PNG_BYTES,
    });
    expect(att.filename).toBe('photo.png');
    expect(att.byteSize).toBe(PNG_BYTES.byteLength);
    expect(Buffer.from(att.base64Data, 'base64')).toEqual(Buffer.from(PNG_BYTES));
  });
});
