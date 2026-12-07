import { Instruction, NOP, Program } from '../ir';
import { u32 } from '../isa/formats';
import { RV32I_ISA } from '../isa/rv32iSpec';
import { renderInstructionInline } from '../rv32i/asmBackend';
import {
  ALU_OP_NAMES,
  computeBranchOffset,
  computeSignExtend,
  ControlSignals,
  decodeControlUnit,
  executeAlu,
  OP_ADD,
  RAM_WORDS,
} from './hardware';

export interface IFIDReg {
  pc: number;
  instr: number;
  isBubble: boolean;
}

export interface IDEXReg {
  wer: 0 | 1;
  wem: 0 | 1;
  alu2reg: 0 | 1;
  branch: 0 | 1;
  br_neg: 0 | 1;
  alu_src: 0 | 1;
  alu_op: number;
  pc: number;
  do1: number;
  do2: number;
  imm_ext: number;
  imm_b: number;
  rs1: number;
  rs2: number;
  rd: number;
  instr: number;
  isBubble: boolean;
}

export interface EXMEMReg {
  wer: 0 | 1;
  wem: 0 | 1;
  alu2reg: 0 | 1;
  alu_res: number;
  do2: number;
  rd: number;
  pc: number;
  instr: number;
  isBubble: boolean;
}

export interface MEMWBReg {
  wer: 0 | 1;
  alu2reg: 0 | 1;
  alu_res: number;
  mem_do: number;
  rd: number;
  pc: number;
  instr: number;
  isBubble: boolean;
}

export interface PipelineSignals {
  pc_if: number;
  instr_if: number;
  pc_plus4: number;
  next_pc: number;
  cu: ControlSignals;
  do1_id: number;
  do2_id: number;
  wb_bypass_rs1: boolean;
  wb_bypass_rs2: boolean;
  imm_ext_id: number;
  imm_b_id: number;
  pc_write: 0 | 1;
  if_id_write: 0 | 1;
  id_ex_bubble: 0 | 1;
  forward_a: 0 | 1 | 2; // 0: 00, 1: 01 (WB), 2: 10 (MEM)
  forward_b: 0 | 1 | 2;
  alu_a_ex: number;
  do2_fwd_ex: number;
  alu_b_ex: number;
  alu_res_ex: number;
  alu_res0_ex: 0 | 1;
  alu_op_name: string;
  pc_branch_ex: number;
  branch_taken: 0 | 1;
  mem_do: number;
  wb_data: number;
}

export interface PipelineSnapshot {
  cycle: number;
  pcIf: number;
  ifId: IFIDReg;
  idEx: IDEXReg;
  exMem: EXMEMReg;
  memWb: MEMWBReg;
  signals: PipelineSignals;
  regs: Uint32Array;
  ram: Uint32Array;
  lastRegWritten: number | null;
  lastRamWordWritten: number | null;
  halted: boolean;
  haltReason: string | null;
  retiredCount: number;
  stallCount: number;
  flushCount: number;
  forwardingExCount: number;
  forwardingMemCount: number;
  stageAsm: {
    IF: string;
    ID: string;
    EX: string;
    MEM: string;
    WB: string;
  };
}

export interface WaveformSample {
  cycle: number;
  pcIf: number;
  instrIf: number;
  branchTaken: 0 | 1;
  idExBubble: 0 | 1;
  forwardA: 0 | 1 | 2;
  forwardB: 0 | 1 | 2;
  aluResEx: number;
  wbData: number;
}

export interface GanttRow {
  seqId: number;
  pc: number;
  asm: string;
  stages: Map<number, 'IF' | 'ID' | 'EX' | 'MEM' | 'WB' | 'STALL' | 'FLUSH'>;
}

const MAX_TRACE_CYCLES = 240;

function emptyIfId(): IFIDReg {
  return { pc: 0, instr: NOP, isBubble: true };
}

function emptyIdEx(): IDEXReg {
  return {
    wer: 0,
    wem: 0,
    alu2reg: 0,
    branch: 0,
    br_neg: 0,
    alu_src: 0,
    alu_op: OP_ADD,
    pc: 0,
    do1: 0,
    do2: 0,
    imm_ext: 0,
    imm_b: 0,
    rs1: 0,
    rs2: 0,
    rd: 0,
    instr: NOP,
    isBubble: true,
  };
}

function emptyExMem(): EXMEMReg {
  return {
    wer: 0,
    wem: 0,
    alu2reg: 0,
    alu_res: 0,
    do2: 0,
    rd: 0,
    pc: 0,
    instr: NOP,
    isBubble: true,
  };
}

function emptyMemWb(): MEMWBReg {
  return {
    wer: 0,
    alu2reg: 0,
    alu_res: 0,
    mem_do: 0,
    rd: 0,
    pc: 0,
    instr: NOP,
    isBubble: true,
  };
}

export class PipelineSimulator {
  private readonly rom = new Uint32Array(RAM_WORDS).fill(NOP);
  private readonly insnMap = new Map<number, Instruction>();
  private readonly regs = new Uint32Array(32);
  private readonly ram = new Uint32Array(RAM_WORDS);
  private readonly programLengthBytes: number;
  private readonly enableForwarding: boolean;
  private readonly enableHazardDetection: boolean;

  private cycle = 0;
  private pcIf = 0;
  private ifId: IFIDReg = emptyIfId();
  private idEx: IDEXReg = emptyIdEx();
  private exMem: EXMEMReg = emptyExMem();
  private memWb: MEMWBReg = emptyMemWb();

  private lastRegWritten: number | null = null;
  private lastRamWordWritten: number | null = null;
  private halted = false;
  private haltReason: string | null = null;
  private drainCyclesRemaining = -1;
  private pendingHaltReason: string | null = null;
  private retiredCount = 0;
  private stallCount = 0;
  private flushCount = 0;
  private forwardingExCount = 0;
  private forwardingMemCount = 0;

  private readonly history: Array<{
    snapshot: PipelineSnapshot;
    drainCyclesRemaining: number;
    pendingHaltReason: string | null;
    ifSeqId: number | null;
    idSeqId: number | null;
    exSeqId: number | null;
    memSeqId: number | null;
    wbSeqId: number | null;
  }> = [];

  private readonly waveforms: WaveformSample[] = [];
  private readonly ganttRows: GanttRow[] = [];
  private nextSeqId = 1;
  private ifSeqId: number | null = null;
  private idSeqId: number | null = null;
  private exSeqId: number | null = null;
  private memSeqId: number | null = null;
  private wbSeqId: number | null = null;

  constructor(
    private readonly program: Program,
    options: { enableForwarding?: boolean; enableHazardDetection?: boolean; initialMem?: Map<number, number> } = {},
  ) {
    this.enableForwarding = options.enableForwarding ?? true;
    this.enableHazardDetection = options.enableHazardDetection ?? true;

    let maxAddr = 0;
    for (const ins of program.instructions) {
      const idx = (ins.address >>> 2) & 0x3ff;
      this.rom[idx] = u32(ins.word);
      this.insnMap.set(ins.address, ins);
      if (ins.address > maxAddr) maxAddr = ins.address;
    }
    this.programLengthBytes = program.instructions.length > 0 ? maxAddr + 4 : 0;

    this.reset(options.initialMem);
  }

  private disasm(word: number, pc: number, isBubble: boolean): string {
    if (isBubble) return 'NOP (burbuja)';
    const ins = this.insnMap.get(pc);
    if (ins) return renderInstructionInline(ins, RV32I_ISA);
    if (u32(word) === NOP) return 'nop (addi x0, x0, 0)';
    try {
      const d = RV32I_ISA.decode(word, pc);
      return `${d.spec.mnem}`;
    } catch {
      return `.word 0x${u32(word).toString(16).toUpperCase().padStart(8, '0')}`;
    }
  }

  /**
   * Evalúa exactamente la red combinacional de Top.vhd en el estado actual.
   */
  private evaluateCombinational(): PipelineSignals {
    const instr_if = this.rom[(this.pcIf >>> 2) & 0x3ff];
    const pc_plus4 = (this.pcIf + 4) >>> 0;

    // WB mux (U25)
    const wb_data = this.memWb.alu2reg === 1 ? this.memWb.mem_do : this.memWb.alu_res;

    // ID stage: CU (U6), BancoDeRegistros (U7) con reenvío interno WB->ID, Mux5 (U8), Sign_Extend (U9), Orden_Sign_Extend (U10)
    const instrId = this.ifId.instr;
    const cu = decodeControlUnit(instrId);
    const rs1_id = (instrId >>> 15) & 0x1f;
    const rs2_id = (instrId >>> 20) & 0x1f;

    const wb_bypass_rs1 = rs1_id !== 0 && this.memWb.wer === 1 && this.memWb.rd === rs1_id;
    const wb_bypass_rs2 = rs2_id !== 0 && this.memWb.wer === 1 && this.memWb.rd === rs2_id;

    const do1_id = rs1_id === 0 ? 0 : wb_bypass_rs1 ? wb_data : this.regs[rs1_id];
    const do2_id = rs2_id === 0 ? 0 : wb_bypass_rs2 ? wb_data : this.regs[rs2_id];

    const imm_ext_id = computeSignExtend(instrId, cu.imm_rd);
    const imm_b_id = computeBranchOffset(instrId);

    // Hazard Detection Unit (U11)
    const idOpcode = instrId & 0x7f;
    const usesRs2 = idOpcode === 0b0110011 || idOpcode === 0b0100011 || idOpcode === 0b1100011;
    let pc_write: 0 | 1 = 1;
    let if_id_write: 0 | 1 = 1;
    let id_ex_bubble: 0 | 1 = 0;

    if (
      this.enableHazardDetection &&
      this.idEx.alu2reg === 1 &&
      this.idEx.rd !== 0 &&
      (this.idEx.rd === rs1_id || (usesRs2 && this.idEx.rd === rs2_id))
    ) {
      pc_write = 0;
      if_id_write = 0;
      id_ex_bubble = 1;
    }

    // Forwarding Unit (U13)
    let forward_a: 0 | 1 | 2 = 0;
    let forward_b: 0 | 1 | 2 = 0;
    if (this.enableForwarding) {
      if (this.exMem.wer === 1 && this.exMem.rd !== 0 && this.exMem.rd === this.idEx.rs1) {
        forward_a = 2; // "10" EX/MEM
      } else if (this.memWb.wer === 1 && this.memWb.rd !== 0 && this.memWb.rd === this.idEx.rs1) {
        forward_a = 1; // "01" MEM/WB
      }

      if (this.exMem.wer === 1 && this.exMem.rd !== 0 && this.exMem.rd === this.idEx.rs2) {
        forward_b = 2;
      } else if (this.memWb.wer === 1 && this.memWb.rd !== 0 && this.memWb.rd === this.idEx.rs2) {
        forward_b = 1;
      }
    }

    // Mux32_3to1 A & B (U14, U15)
    const alu_a_ex = forward_a === 2 ? this.exMem.alu_res : forward_a === 1 ? wb_data : this.idEx.do1;
    const do2_fwd_ex = forward_b === 2 ? this.exMem.alu_res : forward_b === 1 ? wb_data : this.idEx.do2;

    // Mux32 alu_src (U16)
    const alu_b_ex = this.idEx.alu_src === 1 ? u32(this.idEx.imm_ext) : do2_fwd_ex;

    // ALU (U17)
    const { result: alu_res_ex, aluRes0: alu_res0_ex } = executeAlu(alu_a_ex, alu_b_ex, this.idEx.alu_op);

    // Sumador_PC (U18) + NOT/Mux1/AND (U19, U20, U21)
    const pc_branch_ex = (this.idEx.pc + this.idEx.imm_b) >>> 0;
    const condBit = this.idEx.br_neg === 1 ? (alu_res0_ex ^ 1) : alu_res0_ex;
    const branch_taken: 0 | 1 = ((condBit & this.idEx.branch) === 1 ? 1 : 0);

    // Mux32 PC (U1)
    const next_pc = branch_taken === 1 ? pc_branch_ex : pc_plus4;

    // Data Memory read combinacional (U23)
    const mem_do = this.ram[(this.exMem.alu_res >>> 2) & 0x3ff];

    return {
      pc_if: this.pcIf,
      instr_if,
      pc_plus4,
      next_pc,
      cu,
      do1_id,
      do2_id,
      wb_bypass_rs1,
      wb_bypass_rs2,
      imm_ext_id,
      imm_b_id,
      pc_write,
      if_id_write,
      id_ex_bubble,
      forward_a,
      forward_b,
      alu_a_ex,
      do2_fwd_ex,
      alu_b_ex,
      alu_res_ex,
      alu_res0_ex,
      alu_op_name: ALU_OP_NAMES[this.idEx.alu_op] ?? 'ADD',
      pc_branch_ex,
      branch_taken,
      mem_do,
      wb_data,
    };
  }

  private captureSnapshot(signals?: PipelineSignals): PipelineSnapshot {
    const sig = signals ?? this.evaluateCombinational();
    const ifIsBubble = this.halted || this.drainCyclesRemaining >= 0 || this.pcIf >= this.programLengthBytes;
    return {
      cycle: this.cycle,
      pcIf: this.pcIf,
      ifId: { ...this.ifId },
      idEx: { ...this.idEx },
      exMem: { ...this.exMem },
      memWb: { ...this.memWb },
      signals: sig,
      regs: new Uint32Array(this.regs),
      ram: new Uint32Array(this.ram),
      lastRegWritten: this.lastRegWritten,
      lastRamWordWritten: this.lastRamWordWritten,
      halted: this.halted,
      haltReason: this.haltReason,
      retiredCount: this.retiredCount,
      stallCount: this.stallCount,
      flushCount: this.flushCount,
      forwardingExCount: this.forwardingExCount,
      forwardingMemCount: this.forwardingMemCount,
      stageAsm: {
        IF: this.disasm(sig.instr_if, this.pcIf, ifIsBubble),
        ID: this.disasm(this.ifId.instr, this.ifId.pc, this.ifId.isBubble),
        EX: this.disasm(this.idEx.instr, this.idEx.pc, this.idEx.isBubble),
        MEM: this.disasm(this.exMem.instr, this.exMem.pc, this.exMem.isBubble),
        WB: this.disasm(this.memWb.instr, this.memWb.pc, this.memWb.isBubble),
      },
    };
  }

  reset(initialMem?: Map<number, number>): PipelineSnapshot {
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
    this.pcIf = 0;
    this.ifId = emptyIfId();
    this.idEx = emptyIdEx();
    this.exMem = emptyExMem();
    this.memWb = emptyMemWb();
    this.lastRegWritten = null;
    this.lastRamWordWritten = null;
    this.halted = this.program.instructions.length === 0;
    this.haltReason = this.halted ? 'programa vacío' : null;
    this.drainCyclesRemaining = -1;
    this.pendingHaltReason = null;
    this.retiredCount = 0;
    this.stallCount = 0;
    this.flushCount = 0;
    this.forwardingExCount = 0;
    this.forwardingMemCount = 0;
    this.history.length = 0;
    this.waveforms.length = 0;
    this.ganttRows.length = 0;
    this.nextSeqId = 1;
    this.ifSeqId = null;
    this.idSeqId = null;
    this.exSeqId = null;
    this.memSeqId = null;
    this.wbSeqId = null;

    if (!this.halted && this.programLengthBytes > 0) {
      this.ifSeqId = this.createGanttRow(0, this.rom[0]);
      this.markGantt(this.ifSeqId, 0, 'IF');
    }

    const sig = this.evaluateCombinational();
    this.recordWaveform(sig);
    return this.captureSnapshot(sig);
  }

  private createGanttRow(pc: number, word: number): number | null {
    if (this.ganttRows.length >= MAX_TRACE_CYCLES) return null;
    const seqId = this.nextSeqId++;
    this.ganttRows.push({
      seqId,
      pc,
      asm: this.disasm(word, pc, false),
      stages: new Map(),
    });
    return seqId;
  }

  private markGantt(seqId: number | null, cycle: number, stage: 'IF' | 'ID' | 'EX' | 'MEM' | 'WB' | 'STALL' | 'FLUSH'): void {
    if (seqId === null || cycle >= MAX_TRACE_CYCLES) return;
    const row = this.ganttRows.find((r) => r.seqId === seqId);
    if (row) row.stages.set(cycle, stage);
  }

  private recordWaveform(sig: PipelineSignals): void {
    if (this.waveforms.length >= MAX_TRACE_CYCLES) return;
    this.waveforms.push({
      cycle: this.cycle,
      pcIf: this.pcIf,
      instrIf: sig.instr_if,
      branchTaken: sig.branch_taken,
      idExBubble: sig.id_ex_bubble,
      forwardA: sig.forward_a,
      forwardB: sig.forward_b,
      aluResEx: sig.alu_res_ex,
      wbData: sig.wb_data,
    });
  }

  getSnapshot(): PipelineSnapshot {
    return this.captureSnapshot();
  }

  getWaveforms(): readonly WaveformSample[] {
    return this.waveforms;
  }

  getGantt(): readonly GanttRow[] {
    return this.ganttRows;
  }

  canStepBack(): boolean {
    return this.history.length > 0;
  }

  stepBack(): PipelineSnapshot | null {
    const prev = this.history.pop();
    if (!prev) return null;
    const s = prev.snapshot;
    this.regs.set(s.regs);
    this.ram.set(s.ram);
    this.cycle = s.cycle;
    this.pcIf = s.pcIf;
    this.ifId = { ...s.ifId };
    this.idEx = { ...s.idEx };
    this.exMem = { ...s.exMem };
    this.memWb = { ...s.memWb };
    this.lastRegWritten = s.lastRegWritten;
    this.lastRamWordWritten = s.lastRamWordWritten;
    this.halted = s.halted;
    this.haltReason = s.haltReason;
    this.retiredCount = s.retiredCount;
    this.stallCount = s.stallCount;
    this.flushCount = s.flushCount;
    this.forwardingExCount = s.forwardingExCount;
    this.forwardingMemCount = s.forwardingMemCount;
    this.drainCyclesRemaining = prev.drainCyclesRemaining;
    this.pendingHaltReason = prev.pendingHaltReason;
    this.ifSeqId = prev.ifSeqId;
    this.idSeqId = prev.idSeqId;
    this.exSeqId = prev.exSeqId;
    this.memSeqId = prev.memSeqId;
    this.wbSeqId = prev.wbSeqId;

    while (this.waveforms.length > 0 && this.waveforms[this.waveforms.length - 1].cycle > this.cycle) {
      this.waveforms.pop();
    }
    return s;
  }

  private stepInternal(recordHistory: boolean, recordTrace: boolean): boolean {
    if (this.halted) return false;

    const sig = this.evaluateCombinational();

    if (recordHistory) {
      this.history.push({
        snapshot: this.captureSnapshot(sig),
        drainCyclesRemaining: this.drainCyclesRemaining,
        pendingHaltReason: this.pendingHaltReason,
        ifSeqId: this.ifSeqId,
        idSeqId: this.idSeqId,
        exSeqId: this.exSeqId,
        memSeqId: this.memSeqId,
        wbSeqId: this.wbSeqId,
      });
      if (this.history.length > 500) this.history.shift();
    }

    // Contadores de eventos del ciclo actual
    if (!this.idEx.isBubble) {
      if (sig.forward_a === 2 || sig.forward_b === 2) this.forwardingExCount++;
      if (sig.forward_a === 1 || sig.forward_b === 1) this.forwardingMemCount++;
    }
    if (sig.id_ex_bubble === 1 && sig.branch_taken === 0) {
      this.stallCount++;
    }
    if (sig.branch_taken === 1) {
      this.flushCount++;
    }

    // Retirada de instrucción en WB
    if (!this.memWb.isBubble) {
      this.retiredCount++;
    }

    // Flanco de subida del reloj (BancoDeRegistros, Data_Memory, MEM_WB, EX_MEM, ID_EX, IF_ID, PC_Register)
    this.lastRegWritten = null;
    if (this.memWb.wer === 1 && this.memWb.rd !== 0) {
      this.regs[this.memWb.rd] = sig.wb_data;
      this.lastRegWritten = this.memWb.rd;
    }
    this.regs[0] = 0;

    this.lastRamWordWritten = null;
    if (this.exMem.wem === 1) {
      const ramIdx = (this.exMem.alu_res >>> 2) & 0x3ff;
      this.ram[ramIdx] = this.exMem.do2;
      this.lastRamWordWritten = ramIdx;
    }

    // Detectar condición de halt o fin de programa
    const isSelfHalt = sig.branch_taken === 1 && sig.pc_branch_ex === this.idEx.pc && !this.idEx.isBubble;
    if (isSelfHalt && this.drainCyclesRemaining < 0) {
      this.drainCyclesRemaining = 2; // Dejar que EX_MEM y MEM_WB completen writeback
      this.pendingHaltReason = 'halt (beq x0, x0, 0)';
    }

    // Actualizar registros de segmentación en orden inverso (WB <- MEM <- EX <- ID <- IF)
    const nextMemWb: MEMWBReg = {
      wer: this.exMem.wer,
      alu2reg: this.exMem.alu2reg,
      alu_res: this.exMem.alu_res,
      mem_do: sig.mem_do,
      rd: this.exMem.rd,
      pc: this.exMem.pc,
      instr: this.exMem.instr,
      isBubble: this.exMem.isBubble,
    };

    const nextExMem: EXMEMReg = {
      wer: this.idEx.wer,
      wem: this.idEx.wem,
      alu2reg: this.idEx.alu2reg,
      alu_res: sig.alu_res_ex,
      do2: sig.do2_fwd_ex,
      rd: this.idEx.rd,
      pc: this.idEx.pc,
      instr: this.idEx.instr,
      isBubble: this.idEx.isBubble,
    };

    let nextIdEx: IDEXReg;
    if (sig.branch_taken === 1 || sig.id_ex_bubble === 1 || this.drainCyclesRemaining >= 0) {
      nextIdEx = emptyIdEx();
    } else {
      nextIdEx = {
        wer: sig.cu.wer,
        wem: sig.cu.wem,
        alu2reg: sig.cu.alu2reg,
        branch: sig.cu.branch,
        br_neg: sig.cu.br_neg,
        alu_src: sig.cu.alu_src,
        alu_op: sig.cu.alu_op,
        pc: this.ifId.pc,
        do1: sig.do1_id,
        do2: sig.do2_id,
        imm_ext: sig.imm_ext_id,
        imm_b: sig.imm_b_id,
        rs1: (this.ifId.instr >>> 15) & 0x1f,
        rs2: (this.ifId.instr >>> 20) & 0x1f,
        rd: (this.ifId.instr >>> 7) & 0x1f,
        instr: this.ifId.instr,
        isBubble: this.ifId.isBubble,
      };
    }

    let nextIfId: IFIDReg = this.ifId;
    if (sig.branch_taken === 1 || this.drainCyclesRemaining >= 0) {
      nextIfId = emptyIfId();
    } else if (sig.if_id_write === 1) {
      const outOfBounds = this.pcIf >= this.programLengthBytes && !this.insnMap.has(this.pcIf);
      nextIfId = {
        pc: outOfBounds ? 0 : this.pcIf,
        instr: outOfBounds ? NOP : sig.instr_if,
        isBubble: outOfBounds,
      };
    }

    let nextPcIf = this.pcIf;
    if (this.drainCyclesRemaining < 0 && sig.pc_write === 1) {
      nextPcIf = sig.next_pc;
    }

    // Actualizar Gantt tracking
    if (recordTrace) {
      if (sig.branch_taken === 1) {
        if (this.idSeqId !== null) this.markGantt(this.idSeqId, this.cycle + 1, 'FLUSH');
        if (this.ifSeqId !== null) this.markGantt(this.ifSeqId, this.cycle + 1, 'FLUSH');
      }
      this.wbSeqId = this.memSeqId;
      this.memSeqId = this.exSeqId;
      if (sig.branch_taken === 1) {
        this.exSeqId = null;
        this.idSeqId = null;
        this.ifSeqId =
          this.drainCyclesRemaining < 0 && nextPcIf < this.programLengthBytes
            ? this.createGanttRow(nextPcIf, this.rom[(nextPcIf >>> 2) & 0x3ff])
            : null;
      } else if (sig.id_ex_bubble === 1) {
        this.exSeqId = null;
        // idSeqId y ifSeqId se congelan en STALL
      } else {
        this.exSeqId = this.idSeqId;
        this.idSeqId = this.ifSeqId;
        this.ifSeqId =
          this.drainCyclesRemaining < 0 && nextPcIf < this.programLengthBytes
            ? this.createGanttRow(nextPcIf, this.rom[(nextPcIf >>> 2) & 0x3ff])
            : null;
      }
    }

    this.memWb = nextMemWb;
    this.exMem = nextExMem;
    this.idEx = nextIdEx;
    this.ifId = nextIfId;
    this.pcIf = nextPcIf;
    this.cycle++;

    if (recordTrace) {
      this.markGantt(this.wbSeqId, this.cycle, 'WB');
      this.markGantt(this.memSeqId, this.cycle, 'MEM');
      this.markGantt(this.exSeqId, this.cycle, 'EX');
      if (sig.id_ex_bubble === 1 && sig.branch_taken === 0) {
        this.markGantt(this.idSeqId, this.cycle, 'STALL');
        this.markGantt(this.ifSeqId, this.cycle, 'STALL');
      } else {
        this.markGantt(this.idSeqId, this.cycle, 'ID');
        this.markGantt(this.ifSeqId, this.cycle, 'IF');
      }
      const nextSig = this.evaluateCombinational();
      this.recordWaveform(nextSig);
    }

    if (this.drainCyclesRemaining > 0) {
      this.drainCyclesRemaining--;
      if (this.drainCyclesRemaining === 0) {
        this.halted = true;
        this.haltReason = this.pendingHaltReason ?? 'halt';
      }
    } else if (
      this.drainCyclesRemaining < 0 &&
      this.pcIf >= this.programLengthBytes &&
      this.ifId.isBubble &&
      this.idEx.isBubble &&
      this.exMem.isBubble &&
      this.memWb.isBubble
    ) {
      this.halted = true;
      this.haltReason = 'fin del programa';
    }

    return true;
  }

  step(): PipelineSnapshot {
    this.stepInternal(true, true);
    return this.captureSnapshot();
  }

  runToHalt(maxCycles = 400_000): PipelineSnapshot {
    this.history.length = 0;
    let count = 0;
    while (!this.halted && count < maxCycles) {
      this.stepInternal(false, this.cycle < MAX_TRACE_CYCLES);
      count++;
    }
    if (!this.halted && count >= maxCycles) {
      this.haltReason = `límite de ${maxCycles} ciclos`;
    }
    return this.captureSnapshot();
  }
}
