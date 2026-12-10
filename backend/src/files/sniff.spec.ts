import { contentDisposition } from './content-disposition';
import { cleanFileName, sniff } from './sniff';

describe('sniff', () => {
  it('recognises files by their first bytes', () => {
    expect(sniff(Buffer.from('%PDF-1.7\n'))?.contentType).toBe('application/pdf');
    expect(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.contentType).toBe('image/png');
    expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.contentType).toBe('image/jpeg');
    expect(sniff(Buffer.from('\u0000\u0000\u0000\u0018ftypheic'))?.contentType).toBe('image/heic');
    expect(sniff(Buffer.from('\uFEFF<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>'))?.contentType).toBe('image/svg+xml');
  });

  it('rejects anything else, whatever its name', () => {
    expect(sniff(Buffer.from('MZ\u0090\u0000'))).toBeNull();
    expect(sniff(Buffer.from('hello'))).toBeNull();
    expect(sniff(Buffer.from('<html><svg></svg></html>'))).toBeNull();
  });
});

describe('cleanFileName', () => {
  it('drops path parts and quotes, and falls back when empty', () => {
    expect(cleanFileName('../../etc/passwd.pdf', 'pdf')).toBe('passwd.pdf');
    expect(cleanFileName('C:\\Users\\me\\"lease".pdf', 'pdf')).toBe('lease.pdf');
    expect(cleanFileName('', 'png')).toBe('upload.png');
  });
});

describe('contentDisposition', () => {
  it('keeps spaces readable and puts the exact name in filename*', () => {
    expect(contentDisposition('attachment', 'lease agreement (v2).pdf')).toBe(
      `attachment; filename="lease agreement (v2).pdf"; filename*=UTF-8''lease%20agreement%20%28v2%29.pdf`,
    );
    expect(contentDisposition('inline', 'ගිවිසුම "1".pdf')).toMatch(/^inline; filename="_+ _1_\.pdf"; filename\*=UTF-8''/);
  });
});
