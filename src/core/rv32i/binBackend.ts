import { Program, programToWords } from '../ir';
import { u32 } from '../isa/formats';

export type BinOutputFormat = 'hex' | 'bin' | 'bytes';

export interface BinEmitOptions {
  format?: BinOutputFormat;
  prefix?: boolean;
}

export function emitBin(program: Program, options: BinEmitOptions = {}): string {
  const words = programToWords(program);
  if (words.length === 0) return '';
  const format = options.format ?? 'hex';
  const prefix = options.prefix ?? false;

  const lines: string[] = [];
  for (const w of words) {
    const u = u32(w);
    if (format === 'bin') {
      lines.push(u.toString(2).padStart(32, '0'));
    } else if (format === 'bytes') {
      const b0 = (u & 0xff).toString(16).toUpperCase().padStart(2, '0');
      const b1 = ((u >>> 8) & 0xff).toString(16).toUpperCase().padStart(2, '0');
      const b2 = ((u >>> 16) & 0xff).toString(16).toUpperCase().padStart(2, '0');
      const b3 = ((u >>> 24) & 0xff).toString(16).toUpperCase().padStart(2, '0');
      lines.push(`${b0} ${b1} ${b2} ${b3}`);
    } else if (prefix) {
      lines.push(`0x${u.toString(16).toUpperCase().padStart(8, '0')}`);
    } else {
      lines.push(u.toString(16).toUpperCase().padStart(8, '0'));
    }
  }
  return lines.join('\n') + '\n';
}
