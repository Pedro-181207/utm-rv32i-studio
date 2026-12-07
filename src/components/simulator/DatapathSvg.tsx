import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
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
}

interface TooltipInfo {
  id: string;
  title: string;
  lines: string[];
  x: number;
  y: number;
  containerW: number;
  containerH: number;
}

function hex32(n: number): string {
  return '0x' + u32(n).toString(16).toUpperCase().padStart(8, '0');
}

function hexShort(n: number): string {
  const u = u32(n);
  if (u <= 0xffff) return '0x' + u.toString(16).toUpperCase().padStart(4, '0');
  return '0x' + u.toString(16).toUpperCase().padStart(8, '0');
}

export const DatapathSvg: React.FC<Props> = ({ mode, pipeSnap, singleSnap }) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [tooltip, setTooltip] = useState<TooltipInfo | null>(null);
  const [tipEntered, setTipEntered] = useState(false);

  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!tooltip) {
      setTipEntered(false);
      return;
    }
    setTipEntered(false);
    const raf = window.requestAnimationFrame(() => setTipEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, [tooltip?.id]);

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
        memWbWer: pipeSnap.memWb.wer,
        memWbRd: pipeSnap.memWb.rd,
        memWbAlu2Reg: pipeSnap.memWb.alu2reg,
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
      memWbWer: cu.wer,
      memWbRd: rd,
      memWbAlu2Reg: cu.alu2reg,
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

  const showTip = (e: React.MouseEvent, id: string, title: string, lines: string[]) => {
    const rect = (e.currentTarget as Element).closest('div.datapath-wrap')?.getBoundingClientRect();
    const x = rect ? e.clientX - rect.left + 12 : 20;
    const y = rect ? e.clientY - rect.top + 12 : 20;
    setTooltip({
      id,
      title,
      lines,
      x,
      y,
      containerW: rect?.width ?? 900,
      containerH: rect?.height ?? 500,
    });
  };

  const hideTip = () => setTooltip(null);

  const isStall = mode === 'pipelined' && viewData.idExBubble === 1 && viewData.branchTaken === 0;
  const isFlush = viewData.branchTaken === 1;
  const isFwdA = mode === 'pipelined' && viewData.forwardA !== 0;
  const isFwdB = mode === 'pipelined' && viewData.forwardB !== 0;

  const wireColor = (
    active: boolean,
    kind: 'normal' | 'fwd' | 'stall' | 'flush' | 'if' | 'id' | 'ex' | 'mem' | 'wb' = 'normal',
  ) => {
    if (!active) return 'var(--signal-wire-idle)';
    if (kind === 'flush') return 'var(--signal-flush)';
    if (kind === 'stall') return 'var(--signal-stall)';
    if (kind === 'fwd') return 'var(--signal-fwd)';
    if (kind === 'if') return 'var(--stage-if)';
    if (kind === 'id') return 'var(--stage-id)';
    if (kind === 'ex') return 'var(--stage-ex)';
    if (kind === 'mem') return 'var(--stage-mem)';
    if (kind === 'wb') return 'var(--stage-wb)';
    return 'var(--signal-ok)';
  };

  const blocks = [
    {
      id: 'U1',
      title: 'U1 · Mux32 (Selector Next PC)',
      lines: [
        `in0 (PC+4): ${hexShort(viewData.pcPlus4)}`,
        `in1 (PC_branch_EX): ${hexShort(viewData.pcBranchEx)}`,
        `sel (branch_taken): ${viewData.branchTaken}`,
        `out_mux: ${hexShort(viewData.nextPc)}`,
      ],
    },
    {
      id: 'U2',
      title: 'U2 · PC_Register',
      lines: [
        `pc_out (PC_IF): ${hexShort(viewData.pcIf)}`,
        `pc_in (next_PC): ${hexShort(viewData.nextPc)}`,
        `en (pc_write): ${viewData.pcWrite}`,
      ],
    },
    {
      id: 'U3',
      title: 'U3 · Instruction_Memory (ROM)',
      lines: [
        `a (PC_IF): ${hexShort(viewData.pcIf)}`,
        `do (Instr_IF): ${hex32(viewData.instrIf)}`,
        `ASM: ${viewData.stageAsm.IF}`,
      ],
    },
    {
      id: 'U4',
      title: 'U4 · Sumador_PC4',
      lines: [`pc_actual: ${hexShort(viewData.pcIf)}`, `pc_plus4: ${hexShort(viewData.pcPlus4)}`],
    },
    {
      id: 'U6',
      title: 'U6 · CU (Control Unit)',
      lines: [
        `wer=${viewData.cu.wer} wem=${viewData.cu.wem} alu2reg=${viewData.cu.alu2reg}`,
        `alu_src=${viewData.cu.alu_src} imm_rd=${viewData.cu.imm_rd}`,
        `branch=${viewData.cu.branch} br_neg=${viewData.cu.br_neg}`,
        `alu_op=${ALU_OP_NAMES[viewData.cu.alu_op] ?? viewData.cu.alu_op}`,
      ],
    },
    {
      id: 'U7',
      title: 'U7 · BancoDeRegistros (32×32 + Bypass WB→ID)',
      lines: [
        `a1 (rs1): x${viewData.rs1Id} → do1=${hexShort(viewData.do1Id)}`,
        `a2 (rs2): x${viewData.rs2Id} → do2=${hexShort(viewData.do2Id)}`,
        `ad (rd_WB): x${viewData.memWbRd} (we=${viewData.memWbWer})`,
        `bypass WB→ID activo: ${viewData.wbBypass ? 'SÍ' : 'NO'}`,
      ],
    },
    {
      id: 'U8',
      title: 'U8 · Mux5 (imm_rd) + U9 · Sign_Extend',
      lines: [
        `imm_rd: ${viewData.cu.imm_rd} (${viewData.cu.imm_rd === 1 ? 'Tipo S [11:7]' : 'Tipo I/L [24:20]'})`,
        `imm_ext_ID: ${viewData.immExtId} (${hexShort(viewData.immExtId)})`,
      ],
    },
    {
      id: 'U10',
      title: 'U10 · Orden_Sign_Extend (Tipo B)',
      lines: [`imm_b_ID: ${viewData.immBId} bytes (${hexShort(viewData.immBId)})`],
    },
    {
      id: 'U11',
      title: 'U11 · Hazard_Detection_Unit',
      lines: [
        `id_ex_memread (alu2reg_EX): ${viewData.idExAlu2Reg}`,
        `id_ex_rd: x${viewData.idExRd} | rs1_ID=x${viewData.rs1Id} rs2_ID=x${viewData.rs2Id}`,
        `pc_write=${viewData.pcWrite} if_id_write=${viewData.ifIdWrite} id_ex_bubble=${viewData.idExBubble}`,
      ],
    },
    {
      id: 'U13',
      title: 'U13 · Forwarding_Unit',
      lines: [
        `rs1_EX=x${viewData.idExRs1} rs2_EX=x${viewData.idExRs2}`,
        `rd_MEM=x${viewData.exMemRd} (wer=${viewData.exMemWer}) | rd_WB=x${viewData.memWbRd} (wer=${viewData.memWbWer})`,
        `forward_a=${viewData.forwardA.toString(2).padStart(2, '0')} | forward_b=${viewData.forwardB.toString(2).padStart(2, '0')}`,
      ],
    },
    {
      id: 'U14',
      title: 'U14 / U15 / U16 · Muxes de Operandos EX',
      lines: [
        `Mux A (fwd_a=${viewData.forwardA.toString(2).padStart(2, '0')}): ${hexShort(viewData.aluA)}`,
        `Mux B (fwd_b=${viewData.forwardB.toString(2).padStart(2, '0')}): do2_fwd=${hexShort(viewData.do2Fwd)}`,
        `Mux alu_src=${viewData.idExAluSrc}: B=${hexShort(viewData.aluB)}`,
      ],
    },
    {
      id: 'U17',
      title: 'U17 · ALU (32-bit)',
      lines: [
        `alu_op: ${viewData.aluOpName}`,
        `a = ${hexShort(viewData.aluA)} (${viewData.aluA | 0})`,
        `b = ${hexShort(viewData.aluB)} (${viewData.aluB | 0})`,
        `result = ${hexShort(viewData.aluResEx)} | alu_res0 = ${viewData.aluRes0}`,
      ],
    },
    {
      id: 'U18',
      title: 'U18 / U19 / U20 / U21 · Lógica de Salto EX',
      lines: [
        `PC_branch_EX: ${hexShort(viewData.pcBranchEx)}`,
        `branch_EX=${viewData.idExBranch} br_neg_EX=${viewData.idExBrNeg} alu_res0=${viewData.aluRes0}`,
        `branch_taken = ${viewData.branchTaken}`,
      ],
    },
    {
      id: 'U23',
      title: 'U23 · Data_Memory (1024×32)',
      lines: [
        `a: ${hexShort(viewData.exMemAluRes)} (palabra ${(u32(viewData.exMemAluRes) >>> 2) & 0x3ff})`,
        `we (wem_MEM): ${viewData.exMemWem}`,
        `do (mem_do): ${hexShort(viewData.memDo)}`,
      ],
    },
    {
      id: 'U25',
      title: 'U25 · Mux32 Write-Back (alu2reg)',
      lines: [
        `sel (alu2reg_WB): ${viewData.memWbAlu2Reg}`,
        `wb_data: ${hexShort(viewData.wbData)} (${viewData.wbData | 0})`,
        `rd_WB: x${viewData.memWbRd} (wer=${viewData.memWbWer})`,
      ],
    },
  ];

  const getBlock = (id: string) => blocks.find((b) => b.id === id)!;

  const stages = [
    { name: '1. IF · Fetch', x: 18, w: 276, asm: viewData.stageAsm.IF, bubble: viewData.ifBubble, color: 'var(--stage-if)', bg: 'var(--stage-if-bg)' },
    { name: '2. ID · Decode', x: 344, w: 320, asm: viewData.stageAsm.ID, bubble: viewData.idBubble, color: 'var(--stage-id)', bg: 'var(--stage-id-bg)' },
    { name: '3. EX · Execute', x: 716, w: 346, asm: viewData.stageAsm.EX, bubble: viewData.exBubble, color: 'var(--stage-ex)', bg: 'var(--stage-ex-bg)' },
    { name: '4. MEM · Memory', x: 1114, w: 196, asm: viewData.stageAsm.MEM, bubble: viewData.memBubble, color: 'var(--stage-mem)', bg: 'var(--stage-mem-bg)' },
    { name: '5. WB · Write-Back', x: 1362, w: 162, asm: viewData.stageAsm.WB, bubble: viewData.wbBubble, color: 'var(--stage-wb)', bg: 'var(--stage-wb-bg)' },
  ];

  return (
    <div
      className="eda-panel datapath-wrap @container relative flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-editor)' }}
    >
      {/* Barra superior del esquemático: leyenda + Pan/Zoom */}
      <div
        className="eda-rail flex h-8 shrink-0 items-center justify-between gap-3 overflow-hidden border-b px-3 text-xs"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="font-mono-tech flex min-w-0 items-center gap-3 overflow-hidden whitespace-nowrap">
          <span className="shrink-0 font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Datapath {mode === 'pipelined' ? 'Top.vhd' : 'Monociclo'}
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[480px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--stage-if)' }} />
            IF
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[480px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--stage-id)' }} />
            ID
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[480px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--stage-ex)' }} />
            EX
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[480px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--stage-mem)' }} />
            MEM
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[480px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-fwd)' }} />
            WB/Fwd
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[640px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-stall)' }} />
            Stall
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 @[640px]:flex" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-flush)' }} />
            Flush
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
            className="eda-btn flex h-6 w-6 cursor-pointer items-center justify-center p-0"
            title="Alejar zoom"
            aria-label="Alejar zoom"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tech w-12 text-center text-xs tabular-nums" style={{ color: 'var(--text-primary)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
            className="eda-btn flex h-6 w-6 cursor-pointer items-center justify-center p-0"
            title="Acercar zoom"
            aria-label="Acercar zoom"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="eda-btn flex h-6 cursor-pointer items-center gap-1.5 px-2 text-xs font-medium"
            title="Restablecer vista (100%)"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Reset Vista</span>
          </button>
        </div>
      </div>

      {/* Lienzo SVG interactivo tipo plano CAD */}
      <div
        className={`relative min-h-0 flex-1 overflow-hidden ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={resetView}
      >
        <svg
          viewBox="0 0 1540 740"
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full select-none"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            fontFamily: "'IBM Plex Mono', monospace",
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          <defs>
            <pattern id="cad-grid-minor" width="16" height="16" patternUnits="userSpaceOnUse">
              <path d="M 16 0 L 0 0 0 16" fill="none" stroke="var(--cad-grid-minor)" strokeWidth="0.7" />
            </pattern>
            <pattern id="cad-grid-major" width="80" height="80" patternUnits="userSpaceOnUse">
              <rect width="80" height="80" fill="url(#cad-grid-minor)" />
              <path d="M 80 0 L 0 0 0 80" fill="none" stroke="var(--cad-grid-major)" strokeWidth="1" />
            </pattern>
            <marker id="arr-ok" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-ok)" />
            </marker>
            <marker id="arr-if" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--stage-if)" />
            </marker>
            <marker id="arr-ex" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--stage-ex)" />
            </marker>
            <marker id="arr-idle" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-wire-idle)" />
            </marker>
            <marker id="arr-fwd" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-fwd)" />
            </marker>
            <marker id="arr-flush" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-flush)" />
            </marker>
            <marker id="arr-stall" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-stall)" />
            </marker>
          </defs>

          {/* Retícula CAD de fondo */}
          <rect x="0" y="0" width="1540" height="740" fill="url(#cad-grid-major)" />

          {/* Bandas tenues y cabeceras de las 5 Etapas */}
          {stages.map((st) => {
            const maxChars = Math.max(16, Math.floor((st.w - 20) / 7.5));
            const asmShown = st.asm.length > maxChars ? st.asm.slice(0, maxChars - 1) + '…' : st.asm;
            return (
              <g key={st.name}>
                <rect
                  x={st.x}
                  y={58}
                  width={st.w}
                  height={594}
                  rx={6}
                  fill={st.color}
                  fillOpacity={st.bubble ? 0.015 : 0.035}
                />
                <rect
                  x={st.x}
                  y={8}
                  width={st.w}
                  height={42}
                  rx={5}
                  fill="var(--bg-surface)"
                  stroke={st.bubble ? 'var(--border-subtle)' : st.color}
                  strokeOpacity={st.bubble ? 1 : 0.55}
                  strokeWidth={1.1}
                />
                <rect
                  x={st.x}
                  y={8}
                  width={st.w}
                  height={3}
                  rx={2}
                  fill={st.bubble ? 'var(--border-subtle)' : st.color}
                />
                <text x={st.x + 10} y={25} fontSize={12} fontWeight="700" fill={st.bubble ? 'var(--text-muted)' : st.color}>
                  {st.name}
                </text>
                <text
                  x={st.x + 10}
                  y={42}
                  fontSize={12}
                  fill={st.bubble ? 'var(--text-muted)' : 'var(--text-primary)'}
                >
                  {asmShown}
                </text>
              </g>
            );
          })}

          {/* ==================== CABLES / BUSES ORTOGONALES ==================== */}
          {/* U1 -> U2 (next_PC -> PC_Register) */}
          <path
            d="M 82 260 L 102 260"
            fill="none"
            stroke={wireColor(!isStall, isFlush ? 'flush' : 'if')}
            strokeWidth={2.4}
            className={!isStall ? 'wire-animated' : ''}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-if)'}
          />
          {/* U2 -> U3 */}
          <path
            d="M 178 260 L 194 260"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={2.4}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-if)"
          />
          {/* Nodo PC_IF -> U4 (PC+4) y hacia IF/ID */}
          <circle cx={186} cy={260} r={3} fill={wireColor(!viewData.ifBubble, 'if')} />
          <path
            d="M 186 260 L 186 74 L 140 74 L 140 102"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={1.7}
          />
          <path
            d="M 186 180 L 304 180"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, 'if')}
            strokeWidth={1.5}
          />
          {/* U4 (PC+4) -> U1 (in0) */}
          <path
            d="M 102 128 L 20 128 L 20 242 L 34 242"
            fill="none"
            stroke={wireColor(!isFlush, 'if')}
            strokeWidth={1.8}
            markerEnd="url(#arr-if)"
          />
          {/* U3 -> IF/ID */}
          <path
            d="M 296 260 L 304 260"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, isFlush ? 'flush' : isStall ? 'stall' : 'if')}
            strokeWidth={2.4}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
          />

          {/* IF/ID -> CU, RegFile, Mux5, Orden_Sign_Extend, Hazard */}
          <path d="M 334 120 L 366 120" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.9} />
          <path d="M 334 244 L 366 244" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.9} />
          <path d="M 334 290 L 366 290" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.9} />
          <circle cx={348} cy={290} r={2.8} fill={wireColor(!viewData.idBubble, 'id')} />
          <path d="M 348 290 L 348 408 L 366 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.6} />
          <path d="M 348 408 L 348 490 L 462 490" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.6} />
          <path d="M 440 408 L 462 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />

          {/* ID -> ID/EX */}
          <path d="M 534 120 L 672 120" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />
          <path d="M 538 240 L 672 240" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={2.1} />
          <path d="M 538 310 L 672 310" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={2.1} />
          <path d="M 574 408 L 672 408" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />
          <path d="M 584 490 L 672 490" fill="none" stroke={wireColor(!viewData.idBubble, 'id')} strokeWidth={1.7} />

          {/* ID/EX -> EX */}
          <path d="M 702 216 L 748 216" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={2.1} />
          <path d="M 702 324 L 748 324" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={2.1} />
          <path d="M 702 408 L 816 408 L 816 372 L 828 372" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={1.7} />
          <path d="M 702 460 L 904 460" fill="none" stroke={wireColor(!viewData.exBubble, 'ex')} strokeWidth={1.7} />

          {/* Mux A -> ALU */}
          <path
            d="M 800 234 L 904 234"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdA ? 'fwd' : 'ex')}
            strokeWidth={2.4}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd={isFwdA ? 'url(#arr-fwd)' : 'url(#arr-ex)'}
          />
          {/* Mux B -> Mux alu_src y hacia EX/MEM.do2 */}
          <path
            d="M 800 342 L 828 342"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB ? 'fwd' : 'ex')}
            strokeWidth={2.1}
          />
          <circle cx={814} cy={342} r={2.8} fill={wireColor(!viewData.exBubble, isFwdB ? 'fwd' : 'ex')} />
          <path
            d="M 814 342 L 814 404 L 1072 404"
            fill="none"
            stroke={wireColor(viewData.cu.wem === 1 || !viewData.exBubble, isFwdB ? 'fwd' : 'ex')}
            strokeWidth={1.6}
          />
          {/* Mux alu_src -> ALU */}
          <path
            d="M 876 358 L 890 358 L 890 304 L 904 304"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB && viewData.idExAluSrc === 0 ? 'fwd' : 'ex')}
            strokeWidth={2.4}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd={isFwdB && viewData.idExAluSrc === 0 ? 'url(#arr-fwd)' : 'url(#arr-ex)'}
          />

          {/* ALU -> EX/MEM */}
          <path
            d="M 996 266 L 1072 266"
            fill="none"
            stroke={wireColor(!viewData.exBubble, 'ex')}
            strokeWidth={2.4}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-ex)"
          />
          {/* ALU alu_res0 -> Branch logic */}
          <path
            d="M 950 338 L 950 514"
            fill="none"
            stroke={wireColor(viewData.idExBranch === 1, isFlush ? 'flush' : 'ex')}
            strokeWidth={1.8}
          />

          {/* EX/MEM -> Data_Memory & MEM/WB */}
          <path d="M 1102 266 L 1142 266" fill="none" stroke={wireColor(!viewData.memBubble, 'mem')} strokeWidth={2.4} />
          <path d="M 1102 330 L 1142 330" fill="none" stroke={wireColor(viewData.exMemWem === 1, 'mem')} strokeWidth={2} />
          <circle cx={1124} cy={266} r={3} fill={wireColor(!viewData.memBubble, 'mem')} />
          <path d="M 1124 266 L 1124 202 L 1322 202" fill="none" stroke={wireColor(!viewData.memBubble, 'mem')} strokeWidth={1.9} />
          <path d="M 1282 296 L 1322 296" fill="none" stroke={wireColor(!viewData.memBubble, 'mem')} strokeWidth={2.1} />

          {/* MEM/WB -> Mux WB */}
          <path d="M 1352 264 L 1386 264" fill="none" stroke={wireColor(!viewData.wbBubble, 'wb')} strokeWidth={2.1} />
          <path d="M 1352 312 L 1386 312" fill="none" stroke={wireColor(!viewData.wbBubble, 'wb')} strokeWidth={2.1} />

          {/* ---- BUSES DE RETORNO DEDICADOS (parte inferior, cero traslapes) ---- */}
          {/* Bus 1 (y=668): Forwarding EX/MEM.alu_res -> Mux32_3to1 A & B */}
          <path
            d="M 1124 266 L 1124 668 L 726 668 L 726 254 L 748 254"
            fill="none"
            stroke={wireColor(viewData.forwardA === 2 || viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardA === 2 || viewData.forwardB === 2 ? 2.4 : 1.3}
            className={viewData.forwardA === 2 || viewData.forwardB === 2 ? 'wire-animated' : ''}
            markerEnd={viewData.forwardA === 2 ? 'url(#arr-fwd)' : undefined}
          />
          <path
            d="M 726 362 L 748 362"
            fill="none"
            stroke={wireColor(viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardB === 2 ? 2.4 : 1.3}
          />

          {/* Bus 2 (y=694): Write-Back wb_data -> BancoDeRegistros & Forwarding MEM/WB */}
          <path
            d="M 1440 288 L 1502 288 L 1502 694 L 354 694 L 354 320 L 366 320"
            fill="none"
            stroke={wireColor(viewData.memWbWer === 1 && viewData.memWbRd !== 0, isFwdA || isFwdB ? 'fwd' : 'wb')}
            strokeWidth={viewData.memWbWer === 1 ? 2.2 : 1.3}
            className={viewData.memWbWer === 1 && viewData.memWbRd !== 0 ? 'wire-animated' : ''}
            markerEnd="url(#arr-ok)"
          />
          <circle cx={1440} cy={288} r={3} fill={wireColor(viewData.memWbWer === 1 && viewData.memWbRd !== 0, 'wb')} />
          <path
            d="M 1487 288 L 1487 250"
            fill="none"
            stroke={wireColor(viewData.memWbWer === 1 && viewData.memWbRd !== 0, 'wb')}
            strokeWidth={1.5}
          />
          <path
            d="M 736 694 L 736 234 L 748 234"
            fill="none"
            stroke={wireColor(viewData.forwardA === 1, 'fwd')}
            strokeWidth={viewData.forwardA === 1 ? 2.4 : 1.2}
          />
          <path
            d="M 736 342 L 748 342"
            fill="none"
            stroke={wireColor(viewData.forwardB === 1, 'fwd')}
            strokeWidth={viewData.forwardB === 1 ? 2.4 : 1.2}
          />

          {/* Bus 3 (y=720): PC_branch_EX -> U1 (Mux32 in1) */}
          <path
            d="M 1008 460 L 1054 460 L 1054 720 L 14 720 L 14 278 L 34 278"
            fill="none"
            stroke={wireColor(isFlush, 'flush')}
            strokeWidth={isFlush ? 2.6 : 1.3}
            className={isFlush ? 'wire-animated' : ''}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-idle)'}
          />

          {/* Líneas de control Forwarding_Unit -> MuxA / MuxB */}
          <path
            d="M 780 584 L 780 378"
            fill="none"
            stroke={wireColor(isFwdB, 'fwd')}
            strokeWidth={isFwdB ? 1.8 : 1}
            strokeDasharray="3 3"
          />
          <path
            d="M 772 584 L 772 268"
            fill="none"
            stroke={wireColor(isFwdA, 'fwd')}
            strokeWidth={isFwdA ? 1.8 : 1}
            strokeDasharray="3 3"
          />

          {/* Señales Hazard Detection -> PC / IF_ID / ID_EX */}
          {isStall && (
            <path
              d="M 390 592 L 140 592 L 140 292"
              fill="none"
              stroke="var(--signal-stall)"
              strokeWidth={2.2}
              strokeDasharray="4 3"
              markerEnd="url(#arr-stall)"
            />
          )}

          {/* ==================== BARRERAS DE SEGMENTACIÓN ==================== */}
          {[
            { name: 'IF/ID', x: 304, active: mode === 'pipelined', flush: isFlush, stall: isStall, stageColor: 'var(--stage-if)' },
            { name: 'ID/EX', x: 672, active: mode === 'pipelined', flush: isFlush, stall: isStall, stageColor: 'var(--stage-id)' },
            { name: 'EX/MEM', x: 1072, active: mode === 'pipelined', flush: false, stall: false, stageColor: 'var(--stage-ex)' },
            { name: 'MEM/WB', x: 1322, active: mode === 'pipelined', flush: false, stall: false, stageColor: 'var(--stage-mem)' },
          ].map((bar) => {
            const borderColor = !bar.active
              ? 'var(--border-subtle)'
              : bar.flush
                ? 'var(--signal-flush)'
                : bar.stall
                  ? 'var(--signal-stall)'
                  : bar.stageColor;
            return (
              <g key={bar.name}>
                <rect
                  x={bar.x}
                  y={64}
                  width={30}
                  height={582}
                  rx={4}
                  fill="var(--bg-surface)"
                  stroke={borderColor}
                  strokeWidth={bar.flush || bar.stall ? 2.2 : 1.4}
                  strokeDasharray={!bar.active ? '4 4' : undefined}
                  opacity={!bar.active ? 0.45 : 1}
                />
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
                      height={18}
                      rx={3}
                      fill={bar.flush ? 'var(--signal-flush)' : 'var(--signal-stall)'}
                    />
                    <text
                      x={bar.x + 15}
                      y={77}
                      fontSize={12}
                      fontWeight="700"
                      fill="var(--accent-fg)"
                      textAnchor="middle"
                    >
                      {bar.flush ? 'FLUSH' : 'STALL'}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* ==================== BLOQUES DE HARDWARE ==================== */}
          {/* U1: Mux32 PC */}
          <g
            onMouseEnter={(e) => showTip(e, 'U1', getBlock('U1').title, getBlock('U1').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="34,218 82,232 82,290 34,304"
              fill="var(--bg-elevated)"
              stroke={isFlush ? 'var(--signal-flush)' : 'var(--stage-if)'}
              strokeWidth={1.6}
            />
            <text x={58} y={256} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Mux32
            </text>
            <text x={58} y={274} fontSize={12} fill="var(--stage-if)" textAnchor="middle">
              s={viewData.branchTaken}
            </text>
          </g>

          {/* U2: PC_Register */}
          <g
            onMouseEnter={(e) => showTip(e, 'U2', getBlock('U2').title, getBlock('U2').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={102}
              y={228}
              width={76}
              height={64}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isStall ? 'var(--signal-stall)' : 'var(--stage-if)'}
              strokeWidth={1.8}
            />
            <text x={140} y={247} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              PC_Reg
            </text>
            <text x={140} y={265} fontSize={12} fill="var(--stage-if)" textAnchor="middle">
              {hexShort(viewData.pcIf)}
            </text>
            <text x={140} y={283} fontSize={12} fill={isStall ? 'var(--signal-stall)' : 'var(--text-muted)'} textAnchor="middle">
              en={viewData.pcWrite}
            </text>
          </g>

          {/* U4: Sumador_PC4 */}
          <g
            onMouseEnter={(e) => showTip(e, 'U4', getBlock('U4').title, getBlock('U4').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={102}
              y={102}
              width={76}
              height={52}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.4}
            />
            <text x={140} y={124} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              PC + 4
            </text>
            <text x={140} y={143} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              {hexShort(viewData.pcPlus4)}
            </text>
          </g>

          {/* U3: Instruction_Memory */}
          <g
            onMouseEnter={(e) => showTip(e, 'U3', getBlock('U3').title, getBlock('U3').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={194}
              y={206}
              width={102}
              height={106}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.6}
            />
            <text x={245} y={228} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Instr_Mem
            </text>
            <text x={245} y={248} fontSize={12} fill="var(--text-muted)" textAnchor="middle">
              ROM 1024×32
            </text>
            <text x={245} y={272} fontSize={12} fill="var(--stage-if)" textAnchor="middle">
              {hex32(viewData.instrIf)}
            </text>
            <text x={245} y={295} fontSize={12} fill="var(--signal-ok)" textAnchor="middle">
              {viewData.stageAsm.IF.length > 12 ? viewData.stageAsm.IF.slice(0, 11) + '…' : viewData.stageAsm.IF}
            </text>
          </g>

          {/* U6: CU */}
          <g
            onMouseEnter={(e) => showTip(e, 'U6', getBlock('U6').title, getBlock('U6').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={366}
              y={74}
              width={168}
              height={94}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--stage-id)"
              strokeWidth={1.5}
            />
            <text x={450} y={94} fontSize={12} fontWeight="700" fill="var(--stage-id)" textAnchor="middle">
              CU (Control Unit)
            </text>
            <text x={450} y={115} fontSize={12} fill="var(--text-primary)" textAnchor="middle">
              wer={viewData.cu.wer} wem={viewData.cu.wem} br={viewData.cu.branch}
            </text>
            <text x={450} y={135} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              alu2reg={viewData.cu.alu2reg} src={viewData.cu.alu_src}
            </text>
            <text x={450} y={155} fontSize={12} fill="var(--stage-ex)" textAnchor="middle">
              op={ALU_OP_NAMES[viewData.cu.alu_op] ?? 'ADD'}
            </text>
          </g>

          {/* U7: BancoDeRegistros */}
          <g
            onMouseEnter={(e) => showTip(e, 'U7', getBlock('U7').title, getBlock('U7').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={366}
              y={196}
              width={172}
              height={150}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={viewData.wbBypass ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={452} y={217} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              BancoDeRegistros
            </text>
            <text x={376} y={243} fontSize={12} fill="var(--text-secondary)">
              rs1=x{viewData.rs1Id}
            </text>
            <text x={528} y={243} fontSize={12} fill="var(--stage-id)" textAnchor="end">
              {hexShort(viewData.do1Id)}
            </text>
            <text x={376} y={275} fontSize={12} fill="var(--text-secondary)">
              rs2=x{viewData.rs2Id}
            </text>
            <text x={528} y={275} fontSize={12} fill="var(--stage-id)" textAnchor="end">
              {hexShort(viewData.do2Id)}
            </text>
            <text x={452} y={310} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              WB: x{viewData.memWbRd} (we={viewData.memWbWer})
            </text>
            {viewData.wbBypass && (
              <text x={452} y={332} fontSize={12} fontWeight="700" fill="var(--signal-fwd)" textAnchor="middle">
                BYPASS WB→ID
              </text>
            )}
          </g>

          {/* U8: Mux5 + U9: Sign_Extend */}
          <g
            onMouseEnter={(e) => showTip(e, 'U8', getBlock('U8').title, getBlock('U8').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect x={366} y={382} width={74} height={52} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={403} y={403} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Mux5</text>
            <text x={403} y={422} fontSize={12} fill="var(--stage-id)" textAnchor="middle">imm_rd={viewData.cu.imm_rd}</text>

            <rect x={462} y={380} width={112} height={56} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={518} y={402} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Sign_Extend</text>
            <text x={518} y={423} fontSize={12} fill="var(--signal-ok)" textAnchor="middle">{viewData.immExtId}</text>
          </g>

          {/* U10: Orden_Sign_Extend */}
          <g
            onMouseEnter={(e) => showTip(e, 'U10', getBlock('U10').title, getBlock('U10').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect x={462} y={462} width={122} height={56} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={523} y={484} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Orden_Sign_Ext</text>
            <text x={523} y={505} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">imm_b={viewData.immBId}</text>
          </g>

          {/* U11: Hazard_Detection_Unit */}
          <g
            onMouseEnter={(e) => showTip(e, 'U11', getBlock('U11').title, getBlock('U11').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={390}
              y={554}
              width={228}
              height={76}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isStall ? 'var(--signal-stall)' : 'var(--border-strong)'}
              strokeWidth={isStall ? 2.2 : 1.4}
            />
            <text x={504} y={576} fontSize={12} fontWeight="700" fill={isStall ? 'var(--signal-stall)' : 'var(--text-primary)'} textAnchor="middle">
              Hazard_Detection_Unit
            </text>
            <text x={504} y={597} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              pc_wr={viewData.pcWrite} · if_id_wr={viewData.ifIdWrite}
            </text>
            <text x={504} y={618} fontSize={12} fontWeight="700" fill={isStall ? 'var(--signal-stall)' : 'var(--text-muted)'} textAnchor="middle">
              id_ex_bubble={viewData.idExBubble} {isStall ? '(STALL!)' : ''}
            </text>
          </g>

          {/* U14 / U15 / U16: Mux32_3to1 A & B & alu_src */}
          <g
            onMouseEnter={(e) => showTip(e, 'U14', getBlock('U14').title, getBlock('U14').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="748,192 800,206 800,266 748,280"
              fill="var(--bg-elevated)"
              stroke={isFwdA ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdA ? 2 : 1.4}
            />
            <text x={774} y={232} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">MuxA</text>
            <text x={774} y={250} fontSize={12} fill={isFwdA ? 'var(--signal-fwd)' : 'var(--text-secondary)'} textAnchor="middle">
              {viewData.forwardA.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="748,300 800,314 800,374 748,388"
              fill="var(--bg-elevated)"
              stroke={isFwdB ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdB ? 2 : 1.4}
            />
            <text x={774} y={340} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">MuxB</text>
            <text x={774} y={358} fontSize={12} fill={isFwdB ? 'var(--signal-fwd)' : 'var(--text-secondary)'} textAnchor="middle">
              {viewData.forwardB.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="828,318 876,332 876,386 828,400"
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.4}
            />
            <text x={852} y={354} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">src</text>
            <text x={852} y={373} fontSize={12} fill="var(--stage-ex)" textAnchor="middle">s={viewData.idExAluSrc}</text>
          </g>

          {/* U17: ALU */}
          <g
            onMouseEnter={(e) => showTip(e, 'U17', getBlock('U17').title, getBlock('U17').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="904,208 996,234 996,324 904,350 904,296 926,279 904,262"
              fill="var(--bg-elevated)"
              stroke="var(--stage-ex)"
              strokeWidth={1.8}
            />
            <text x={956} y={256} fontSize={12} fontWeight="700" fill="var(--stage-ex)" textAnchor="middle">
              ALU
            </text>
            <text x={956} y={275} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              {viewData.aluOpName}
            </text>
            <text x={956} y={295} fontSize={12} fill="var(--signal-ok)" textAnchor="middle">
              {hexShort(viewData.aluResEx)}
            </text>
            <text x={956} y={313} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              res0={viewData.aluRes0}
            </text>
          </g>

          {/* U18 / U19 / U20 / U21: Sumador_PC + NOT/Mux1/AND */}
          <g
            onMouseEnter={(e) => showTip(e, 'U18', getBlock('U18').title, getBlock('U18').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect x={904} y={432} width={104} height={56} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={956} y={454} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Sumador_PC</text>
            <text x={956} y={474} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">{hexShort(viewData.pcBranchEx)}</text>

            <rect
              x={904}
              y={514}
              width={152}
              height={62}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isFlush ? 'var(--signal-flush)' : 'var(--border-strong)'}
              strokeWidth={isFlush ? 2.2 : 1.4}
            />
            <text x={980} y={534} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              NOT + Mux1 + AND
            </text>
            <text x={980} y={552} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              br={viewData.idExBranch} neg={viewData.idExBrNeg}
            </text>
            <text x={980} y={569} fontSize={12} fontWeight="700" fill={isFlush ? 'var(--signal-flush)' : 'var(--text-muted)'} textAnchor="middle">
              taken={viewData.branchTaken} {isFlush ? '(FLUSH!)' : ''}
            </text>
          </g>

          {/* U13: Forwarding_Unit */}
          <g
            onMouseEnter={(e) => showTip(e, 'U13', getBlock('U13').title, getBlock('U13').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={742}
              y={584}
              width={156}
              height={64}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isFwdA || isFwdB ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdA || isFwdB ? 2 : 1.4}
            />
            <text x={820} y={604} fontSize={12} fontWeight="700" fill={isFwdA || isFwdB ? 'var(--signal-fwd)' : 'var(--text-primary)'} textAnchor="middle">
              Forwarding_Unit
            </text>
            <text x={820} y={623} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              fwdA={viewData.forwardA.toString(2).padStart(2, '0')} · fwdB={viewData.forwardB.toString(2).padStart(2, '0')}
            </text>
            <text x={820} y={641} fontSize={12} fill="var(--text-muted)" textAnchor="middle">
              rs1=x{viewData.idExRs1} rs2=x{viewData.idExRs2}
            </text>
          </g>

          {/* U23: Data_Memory */}
          <g
            onMouseEnter={(e) => showTip(e, 'U23', getBlock('U23').title, getBlock('U23').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={1142}
              y={230}
              width={140}
              height={132}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={viewData.exMemWem === 1 ? 'var(--stage-mem)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={1212} y={254} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Data_Memory
            </text>
            <text x={1212} y={274} fontSize={12} fill="var(--text-muted)" textAnchor="middle">
              RAM 1024×32
            </text>
            <text x={1212} y={300} fontSize={12} fill="var(--text-secondary)" textAnchor="middle">
              a={hexShort(viewData.exMemAluRes)}
            </text>
            <text x={1212} y={322} fontSize={12} fill="var(--stage-mem)" textAnchor="middle">
              do={hexShort(viewData.memDo)}
            </text>
            <text x={1212} y={346} fontSize={12} fill={viewData.exMemWem === 1 ? 'var(--stage-mem)' : 'var(--text-muted)'} textAnchor="middle">
              we={viewData.exMemWem}
            </text>
          </g>

          {/* U25: Mux32 WB */}
          <g
            onMouseEnter={(e) => showTip(e, 'U25', getBlock('U25').title, getBlock('U25').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="1386,238 1440,254 1440,322 1386,338"
              fill="var(--bg-elevated)"
              stroke={viewData.memWbWer === 1 ? 'var(--stage-wb)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={1413} y={280} fontSize={12} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              MuxWB
            </text>
            <text x={1413} y={300} fontSize={12} fill="var(--stage-wb)" textAnchor="middle">
              s={viewData.memWbAlu2Reg}
            </text>
          </g>

          {/* Badge de valor WB (colocado encima del bus y=288 sin traslape) */}
          <g>
            <rect
              x={1442}
              y={210}
              width={90}
              height={40}
              rx={4}
              fill="var(--bg-surface)"
              stroke={viewData.memWbWer === 1 && viewData.memWbRd !== 0 ? 'var(--stage-wb)' : 'var(--border-subtle)'}
              strokeWidth={1.1}
            />
            <text x={1487} y={226} fontSize={12} fill="var(--text-muted)" textAnchor="middle">
              wb_data
            </text>
            <text x={1487} y={243} fontSize={12} fontWeight="700" fill="var(--stage-wb)" textAnchor="middle">
              {hexShort(viewData.wbData)}
            </text>
          </g>

          {/* Etiquetas en cápsula opaca sobre los 3 buses inferiores (sin traslape) */}
          <g>
            <rect x={834} y={657} width={210} height={20} rx={3} fill="var(--bg-surface)" stroke="var(--border-subtle)" strokeWidth={0.8} />
            <text x={939} y={671} fontSize={12} fill="var(--signal-fwd)" textAnchor="middle">
              alu_res_MEM ({hexShort(viewData.exMemAluRes)})
            </text>
          </g>
          <g>
            <rect x={1124} y={683} width={224} height={20} rx={3} fill="var(--bg-surface)" stroke="var(--border-subtle)" strokeWidth={0.8} />
            <text x={1236} y={697} fontSize={12} fill="var(--stage-wb)" textAnchor="middle">
              wb_data ({hexShort(viewData.wbData)}) → x{viewData.memWbRd}
            </text>
          </g>
          <g>
            <rect x={444} y={709} width={220} height={20} rx={3} fill="var(--bg-surface)" stroke="var(--border-subtle)" strokeWidth={0.8} />
            <text x={554} y={723} fontSize={12} fill={isFlush ? 'var(--signal-flush)' : 'var(--text-secondary)'} textAnchor="middle">
              PC_branch_EX ({hexShort(viewData.pcBranchEx)})
            </text>
          </g>
        </svg>

        {/* Tooltip flotante */}
        {tooltip && (
          <div
            className="pointer-events-none absolute z-30 max-w-xs rounded-md border px-3 py-2 text-xs shadow-2xl"
            style={{
              left: Math.max(8, Math.min(tooltip.x, tooltip.containerW - 296)),
              top:
                tooltip.y > tooltip.containerH - 145
                  ? Math.max(12, tooltip.y - 135)
                  : Math.max(12, tooltip.y),
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-active)',
              color: 'var(--text-primary)',
              opacity: tipEntered ? 1 : 0,
              transform: reduceMotion || tipEntered ? 'scale(1)' : 'scale(0.96)',
              transformOrigin: 'top left',
              transition: 'transform 140ms var(--ease-out), opacity 140ms var(--ease-out)',
            }}
          >
            <div className="font-mono-tech text-xs font-bold" style={{ color: 'var(--accent)' }}>
              {tooltip.title}
            </div>
            <div className="font-mono-tech mt-1 space-y-0.5 text-xs tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              {tooltip.lines.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
