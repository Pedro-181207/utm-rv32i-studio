import { u32, s32 } from '../isa/formats';

export const RAM_WORDS = 1024;

export const OP_ADD = 0b0000;
export const OP_SUB = 0b0001;
export const OP_AND = 0b0010;
export const OP_OR = 0b0011;
export const OP_XOR = 0b0100;
export const OP_SLT = 0b0101;
export const OP_SLTU = 0b0110;
export const OP_SLL = 0b0111;
export const OP_SRL = 0b1000;
export const OP_SRA = 0b1001;
export const OP_SEQ = 0b1010;

export const ALU_OP_NAMES: Record<number, string> = {
  [OP_ADD]: 'ADD',
  [OP_SUB]: 'SUB',
  [OP_AND]: 'AND',
  [OP_OR]: 'OR',
  [OP_XOR]: 'XOR',
  [OP_SLT]: 'SLT',
  [OP_SLTU]: 'SLTU',
  [OP_SLL]: 'SLL',
  [OP_SRL]: 'SRL',
  [OP_SRA]: 'SRA',
  [OP_SEQ]: 'SEQ',
};

export interface ControlSignals {
  wer: 0 | 1;
  imm_rd: 0 | 1;
  br_neg: 0 | 1;
  branch: 0 | 1;
  alu_src: 0 | 1;
  alu_op: number;
  alu2reg: 0 | 1;
  wem: 0 | 1;
}

export function decodeControlUnit(word: number): ControlSignals {
  const w = u32(word);
  const opcode = w & 0x7f;
  const funct3 = (w >>> 12) & 0x07;
  const funct7 = (w >>> 25) & 0x7f;

  const sig: ControlSignals = {
    wer: 0,
    imm_rd: 0,
    br_neg: 0,
    branch: 0,
    alu_src: 0,
    alu_op: OP_ADD,
    alu2reg: 0,
    wem: 0,
  };

  if (opcode === 0b0110011) {
    // Tipo R
    sig.wer = 1;
    switch (funct3) {
      case 0b000:
        sig.alu_op = funct7 === 0b0100000 ? OP_SUB : OP_ADD;
        break;
      case 0b001:
        sig.alu_op = OP_SLL;
        break;
      case 0b010:
        sig.alu_op = OP_SLT;
        break;
      case 0b011:
        sig.alu_op = OP_SLTU;
        break;
      case 0b100:
        sig.alu_op = OP_XOR;
        break;
      case 0b101:
        sig.alu_op = funct7 === 0b0100000 ? OP_SRA : OP_SRL;
        break;
      case 0b110:
        sig.alu_op = OP_OR;
        break;
      case 0b111:
        sig.alu_op = OP_AND;
        break;
    }
  } else if (opcode === 0b0010011) {
    // Tipo I
    sig.wer = 1;
    sig.alu_src = 1;
    sig.imm_rd = 0;
    switch (funct3) {
      case 0b000:
        sig.alu_op = OP_ADD;
        break;
      case 0b001:
        sig.alu_op = OP_SLL;
        break;
      case 0b010:
        sig.alu_op = OP_SLT;
        break;
      case 0b011:
        sig.alu_op = OP_SLTU;
        break;
      case 0b100:
        sig.alu_op = OP_XOR;
        break;
      case 0b101:
        sig.alu_op = funct7 === 0b0100000 ? OP_SRA : OP_SRL;
        break;
      case 0b110:
        sig.alu_op = OP_OR;
        break;
      case 0b111:
        sig.alu_op = OP_AND;
        break;
    }
  } else if (opcode === 0b0000011) {
    // Tipo L (lw)
    sig.wer = 1;
    sig.alu_src = 1;
    sig.imm_rd = 0;
    sig.alu2reg = 1;
    sig.alu_op = OP_ADD;
  } else if (opcode === 0b0100011) {
    // Tipo S (sw)
    sig.wem = 1;
    sig.alu_src = 1;
    sig.imm_rd = 1;
    sig.alu_op = OP_ADD;
  } else if (opcode === 0b1100011) {
    // Tipo B (beq, bne, blt, bge, bltu, bgeu)
    sig.branch = 1;
    sig.alu_src = 0;
    switch (funct3) {
      case 0b000:
        sig.alu_op = OP_SEQ;
        sig.br_neg = 0;
        break;
      case 0b001:
        sig.alu_op = OP_SEQ;
        sig.br_neg = 1;
        break;
      case 0b100:
        sig.alu_op = OP_SLT;
        sig.br_neg = 0;
        break;
      case 0b101:
        sig.alu_op = OP_SLT;
        sig.br_neg = 1;
        break;
      case 0b110:
        sig.alu_op = OP_SLTU;
        sig.br_neg = 0;
        break;
      case 0b111:
        sig.alu_op = OP_SLTU;
        sig.br_neg = 1;
        break;
      default:
        sig.alu_op = OP_SEQ;
        sig.br_neg = 0;
        break;
    }
  }

  return sig;
}

export function executeAlu(aRaw: number, bRaw: number, aluOp: number): { result: number; aluRes0: 0 | 1 } {
  const a = u32(aRaw);
  const b = u32(bRaw);
  const shamt = b & 0x1f;
  let res = 0;

  switch (aluOp) {
    case OP_ADD:
      res = (a + b) >>> 0;
      break;
    case OP_SUB:
      res = (a - b) >>> 0;
      break;
    case OP_AND:
      res = (a & b) >>> 0;
      break;
    case OP_OR:
      res = (a | b) >>> 0;
      break;
    case OP_XOR:
      res = (a ^ b) >>> 0;
      break;
    case OP_SLT:
      res = s32(a) < s32(b) ? 1 : 0;
      break;
    case OP_SLTU:
      res = a < b ? 1 : 0;
      break;
    case OP_SLL:
      res = (a << shamt) >>> 0;
      break;
    case OP_SRL:
      res = a >>> shamt;
      break;
    case OP_SRA:
      res = (s32(a) >> shamt) >>> 0;
      break;
    case OP_SEQ:
      res = a === b ? 1 : 0;
      break;
    default:
      res = 0;
      break;
  }

  return {
    result: res >>> 0,
    aluRes0: (res & 1) === 1 ? 1 : 0,
  };
}

/**
 * Bloque Mux5 (imm_rd) + Sign_Extend de Sign_Extend.vhd
 */
export function computeSignExtend(word: number, immRd: 0 | 1): number {
  const w = u32(word);
  const imm11_5 = (w >>> 25) & 0x7f;
  const imm4_0 = immRd === 1 ? (w >>> 7) & 0x1f : (w >>> 20) & 0x1f;
  const imm12 = (imm11_5 << 5) | imm4_0;
  return (imm12 & 0x800 ? imm12 | 0xfffff000 : imm12) | 0;
}

/**
 * Bloque Orden_Sign_Extend de Componentes_Auxiliares.vhd
 */
export function computeBranchOffset(word: number): number {
  const w = u32(word);
  const b12 = (w >>> 31) & 1;
  const b11 = (w >>> 7) & 1;
  const b10_5 = (w >>> 25) & 0x3f;
  const b4_1 = (w >>> 8) & 0x0f;
  const imm13 = (b12 << 12) | (b11 << 11) | (b10_5 << 5) | (b4_1 << 1);
  return (imm13 & 0x1000 ? imm13 | 0xffffe000 : imm13) | 0;
}
