import { createProgram, Instruction, labelsByAddress, NOP, Program } from '../ir';
import { RV32I_ISA, Rv32iIsa } from '../isa/rv32iSpec';

export type HazardKind = 'load-use' | 'raw-ex' | 'raw-mem' | 'control';

export interface StaticHazard {
  id: string;
  kind: HazardKind;
  producerIndex: number;
  consumerIndex: number;
  producerLine?: number;
  consumerLine?: number;
  producerAddr: number;
  consumerAddr: number;
  reg?: number;
  distance: number;
  title: string;
  hardwareResolution: string;
  severity: 'stall' | 'forward' | 'flush';
}

export interface HazardSummary {
  hazards: StaticHazard[];
  loadUseCount: number;
  rawExCount: number;
  rawMemCount: number;
  controlCount: number;
}

function getWrittenReg(ins: Instruction): number | null {
  if (ins.format === 'R' || ins.format === 'I' || ins.format === 'U' || ins.format === 'J') {
    const rd = ins.fields.rd ?? 0;
    return rd === 0 ? null : rd;
  }
  return null;
}

function getReadRegs(ins: Instruction): number[] {
  const reads: number[] = [];
  if (ins.format === 'R' || ins.format === 'S' || ins.format === 'B') {
    if ((ins.fields.rs1 ?? 0) !== 0) reads.push(ins.fields.rs1!);
    if ((ins.fields.rs2 ?? 0) !== 0) reads.push(ins.fields.rs2!);
  } else if (ins.format === 'I') {
    if ((ins.fields.rs1 ?? 0) !== 0) reads.push(ins.fields.rs1!);
  }
  return Array.from(new Set(reads));
}

export function analyzeHazards(program: Program): HazardSummary {
  const insns = program.instructions;
  const hazards: StaticHazard[] = [];
  let loadUseCount = 0;
  let rawExCount = 0;
  let rawMemCount = 0;
  let controlCount = 0;

  for (let i = 0; i < insns.length; i++) {
    const prod = insns[i];
    const rd = getWrittenReg(prod);

    if (prod.format === 'B') {
      controlCount++;
      hazards.push({
        id: `ctrl-${i}`,
        kind: 'control',
        producerIndex: i,
        consumerIndex: i,
        producerLine: prod.sourceLine,
        consumerLine: prod.sourceLine,
        producerAddr: prod.address,
        consumerAddr: prod.address,
        distance: 0,
        title: `Riesgo de Control (${prod.mnem}) en 0x${prod.address.toString(16).toUpperCase()}`,
        hardwareResolution: 'Branch Flush 2 ciclos (IF/ID e ID/EX limpiados cuando branch_taken = 1)',
        severity: 'flush',
      });
    }

    if (rd === null) continue;

    // Distancia 1: i+1
    if (i + 1 < insns.length) {
      const cons1 = insns[i + 1];
      const reads1 = getReadRegs(cons1);
      if (reads1.includes(rd)) {
        if (prod.mnem === 'lw') {
          loadUseCount++;
          hazards.push({
            id: `lu-${i}-${i + 1}`,
            kind: 'load-use',
            producerIndex: i,
            consumerIndex: i + 1,
            producerLine: prod.sourceLine,
            consumerLine: cons1.sourceLine,
            producerAddr: prod.address,
            consumerAddr: cons1.address,
            reg: rd,
            distance: 1,
            title: `Load-Use sobre x${rd} (${prod.mnem} → ${cons1.mnem})`,
            hardwareResolution: 'Stall 1 ciclo (Hazard_Detection_Unit: id_ex_bubble=1, pc_write=0) + Forwarding MEM→EX',
            severity: 'stall',
          });
        } else {
          rawExCount++;
          hazards.push({
            id: `raw-ex-${i}-${i + 1}`,
            kind: 'raw-ex',
            producerIndex: i,
            consumerIndex: i + 1,
            producerLine: prod.sourceLine,
            consumerLine: cons1.sourceLine,
            producerAddr: prod.address,
            consumerAddr: cons1.address,
            reg: rd,
            distance: 1,
            title: `RAW Distancia 1 sobre x${rd} (${prod.mnem} → ${cons1.mnem})`,
            hardwareResolution: 'Forwarding EX→EX (Forwarding_Unit: forward_a/b = 10 desde EX/MEM)',
            severity: 'forward',
          });
        }
      }
    }

    // Distancia 2: i+2 (si i+1 no sobreescribe rd)
    if (i + 2 < insns.length) {
      const mid = insns[i + 1];
      const midRd = getWrittenReg(mid);
      if (midRd !== rd) {
        const cons2 = insns[i + 2];
        const reads2 = getReadRegs(cons2);
        if (reads2.includes(rd)) {
          rawMemCount++;
          hazards.push({
            id: `raw-mem-${i}-${i + 2}`,
            kind: 'raw-mem',
            producerIndex: i,
            consumerIndex: i + 2,
            producerLine: prod.sourceLine,
            consumerLine: cons2.sourceLine,
            producerAddr: prod.address,
            consumerAddr: cons2.address,
            reg: rd,
            distance: 2,
            title: `RAW Distancia 2 sobre x${rd} (${prod.mnem} → ${cons2.mnem})`,
            hardwareResolution: 'Forwarding MEM→EX (Forwarding_Unit: forward_a/b = 01 desde MEM/WB)',
            severity: 'forward',
          });
        }
      }
    }
  }

  return {
    hazards,
    loadUseCount,
    rawExCount,
    rawMemCount,
    controlCount,
  };
}

function makeNopInstruction(address: number): Instruction {
  return {
    address,
    word: NOP,
    mnem: 'addi',
    format: 'I',
    fields: { rd: 0, rs1: 0, imm: 0 },
    target: null,
    label: null,
    comment: 'auto-nop (sin forwarding)',
    size: 4,
  };
}

/**
 * Inserta `addi x0, x0, 0` donde existan dependencias de datos RAW o Load-Use
 * para que el código ejecute correctamente sin Forwarding Unit (usando solo el
 * reenvío interno WB->ID de BancoDeRegistros.vhd), y recalcula todos los saltos.
 */
export function insertAutoNops(program: Program, isa: Rv32iIsa = RV32I_ISA): Program {
  if (program.instructions.length === 0) return program;

  const orig = program.instructions;
  const oldAddrToNewAddr = new Map<number, number>();
  const newEntries: Array<{ ins: Instruction; oldAddr: number | null }> = [];
  const emittedNopsPerOrig: Array<number> = new Array(orig.length).fill(0);

  let nextAddr = 0;

  for (let i = 0; i < orig.length; i++) {
    const curr = orig[i];
    const currReads = getReadRegs(curr);

    let neededNops = 0;
    if (currReads.length > 0) {
      // Verificar productor inmediato anterior (i - 1)
      if (i - 1 >= 0) {
        const prev1 = orig[i - 1];
        const rd1 = getWrittenReg(prev1);
        if (rd1 !== null && currReads.includes(rd1)) {
          // Con bypass WB->ID en BancoDeRegistros, 2 ciclos entre productor y consumidor bastan
          neededNops = Math.max(neededNops, 2);
        }
      }
      // Verificar productor a distancia 2 (i - 2), considerando NOPs ya insertados antes de i-1
      if (i - 2 >= 0) {
        const prev2 = orig[i - 2];
        const rd2 = getWrittenReg(prev2);
        if (rd2 !== null && currReads.includes(rd2)) {
          const nopsBetween = emittedNopsPerOrig[i - 1];
          if (nopsBetween < 1) {
            neededNops = Math.max(neededNops, 1 - nopsBetween);
          }
        }
      }
    }

    emittedNopsPerOrig[i] = neededNops;
    for (let k = 0; k < neededNops; k++) {
      newEntries.push({ ins: makeNopInstruction(nextAddr), oldAddr: null });
      nextAddr += 4;
    }

    oldAddrToNewAddr.set(curr.address, nextAddr);
    newEntries.push({
      ins: {
        ...curr,
        address: nextAddr,
        fields: { ...curr.fields },
      },
      oldAddr: curr.address,
    });
    nextAddr += 4;

    // Si es un salto Tipo B, insertar 2 NOPs de ranura para modo sin flush de control si es necesario?
    // El hardware UTM SÍ tiene Branch Flush en Top.vhd (flush => branch_taken), así que los saltos
    // mantienen su semántica; solo eliminamos riesgos de datos cuando se deshabilita Forwarding.
  }

  const out = createProgram(program.arch, program.file);
  out.comment = program.comment;
  out.metadata = { ...program.metadata, asm: undefined };

  for (const [sym, oldAddr] of program.symbols.entries()) {
    const mapped = oldAddrToNewAddr.get(oldAddr);
    if (mapped !== undefined) {
      out.symbols.set(sym, mapped);
    }
  }
  for (const [k, v] of program.data.entries()) {
    out.data.set(k, v);
  }

  const labels = labelsByAddress(program);

  for (const entry of newEntries) {
    const ins = entry.ins;
    if ((ins.format === 'B' || ins.format === 'J') && entry.oldAddr !== null) {
      const oldTarget = ins.target ?? ((entry.oldAddr + (ins.fields.imm ?? 0)) | 0);
      const isSelfHalt = oldTarget === entry.oldAddr && (ins.fields.imm ?? 0) === 0;
      if (isSelfHalt) {
        ins.fields.imm = 0;
        ins.target = ins.address;
      } else {
        const newTarget = oldAddrToNewAddr.get(oldTarget);
        if (newTarget !== undefined) {
          ins.fields.imm = newTarget - ins.address;
          ins.target = newTarget;
          if (!ins.label && labels.has(oldTarget)) {
            ins.label = labels.get(oldTarget)!;
          }
        }
      }
      const spec = isa.instructions.get(ins.mnem);
      if (spec) {
        ins.word = isa.encode(spec, ins.fields);
      }
    }
    out.instructions.push(ins);
  }

  return out;
}
