import { CompilerError, DecodeError, SourceOrigin } from '../errors';
import { createProgram, Instruction, Program } from '../ir';
import { RV32I_ISA, Rv32iIsa } from '../isa/rv32iSpec';
import { parseInteger } from './asmFrontend';

const RE_ADDRESS = /^@\s*([0-9A-Fa-fxX]+)$/;
const RE_TOKEN = /^x"[0-9A-Fa-f_]+"$|^0[xX][0-9A-Fa-f_]+$|^0[bB][01_]+$|^[0-9A-Fa-f_]+$/;
const RE_BYTE_HEX = /^[0-9A-Fa-f]{2}$/;

function parseTokenValue(raw: string): number {
  const token = raw.trim().replace(/_/g, '');
  if (token.startsWith('x"') || token.startsWith('X"')) {
    return parseInt(token.slice(2, -1), 16) >>> 0;
  }
  if (token.startsWith('0x') || token.startsWith('0X')) {
    return parseInt(token.slice(2), 16) >>> 0;
  }
  if (token.startsWith('0b') || token.startsWith('0B')) {
    return parseInt(token.slice(2), 2) >>> 0;
  }
  if (/^[01]{32}$/.test(token)) {
    return parseInt(token, 2) >>> 0;
  }
  if (/[a-fA-F]/.test(token) || token.length === 8) {
    return parseInt(token, 16) >>> 0;
  }
  return parseInt(token, 10) >>> 0;
}

function decodeWord(word: number, address: number, isa: Rv32iIsa, origin: SourceOrigin): Instruction {
  try {
    const { spec, fields, target } = isa.decode(word, address);
    return {
      address,
      word: word >>> 0,
      mnem: spec.mnem,
      format: spec.format,
      fields,
      target,
      label: null,
      comment: null,
      origin,
      sourceLine: origin.line,
      size: 4,
    };
  } catch (e) {
    if (e instanceof DecodeError) {
      return {
        address,
        word: word >>> 0,
        mnem: '.word',
        format: '',
        fields: { imm: word >>> 0 },
        target: null,
        label: null,
        comment: null,
        origin,
        sourceLine: origin.line,
        size: 4,
      };
    }
    throw e;
  }
}

export function parseBin(
  text: string,
  isa: Rv32iIsa = RV32I_ISA,
  file = '<bin>',
): Program {
  const program = createProgram(isa.name, file);
  let address = 0;
  let found = false;

  const lines = text.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const origin: SourceOrigin = { file, line: idx + 1, column: 1 };
    const clean = lines[idx].split('#')[0].split('//')[0].split(';')[0].trim();
    if (!clean) continue;

    const tokens = clean.replace(/,/g, ' ').split(/\s+/).filter(Boolean);

    // Soporte para formato de 4 bytes por línea en little-endian (ej. "93 00 20 4E")
    if (tokens.length === 4 && tokens.every((t) => RE_BYTE_HEX.test(t))) {
      const b0 = parseInt(tokens[0], 16);
      const b1 = parseInt(tokens[1], 16);
      const b2 = parseInt(tokens[2], 16);
      const b3 = parseInt(tokens[3], 16);
      const word = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
      found = true;
      program.instructions.push(decodeWord(word, address, isa, origin));
      address += 4;
      continue;
    }

    for (const token of tokens) {
      const addrMatch = RE_ADDRESS.exec(token);
      if (addrMatch) {
        address = parseInteger(addrMatch[1], origin);
        continue;
      }
      if (!RE_TOKEN.test(token)) {
        throw new CompilerError(`token binario inválido: '${token}'`, origin, 'binario');
      }
      const rawNoUnder = token.replace(/_/g, '');
      if (rawNoUnder.startsWith('0x') && rawNoUnder.length > 10) {
        throw new CompilerError(`la palabra ${token} no entra en 32 bits`, origin, 'binario');
      }
      const word = parseTokenValue(token);
      if (Number.isNaN(word) || word > 0xffffffff) {
        throw new CompilerError(`la palabra ${token} no entra en 32 bits`, origin, 'binario');
      }
      found = true;
      program.instructions.push(decodeWord(word, address, isa, origin));
      address += 4;
    }
  }

  if (!found) {
    throw new CompilerError('no se encontró ninguna palabra binaria', { file, line: 1, column: 1 }, 'binario');
  }

  program.instructions.sort((a, b) => a.address - b.address);
  return program;
}
