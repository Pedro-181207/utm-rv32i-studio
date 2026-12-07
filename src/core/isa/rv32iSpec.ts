import { CompilerError, DecodeError } from '../errors';
import {
  decodeFields,
  DecodedFields,
  encB,
  encI,
  encIShift,
  encJ,
  encR,
  encS,
  encU,
  InstrFormat,
  u32,
} from './formats';

export type SyntaxKind = 'normal' | 'carga' | 'almacenamiento' | 'jalr' | 'salto' | 'salto_j' | 'inmediato_u';
export type ImmKind = 'normal' | 'shamt';

export interface InstrSpec {
  mnem: string;
  format: InstrFormat;
  opcode: number;
  funct3: number | null;
  funct7: number | null;
  syntax: SyntaxKind;
  immediate: ImmKind;
}

export const ABI_REG_NAMES: readonly string[] = [
  'zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2',
  's0/fp', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5',
  'a6', 'a7', 's2', 's3', 's4', 's5', 's6', 's7',
  's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6',
];

export const UTM_BASIC_MNEMS: ReadonlySet<string> = new Set([
  // Tipo R
  'add', 'sub', 'sll', 'slt', 'sltu', 'xor', 'srl', 'sra', 'or', 'and',
  // Tipo I
  'addi', 'slti', 'sltiu', 'xori', 'ori', 'andi', 'slli', 'srli', 'srai',
  // Tipo L
  'lw',
  // Tipo S
  'sw',
  // Tipo B
  'beq', 'bne', 'blt', 'bge', 'bltu', 'bgeu',
]);

interface RawInstrEntry {
  mnem: string;
  formato: InstrFormat;
  opcode: string;
  funct3?: string;
  funct7?: string;
  sintaxis?: SyntaxKind;
  inmediato?: ImmKind;
}

const RAW_INSTRS: RawInstrEntry[] = [
  { mnem: 'add', formato: 'R', opcode: '0110011', funct3: '000', funct7: '0000000' },
  { mnem: 'sub', formato: 'R', opcode: '0110011', funct3: '000', funct7: '0100000' },
  { mnem: 'sll', formato: 'R', opcode: '0110011', funct3: '001', funct7: '0000000' },
  { mnem: 'slt', formato: 'R', opcode: '0110011', funct3: '010', funct7: '0000000' },
  { mnem: 'sltu', formato: 'R', opcode: '0110011', funct3: '011', funct7: '0000000' },
  { mnem: 'xor', formato: 'R', opcode: '0110011', funct3: '100', funct7: '0000000' },
  { mnem: 'srl', formato: 'R', opcode: '0110011', funct3: '101', funct7: '0000000' },
  { mnem: 'sra', formato: 'R', opcode: '0110011', funct3: '101', funct7: '0100000' },
  { mnem: 'or', formato: 'R', opcode: '0110011', funct3: '110', funct7: '0000000' },
  { mnem: 'and', formato: 'R', opcode: '0110011', funct3: '111', funct7: '0000000' },

  { mnem: 'addi', formato: 'I', opcode: '0010011', funct3: '000' },
  { mnem: 'slti', formato: 'I', opcode: '0010011', funct3: '010' },
  { mnem: 'sltiu', formato: 'I', opcode: '0010011', funct3: '011' },
  { mnem: 'xori', formato: 'I', opcode: '0010011', funct3: '100' },
  { mnem: 'ori', formato: 'I', opcode: '0010011', funct3: '110' },
  { mnem: 'andi', formato: 'I', opcode: '0010011', funct3: '111' },
  { mnem: 'slli', formato: 'I', opcode: '0010011', funct3: '001', funct7: '0000000', inmediato: 'shamt' },
  { mnem: 'srli', formato: 'I', opcode: '0010011', funct3: '101', funct7: '0000000', inmediato: 'shamt' },
  { mnem: 'srai', formato: 'I', opcode: '0010011', funct3: '101', funct7: '0100000', inmediato: 'shamt' },

  { mnem: 'lw', formato: 'I', opcode: '0000011', funct3: '010', sintaxis: 'carga' },
  { mnem: 'jalr', formato: 'I', opcode: '1100111', funct3: '000', sintaxis: 'jalr' },

  { mnem: 'sw', formato: 'S', opcode: '0100011', funct3: '010', sintaxis: 'almacenamiento' },

  { mnem: 'beq', formato: 'B', opcode: '1100011', funct3: '000', sintaxis: 'salto' },
  { mnem: 'bne', formato: 'B', opcode: '1100011', funct3: '001', sintaxis: 'salto' },
  { mnem: 'blt', formato: 'B', opcode: '1100011', funct3: '100', sintaxis: 'salto' },
  { mnem: 'bge', formato: 'B', opcode: '1100011', funct3: '101', sintaxis: 'salto' },
  { mnem: 'bltu', formato: 'B', opcode: '1100011', funct3: '110', sintaxis: 'salto' },
  { mnem: 'bgeu', formato: 'B', opcode: '1100011', funct3: '111', sintaxis: 'salto' },

  { mnem: 'lui', formato: 'U', opcode: '0110111', sintaxis: 'inmediato_u' },
  { mnem: 'auipc', formato: 'U', opcode: '0010111', sintaxis: 'inmediato_u' },

  { mnem: 'jal', formato: 'J', opcode: '1101111', sintaxis: 'salto_j' },
];

function parseBits(val: string): number {
  return parseInt(val, 2);
}

export class Rv32iIsa {
  public readonly name = 'rv32i';
  public readonly instructions = new Map<string, InstrSpec>();
  private readonly decodeTable = new Map<string, InstrSpec>();
  private readonly regAliases = new Map<string, string>();

  constructor() {
    for (const raw of RAW_INSTRS) {
      const spec: InstrSpec = {
        mnem: raw.mnem,
        format: raw.formato,
        opcode: parseBits(raw.opcode),
        funct3: raw.funct3 !== undefined ? parseBits(raw.funct3) : null,
        funct7: raw.funct7 !== undefined ? parseBits(raw.funct7) : null,
        syntax: raw.sintaxis ?? 'normal',
        immediate: raw.inmediato ?? 'normal',
      };
      this.instructions.set(spec.mnem, spec);
      this.decodeTable.set(`${spec.opcode}:${spec.funct3}:${spec.funct7}`, spec);
      if (spec.funct7 === null) {
        const key = `${spec.opcode}:${spec.funct3}:null`;
        if (!this.decodeTable.has(key)) {
          this.decodeTable.set(key, spec);
        }
      }
    }

    for (let i = 0; i < 32; i++) {
      const canon = `x${i}`;
      this.regAliases.set(canon, canon);
      const alias = ABI_REG_NAMES[i];
      for (const part of alias.split('/')) {
        this.regAliases.set(part.trim().toLowerCase(), canon);
      }
    }
  }

  resolveRegister(text: string): string {
    const key = text.trim().toLowerCase();
    const found = this.regAliases.get(key);
    if (!found) {
      throw new CompilerError(`registro desconocido: '${text}'`);
    }
    return found;
  }

  registerNumber(text: string): number {
    const canon = this.resolveRegister(text);
    return parseInt(canon.slice(1), 10);
  }

  encode(spec: InstrSpec, fields: DecodedFields): number {
    const f3 = spec.funct3 ?? 0;
    switch (spec.format) {
      case 'R':
        return encR(spec.opcode, f3, spec.funct7 ?? 0, fields.rd ?? 0, fields.rs1 ?? 0, fields.rs2 ?? 0);
      case 'I':
        if (spec.immediate === 'shamt') {
          return encIShift(
            spec.opcode,
            f3,
            spec.funct7 ?? 0,
            fields.rd ?? 0,
            fields.rs1 ?? 0,
            fields.imm ?? 0,
          );
        }
        return encI(spec.opcode, f3, fields.rd ?? 0, fields.rs1 ?? 0, fields.imm ?? 0);
      case 'S':
        return encS(spec.opcode, f3, fields.rs1 ?? 0, fields.rs2 ?? 0, fields.imm ?? 0);
      case 'B':
        return encB(spec.opcode, f3, fields.rs1 ?? 0, fields.rs2 ?? 0, fields.imm ?? 0);
      case 'U':
        return encU(spec.opcode, fields.rd ?? 0, fields.imm ?? 0);
      case 'J':
        return encJ(spec.opcode, fields.rd ?? 0, fields.imm ?? 0);
    }
  }

  decode(word: number, address = 0): { spec: InstrSpec; fields: DecodedFields; target: number | null } {
    const w = u32(word);
    const opcode = w & 0x7f;
    const f3 = (w >>> 12) & 0x07;
    const f7 = (w >>> 25) & 0x7f;
    const spec =
      this.decodeTable.get(`${opcode}:${f3}:${f7}`) ??
      this.decodeTable.get(`${opcode}:${f3}:null`) ??
      this.decodeTable.get(`${opcode}:null:null`);
    if (!spec) {
      throw new DecodeError(w);
    }
    const fields = decodeFields(spec.format, w);
    if (spec.immediate === 'shamt') {
      fields.imm = (w >>> 20) & 0x1f;
    }
    let target: number | null = null;
    if (spec.format === 'B' || spec.format === 'J') {
      target = (address + (fields.imm ?? 0)) | 0;
    }
    return { spec, fields, target };
  }
}

export const RV32I_ISA = new Rv32iIsa();

export type BitFieldRole = 'funct7' | 'rs2' | 'rs1' | 'funct3' | 'rd' | 'opcode' | 'imm';

export interface BitSegment {
  name: string;
  role: BitFieldRole;
  msb: number;
  lsb: number;
  bits: string;
  value: number;
  meaning: string;
}

export interface InstructionBitInspection {
  word: number;
  hex: string;
  bin32: string;
  mnem: string;
  format: InstrFormat | '?';
  valid: boolean;
  segments: BitSegment[];
  summary: {
    opcode: number;
    funct3?: number;
    funct7?: number;
    rd?: number;
    rs1?: number;
    rs2?: number;
    imm?: number;
  };
}

function sliceBits(w: number, msb: number, lsb: number): { value: number; bits: string } {
  const width = msb - lsb + 1;
  const mask = width >= 32 ? 0xffffffff : ((1 << width) - 1) >>> 0;
  const value = (w >>> lsb) & mask;
  return {
    value,
    bits: value.toString(2).padStart(width, '0'),
  };
}

function regLabel(reg: number): string {
  const abi = ABI_REG_NAMES[reg] ?? '';
  return abi ? `x${reg} (${abi})` : `x${reg}`;
}

export function inspectInstructionBits(word: number, address = 0): InstructionBitInspection {
  const w = u32(word);
  const hex = `0x${w.toString(16).toUpperCase().padStart(8, '0')}`;
  const bin32 = w.toString(2).padStart(32, '0');
  const op = sliceBits(w, 6, 0);

  let spec: InstrSpec | null = null;
  let fields: DecodedFields = {};
  try {
    const decoded = RV32I_ISA.decode(w, address);
    spec = decoded.spec;
    fields = decoded.fields;
  } catch {
    return {
      word: w,
      hex,
      bin32,
      mnem: '.word',
      format: '?',
      valid: false,
      segments: [
        {
          name: 'word[31:7]',
          role: 'imm',
          msb: 31,
          lsb: 7,
          ...sliceBits(w, 31, 7),
          meaning: 'Palabra no decodificada',
        },
        {
          name: 'opcode',
          role: 'opcode',
          msb: 6,
          lsb: 0,
          ...op,
          meaning: `0b${op.bits} (${op.value})`,
        },
      ],
      summary: { opcode: op.value },
    };
  }

  const rd = (w >>> 7) & 0x1f;
  const f3 = (w >>> 12) & 0x07;
  const rs1 = (w >>> 15) & 0x1f;
  const rs2 = (w >>> 20) & 0x1f;
  const f7 = (w >>> 25) & 0x7f;

  if (spec.format === 'R') {
    const sF7 = sliceBits(w, 31, 25);
    const sRs2 = sliceBits(w, 24, 20);
    const sRs1 = sliceBits(w, 19, 15);
    const sF3 = sliceBits(w, 14, 12);
    const sRd = sliceBits(w, 11, 7);
    return {
      word: w,
      hex,
      bin32,
      mnem: spec.mnem,
      format: 'R',
      valid: true,
      segments: [
        { name: 'funct7', role: 'funct7', msb: 31, lsb: 25, ...sF7, meaning: `funct7 = 0b${sF7.bits}` },
        { name: 'rs2', role: 'rs2', msb: 24, lsb: 20, ...sRs2, meaning: regLabel(rs2) },
        { name: 'rs1', role: 'rs1', msb: 19, lsb: 15, ...sRs1, meaning: regLabel(rs1) },
        { name: 'funct3', role: 'funct3', msb: 14, lsb: 12, ...sF3, meaning: `funct3 = 0b${sF3.bits}` },
        { name: 'rd', role: 'rd', msb: 11, lsb: 7, ...sRd, meaning: regLabel(rd) },
        { name: 'opcode', role: 'opcode', msb: 6, lsb: 0, ...op, meaning: `R-Type (0b${op.bits})` },
      ],
      summary: { opcode: op.value, funct3: f3, funct7: f7, rd, rs1, rs2 },
    };
  }

  if (spec.format === 'I') {
    const sRs1 = sliceBits(w, 19, 15);
    const sF3 = sliceBits(w, 14, 12);
    const sRd = sliceBits(w, 11, 7);
    const isShift = spec.immediate === 'shamt';
    const topSegs: BitSegment[] = isShift
      ? [
          {
            name: 'funct7',
            role: 'funct7',
            msb: 31,
            lsb: 25,
            ...sliceBits(w, 31, 25),
            meaning: `funct7 = 0b${sliceBits(w, 31, 25).bits}`,
          },
          {
            name: 'shamt',
            role: 'imm',
            msb: 24,
            lsb: 20,
            ...sliceBits(w, 24, 20),
            meaning: `desplazamiento = ${fields.imm}`,
          },
        ]
      : [
          {
            name: 'imm[11:0]',
            role: 'imm',
            msb: 31,
            lsb: 20,
            ...sliceBits(w, 31, 20),
            meaning: `imm = ${fields.imm}`,
          },
        ];

    return {
      word: w,
      hex,
      bin32,
      mnem: spec.mnem,
      format: 'I',
      valid: true,
      segments: [
        ...topSegs,
        { name: 'rs1', role: 'rs1', msb: 19, lsb: 15, ...sRs1, meaning: regLabel(rs1) },
        { name: 'funct3', role: 'funct3', msb: 14, lsb: 12, ...sF3, meaning: `funct3 = 0b${sF3.bits}` },
        { name: 'rd', role: 'rd', msb: 11, lsb: 7, ...sRd, meaning: regLabel(rd) },
        {
          name: 'opcode',
          role: 'opcode',
          msb: 6,
          lsb: 0,
          ...op,
          meaning: `${spec.mnem === 'lw' ? 'Load' : spec.mnem === 'jalr' ? 'JALR' : 'I-Type'} (0b${op.bits})`,
        },
      ],
      summary: {
        opcode: op.value,
        funct3: f3,
        funct7: isShift ? f7 : undefined,
        rd,
        rs1,
        imm: fields.imm,
      },
    };
  }

  if (spec.format === 'S') {
    const sImmHi = sliceBits(w, 31, 25);
    const sRs2 = sliceBits(w, 24, 20);
    const sRs1 = sliceBits(w, 19, 15);
    const sF3 = sliceBits(w, 14, 12);
    const sImmLo = sliceBits(w, 11, 7);
    return {
      word: w,
      hex,
      bin32,
      mnem: spec.mnem,
      format: 'S',
      valid: true,
      segments: [
        { name: 'imm[11:5]', role: 'imm', msb: 31, lsb: 25, ...sImmHi, meaning: `imm alto (${fields.imm})` },
        { name: 'rs2', role: 'rs2', msb: 24, lsb: 20, ...sRs2, meaning: regLabel(rs2) },
        { name: 'rs1', role: 'rs1', msb: 19, lsb: 15, ...sRs1, meaning: regLabel(rs1) },
        { name: 'funct3', role: 'funct3', msb: 14, lsb: 12, ...sF3, meaning: `funct3 = 0b${sF3.bits}` },
        { name: 'imm[4:0]', role: 'imm', msb: 11, lsb: 7, ...sImmLo, meaning: `imm bajo (${fields.imm})` },
        { name: 'opcode', role: 'opcode', msb: 6, lsb: 0, ...op, meaning: `S-Type (0b${op.bits})` },
      ],
      summary: { opcode: op.value, funct3: f3, rs1, rs2, imm: fields.imm },
    };
  }

  if (spec.format === 'B') {
    const sB12 = sliceBits(w, 31, 31);
    const sB10_5 = sliceBits(w, 30, 25);
    const sRs2 = sliceBits(w, 24, 20);
    const sRs1 = sliceBits(w, 19, 15);
    const sF3 = sliceBits(w, 14, 12);
    const sB4_1 = sliceBits(w, 11, 8);
    const sB11 = sliceBits(w, 7, 7);
    return {
      word: w,
      hex,
      bin32,
      mnem: spec.mnem,
      format: 'B',
      valid: true,
      segments: [
        { name: 'imm[12]', role: 'imm', msb: 31, lsb: 31, ...sB12, meaning: `signo (imm=${fields.imm})` },
        { name: 'imm[10:5]', role: 'imm', msb: 30, lsb: 25, ...sB10_5, meaning: `bits 10..5` },
        { name: 'rs2', role: 'rs2', msb: 24, lsb: 20, ...sRs2, meaning: regLabel(rs2) },
        { name: 'rs1', role: 'rs1', msb: 19, lsb: 15, ...sRs1, meaning: regLabel(rs1) },
        { name: 'funct3', role: 'funct3', msb: 14, lsb: 12, ...sF3, meaning: `funct3 = 0b${sF3.bits}` },
        { name: 'imm[4:1]', role: 'imm', msb: 11, lsb: 8, ...sB4_1, meaning: `bits 4..1` },
        { name: 'imm[11]', role: 'imm', msb: 7, lsb: 7, ...sB11, meaning: `bit 11` },
        { name: 'opcode', role: 'opcode', msb: 6, lsb: 0, ...op, meaning: `B-Type (0b${op.bits})` },
      ],
      summary: { opcode: op.value, funct3: f3, rs1, rs2, imm: fields.imm },
    };
  }

  if (spec.format === 'U') {
    const sImm = sliceBits(w, 31, 12);
    const sRd = sliceBits(w, 11, 7);
    return {
      word: w,
      hex,
      bin32,
      mnem: spec.mnem,
      format: 'U',
      valid: true,
      segments: [
        { name: 'imm[31:12]', role: 'imm', msb: 31, lsb: 12, ...sImm, meaning: `imm20 = ${fields.imm} (0x${(fields.imm ?? 0).toString(16).toUpperCase()})` },
        { name: 'rd', role: 'rd', msb: 11, lsb: 7, ...sRd, meaning: regLabel(rd) },
        { name: 'opcode', role: 'opcode', msb: 6, lsb: 0, ...op, meaning: `U-Type (0b${op.bits})` },
      ],
      summary: { opcode: op.value, rd, imm: fields.imm },
    };
  }

  // J format
  const sJ20 = sliceBits(w, 31, 31);
  const sJ10_1 = sliceBits(w, 30, 21);
  const sJ11 = sliceBits(w, 20, 20);
  const sJ19_12 = sliceBits(w, 19, 12);
  const sRd = sliceBits(w, 11, 7);
  return {
    word: w,
    hex,
    bin32,
    mnem: spec.mnem,
    format: 'J',
    valid: true,
    segments: [
      { name: 'imm[20]', role: 'imm', msb: 31, lsb: 31, ...sJ20, meaning: `signo (imm=${fields.imm})` },
      { name: 'imm[10:1]', role: 'imm', msb: 30, lsb: 21, ...sJ10_1, meaning: `bits 10..1` },
      { name: 'imm[11]', role: 'imm', msb: 20, lsb: 20, ...sJ11, meaning: `bit 11` },
      { name: 'imm[19:12]', role: 'imm', msb: 19, lsb: 12, ...sJ19_12, meaning: `bits 19..12` },
      { name: 'rd', role: 'rd', msb: 11, lsb: 7, ...sRd, meaning: regLabel(rd) },
      { name: 'opcode', role: 'opcode', msb: 6, lsb: 0, ...op, meaning: `J-Type (0b${op.bits})` },
    ],
    summary: { opcode: op.value, rd, imm: fields.imm },
  };
}
