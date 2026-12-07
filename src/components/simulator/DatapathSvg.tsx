import React, { useMemo, useRef, useState } from 'react';
import { Crosshair, Maximize2, Minimize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { u32 } from '../../core/isa/formats';
import {
  ALU_OP_NAMES,
  computeBranchOffset,
  computeSignExtend,
  decodeControlUnit,
  executeAlu,
} from '../../core/simulator/hardware';
import { PipelineSnapshot } from '../../core/simulator/pipelineSim';
import { SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';

export type SimMode = 'single' | 'pipelined';

interface Props {
  mode: SimMode;
  pipeSnap: PipelineSnapshot;
  singleSnap: SingleCycleSnapshot;
  focused?: boolean;
  onToggleFocus?: () => void;
}

interface HudRow {
  label: string;
  value: string;
  accent?: string;
}

interface HudBlockSpec {
  id: string;
  stage: string;
  stageColor: string;
  title: string;
  stageAsm: string;
  statusTag?: { label: string; color: string };
  rows: HudRow[];
}

function hex32(n: number): string {
  return '0x' + u32(n).toString(16).toUpperCase().padStart(8, '0');
}

function hexShort(n: number): string {
  const u = u32(n);
  if (u <= 0xffff) return '0x' + u.toString(16).toUpperCase().padStart(4, '0');
  return '0x' + u.toString(16).toUpperCase().padStart(8, '0');
}

export const DatapathSvg: React.FC<Props> = ({
  mode,
  pipeSnap,
  singleSnap,
  focused = false,
  onToggleFocus,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.max(0.55, Math.min(2.5, Math.round(z * factor * 100) / 100)));
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handleMouseUp = () => {
    setDragging(false);
    dragStartRef.current = null;
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const viewData = useMemo(() => {
    if (mode === 'pipelined') {
      const s = pipeSnap.signals;
      return {
        pcIf: pipeSnap.pcIf,
        instrIf: s.instr_if,
        pcPlus4: s.pc_plus4,
        nextPc: s.next_pc,
        pcWrite: s.pc_write,
        ifIdWrite: s.if_id_write,
        idExBubble: s.id_ex_bubble,
        branchTaken: s.branch_taken,
        forwardA: s.forward_a,
        forwardB: s.forward_b,
        cu: s.cu,
        do1Id: s.do1_id,
        do2Id: s.do2_id,
        immExtId: s.imm_ext_id,
        immBId: s.imm_b_id,
        wbBypass: s.wb_bypass_rs1 || s.wb_bypass_rs2,
        rs1Id: (pipeSnap.ifId.instr >>> 15) & 0x1f,
        rs2Id: (pipeSnap.ifId.instr >>> 20) & 0x1f,
        rdId: (pipeSnap.ifId.instr >>> 7) & 0x1f,
        aluA: s.alu_a_ex,
        aluB: s.alu_b_ex,
        do2Fwd: s.do2_fwd_ex,
        aluResEx: s.alu_res_ex,
        aluRes0: s.alu_res0_ex,
        aluOpName: s.alu_op_name,
        pcBranchEx: s.pc_branch_ex,
        memDo: s.mem_do,
        wbData: s.wb_data,
        exMemAluRes: pipeSnap.exMem.alu_res,
        exMemWem: pipeSnap.exMem.wem,
        exMemWer: pipeSnap.exMem.wer,
        exMemRd: pipeSnap.exMem.rd,
        exMemPc: pipeSnap.exMem.pc,
        memWbWer: pipeSnap.memWb.wer,
        memWbRd: pipeSnap.memWb.rd,
        memWbAlu2Reg: pipeSnap.memWb.alu2reg,
        memWbPc: pipeSnap.memWb.pc,
        ifIdPc: pipeSnap.ifId.pc,
        ifIdInstr: pipeSnap.ifId.instr,
        idExPc: pipeSnap.idEx.pc,
        idExAluSrc: pipeSnap.idEx.alu_src,
        idExBranch: pipeSnap.idEx.branch,
        idExBrNeg: pipeSnap.idEx.br_neg,
        idExAlu2Reg: pipeSnap.idEx.alu2reg,
        idExRd: pipeSnap.idEx.rd,
        idExRs1: pipeSnap.idEx.rs1,
        idExRs2: pipeSnap.idEx.rs2,
        stageAsm: pipeSnap.stageAsm,
        ifBubble: pipeSnap.halted || pipeSnap.stageAsm.IF.startsWith('NOP (burbuja)'),
        idBubble: pipeSnap.ifId.isBubble,
        exBubble: pipeSnap.idEx.isBubble,
        memBubble: pipeSnap.exMem.isBubble,
        wbBubble: pipeSnap.memWb.isBubble,
      };
    }

    const w = singleSnap.word;
    const cu = decodeControlUnit(w);
    const rs1 = (w >>> 15) & 0x1f;
    const rs2 = (w >>> 20) & 0x1f;
    const rd = (w >>> 7) & 0x1f;
    const do1 = rs1 === 0 ? 0 : singleSnap.regs[rs1];
    const do2 = rs2 === 0 ? 0 : singleSnap.regs[rs2];
    const immExt = computeSignExtend(w, cu.imm_rd);
    const immB = computeBranchOffset(w);
    const aluB = cu.alu_src === 1 ? u32(immExt) : do2;
    const { result: aluRes, aluRes0 } = executeAlu(do1, aluB, cu.alu_op);
    const condBit = cu.br_neg === 1 ? (aluRes0 ^ 1) : aluRes0;
    const branchTaken: 0 | 1 = (condBit & cu.branch) === 1 ? 1 : 0;
    const pcPlus4 = (singleSnap.pc + 4) >>> 0;
    const pcBranch = (singleSnap.pc + immB) >>> 0;
    const nextPc = branchTaken === 1 ? pcBranch : pcPlus4;
    const memDo = singleSnap.ram[(aluRes >>> 2) & 0x3ff];
    const wbData = cu.alu2reg === 1 ? memDo : aluRes;

    return {
      pcIf: singleSnap.pc,
      instrIf: w,
      pcPlus4,
      nextPc,
      pcWrite: 1 as const,
      ifIdWrite: 1 as const,
      idExBubble: 0 as const,
      branchTaken,
      forwardA: 0 as const,
      forwardB: 0 as const,
      cu,
      do1Id: do1,
      do2Id: do2,
      immExtId: immExt,
      immBId: immB,
      wbBypass: false,
      rs1Id: rs1,
      rs2Id: rs2,
      rdId: rd,
      aluA: do1,
      aluB,
      do2Fwd: do2,
      aluResEx: aluRes,
      aluRes0,
      aluOpName: ALU_OP_NAMES[cu.alu_op] ?? 'ADD',
      pcBranchEx: pcBranch,
      memDo,
      wbData,
      exMemAluRes: aluRes,
      exMemWem: cu.wem,
      exMemWer: cu.wer,
      exMemRd: rd,
      exMemPc: singleSnap.pc,
      memWbWer: cu.wer,
      memWbRd: rd,
      memWbAlu2Reg: cu.alu2reg,
      memWbPc: singleSnap.pc,
      ifIdPc: singleSnap.pc,
      ifIdInstr: w,
      idExPc: singleSnap.pc,
      idExAluSrc: cu.alu_src,
      idExBranch: cu.branch,
      idExBrNeg: cu.br_neg,
      idExAlu2Reg: cu.alu2reg,
      idExRd: rd,
      idExRs1: rs1,
      idExRs2: rs2,
      stageAsm: {
        IF: singleSnap.asmText,
        ID: singleSnap.asmText,
        EX: singleSnap.asmText,
        MEM: singleSnap.asmText,
        WB: singleSnap.asmText,
      },
      ifBubble: singleSnap.halted,
      idBubble: singleSnap.halted,
      exBubble: singleSnap.halted,
      memBubble: singleSnap.halted,
      wbBubble: singleSnap.halted,
    };
  }, [mode, pipeSnap, singleSnap]);

  const isStall = mode === 'pipelined' && viewData.idExBubble === 1 && viewData.branchTaken === 0;
  const isFlush = viewData.branchTaken === 1;
  const isFwdA = mode === 'pipelined' && viewData.forwardA !== 0;
  const isFwdB = mode === 'pipelined' && viewData.forwardB !== 0;
  const isFwdAny = isFwdA || isFwdB;
  const isWbWrite = !viewData.wbBubble && viewData.memWbWer === 1 && viewData.memWbRd !== 0;

  const wireColor = (
    active: boolean,
    kind: 'normal' | 'fwd' | 'stall' | 'flush' | 'if' | 'id' | 'ex' | 'mem' | 'wb' = 'normal',
  ) => {
    if (!active) return 'var(--scope-wire-idle)';
    if (kind === 'flush') return 'var(--scope-signal-flush)';
    if (kind === 'stall') return 'var(--scope-signal-stall)';
    if (kind === 'fwd') return 'var(--scope-signal-fwd)';
    if (kind === 'if') return 'var(--scope-stage-if)';
    if (kind === 'id') return 'var(--scope-stage-id)';
    if (kind === 'ex') return 'var(--scope-stage-ex)';
    if (kind === 'mem') return 'var(--scope-stage-mem)';
    if (kind === 'wb') return 'var(--scope-stage-wb)';
    return 'var(--scope-signal-ok)';
  };

  const hudMap = useMemo<Record<string, HudBlockSpec>>(() => {
    const list: HudBlockSpec[] = [
      {
        id: 'U1',
        stage: 'IF',
        stageColor: 'var(--scope-stage-if)',
        title: 'U1 · Mux32 (Next PC)',
        stageAsm: viewData.stageAsm.IF,
        statusTag: isFlush ? { label: 'SALTO TOMADO', color: 'var(--scope-signal-flush)' } : undefined,
        rows: [
          { label: 'in0 (PC+4)', value: hexShort(viewData.pcPlus4) },
          { label: 'in1 (Branch)', value: hexShort(viewData.pcBranchEx), accent: isFlush ? 'var(--scope-signal-flush)' : undefined },
          { label: 'branch_taken', value: String(viewData.branchTaken) },
          { label: 'next_PC', value: hexShort(viewData.nextPc), accent: 'var(--scope-stage-if)' },
        ],
      },
      {
        id: 'U2',
        stage: 'IF',
        stageColor: 'var(--scope-stage-if)',
        title: 'U2 · PC_Register',
        stageAsm: viewData.stageAsm.IF,
        statusTag: isStall ? { label: 'CONGELADO (STALL)', color: 'var(--scope-signal-stall)' } : undefined,
        rows: [
          { label: 'PC_IF', value: hexShort(viewData.pcIf), accent: 'var(--scope-stage-if)' },
          { label: 'next_PC', value: hexShort(viewData.nextPc) },
          { label: 'en (pc_write)', value: String(viewData.pcWrite), accent: isStall ? 'var(--scope-signal-stall)' : 'var(--scope-signal-ok)' },
        ],
      },
      {
        id: 'U3',
        stage: 'IF',
        stageColor: 'var(--scope-stage-if)',
        title: 'U3 · Instruction_Memory (ROM)',
        stageAsm: viewData.stageAsm.IF,
        rows: [
          { label: 'Dirección (a)', value: hexShort(viewData.pcIf) },
          { label: 'Palabra 32b', value: hex32(viewData.instrIf), accent: 'var(--scope-stage-if)' },
          { label: 'Capacidad', value: '1024 × 32 bits' },
        ],
      },
      {
        id: 'U4',
        stage: 'IF',
        stageColor: 'var(--scope-stage-if)',
        title: 'U4 · Sumador PC + 4',
        stageAsm: viewData.stageAsm.IF,
        rows: [
          { label: 'PC actual', value: hexShort(viewData.pcIf) },
          { label: 'PC + 4', value: hexShort(viewData.pcPlus4), accent: 'var(--scope-stage-if)' },
        ],
      },
      {
        id: 'U6',
        stage: 'ID',
        stageColor: 'var(--scope-stage-id)',
        title: 'U6 · Control Unit (CU)',
        stageAsm: viewData.stageAsm.ID,
        rows: [
          { label: 'wer / wem', value: `${viewData.cu.wer} / ${viewData.cu.wem}` },
          { label: 'alu2reg / src', value: `${viewData.cu.alu2reg} / ${viewData.cu.alu_src}` },
          { label: 'branch / neg', value: `${viewData.cu.branch} / ${viewData.cu.br_neg}` },
          { label: 'alu_op', value: ALU_OP_NAMES[viewData.cu.alu_op] ?? String(viewData.cu.alu_op), accent: 'var(--scope-stage-ex)' },
        ],
      },
      {
        id: 'U7',
        stage: 'ID',
        stageColor: 'var(--scope-stage-id)',
        title: 'U7 · BancoDeRegistros (32×32)',
        stageAsm: viewData.stageAsm.ID,
        statusTag: viewData.wbBypass ? { label: 'BYPASS WB→ID', color: 'var(--scope-signal-fwd)' } : undefined,
        rows: [
          { label: `rs1 (x${viewData.rs1Id})`, value: hexShort(viewData.do1Id) },
          { label: `rs2 (x${viewData.rs2Id})`, value: hexShort(viewData.do2Id) },
          { label: `WB (x${viewData.memWbRd})`, value: `we=${viewData.memWbWer} · ${hexShort(viewData.wbData)}`, accent: isWbWrite ? 'var(--scope-stage-wb)' : undefined },
          { label: 'Bypass WB→ID', value: viewData.wbBypass ? 'ACTIVO' : 'Inactivo', accent: viewData.wbBypass ? 'var(--scope-signal-fwd)' : undefined },
        ],
      },
      {
        id: 'U8',
        stage: 'ID',
        stageColor: 'var(--scope-stage-id)',
        title: 'U8/U9 · Mux5 + Sign_Extend',
        stageAsm: viewData.stageAsm.ID,
        rows: [
          { label: 'imm_rd', value: `${viewData.cu.imm_rd} (${viewData.cu.imm_rd === 1 ? 'Tipo S' : 'Tipo I/L'})` },
          { label: 'imm_ext_ID', value: `${viewData.immExtId} (${hexShort(viewData.immExtId)})`, accent: 'var(--scope-signal-ok)' },
        ],
      },
      {
        id: 'U10',
        stage: 'ID',
        stageColor: 'var(--scope-stage-id)',
        title: 'U10 · Orden_Sign_Extend (Tipo B)',
        stageAsm: viewData.stageAsm.ID,
        rows: [
          { label: 'Offset B', value: `${viewData.immBId} bytes` },
          { label: 'Hex', value: hexShort(viewData.immBId), accent: 'var(--scope-stage-id)' },
        ],
      },
      {
        id: 'U11',
        stage: 'ID',
        stageColor: isStall ? 'var(--scope-signal-stall)' : 'var(--scope-stage-id)',
        title: 'U11 · Hazard_Detection_Unit',
        stageAsm: viewData.stageAsm.ID,
        statusTag: isStall
          ? { label: 'LOAD-USE STALL', color: 'var(--scope-signal-stall)' }
          : { label: 'SIN RIESGO', color: 'var(--scope-signal-ok)' },
        rows: [
          { label: 'alu2reg_EX / rd', value: `${viewData.idExAlu2Reg} / x${viewData.idExRd}` },
          { label: 'rs1_ID / rs2_ID', value: `x${viewData.rs1Id} / x${viewData.rs2Id}` },
          { label: 'pc_wr / if_id_wr', value: `${viewData.pcWrite} / ${viewData.ifIdWrite}` },
          { label: 'id_ex_bubble', value: String(viewData.idExBubble), accent: isStall ? 'var(--scope-signal-stall)' : undefined },
        ],
      },
      {
        id: 'U13',
        stage: 'EX',
        stageColor: isFwdAny ? 'var(--scope-signal-fwd)' : 'var(--scope-stage-ex)',
        title: 'U13 · Forwarding_Unit',
        stageAsm: viewData.stageAsm.EX,
        statusTag: isFwdAny
          ? { label: 'FORWARDING ACTIVO', color: 'var(--scope-signal-fwd)' }
          : { label: 'SIN DESVÍO', color: 'var(--scope-text-muted)' },
        rows: [
          { label: 'EX rs1 / rs2', value: `x${viewData.idExRs1} / x${viewData.idExRs2}` },
          { label: 'MEM rd (wer)', value: `x${viewData.exMemRd} (${viewData.exMemWer})` },
          { label: 'WB rd (wer)', value: `x${viewData.memWbRd} (${viewData.memWbWer})` },
          {
            label: 'fwdA / fwdB',
            value: `${viewData.forwardA.toString(2).padStart(2, '0')} / ${viewData.forwardB.toString(2).padStart(2, '0')}`,
            accent: isFwdAny ? 'var(--scope-signal-fwd)' : undefined,
          },
        ],
      },
      {
        id: 'U14',
        stage: 'EX',
        stageColor: isFwdAny ? 'var(--scope-signal-fwd)' : 'var(--scope-stage-ex)',
        title: 'U14–U16 · Muxes de Operandos EX',
        stageAsm: viewData.stageAsm.EX,
        statusTag: isFwdAny ? { label: 'DATO REENVIADO', color: 'var(--scope-signal-fwd)' } : undefined,
        rows: [
          { label: `MuxA (${viewData.forwardA.toString(2).padStart(2, '0')})`, value: hexShort(viewData.aluA), accent: isFwdA ? 'var(--scope-signal-fwd)' : undefined },
          { label: `MuxB (${viewData.forwardB.toString(2).padStart(2, '0')})`, value: hexShort(viewData.do2Fwd), accent: isFwdB ? 'var(--scope-signal-fwd)' : undefined },
          { label: `alu_src (${viewData.idExAluSrc})`, value: `B = ${hexShort(viewData.aluB)}` },
        ],
      },
      {
        id: 'U17',
        stage: 'EX',
        stageColor: 'var(--scope-stage-ex)',
        title: 'U17 · ALU (32-bit)',
        stageAsm: viewData.stageAsm.EX,
        rows: [
          { label: 'Operación', value: viewData.aluOpName, accent: 'var(--scope-stage-ex)' },
          { label: 'Operando A', value: `${hexShort(viewData.aluA)} (${viewData.aluA | 0})` },
          { label: 'Operando B', value: `${hexShort(viewData.aluB)} (${viewData.aluB | 0})` },
          { label: 'Resultado / z', value: `${hexShort(viewData.aluResEx)} · z=${viewData.aluRes0}`, accent: 'var(--scope-signal-ok)' },
        ],
      },
      {
        id: 'U18',
        stage: 'EX',
        stageColor: isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-stage-ex)',
        title: 'U18–U21 · Unidad de Salto EX',
        stageAsm: viewData.stageAsm.EX,
        statusTag: isFlush
          ? { label: 'BRANCH FLUSH (2c)', color: 'var(--scope-signal-flush)' }
          : viewData.idExBranch === 1
            ? { label: 'NO TOMADO', color: 'var(--scope-stage-ex)' }
            : undefined,
        rows: [
          { label: 'PC_branch_EX', value: hexShort(viewData.pcBranchEx) },
          { label: 'branch / neg', value: `${viewData.idExBranch} / ${viewData.idExBrNeg}` },
          { label: 'alu_res0', value: String(viewData.aluRes0) },
          { label: 'branch_taken', value: String(viewData.branchTaken), accent: isFlush ? 'var(--scope-signal-flush)' : undefined },
        ],
      },
      {
        id: 'U23',
        stage: 'MEM',
        stageColor: 'var(--scope-stage-mem)',
        title: 'U23 · Data_Memory (1024×32)',
        stageAsm: viewData.stageAsm.MEM,
        statusTag: viewData.exMemWem === 1 ? { label: 'ESCRITURA RAM', color: 'var(--scope-stage-mem)' } : undefined,
        rows: [
          { label: 'Dirección (a)', value: `${hexShort(viewData.exMemAluRes)} (w${(u32(viewData.exMemAluRes) >>> 2) & 0x3ff})` },
          { label: 'we (wem_MEM)', value: String(viewData.exMemWem), accent: viewData.exMemWem === 1 ? 'var(--scope-stage-mem)' : undefined },
          { label: 'Lectura (do)', value: hexShort(viewData.memDo), accent: 'var(--scope-stage-mem)' },
        ],
      },
      {
        id: 'U25',
        stage: 'WB',
        stageColor: 'var(--scope-stage-wb)',
        title: 'U25 · Mux32 Write-Back',
        stageAsm: viewData.stageAsm.WB,
        statusTag: isWbWrite ? { label: `ESCRIBE x${viewData.memWbRd}`, color: 'var(--scope-stage-wb)' } : undefined,
        rows: [
          { label: 'sel (alu2reg)', value: `${viewData.memWbAlu2Reg} (${viewData.memWbAlu2Reg === 1 ? 'RAM' : 'ALU'})` },
          { label: 'wb_data', value: `${hexShort(viewData.wbData)} (${viewData.wbData | 0})`, accent: 'var(--scope-stage-wb)' },
          { label: 'Destino rd', value: `x${viewData.memWbRd} (wer=${viewData.memWbWer})` },
        ],
      },
      // Barreras de segmentación
      {
        id: 'BAR_IF_ID',
        stage: 'IF/ID',
        stageColor: isFlush ? 'var(--scope-signal-flush)' : isStall ? 'var(--scope-signal-stall)' : 'var(--scope-stage-if)',
        title: 'Registro de Barrera IF/ID',
        stageAsm: viewData.stageAsm.ID,
        statusTag: isFlush
          ? { label: 'ANULADO (FLUSH)', color: 'var(--scope-signal-flush)' }
          : isStall
            ? { label: 'RETENIDO (STALL)', color: 'var(--scope-signal-stall)' }
            : viewData.idBubble
              ? { label: 'BURBUJA', color: 'var(--scope-text-muted)' }
              : { label: 'ACTIVO', color: 'var(--scope-stage-if)' },
        rows: [
          { label: 'PC latcheado', value: viewData.idBubble ? '—' : hexShort(viewData.ifIdPc) },
          { label: 'Palabra', value: viewData.idBubble ? '0x00000013 (NOP)' : hex32(viewData.ifIdInstr) },
          { label: 'if_id_write', value: String(viewData.ifIdWrite) },
        ],
      },
      {
        id: 'BAR_ID_EX',
        stage: 'ID/EX',
        stageColor: isFlush ? 'var(--scope-signal-flush)' : isStall ? 'var(--scope-signal-stall)' : 'var(--scope-stage-id)',
        title: 'Registro de Barrera ID/EX',
        stageAsm: viewData.stageAsm.EX,
        statusTag: isFlush
          ? { label: 'ANULADO (FLUSH)', color: 'var(--scope-signal-flush)' }
          : isStall
            ? { label: 'BURBUJA INSERTADA', color: 'var(--scope-signal-stall)' }
            : viewData.exBubble
              ? { label: 'BURBUJA', color: 'var(--scope-text-muted)' }
              : { label: 'ACTIVO', color: 'var(--scope-stage-id)' },
        rows: [
          { label: 'PC en EX', value: viewData.exBubble ? '—' : hexShort(viewData.idExPc) },
          { label: 'rs1 / rs2 / rd', value: `x${viewData.idExRs1} / x${viewData.idExRs2} / x${viewData.idExRd}` },
          { label: 'alu_src / br', value: `${viewData.idExAluSrc} / ${viewData.idExBranch}` },
        ],
      },
      {
        id: 'BAR_EX_MEM',
        stage: 'EX/MEM',
        stageColor: 'var(--scope-stage-ex)',
        title: 'Registro de Barrera EX/MEM',
        stageAsm: viewData.stageAsm.MEM,
        statusTag: viewData.memBubble
          ? { label: 'BURBUJA', color: 'var(--scope-text-muted)' }
          : { label: 'ACTIVO', color: 'var(--scope-stage-ex)' },
        rows: [
          { label: 'PC en MEM', value: viewData.memBubble ? '—' : hexShort(viewData.exMemPc) },
          { label: 'alu_res_MEM', value: hexShort(viewData.exMemAluRes), accent: 'var(--scope-stage-ex)' },
          { label: 'rd / wer / wem', value: `x${viewData.exMemRd} / ${viewData.exMemWer} / ${viewData.exMemWem}` },
        ],
      },
      {
        id: 'BAR_MEM_WB',
        stage: 'MEM/WB',
        stageColor: 'var(--scope-stage-mem)',
        title: 'Registro de Barrera MEM/WB',
        stageAsm: viewData.stageAsm.WB,
        statusTag: viewData.wbBubble
          ? { label: 'BURBUJA', color: 'var(--scope-text-muted)' }
          : { label: 'ACTIVO', color: 'var(--scope-stage-wb)' },
        rows: [
          { label: 'PC en WB', value: viewData.wbBubble ? '—' : hexShort(viewData.memWbPc) },
          { label: 'wb_data', value: hexShort(viewData.wbData), accent: 'var(--scope-stage-wb)' },
          { label: 'rd / wer / src', value: `x${viewData.memWbRd} / ${viewData.memWbWer} / ${viewData.memWbAlu2Reg}` },
        ],
      },
    ];
    return Object.fromEntries(list.map((b) => [b.id, b]));
  }, [viewData, isFlush, isStall, isFwdA, isFwdB, isFwdAny, isWbWrite]);

  const activeHud = hoveredId ? hudMap[hoveredId] ?? null : null;

  const stages = [
    { name: '1. IF · Fetch', x: 18, w: 276, asm: viewData.stageAsm.IF, bubble: viewData.ifBubble, color: 'var(--scope-stage-if)' },
    { name: '2. ID · Decode', x: 344, w: 320, asm: viewData.stageAsm.ID, bubble: viewData.idBubble, color: 'var(--scope-stage-id)' },
    { name: '3. EX · Execute', x: 716, w: 346, asm: viewData.stageAsm.EX, bubble: viewData.exBubble, color: 'var(--scope-stage-ex)' },
    { name: '4. MEM · Memory', x: 1114, w: 196, asm: viewData.stageAsm.MEM, bubble: viewData.memBubble, color: 'var(--scope-stage-mem)' },
    { name: '5. WB · Write-Back', x: 1362, w: 162, asm: viewData.stageAsm.WB, bubble: viewData.wbBubble, color: 'var(--scope-stage-wb)' },
  ];

  const blockStroke = (id: string, active: boolean, activeColor: string) =>
    hoveredId === id ? 'var(--scope-accent)' : active ? activeColor : 'var(--scope-border-strong)';

  const blockWidth = (id: string, active: boolean, strong = false) =>
    hoveredId === id ? 2.6 : strong ? 2.3 : active ? 1.8 : 1.3;

  return (
    <div className="eda-panel datapath-wrap @container relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden">
      {/* Barra superior del esquemático: leyenda con LEDs + Pan/Zoom + Enfocar */}
      <div
        className="eda-rail flex h-9 shrink-0 items-center justify-between gap-2 overflow-hidden border-b px-3 text-xs"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="font-mono-tech flex min-w-0 items-center gap-2.5 overflow-hidden whitespace-nowrap">
          <span className="inline-flex shrink-0 items-center gap-1.5 font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            <span
              aria-hidden="true"
              className="eda-led h-2 w-2"
              style={{
                backgroundColor: isFlush
                  ? 'var(--signal-flush)'
                  : isStall
                    ? 'var(--signal-stall)'
                    : isFwdAny
                      ? 'var(--signal-fwd)'
                      : 'var(--signal-ok)',
                color: isFlush
                  ? 'var(--signal-flush)'
                  : isStall
                    ? 'var(--signal-stall)'
                    : isFwdAny
                      ? 'var(--signal-fwd)'
                      : 'var(--signal-ok)',
              }}
            />
            Datapath {mode === 'pipelined' ? 'Top.vhd' : 'Monociclo'}
          </span>

          {[
            { label: 'IF', color: 'var(--stage-if)', bp: '@[500px]:flex' },
            { label: 'ID', color: 'var(--stage-id)', bp: '@[500px]:flex' },
            { label: 'EX', color: 'var(--stage-ex)', bp: '@[500px]:flex' },
            { label: 'MEM', color: 'var(--stage-mem)', bp: '@[500px]:flex' },
            { label: 'WB', color: 'var(--stage-wb)', bp: '@[500px]:flex' },
            { label: 'Fwd', color: 'var(--signal-fwd)', bp: '@[680px]:flex' },
            { label: 'Stall', color: 'var(--signal-stall)', bp: '@[740px]:flex' },
            { label: 'Flush', color: 'var(--signal-flush)', bp: '@[740px]:flex' },
          ].map((item) => (
            <span
              key={item.label}
              className={`hidden shrink-0 items-center gap-1 ${item.bp}`}
              style={{ color: 'var(--text-secondary)' }}
            >
              <span
                className="eda-led h-2 w-2"
                style={{ backgroundColor: item.color, color: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
            className="eda-keycap flex h-6 w-6 cursor-pointer items-center justify-center p-0"
            title="Alejar zoom"
            aria-label="Alejar zoom"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tech w-11 text-center text-xs font-semibold tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
            className="eda-keycap flex h-6 w-6 cursor-pointer items-center justify-center p-0"
            title="Acercar zoom"
            aria-label="Acercar zoom"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="eda-keycap flex h-6 cursor-pointer items-center gap-1 px-2 text-xs font-medium"
            title="Restablecer vista (100%)"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden @[580px]:inline">Reset</span>
          </button>
          {onToggleFocus && (
            <button
              type="button"
              onClick={onToggleFocus}
              className={focused ? 'eda-btn-cta flex h-6 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-semibold' : 'eda-keycap flex h-6 cursor-pointer items-center gap-1.5 px-2.5 text-xs font-semibold'}
              title={focused ? 'Salir de enfoque (Esc)' : 'Expandir Datapath en modo enfoque'}
            >
              {focused ? <Minimize2 className="h-3.5 w-3.5 shrink-0" /> : <Maximize2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />}
              <span>{focused ? 'Salir de Enfoque' : 'Enfocar Datapath'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Lienzo OLED / Osciloscopio PCB interactivo */}
      <div
        className={`eda-oled-screen relative min-h-0 flex-1 overflow-hidden ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          handleMouseUp();
          setHoveredId(null);
        }}
        onDoubleClick={resetView}
      >
        <svg
          viewBox="0 0 1540 740"
          preserveAspectRatio="xMidYMid meet"
          className="crt-svg-bloom h-full w-full select-none"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            fontFamily: "'IBM Plex Mono', monospace",
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <defs>
            {/* Retícula de puntos PCB / osciloscopio adaptada a los 4 temas */}
            <pattern id="pcb-dot-minor" width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="0.95" fill="var(--scope-dot-minor)" />
            </pattern>
            <pattern id="pcb-dot-major" width="80" height="80" patternUnits="userSpaceOnUse">
              <rect width="80" height="80" fill="url(#pcb-dot-minor)" />
              <path d="M 2 0 L 2 4 M 0 2 L 4 2" stroke="var(--scope-dot-major)" strokeWidth="1.1" />
            </pattern>

            {/* Filtros de brillo controlado para etapas activas y rutas eléctricas */}
            <filter id="glow-soft" x="-18%" y="-18%" width="136%" height="136%">
              <feGaussianBlur stdDeviation="2.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-electric" x="-28%" y="-28%" width="156%" height="156%">
              <feGaussianBlur stdDeviation="4.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <marker id="arr-ok" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-signal-ok)" />
            </marker>
            <marker id="arr-if" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-stage-if)" />
            </marker>
            <marker id="arr-id" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-stage-id)" />
            </marker>
            <marker id="arr-ex" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-stage-ex)" />
            </marker>
            <marker id="arr-mem" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-stage-mem)" />
            </marker>
            <marker id="arr-wb" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-stage-wb)" />
            </marker>
            <marker id="arr-idle" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-wire-idle)" />
            </marker>
            <marker id="arr-fwd" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-signal-fwd)" />
            </marker>
            <marker id="arr-flush" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-signal-flush)" />
            </marker>
            <marker id="arr-stall" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--scope-signal-stall)" />
            </marker>
          </defs>

          {/* Fondo PCB dot-matrix */}
          <rect x="0" y="0" width="1540" height="740" fill="url(#pcb-dot-major)" />

          {/* Bandas luminosas y cabeceras de las 5 Etapas */}
          {stages.map((st, idx) => {
            const maxChars = Math.max(16, Math.floor((st.w - 26) / 7.4));
            const asmShown = st.asm.length > maxChars ? st.asm.slice(0, maxChars - 1) + '…' : st.asm;
            const stageHazard =
              (idx === 0 || idx === 1) && isFlush
                ? 'var(--scope-signal-flush)'
                : (idx === 0 || idx === 1) && isStall
                  ? 'var(--scope-signal-stall)'
                  : null;
            return (
              <g key={st.name}>
                <rect
                  x={st.x}
                  y={58}
                  width={st.w}
                  height={594}
                  rx={7}
                  fill={stageHazard ?? st.color}
                  fillOpacity={stageHazard ? 0.08 : st.bubble ? 0.014 : 0.045}
                  stroke={stageHazard ?? (st.bubble ? 'none' : st.color)}
                  strokeOpacity={stageHazard ? 0.45 : 0.14}
                  strokeWidth={stageHazard ? 1.4 : 0.8}
                  strokeDasharray={st.bubble && !stageHazard ? '5 5' : undefined}
                  className={stageHazard ? 'hazard-pulse' : undefined}
                />
                <rect
                  x={st.x}
                  y={8}
                  width={st.w}
                  height={42}
                  rx={6}
                  fill="var(--scope-surface)"
                  stroke={stageHazard ?? (st.bubble ? 'var(--scope-border)' : st.color)}
                  strokeOpacity={st.bubble && !stageHazard ? 0.9 : 0.72}
                  strokeWidth={st.bubble ? 1 : 1.4}
                  filter={!st.bubble || stageHazard ? 'url(#glow-soft)' : undefined}
                />
                <rect
                  x={st.x + 1}
                  y={8}
                  width={st.w - 2}
                  height={3.5}
                  rx={2}
                  fill={stageHazard ?? (st.bubble ? 'var(--scope-border)' : st.color)}
                />
                <circle
                  cx={st.x + st.w - 12}
                  cy={21}
                  r={3.2}
                  fill={stageHazard ?? (st.bubble ? 'var(--scope-wire-idle)' : st.color)}
                  filter={!st.bubble || stageHazard ? 'url(#glow-soft)' : undefined}
                />
                <text x={st.x + 10} y={25} fontSize={12} fontWeight="700" fill={stageHazard ?? (st.bubble ? 'var(--scope-text-muted)' : st.color)}>
                  {st.name}
                </text>
                <text
                  x={st.x + 10}
                  y={42}
                  fontSize={12}
                  fill={st.bubble ? 'var(--scope-text-muted)' : 'var(--scope-text)'}
                >
                  {asmShown}
                </text>
              </g>
            );
          })}

          {/* ==================== CABLES / BUSES ORTOGONALES ANIMADOS ==================== */}
          {/* U1 -> U2 */}
          <path
            d="M 82 260 L 102 260"
            fill="none"
            stroke={wireColor(!isStall, isFlush ? 'flush' : 'if')}
            strokeWidth={2.6}
            className={!isStall ? (isFlush ? 'wire-animated-fast' : 'wire-animated') : ''}
            filter={!isStall ? 'url(#glow-soft)' : undefined}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-if)'}
          />
          {/* U2 -> U3 */}
          <path
            d="M 178 260 L 194 260"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={2.6}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
            filter={!viewData.ifBubble ? 'url(#glow-soft)' : undefined}
            markerEnd="url(#arr-if)"
          />
          {/* Nodo PC_IF -> U4 (PC+4) y hacia IF/ID */}
          <circle cx={186} cy={260} r={3.4} fill={wireColor(!viewData.ifBubble, 'if')} />
          <path
            d="M 186 260 L 186 74 L 140 74 L 140 102"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={1.8}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 186 180 L 304 180"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={1.6}
          />
          {/* U4 (PC+4) -> U1 (in0) */}
          <path
            d="M 102 128 L 20 128 L 20 242 L 34 242"
            fill="none"
            stroke={wireColor(!isFlush && !viewData.ifBubble, 'if')}
            strokeWidth={1.9}
            className={!isFlush && !viewData.ifBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-if)"
          />
          {/* U3 -> IF/ID */}
          <path
            d="M 296 260 L 304 260"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, isFlush ? 'flush' : isStall ? 'stall' : 'if')}
            strokeWidth={2.6}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
          />

          {/* IF/ID -> CU, RegFile, Mux5, Orden_Sign_Extend */}
          <path
            d="M 334 120 L 366 120"
            fill="none"
            stroke={wireColor(!viewData.idBubble, 'id')}
            strokeWidth={2.1}
            className={!viewData.idBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 334 244 L 366 244"
            fill="none"
            stroke={wireColor(!viewData.idBubble, 'id')}
            strokeWidth={2.1}
            className={!viewData.idBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 334 290 L 366 290"
            fill="none"
            stroke={wireColor(!viewData.idBubble, 'id')}
            strokeWidth={2.1}
            className={!viewData.idBubble ? 'wire-animated' : ''}
          />
          <circle cx={348} cy={290} r={3} fill={wireColor(!viewData.idBubble, 'id')} />
          <path d="M 348 290 L 348 408 L 366 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />
          <path d="M 348 408 L 348 490 L 462 490" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />
          <path d="M 440 408 L 462 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.8} />

          {/* ID -> ID/EX */}
          <path d="M 534 120 L 672 120" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.8} />
          <path
            d="M 538 240 L 672 240"
            fill="none"
            stroke={wireColor(!viewData.idBubble, 'id')}
            strokeWidth={2.2}
            className={!viewData.idBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 538 310 L 672 310"
            fill="none"
            stroke={wireColor(!viewData.idBubble, 'id')}
            strokeWidth={2.2}
            className={!viewData.idBubble ? 'wire-animated' : ''}
          />
          <path d="M 574 408 L 672 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.8} />
          <path d="M 584 490 L 672 490" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.8} />

          {/* ID/EX -> EX */}
          <path
            d="M 702 216 L 748 216"
            fill="none"
            stroke={wireColor(!viewData.exBubble, 'ex')}
            strokeWidth={2.2}
            className={!viewData.exBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 702 324 L 748 324"
            fill="none"
            stroke={wireColor(!viewData.exBubble, 'ex')}
            strokeWidth={2.2}
            className={!viewData.exBubble ? 'wire-animated' : ''}
          />
          <path d="M 702 408 L 816 408 L 816 372 L 828 372" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={1.8} />
          <path d="M 702 460 L 904 460" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={1.8} />

          {/* Mux A -> ALU */}
          <path
            d="M 800 234 L 904 234"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdA ? 'fwd' : 'ex')}
            strokeWidth={isFwdA ? 3 : 2.5}
            className={!viewData.exBubble ? (isFwdA ? 'wire-animated-fast' : 'wire-animated') : ''}
            filter={!viewData.exBubble ? (isFwdA ? 'url(#glow-electric)' : 'url(#glow-soft)') : undefined}
            markerEnd={isFwdA ? 'url(#arr-fwd)' : 'url(#arr-ex)'}
          />
          {/* Mux B -> Mux alu_src y hacia EX/MEM.do2 */}
          <path
            d="M 800 342 L 828 342"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB ? 'fwd' : 'ex')}
            strokeWidth={isFwdB ? 2.8 : 2.2}
            className={!viewData.exBubble && isFwdB ? 'wire-animated-fast' : undefined}
          />
          <circle cx={814} cy={342} r={3} fill={wireColor(!viewData.exBubble, isFwdB ? 'fwd' : 'ex')} />
          <path
            d="M 814 342 L 814 404 L 1072 404"
            fill="none"
            stroke={wireColor(viewData.cu.wem === 1 || !viewData.exBubble, isFwdB ? 'fwd' : 'ex')}
            strokeWidth={1.7}
          />
          {/* Mux alu_src -> ALU */}
          <path
            d="M 876 358 L 890 358 L 890 304 L 904 304"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB && viewData.idExAluSrc === 0 ? 'fwd' : 'ex')}
            strokeWidth={2.5}
            className={!viewData.exBubble ? (isFwdB && viewData.idExAluSrc === 0 ? 'wire-animated-fast' : 'wire-animated') : ''}
            filter={!viewData.exBubble ? 'url(#glow-soft)' : undefined}
            markerEnd={isFwdB && viewData.idExAluSrc === 0 ? 'url(#arr-fwd)' : 'url(#arr-ex)'}
          />

          {/* ALU -> EX/MEM */}
          <path
            d="M 996 266 L 1072 266"
            fill="none"
            stroke={wireColor(!viewData.exBubble, 'ex')}
            strokeWidth={2.6}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            filter={!viewData.exBubble ? 'url(#glow-soft)' : undefined}
            markerEnd="url(#arr-ex)"
          />
          {/* ALU alu_res0 -> Branch logic */}
          <path
            d="M 950 338 L 950 514"
            fill="none"
            stroke={wireColor(viewData.idExBranch === 1, isFlush ? 'flush' : 'ex')}
            strokeWidth={isFlush ? 2.5 : 1.9}
            className={isFlush ? 'wire-animated-fast' : undefined}
          />

          {/* EX/MEM -> Data_Memory & MEM/WB */}
          <path
            d="M 1102 266 L 1142 266"
            fill="none"
            stroke={wireColor(!viewData.memBubble, 'mem')}
            strokeWidth={2.5}
            className={!viewData.memBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-mem)"
          />
          <path
            d="M 1102 330 L 1142 330"
            fill="none"
            stroke={wireColor(viewData.exMemWem === 1, 'mem')}
            strokeWidth={viewData.exMemWem === 1 ? 2.4 : 1.6}
            className={viewData.exMemWem === 1 ? 'wire-animated' : ''}
          />
          <circle cx={1124} cy={266} r={3.3} fill={wireColor(!viewData.memBubble, 'mem')} />
          <path
            d="M 1124 266 L 1124 202 L 1322 202"
            fill="none"
            stroke={wireColor(!viewData.memBubble, 'mem')}
            strokeWidth={2}
            className={!viewData.memBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 1282 296 L 1322 296"
            fill="none"
            stroke={wireColor(!viewData.memBubble, 'mem')}
            strokeWidth={2.2}
            className={!viewData.memBubble ? 'wire-animated' : ''}
          />

          {/* MEM/WB -> Mux WB */}
          <path
            d="M 1352 264 L 1386 264"
            fill="none"
            stroke={wireColor(!viewData.wbBubble, 'wb')}
            strokeWidth={2.2}
            className={!viewData.wbBubble ? 'wire-animated' : ''}
          />
          <path
            d="M 1352 312 L 1386 312"
            fill="none"
            stroke={wireColor(!viewData.wbBubble, 'wb')}
            strokeWidth={2.2}
            className={!viewData.wbBubble ? 'wire-animated' : ''}
          />

          {/* ---- BUSES DE RETORNO DEDICADOS CON TRAZO ELÉCTRICO EN FORWARDING / FLUSH ---- */}
          {/* Bus 1 (y=668): Forwarding EX/MEM.alu_res -> Mux32_3to1 A & B */}
          {(viewData.forwardA === 2 || viewData.forwardB === 2) && (
            <path
              d="M 1124 266 L 1124 668 L 726 668 L 726 254 L 748 254"
              fill="none"
              stroke="var(--scope-signal-fwd)"
              strokeWidth={6.5}
              strokeOpacity={0.28}
              filter="url(#glow-electric)"
            />
          )}
          <path
            d="M 1124 266 L 1124 668 L 726 668 L 726 254 L 748 254"
            fill="none"
            stroke={wireColor(viewData.forwardA === 2 || viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardA === 2 || viewData.forwardB === 2 ? 2.8 : 1.3}
            className={viewData.forwardA === 2 || viewData.forwardB === 2 ? 'wire-animated-fast' : ''}
            markerEnd={viewData.forwardA === 2 ? 'url(#arr-fwd)' : undefined}
          />
          <path
            d="M 726 362 L 748 362"
            fill="none"
            stroke={wireColor(viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardB === 2 ? 2.8 : 1.3}
            className={viewData.forwardB === 2 ? 'wire-animated-fast' : ''}
            markerEnd={viewData.forwardB === 2 ? 'url(#arr-fwd)' : undefined}
          />

          {/* Bus 2 (y=694): Write-Back wb_data -> BancoDeRegistros & Forwarding MEM/WB */}
          {(viewData.forwardA === 1 || viewData.forwardB === 1) && (
            <path
              d="M 1440 288 L 1502 288 L 1502 694 L 736 694 L 736 234 L 748 234"
              fill="none"
              stroke="var(--scope-signal-fwd)"
              strokeWidth={6.5}
              strokeOpacity={0.28}
              filter="url(#glow-electric)"
            />
          )}
          <path
            d="M 1440 288 L 1502 288 L 1502 694 L 354 694 L 354 320 L 366 320"
            fill="none"
            stroke={wireColor(isWbWrite, isFwdA || isFwdB ? 'fwd' : 'wb')}
            strokeWidth={isWbWrite ? 2.5 : 1.3}
            className={isWbWrite ? (isFwdA || isFwdB ? 'wire-animated-fast' : 'wire-animated') : ''}
            filter={isWbWrite ? 'url(#glow-soft)' : undefined}
            markerEnd={isWbWrite ? 'url(#arr-wb)' : 'url(#arr-idle)'}
          />
          <circle cx={1440} cy={288} r={3.3} fill={wireColor(isWbWrite, 'wb')} />
          <path
            d="M 1487 288 L 1487 250"
            fill="none"
            stroke={wireColor(isWbWrite, 'wb')}
            strokeWidth={1.6}
          />
          <path
            d="M 736 694 L 736 234 L 748 234"
            fill="none"
            stroke={wireColor(viewData.forwardA === 1, 'fwd')}
            strokeWidth={viewData.forwardA === 1 ? 2.8 : 1.2}
            className={viewData.forwardA === 1 ? 'wire-animated-fast' : ''}
            markerEnd={viewData.forwardA === 1 ? 'url(#arr-fwd)' : undefined}
          />
          <path
            d="M 736 342 L 748 342"
            fill="none"
            stroke={wireColor(viewData.forwardB === 1, 'fwd')}
            strokeWidth={viewData.forwardB === 1 ? 2.8 : 1.2}
            className={viewData.forwardB === 1 ? 'wire-animated-fast' : ''}
            markerEnd={viewData.forwardB === 1 ? 'url(#arr-fwd)' : undefined}
          />

          {/* Bus 3 (y=720): PC_branch_EX -> U1 (Mux32 in1) */}
          {isFlush && (
            <path
              d="M 1008 460 L 1054 460 L 1054 720 L 14 720 L 14 278 L 34 278"
              fill="none"
              stroke="var(--scope-signal-flush)"
              strokeWidth={6.5}
              strokeOpacity={0.32}
              filter="url(#glow-electric)"
            />
          )}
          <path
            d="M 1008 460 L 1054 460 L 1054 720 L 14 720 L 14 278 L 34 278"
            fill="none"
            stroke={wireColor(isFlush, 'flush')}
            strokeWidth={isFlush ? 3 : 1.3}
            className={isFlush ? 'wire-animated-fast' : ''}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-idle)'}
          />

          {/* Líneas de control Forwarding_Unit -> MuxA / MuxB */}
          <path
            d="M 780 584 L 780 378"
            fill="none"
            stroke={wireColor(isFwdB, 'fwd')}
            strokeWidth={isFwdB ? 2.2 : 1}
            className={isFwdB ? 'wire-animated-fast' : undefined}
            strokeDasharray={isFwdB ? undefined : '3 3'}
          />
          <path
            d="M 772 584 L 772 268"
            fill="none"
            stroke={wireColor(isFwdA, 'fwd')}
            strokeWidth={isFwdA ? 2.2 : 1}
            className={isFwdA ? 'wire-animated-fast' : undefined}
            strokeDasharray={isFwdA ? undefined : '3 3'}
          />

          {/* Señales Hazard Detection -> PC / IF_ID / ID_EX */}
          {isStall && (
            <>
              <path
                d="M 390 592 L 140 592 L 140 292"
                fill="none"
                stroke="var(--scope-signal-stall)"
                strokeWidth={6}
                strokeOpacity={0.28}
                filter="url(#glow-electric)"
              />
              <path
                d="M 390 592 L 140 592 L 140 292"
                fill="none"
                stroke="var(--scope-signal-stall)"
                strokeWidth={2.6}
                className="wire-animated-fast"
                markerEnd="url(#arr-stall)"
              />
            </>
          )}

          {/* ==================== BARRERAS DE SEGMENTACIÓN INTERACTIVAS ==================== */}
          {[
            { id: 'BAR_IF_ID', name: 'IF/ID', x: 304, active: mode === 'pipelined', flush: isFlush, stall: isStall, stageColor: 'var(--scope-stage-if)' },
            { id: 'BAR_ID_EX', name: 'ID/EX', x: 672, active: mode === 'pipelined', flush: isFlush, stall: isStall, stageColor: 'var(--scope-stage-id)' },
            { id: 'BAR_EX_MEM', name: 'EX/MEM', x: 1072, active: mode === 'pipelined', flush: false, stall: false, stageColor: 'var(--scope-stage-ex)' },
            { id: 'BAR_MEM_WB', name: 'MEM/WB', x: 1322, active: mode === 'pipelined', flush: false, stall: false, stageColor: 'var(--scope-stage-mem)' },
          ].map((bar) => {
            const isHovered = hoveredId === bar.id;
            const borderColor = isHovered
              ? 'var(--scope-accent)'
              : !bar.active
                ? 'var(--scope-border)'
                : bar.flush
                  ? 'var(--scope-signal-flush)'
                  : bar.stall
                    ? 'var(--scope-signal-stall)'
                    : bar.stageColor;
            return (
              <g
                key={bar.id}
                onMouseEnter={() => setHoveredId(bar.id)}
                onMouseLeave={() => setHoveredId((prev) => (prev === bar.id ? null : prev))}
                className="cursor-pointer"
              >
                <rect
                  x={bar.x}
                  y={64}
                  width={30}
                  height={582}
                  rx={5}
                  fill="var(--scope-surface)"
                  stroke={borderColor}
                  strokeWidth={isHovered ? 2.6 : bar.flush || bar.stall ? 2.4 : 1.5}
                  strokeDasharray={!bar.active ? '4 4' : undefined}
                  opacity={!bar.active ? 0.45 : 1}
                  filter={bar.flush || bar.stall || isHovered ? 'url(#glow-soft)' : undefined}
                />
                {bar.active && (bar.flush || bar.stall) && (
                  <rect
                    x={bar.x}
                    y={64}
                    width={30}
                    height={582}
                    rx={5}
                    fill={bar.flush ? 'var(--scope-signal-flush)' : 'var(--scope-signal-stall)'}
                    stroke={bar.flush ? 'var(--scope-signal-flush)' : 'var(--scope-signal-stall)'}
                    strokeWidth={1.5}
                    className="hazard-pulse pointer-events-none"
                  />
                )}
                <text
                  x={bar.x + 15}
                  y={355}
                  fontSize={12}
                  fontWeight="700"
                  fill={borderColor}
                  textAnchor="middle"
                  transform={`rotate(-90 ${bar.x + 15} 355)`}
                >
                  {bar.active ? bar.name : `${bar.name} (BYPASS)`}
                </text>
                {bar.active && (bar.flush || bar.stall) && (
                  <g>
                    <rect
                      x={bar.x - 14}
                      y={64}
                      width={58}
                      height={19}
                      rx={4}
                      fill={bar.flush ? 'var(--scope-signal-flush)' : 'var(--scope-signal-stall)'}
                      filter="url(#glow-soft)"
                    />
                    <text
                      x={bar.x + 15}
                      y={78}
                      fontSize={12}
                      fontWeight="700"
                      fill="#070B12"
                      textAnchor="middle"
                    >
                      {bar.flush ? 'FLUSH' : 'STALL'}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* ==================== BLOQUES DE HARDWARE CON GLOW & LEDs ==================== */}
          {/* U1: Mux32 PC */}
          <g
            onMouseEnter={() => setHoveredId('U1')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U1' ? null : prev))}
            className="cursor-pointer"
          >
            <polygon
              points="34,218 82,232 82,290 34,304"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U1', !viewData.ifBubble || isFlush, isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-stage-if)')}
              strokeWidth={blockWidth('U1', !viewData.ifBubble, isFlush)}
              filter={isFlush || hoveredId === 'U1' ? 'url(#glow-soft)' : undefined}
            />
            <text x={58} y={256} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              Mux32
            </text>
            <text x={58} y={274} fontSize={12} fill={isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-stage-if)'} textAnchor="middle">
              s={viewData.branchTaken}
            </text>
          </g>

          {/* U2: PC_Register */}
          <g
            onMouseEnter={() => setHoveredId('U2')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U2' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={102}
              y={228}
              width={76}
              height={64}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U2', !viewData.ifBubble || isStall, isStall ? 'var(--scope-signal-stall)' : 'var(--scope-stage-if)')}
              strokeWidth={blockWidth('U2', !viewData.ifBubble, isStall)}
              filter={!viewData.ifBubble || isStall ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={170} cy={236} r={2.6} fill={isStall ? 'var(--scope-signal-stall)' : 'var(--scope-stage-if)'} />
            <text x={140} y={248} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              PC_Reg
            </text>
            <text x={140} y={266} fontSize={12} fill="var(--scope-stage-if)" textAnchor="middle">
              {hexShort(viewData.pcIf)}
            </text>
            <text x={140} y={284} fontSize={12} fill={isStall ? 'var(--scope-signal-stall)' : 'var(--scope-text-muted)'} textAnchor="middle">
              en={viewData.pcWrite}
            </text>
          </g>

          {/* U4: Sumador_PC4 */}
          <g
            onMouseEnter={() => setHoveredId('U4')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U4' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={102}
              y={102}
              width={76}
              height={52}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U4', !viewData.ifBubble, 'var(--scope-stage-if)')}
              strokeWidth={blockWidth('U4', !viewData.ifBubble)}
            />
            <text x={140} y={124} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              PC + 4
            </text>
            <text x={140} y={143} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              {hexShort(viewData.pcPlus4)}
            </text>
          </g>

          {/* U3: Instruction_Memory */}
          <g
            onMouseEnter={() => setHoveredId('U3')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U3' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={194}
              y={206}
              width={102}
              height={106}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U3', !viewData.ifBubble, 'var(--scope-stage-if)')}
              strokeWidth={blockWidth('U3', !viewData.ifBubble)}
              filter={!viewData.ifBubble ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={288} cy={215} r={2.8} fill={!viewData.ifBubble ? 'var(--scope-stage-if)' : 'var(--scope-wire-idle)'} />
            <text x={245} y={228} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              Instr_Mem
            </text>
            <text x={245} y={248} fontSize={12} fill="var(--scope-text-muted)" textAnchor="middle">
              ROM 1024×32
            </text>
            <text x={245} y={272} fontSize={12} fill="var(--scope-stage-if)" textAnchor="middle">
              {hex32(viewData.instrIf)}
            </text>
            <text x={245} y={295} fontSize={12} fill="var(--scope-signal-ok)" textAnchor="middle">
              {viewData.stageAsm.IF.length > 12 ? viewData.stageAsm.IF.slice(0, 11) + '…' : viewData.stageAsm.IF}
            </text>
          </g>

          {/* U6: CU */}
          <g
            onMouseEnter={() => setHoveredId('U6')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U6' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={366}
              y={74}
              width={168}
              height={94}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U6', !viewData.idBubble, 'var(--scope-stage-id)')}
              strokeWidth={blockWidth('U6', !viewData.idBubble)}
              filter={!viewData.idBubble ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={524} cy={84} r={2.8} fill={!viewData.idBubble ? 'var(--scope-stage-id)' : 'var(--scope-wire-idle)'} />
            <text x={450} y={94} fontSize={12} fontWeight="700" fill="var(--scope-stage-id)" textAnchor="middle">
              CU (Control Unit)
            </text>
            <text x={450} y={115} fontSize={12} fill="var(--scope-text)" textAnchor="middle">
              wer={viewData.cu.wer} wem={viewData.cu.wem} br={viewData.cu.branch}
            </text>
            <text x={450} y={135} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              alu2reg={viewData.cu.alu2reg} src={viewData.cu.alu_src}
            </text>
            <text x={450} y={155} fontSize={12} fill="var(--scope-stage-ex)" textAnchor="middle">
              op={ALU_OP_NAMES[viewData.cu.alu_op] ?? 'ADD'}
            </text>
          </g>

          {/* U7: BancoDeRegistros */}
          <g
            onMouseEnter={() => setHoveredId('U7')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U7' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={366}
              y={196}
              width={172}
              height={150}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U7', !viewData.idBubble || viewData.wbBypass || isWbWrite, viewData.wbBypass ? 'var(--scope-signal-fwd)' : isWbWrite ? 'var(--scope-stage-wb)' : 'var(--scope-stage-id)')}
              strokeWidth={blockWidth('U7', !viewData.idBubble, viewData.wbBypass)}
              filter={!viewData.idBubble || viewData.wbBypass ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={528} cy={206} r={2.8} fill={viewData.wbBypass ? 'var(--scope-signal-fwd)' : !viewData.idBubble ? 'var(--scope-stage-id)' : 'var(--scope-wire-idle)'} />
            <text x={452} y={217} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              BancoDeRegistros
            </text>
            <text x={376} y={243} fontSize={12} fill="var(--scope-text-sec)">
              rs1=x{viewData.rs1Id}
            </text>
            <text x={528} y={243} fontSize={12} fill="var(--scope-stage-id)" textAnchor="end">
              {hexShort(viewData.do1Id)}
            </text>
            <text x={376} y={275} fontSize={12} fill="var(--scope-text-sec)">
              rs2=x{viewData.rs2Id}
            </text>
            <text x={528} y={275} fontSize={12} fill="var(--scope-stage-id)" textAnchor="end">
              {hexShort(viewData.do2Id)}
            </text>
            <text x={452} y={310} fontSize={12} fill={isWbWrite ? 'var(--scope-stage-wb)' : 'var(--scope-text-sec)'} textAnchor="middle">
              WB: x{viewData.memWbRd} (we={viewData.memWbWer})
            </text>
            {viewData.wbBypass && (
              <text x={452} y={332} fontSize={12} fontWeight="700" fill="var(--scope-signal-fwd)" textAnchor="middle">
                BYPASS WB→ID
              </text>
            )}
          </g>

          {/* U8: Mux5 + U9: Sign_Extend */}
          <g
            onMouseEnter={() => setHoveredId('U8')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U8' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={366}
              y={382}
              width={74}
              height={52}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U8', !viewData.idBubble, 'var(--scope-stage-id)')}
              strokeWidth={blockWidth('U8', !viewData.idBubble)}
            />
            <text x={403} y={403} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">Mux5</text>
            <text x={403} y={422} fontSize={12} fill="var(--scope-stage-id)" textAnchor="middle">imm_rd={viewData.cu.imm_rd}</text>

            <rect
              x={462}
              y={380}
              width={112}
              height={56}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U8', !viewData.idBubble, 'var(--scope-stage-id)')}
              strokeWidth={blockWidth('U8', !viewData.idBubble)}
            />
            <text x={518} y={402} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">Sign_Extend</text>
            <text x={518} y={423} fontSize={12} fill="var(--scope-signal-ok)" textAnchor="middle">{viewData.immExtId}</text>
          </g>

          {/* U10: Orden_Sign_Extend */}
          <g
            onMouseEnter={() => setHoveredId('U10')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U10' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={462}
              y={462}
              width={122}
              height={56}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U10', !viewData.idBubble && viewData.cu.branch === 1, 'var(--scope-stage-id)')}
              strokeWidth={blockWidth('U10', !viewData.idBubble && viewData.cu.branch === 1)}
            />
            <text x={523} y={484} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">Orden_Sign_Ext</text>
            <text x={523} y={505} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">imm_b={viewData.immBId}</text>
          </g>

          {/* U11: Hazard_Detection_Unit */}
          <g
            onMouseEnter={() => setHoveredId('U11')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U11' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={390}
              y={554}
              width={228}
              height={76}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U11', isStall, 'var(--scope-signal-stall)')}
              strokeWidth={blockWidth('U11', isStall, isStall)}
              filter={isStall ? 'url(#glow-electric)' : undefined}
            />
            {isStall && (
              <rect
                x={390}
                y={554}
                width={228}
                height={76}
                rx={5}
                fill="var(--scope-signal-stall)"
                stroke="var(--scope-signal-stall)"
                strokeWidth={2}
                className="hazard-pulse pointer-events-none"
              />
            )}
            <circle cx={607} cy={565} r={3} fill={isStall ? 'var(--scope-signal-stall)' : 'var(--scope-wire-idle)'} />
            <text x={504} y={576} fontSize={12} fontWeight="700" fill={isStall ? 'var(--scope-signal-stall)' : 'var(--scope-text)'} textAnchor="middle">
              Hazard_Detection_Unit
            </text>
            <text x={504} y={597} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              pc_wr={viewData.pcWrite} · if_id_wr={viewData.ifIdWrite}
            </text>
            <text x={504} y={618} fontSize={12} fontWeight="700" fill={isStall ? 'var(--scope-signal-stall)' : 'var(--scope-text-muted)'} textAnchor="middle">
              id_ex_bubble={viewData.idExBubble} {isStall ? '(STALL!)' : ''}
            </text>
          </g>

          {/* U14 / U15 / U16: Mux32_3to1 A & B & alu_src */}
          <g
            onMouseEnter={() => setHoveredId('U14')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U14' ? null : prev))}
            className="cursor-pointer"
          >
            <polygon
              points="748,192 800,206 800,266 748,280"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U14', isFwdA || !viewData.exBubble, isFwdA ? 'var(--scope-signal-fwd)' : 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U14', !viewData.exBubble, isFwdA)}
              filter={isFwdA ? 'url(#glow-electric)' : undefined}
            />
            <text x={774} y={232} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">MuxA</text>
            <text x={774} y={250} fontSize={12} fontWeight={isFwdA ? '700' : '500'} fill={isFwdA ? 'var(--scope-signal-fwd)' : 'var(--scope-text-sec)'} textAnchor="middle">
              {viewData.forwardA.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="748,300 800,314 800,374 748,388"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U14', isFwdB || !viewData.exBubble, isFwdB ? 'var(--scope-signal-fwd)' : 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U14', !viewData.exBubble, isFwdB)}
              filter={isFwdB ? 'url(#glow-electric)' : undefined}
            />
            <text x={774} y={340} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">MuxB</text>
            <text x={774} y={358} fontSize={12} fontWeight={isFwdB ? '700' : '500'} fill={isFwdB ? 'var(--scope-signal-fwd)' : 'var(--scope-text-sec)'} textAnchor="middle">
              {viewData.forwardB.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="828,318 876,332 876,386 828,400"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U14', !viewData.exBubble, 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U14', !viewData.exBubble)}
            />
            <text x={852} y={354} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">src</text>
            <text x={852} y={373} fontSize={12} fill="var(--scope-stage-ex)" textAnchor="middle">s={viewData.idExAluSrc}</text>
          </g>

          {/* U17: ALU */}
          <g
            onMouseEnter={() => setHoveredId('U17')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U17' ? null : prev))}
            className="cursor-pointer"
          >
            <polygon
              points="904,208 996,234 996,324 904,350 904,296 926,279 904,262"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U17', !viewData.exBubble, 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U17', !viewData.exBubble, !viewData.exBubble)}
              filter={!viewData.exBubble ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={986} cy={244} r={2.8} fill={!viewData.exBubble ? 'var(--scope-stage-ex)' : 'var(--scope-wire-idle)'} />
            <text x={956} y={256} fontSize={12} fontWeight="700" fill="var(--scope-stage-ex)" textAnchor="middle">
              ALU
            </text>
            <text x={956} y={275} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              {viewData.aluOpName}
            </text>
            <text x={956} y={295} fontSize={12} fill="var(--scope-signal-ok)" textAnchor="middle">
              {hexShort(viewData.aluResEx)}
            </text>
            <text x={956} y={313} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              res0={viewData.aluRes0}
            </text>
          </g>

          {/* U18 / U19 / U20 / U21: Sumador_PC + NOT/Mux1/AND */}
          <g
            onMouseEnter={() => setHoveredId('U18')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U18' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={904}
              y={432}
              width={104}
              height={56}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U18', viewData.idExBranch === 1, isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U18', viewData.idExBranch === 1, isFlush)}
            />
            <text x={956} y={454} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">Sumador_PC</text>
            <text x={956} y={474} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">{hexShort(viewData.pcBranchEx)}</text>

            <rect
              x={904}
              y={514}
              width={152}
              height={62}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U18', isFlush || viewData.idExBranch === 1, isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-stage-ex)')}
              strokeWidth={blockWidth('U18', viewData.idExBranch === 1, isFlush)}
              filter={isFlush ? 'url(#glow-electric)' : undefined}
            />
            {isFlush && (
              <rect
                x={904}
                y={514}
                width={152}
                height={62}
                rx={5}
                fill="var(--scope-signal-flush)"
                stroke="var(--scope-signal-flush)"
                strokeWidth={2}
                className="hazard-pulse pointer-events-none"
              />
            )}
            <text x={980} y={534} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              NOT + Mux1 + AND
            </text>
            <text x={980} y={552} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              br={viewData.idExBranch} neg={viewData.idExBrNeg}
            </text>
            <text x={980} y={569} fontSize={12} fontWeight="700" fill={isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-text-muted)'} textAnchor="middle">
              taken={viewData.branchTaken} {isFlush ? '(FLUSH!)' : ''}
            </text>
          </g>

          {/* U13: Forwarding_Unit */}
          <g
            onMouseEnter={() => setHoveredId('U13')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U13' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={742}
              y={584}
              width={156}
              height={64}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U13', isFwdAny, 'var(--scope-signal-fwd)')}
              strokeWidth={blockWidth('U13', isFwdAny, isFwdAny)}
              filter={isFwdAny ? 'url(#glow-electric)' : undefined}
            />
            <circle cx={888} cy={595} r={3} fill={isFwdAny ? 'var(--scope-signal-fwd)' : 'var(--scope-wire-idle)'} />
            <text x={820} y={604} fontSize={12} fontWeight="700" fill={isFwdAny ? 'var(--scope-signal-fwd)' : 'var(--scope-text)'} textAnchor="middle">
              Forwarding_Unit
            </text>
            <text x={820} y={623} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              fwdA={viewData.forwardA.toString(2).padStart(2, '0')} · fwdB={viewData.forwardB.toString(2).padStart(2, '0')}
            </text>
            <text x={820} y={641} fontSize={12} fill="var(--scope-text-muted)" textAnchor="middle">
              rs1=x{viewData.idExRs1} rs2=x{viewData.idExRs2}
            </text>
          </g>

          {/* U23: Data_Memory */}
          <g
            onMouseEnter={() => setHoveredId('U23')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U23' ? null : prev))}
            className="cursor-pointer"
          >
            <rect
              x={1142}
              y={230}
              width={140}
              height={132}
              rx={5}
              fill="var(--scope-elevated)"
              stroke={blockStroke('U23', !viewData.memBubble, 'var(--scope-stage-mem)')}
              strokeWidth={blockWidth('U23', !viewData.memBubble, viewData.exMemWem === 1)}
              filter={!viewData.memBubble ? 'url(#glow-soft)' : undefined}
            />
            <circle cx={1272} cy={240} r={2.8} fill={!viewData.memBubble ? 'var(--scope-stage-mem)' : 'var(--scope-wire-idle)'} />
            <text x={1212} y={254} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              Data_Memory
            </text>
            <text x={1212} y={274} fontSize={12} fill="var(--scope-text-muted)" textAnchor="middle">
              RAM 1024×32
            </text>
            <text x={1212} y={300} fontSize={12} fill="var(--scope-text-sec)" textAnchor="middle">
              a={hexShort(viewData.exMemAluRes)}
            </text>
            <text x={1212} y={322} fontSize={12} fill="var(--scope-stage-mem)" textAnchor="middle">
              do={hexShort(viewData.memDo)}
            </text>
            <text x={1212} y={346} fontSize={12} fill={viewData.exMemWem === 1 ? 'var(--scope-stage-mem)' : 'var(--scope-text-muted)'} textAnchor="middle">
              we={viewData.exMemWem}
            </text>
          </g>

          {/* U25: Mux32 WB */}
          <g
            onMouseEnter={() => setHoveredId('U25')}
            onMouseLeave={() => setHoveredId((prev) => (prev === 'U25' ? null : prev))}
            className="cursor-pointer"
          >
            <polygon
              points="1386,238 1440,254 1440,322 1386,338"
              fill="var(--scope-elevated)"
              stroke={blockStroke('U25', isWbWrite || !viewData.wbBubble, 'var(--scope-stage-wb)')}
              strokeWidth={blockWidth('U25', !viewData.wbBubble, isWbWrite)}
              filter={isWbWrite ? 'url(#glow-soft)' : undefined}
            />
            <text x={1413} y={280} fontSize={12} fontWeight="700" fill="var(--scope-text)" textAnchor="middle">
              MuxWB
            </text>
            <text x={1413} y={300} fontSize={12} fill="var(--scope-stage-wb)" textAnchor="middle">
              s={viewData.memWbAlu2Reg}
            </text>
          </g>

          {/* Badge de valor WB */}
          <g>
            <rect
              x={1442}
              y={210}
              width={90}
              height={40}
              rx={5}
              fill="var(--scope-surface)"
              stroke={isWbWrite ? 'var(--scope-stage-wb)' : 'var(--scope-border)'}
              strokeWidth={isWbWrite ? 1.5 : 1}
              filter={isWbWrite ? 'url(#glow-soft)' : undefined}
            />
            <text x={1487} y={226} fontSize={12} fill="var(--scope-text-muted)" textAnchor="middle">
              wb_data
            </text>
            <text x={1487} y={243} fontSize={12} fontWeight="700" fill="var(--scope-stage-wb)" textAnchor="middle">
              {hexShort(viewData.wbData)}
            </text>
          </g>

          {/* Cápsulas opacas sobre los 3 buses inferiores */}
          <g>
            <rect
              x={834}
              y={657}
              width={210}
              height={20}
              rx={4}
              fill="var(--scope-surface)"
              stroke={viewData.forwardA === 2 || viewData.forwardB === 2 ? 'var(--scope-signal-fwd)' : 'var(--scope-border)'}
              strokeWidth={viewData.forwardA === 2 || viewData.forwardB === 2 ? 1.4 : 0.9}
            />
            <text x={939} y={671} fontSize={12} fill="var(--scope-signal-fwd)" textAnchor="middle">
              alu_res_MEM ({hexShort(viewData.exMemAluRes)})
            </text>
          </g>
          <g>
            <rect
              x={1124}
              y={683}
              width={224}
              height={20}
              rx={4}
              fill="var(--scope-surface)"
              stroke={isWbWrite ? 'var(--scope-stage-wb)' : 'var(--scope-border)'}
              strokeWidth={isWbWrite ? 1.4 : 0.9}
            />
            <text x={1236} y={697} fontSize={12} fill="var(--scope-stage-wb)" textAnchor="middle">
              wb_data ({hexShort(viewData.wbData)}) → x{viewData.memWbRd}
            </text>
          </g>
          <g>
            <rect
              x={444}
              y={709}
              width={220}
              height={20}
              rx={4}
              fill="var(--scope-surface)"
              stroke={isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-border)'}
              strokeWidth={isFlush ? 1.5 : 0.9}
            />
            <text x={554} y={723} fontSize={12} fill={isFlush ? 'var(--scope-signal-flush)' : 'var(--scope-text-sec)'} textAnchor="middle">
              PC_branch_EX ({hexShort(viewData.pcBranchEx)})
            </text>
          </g>
        </svg>

        {/* HUD fijo en esquina inferior derecha (inspección limpia sin cubrir bloques) */}
        <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-30">
          {activeHud ? (
            <div
              key={activeHud.id}
              className="eda-panel-enter w-[300px] overflow-hidden rounded-lg border backdrop-blur-md"
              style={{
                backgroundColor: 'var(--scope-hud-bg)',
                borderColor: activeHud.stageColor,
                boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55)',
              }}
            >
              <div
                className="flex items-center justify-between gap-2 border-b px-3 py-1.5"
                style={{
                  borderColor: 'var(--scope-border)',
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="eda-led h-2 w-2 shrink-0"
                    style={{ backgroundColor: activeHud.stageColor, color: activeHud.stageColor }}
                  />
                  <span
                    className="font-mono-tech text-xs font-bold uppercase tracking-wider"
                    style={{ color: activeHud.stageColor }}
                  >
                    {activeHud.stage}
                  </span>
                  <span className="truncate text-xs font-semibold" style={{ color: 'var(--scope-text)' }}>
                    {activeHud.title}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="font-mono-tech truncate font-semibold"
                    style={{ color: 'var(--scope-text)' }}
                  >
                    {activeHud.stageAsm}
                  </span>
                  {activeHud.statusTag && (
                    <span
                      className="font-mono-tech shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                      style={{
                        color: activeHud.statusTag.color,
                        borderColor: activeHud.statusTag.color,
                        backgroundColor: 'rgba(255, 255, 255, 0.04)',
                      }}
                    >
                      {activeHud.statusTag.label}
                    </span>
                  )}
                </div>

                <div
                  className="divide-y rounded border"
                  style={{
                    borderColor: 'var(--scope-border)',
                    backgroundColor: 'rgba(0, 0, 0, 0.25)',
                  }}
                >
                  {activeHud.rows.map((r) => (
                    <div
                      key={r.label}
                      className="font-mono-tech flex items-center justify-between gap-2 px-2 py-1 text-xs tabular-nums"
                      style={{ borderColor: 'var(--scope-border)' }}
                    >
                      <span style={{ color: 'var(--scope-text-muted)' }}>{r.label}</span>
                      <span
                        className="font-semibold"
                        style={{ color: r.accent ?? 'var(--scope-text)' }}
                      >
                        {r.value}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div
              className="font-mono-tech inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs backdrop-blur-sm"
              style={{
                backgroundColor: 'var(--scope-hud-bg)',
                borderColor: 'var(--scope-border)',
                color: 'var(--scope-text-muted)',
              }}
            >
              <Crosshair className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--scope-accent)' }} />
              <span>Hover en cualquier bloque o barrera para ver HUD de señales</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
