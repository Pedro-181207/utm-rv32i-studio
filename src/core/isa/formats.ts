import { DecodeError } from '../errors';

export type InstrFormat = 'R' | 'I' | 'S' | 'B' | 'U' | 'J';

export function u32(val: number): number {
  return val >>> 0;
}

export function s32(val: number): number {
  return val | 0;
}

export function sext(value: number, bits: number): number {
  const mask = bits >= 32 ? 0xffffffff : ((1 << bits) - 1) >>> 0;
  let v = (value >>> 0) & mask;
  const signBit = (1 << (bits - 1)) >>> 0;
  if ((v & signBit) !== 0) {
    v = v - (1 << bits);
  }
  return v | 0;
}

function checkRange(value: number, bits: number, name: string): number {
  const min = -(1 << (bits - 1));
  const max = (1 << (bits - 1)) - 1;
  if (value < min || value > max) {
    throw new Error(
      `inmediato ${name}=${value} fuera de rango [${min}, ${max}] para ${bits} bits`,
    );
  }
  return value;
}

export function encR(op: number, f3: number, f7: number, rd: number, rs1: number, rs2: number): number {
  return (
    (((f7 & 0x7f) << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((f3 & 0x07) << 12) |
      ((rd & 0x1f) << 7) |
      (op & 0x7f)) >>>
    0
  );
}

export function encI(op: number, f3: number, rd: number, rs1: number, imm: number): number {
  checkRange(imm, 12, 'I');
  return (
    ((((imm & 0xfff) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((f3 & 0x07) << 12) |
      ((rd & 0x1f) << 7) |
      (op & 0x7f)) >>>
      0)
  );
}

export function encIShift(
  op: number,
  f3: number,
  f7: number,
  rd: number,
  rs1: number,
  shamt: number,
): number {
  if (shamt < 0 || shamt > 31) {
    throw new Error(`shamt=${shamt} fuera de rango [0, 31]`);
  }
  return (
    (((f7 & 0x7f) << 25) |
      ((shamt & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((f3 & 0x07) << 12) |
      ((rd & 0x1f) << 7) |
      (op & 0x7f)) >>>
    0
  );
}

export function encS(op: number, f3: number, rs1: number, rs2: number, imm: number): number {
  checkRange(imm, 12, 'S');
  const uimm = imm & 0xfff;
  return (
    ((((uimm >> 5) & 0x7f) << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((f3 & 0x07) << 12) |
      ((uimm & 0x1f) << 7) |
      (op & 0x7f)) >>>
    0
  );
}

export function encB(op: number, f3: number, rs1: number, rs2: number, imm: number): number {
  checkRange(imm, 13, 'B');
  if ((imm & 1) !== 0) {
    throw new Error(`salto no alineado a 2 bytes: ${imm}`);
  }
  const uimm = imm & 0x1fff;
  const b12 = (uimm >> 12) & 1;
  const b11 = (uimm >> 11) & 1;
  const b10_5 = (uimm >> 5) & 0x3f;
  const b4_1 = (uimm >> 1) & 0x0f;
  return (
    ((b12 << 31) |
      (b10_5 << 25) |
      ((rs2 & 0x1f) << 20) |
      ((rs1 & 0x1f) << 15) |
      ((f3 & 0x07) << 12) |
      (b4_1 << 8) |
      (b11 << 7) |
      (op & 0x7f)) >>>
    0
  );
}

export function encU(op: number, rd: number, imm20: number): number {
  if (imm20 < 0 || imm20 > 0xfffff) {
    throw new Error(`inmediato U=${imm20} fuera de rango [0, 0xFFFFF]`);
  }
  return ((((imm20 & 0xfffff) << 12) | ((rd & 0x1f) << 7) | (op & 0x7f)) >>> 0);
}

export function encJ(op: number, rd: number, imm: number): number {
  checkRange(imm, 21, 'J');
  if ((imm & 1) !== 0) {
    throw new Error(`salto no alineado a 2 bytes: ${imm}`);
  }
  const uimm = imm & 0x1fffff;
  const b20 = (uimm >> 20) & 1;
  const b19_12 = (uimm >> 12) & 0xff;
  const b11 = (uimm >> 11) & 1;
  const b10_1 = (uimm >> 1) & 0x3ff;
  return (
    ((b20 << 31) |
      (b10_1 << 21) |
      (b11 << 20) |
      (b19_12 << 12) |
      ((rd & 0x1f) << 7) |
      (op & 0x7f)) >>>
    0
  );
}

export interface DecodedFields {
  rd?: number;
  rs1?: number;
  rs2?: number;
  funct3?: number;
  funct7?: number;
  imm?: number;
}

export function decR(word: number): DecodedFields {
  const w = word >>> 0;
  return {
    funct7: (w >>> 25) & 0x7f,
    rs2: (w >>> 20) & 0x1f,
    rs1: (w >>> 15) & 0x1f,
    funct3: (w >>> 12) & 0x07,
    rd: (w >>> 7) & 0x1f,
  };
}

export function decI(word: number): DecodedFields {
  const w = word >>> 0;
  return {
    imm: sext((w >>> 20) & 0xfff, 12),
    rs1: (w >>> 15) & 0x1f,
    funct3: (w >>> 12) & 0x07,
    rd: (w >>> 7) & 0x1f,
  };
}

export function decS(word: number): DecodedFields {
  const w = word >>> 0;
  const imm = (((w >>> 25) & 0x7f) << 5) | ((w >>> 7) & 0x1f);
  return {
    imm: sext(imm, 12),
    rs2: (w >>> 20) & 0x1f,
    rs1: (w >>> 15) & 0x1f,
    funct3: (w >>> 12) & 0x07,
  };
}

export function decB(word: number): DecodedFields {
  const w = word >>> 0;
  const b12 = (w >>> 31) & 1;
  const b11 = (w >>> 7) & 1;
  const b10_5 = (w >>> 25) & 0x3f;
  const b4_1 = (w >>> 8) & 0x0f;
  const imm = (b12 << 12) | (b11 << 11) | (b10_5 << 5) | (b4_1 << 1);
  return {
    imm: sext(imm, 13),
    rs2: (w >>> 20) & 0x1f,
    rs1: (w >>> 15) & 0x1f,
    funct3: (w >>> 12) & 0x07,
  };
}

export function decU(word: number): DecodedFields {
  const w = word >>> 0;
  return {
    imm: (w >>> 12) & 0xfffff,
    rd: (w >>> 7) & 0x1f,
  };
}

export function decJ(word: number): DecodedFields {
  const w = word >>> 0;
  const b20 = (w >>> 31) & 1;
  const b19_12 = (w >>> 12) & 0xff;
  const b11 = (w >>> 20) & 1;
  const b10_1 = (w >>> 21) & 0x3ff;
  const imm = (b20 << 20) | (b19_12 << 12) | (b11 << 11) | (b10_1 << 1);
  return {
    imm: sext(imm, 21),
    rd: (w >>> 7) & 0x1f,
  };
}

export function decodeFields(format: InstrFormat, word: number): DecodedFields {
  switch (format) {
    case 'R':
      return decR(word);
    case 'I':
      return decI(word);
    case 'S':
      return decS(word);
    case 'B':
      return decB(word);
    case 'U':
      return decU(word);
    case 'J':
      return decJ(word);
    default:
      throw new DecodeError(word);
  }
}
