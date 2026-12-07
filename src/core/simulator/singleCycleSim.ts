import { Instruction, NOP, Program } from '../ir';
import { u32 } from '../isa/formats';
import { RV32I_ISA } from '../isa/rv32iSpec';
import { renderInstructionInline } from '../rv32i/asmBackend';
import {
  ALU_OP_NAMES,
  computeBranchOffset,
  computeSignExtend,
  decodeControlUnit,
  executeAlu,
  RAM_WORDS,
} from './hardware';

export interface SingleCycleSnapshot {
  cycle: number;
  pc: number;
  word: number;
  asmText: string;
  regs: Uint32Array;
  ram: Uint32Array;
  lastRegWritten: number | null;
  lastRamWordWritten: number | null;
  halted: boolean;
  haltReason: string | null;
  retiredCount: number;
  branchTaken: boolean;
  aluOpName: string;
  aluRes: number;
  wbData: number;
}

export class SingleCycleSimulator {
  private readonly rom: Uint32Array;
  private readonly insnMap = new Map<number, Instruction>();
  private readonly regs = new Uint32Array(32);
  private readonly ram = new Uint32Array(RAM_WORDS);
  private cycle = 0;
  private pc = 0;
  private halted = false;
  private haltReason: string | null = null;
  private retiredCount = 0;
  private lastRegWritten: number | null = null;
  private lastRamWordWritten: number | null = null;
  private lastBranchTaken = false;
  private lastAluOpName = 'ADD';
  private lastAluRes = 0;
  private lastWbData = 0;
  private readonly programLengthBytes: number;
  private readonly history: SingleCycleSnapshot[] = [];

  constructor(private readonly program: Program, initialMem?: Map<number, number>) {
    this.rom = new Uint32Array(RAM_WORDS).fill(NOP);
    let maxAddr = 0;
    for (const ins of program.instructions) {
      const idx = (ins.address >>> 2) & 0x3ff;
      this.rom[idx] = u32(ins.word);
      this.insnMap.set(ins.address, ins);
      if (ins.address > maxAddr) maxAddr = ins.address;
    }
    this.programLengthBytes = program.instructions.length > 0 ? maxAddr + 4 : 0;

    if (program.data.size > 0) {
      for (const [addr, val] of program.data.entries()) {
        this.ram[(addr >>> 2) & 0x3ff] = u32(val);
      }
    }
    if (initialMem) {
      for (const [addr, val] of initialMem.entries()) {
        this.ram[(addr >>> 2) & 0x3ff] = u32(val);
      }
    }
  }

  private captureSnapshot(): SingleCycleSnapshot {
    const word = this.rom[(this.pc >>> 2) & 0x3ff];
    const ins = this.insnMap.get(this.pc);
    const asmText = ins
      ? renderInstructionInline(ins, RV32I_ISA)
      : (() => {
          try {
            const d = RV32I_ISA.decode(word, this.pc);
            return `${d.spec.mnem}`;
          } catch {
            return `.word 0x${word.toString(16).toUpperCase().padStart(8, '0')}`;
          }
        })();

    return {
      cycle: this.cycle,
      pc: this.pc,
      word,
      asmText,
      regs: new Uint32Array(this.regs),
      ram: new Uint32Array(this.ram),
      lastRegWritten: this.lastRegWritten,
      lastRamWordWritten: this.lastRamWordWritten,
      halted: this.halted,
      haltReason: this.haltReason,
      retiredCount: this.retiredCount,
      branchTaken: this.lastBranchTaken,
      aluOpName: this.lastAluOpName,
      aluRes: this.lastAluRes,
      wbData: this.lastWbData,
    };
  }

  getSnapshot(): SingleCycleSnapshot {
    return this.captureSnapshot();
  }

  reset(initialMem?: Map<number, number>): SingleCycleSnapshot {
    this.regs.fill(0);
    this.ram.fill(0);
    for (const [addr, val] of this.program.data.entries()) {
      this.ram[(addr >>> 2) & 0x3ff] = u32(val);
    }
    if (initialMem) {
      for (const [addr, val] of initialMem.entries()) {
        this.ram[(addr >>> 2) & 0x3ff] = u32(val);
      }
    }
    this.cycle = 0;
    this.pc = 0;
    this.halted = this.program.instructions.length === 0;
    this.haltReason = this.halted ? 'programa vacío' : null;
    this.retiredCount = 0;
    this.lastRegWritten = null;
    this.lastRamWordWritten = null;
    this.lastBranchTaken = false;
    this.lastAluOpName = 'ADD';
    this.lastAluRes = 0;
    this.lastWbData = 0;
    this.history.length = 0;
    return this.captureSnapshot();
  }

  private stepInternal(recordHistory: boolean): boolean {
    if (this.halted) return false;
    if (recordHistory) {
      this.history.push(this.captureSnapshot());
      if (this.history.length > 500) this.history.shift();
    }

    const ins = this.insnMap.get(this.pc);
    if (!ins && this.pc >= this.programLengthBytes) {
      this.halted = true;
      this.haltReason = 'fin del programa';
      return false;
    }

    const word = this.rom[(this.pc >>> 2) & 0x3ff];
    const opcode = word & 0x7f;

    // Soporte opcional si alguien ejecuta RV32I Estándar en monociclo simple:
    if (opcode === 0b0110111) {
      // LUI
      const rd = (word >>> 7) & 0x1f;
      const imm = word & 0xfffff000;
      if (rd !== 0) {
        this.regs[rd] = u32(imm);
        this.lastRegWritten = rd;
      } else {
        this.lastRegWritten = null;
      }
      this.lastRamWordWritten = null;
      this.lastBranchTaken = false;
      this.lastAluOpName = 'LUI';
      this.lastAluRes = u32(imm);
      this.lastWbData = u32(imm);
      this.pc = (this.pc + 4) >>> 0;
      this.cycle++;
      this.retiredCount++;
      return true;
    }

    const cu = decodeControlUnit(word);
    const rs1 = (word >>> 15) & 0x1f;
    const rs2 = (word >>> 20) & 0x1f;
    const rd = (word >>> 7) & 0x1f;

    const do1 = rs1 === 0 ? 0 : this.regs[rs1];
    const do2 = rs2 === 0 ? 0 : this.regs[rs2];
    const immExt = computeSignExtend(word, cu.imm_rd);
    const immB = computeBranchOffset(word);

    const aluB = cu.alu_src === 1 ? u32(immExt) : do2;
    const { result: aluRes, aluRes0 } = executeAlu(do1, aluB, cu.alu_op);

    const condBit = cu.br_neg === 1 ? (aluRes0 ^ 1) : aluRes0;
    const branchTaken = (condBit & cu.branch) === 1;

    const ramWordIdx = (aluRes >>> 2) & 0x3ff;
    const memDo = this.ram[ramWordIdx];
    const wbData = cu.alu2reg === 1 ? memDo : aluRes;

    this.lastRamWordWritten = null;
    if (cu.wem === 1) {
      this.ram[ramWordIdx] = do2;
      this.lastRamWordWritten = ramWordIdx;
    }

    this.lastRegWritten = null;
    if (cu.wer === 1 && rd !== 0) {
      this.regs[rd] = wbData;
      this.lastRegWritten = rd;
    }
    this.regs[0] = 0;

    const nextPc = branchTaken ? (this.pc + immB) >>> 0 : (this.pc + 4) >>> 0;

    this.lastBranchTaken = branchTaken;
    this.lastAluOpName = ALU_OP_NAMES[cu.alu_op] ?? 'ADD';
    this.lastAluRes = aluRes;
    this.lastWbData = wbData;
    this.cycle++;
    this.retiredCount++;

    if (branchTaken && nextPc === this.pc) {
      this.halted = true;
      this.haltReason = 'halt (beq x0, x0, 0)';
      return true;
    }

    this.pc = nextPc;
    if (!this.insnMap.has(this.pc) && this.pc >= this.programLengthBytes) {
      this.halted = true;
      this.haltReason = 'fin del programa';
    }
    return true;
  }

  step(): SingleCycleSnapshot {
    this.stepInternal(true);
    return this.captureSnapshot();
  }

  stepBack(): SingleCycleSnapshot | null {
    const prev = this.history.pop();
    if (!prev) return null;
    this.regs.set(prev.regs);
    this.ram.set(prev.ram);
    this.cycle = prev.cycle;
    this.pc = prev.pc;
    this.halted = prev.halted;
    this.haltReason = prev.haltReason;
    this.retiredCount = prev.retiredCount;
    this.lastRegWritten = prev.lastRegWritten;
    this.lastRamWordWritten = prev.lastRamWordWritten;
    this.lastBranchTaken = prev.branchTaken;
    this.lastAluOpName = prev.aluOpName;
    this.lastAluRes = prev.aluRes;
    this.lastWbData = prev.wbData;
    return prev;
  }

  canStepBack(): boolean {
    return this.history.length > 0;
  }

  runToHalt(maxCycles = 300_000): SingleCycleSnapshot {
    this.history.length = 0;
    let steps = 0;
    while (!this.halted && steps < maxCycles) {
      this.stepInternal(false);
      steps++;
    }
    if (!this.halted && steps >= maxCycles) {
      this.haltReason = `límite de ${maxCycles} ciclos`;
    }
    return this.captureSnapshot();
  }
}
