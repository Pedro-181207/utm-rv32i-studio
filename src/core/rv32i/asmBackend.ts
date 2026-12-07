import { Instruction, labelsByAddress, Program } from '../ir';
import { u32 } from '../isa/formats';
import { RV32I_ISA, Rv32iIsa } from '../isa/rv32iSpec';

function regName(n: number): string {
  return `x${n}`;
}

function targetText(ins: Instruction, labels?: Map<number, string>): string {
  if (ins.target !== null && labels && labels.has(ins.target)) {
    return labels.get(ins.target)!;
  }
  return String(ins.fields.imm ?? 0);
}

function beautify(ins: Instruction, text: string): string {
  const c = ins.fields;
  if (ins.mnem === 'addi') {
    if ((c.rd ?? 0) === 0 && (c.rs1 ?? 0) === 0 && (c.imm ?? 0) === 0) {
      return 'nop';
    }
    if ((c.rd ?? 0) !== 0 && (c.imm ?? 0) === 0) {
      return `mv x${c.rd}, x${c.rs1 ?? 0}`;
    }
  }
  if (ins.mnem === 'jal' && (c.rd ?? 0) === 0) {
    const commaIdx = text.indexOf(',');
    return `j ${text.slice(commaIdx + 1).trim()}`;
  }
  if (ins.mnem === 'jalr' && (c.rd ?? 0) === 0 && (c.rs1 ?? 0) === 1 && (c.imm ?? 0) === 0) {
    return 'ret';
  }
  return text;
}

export function renderInstructionInline(
  ins: Instruction,
  isa: Rv32iIsa = RV32I_ISA,
  labels?: Map<number, string>,
  bonito = false,
): string {
  if (ins.mnem === '.word') {
    return `.word 0x${u32(ins.word).toString(16).toUpperCase().padStart(8, '0')}`;
  }
  const spec = isa.instructions.get(ins.mnem);
  if (!spec) {
    return `.word 0x${u32(ins.word).toString(16).toUpperCase().padStart(8, '0')}`;
  }
  const c = ins.fields;
  let text: string;

  if (spec.syntax === 'normal') {
    if (spec.format === 'R') {
      text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${regName(c.rs1 ?? 0)}, ${regName(c.rs2 ?? 0)}`;
    } else if (spec.format === 'I') {
      text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${regName(c.rs1 ?? 0)}, ${c.imm ?? 0}`;
    } else if (spec.format === 'U') {
      text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${c.imm ?? 0}`;
    } else {
      text = `.word 0x${u32(ins.word).toString(16).toUpperCase().padStart(8, '0')}`;
    }
  } else if (spec.syntax === 'carga') {
    text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${c.imm ?? 0}(${regName(c.rs1 ?? 0)})`;
  } else if (spec.syntax === 'almacenamiento') {
    text = `${ins.mnem} ${regName(c.rs2 ?? 0)}, ${c.imm ?? 0}(${regName(c.rs1 ?? 0)})`;
  } else if (spec.syntax === 'jalr') {
    text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${c.imm ?? 0}(${regName(c.rs1 ?? 0)})`;
  } else if (spec.syntax === 'salto') {
    text = `${ins.mnem} ${regName(c.rs1 ?? 0)}, ${regName(c.rs2 ?? 0)}, ${targetText(ins, labels)}`;
  } else if (spec.syntax === 'salto_j') {
    text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${targetText(ins, labels)}`;
  } else if (spec.syntax === 'inmediato_u') {
    text = `${ins.mnem} ${regName(c.rd ?? 0)}, ${c.imm ?? 0}`;
  } else {
    text = `.word 0x${u32(ins.word).toString(16).toUpperCase().padStart(8, '0')}`;
  }

  if (bonito) {
    text = beautify(ins, text);
  }
  return text;
}

export interface AsmEmitOptions {
  bonito?: boolean;
  withComments?: boolean;
}

export function emitAsm(
  program: Program,
  isa: Rv32iIsa = RV32I_ISA,
  options: AsmEmitOptions = {},
): string {
  const bonito = options.bonito ?? false;
  const withComments = options.withComments ?? true;
  const labels = labelsByAddress(program);
  const lines: string[] = [];

  for (const ins of program.instructions) {
    const lbl = labels.get(ins.address);
    if (lbl !== undefined) {
      lines.push(`${lbl}:`);
    }
    let text = renderInstructionInline(ins, isa, labels, bonito);
    if (withComments && ins.comment && ins.comment.trim() !== text.trim()) {
      text = `${text}  # ${ins.comment}`;
    }
    lines.push(`    ${text}`);
  }

  if (program.data.size > 0) {
    lines.push('');
    lines.push('.data');
    const sorted = Array.from(program.data.keys()).sort((a, b) => a - b);
    for (const addr of sorted) {
      const lbl = labels.get(addr);
      if (lbl !== undefined) {
        lines.push(`${lbl}:`);
      }
      const val = u32(program.data.get(addr)!);
      lines.push(`    .word 0x${val.toString(16).toUpperCase().padStart(8, '0')}`);
    }
  }

  return lines.join('\n') + '\n';
}
