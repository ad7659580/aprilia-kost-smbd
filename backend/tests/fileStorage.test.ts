import { detectFileType } from '../src/core/storage/fileStorage';

describe('fileStorage Utilities', () => {
  describe('detectFileType', () => {
    it('should detect JPEG magic bytes', () => {
      const jpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
      expect(detectFileType(jpegBuffer)).toBe('jpg');
    });

    it('should detect PNG magic bytes', () => {
      const pngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      expect(detectFileType(pngBuffer)).toBe('png');
    });

    it('should detect PDF magic bytes', () => {
      const pdfBuffer = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]);
      expect(detectFileType(pdfBuffer)).toBe('pdf');
    });

    it('should return null for unknown or corrupted magic bytes', () => {
      const fakePng = Buffer.from([0x00, 0x00, 0x00, 0x00]);
      expect(detectFileType(fakePng)).toBeNull();
    });

    it('should return null for buffer smaller than 4 bytes', () => {
      const smallBuf = Buffer.from([0xff, 0xd8]);
      expect(detectFileType(smallBuf)).toBeNull();
    });
  });
});
