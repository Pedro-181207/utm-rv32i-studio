import { SourceOrigin } from './errors';
import { DecodedFields, InstrFormat, u32 } from './isa/formats';

export const NOP = 0x00000013;

export interface VariableMeta {
  name: string;
  offset: number;
  address: number;
  isArray: boolean;
  size: number;
  isGlobal: boolean;
}

export interface Instruction {
  address: number;
  word: number;
  mnem: string;
  format: InstrFormat | '';
  fields: DecodedFields;
  target: number | null;
  label: string | null;
  comment: string | null;
  origin?: SourceOrigin;
  sourceLine?: number;
  size: number;
}

export interface ProgramMetadata {
  asm?: string;
  objetivo?: 'basico' | 'completo';
  baseDatos?: number;
  variables?: VariableMeta[];
  entityName?: string;
}

export interface Program {
  arch: string;
  instructions: Instruction[];
  data: Map<number, number>;
  symbols: Map<string, number>;
  file: string;
  comment: string | null;
  metadata: ProgramMetadata;
}

export function createProgram(arch = 'rv32i', file = '<entrada>'): Program {
  return {
    arch,
    instructions: [],
    data: new Map(),
    symbols: new Map(),
    file,
    comment: null,
    metadata: {},
  };
}

export function programSizeBytes(program: Program): number {
  if (program.instructions.length === 0) return 0;
  let maxEnd = 0;
  for (const ins of program.instructions) {
    const end = ins.address + ins.size;
    if (end > maxEnd) maxEnd = end;
  }
  return maxEnd;
}

export function programToWords(program: Program): number[] {
  if (program.instructions.length === 0) return [];
  let maxAddr = 0;
  for (const ins of program.instructions) {
    if (ins.address > maxAddr) maxAddr = ins.address;
  }
  const n = Math.floor(maxAddr / 4) + 1;
  const out = new Array<number>(n).fill(NOP);
  for (const ins of program.instructions) {
    if (ins.address % 4 !== 0) {
      throw new Error(`dirección no alineada: ${ins.address}`);
    }
    out[ins.address / 4] = u32(ins.word);
  }
  return out;
}

export function labelsByAddress(program: Program): Map<number, string> {
  const addresses = new Set(program.instructions.map((ins) => ins.address));
  const map = new Map<number, string>();

  const sortedSymbols = Array.from(program.symbols.entries()).sort((a, b) => a[1] - b[1]);
  for (const [name, addr] of sortedSymbols) {
    if (addresses.has(addr) && !map.has(addr)) {
      map.set(addr, name);
    }
  }

  for (const ins of program.instructions) {
    if (ins.target === null || !addresses.has(ins.target)) continue;
    if (ins.target === ins.address && (ins.fields.imm ?? 0) === 0) continue;
    if (!map.has(ins.target)) {
      map.set(ins.target, `L${ins.target.toString(16).toUpperCase().padStart(4, '0')}`);
    }
  }

  return map;
}
