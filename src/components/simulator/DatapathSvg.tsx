import React, { useMemo, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { PipelineSnapshot } from '../../core/simulator/pipelineSim';
import { SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { u32 } from '../../core/isa/formats';
import { decodeControlUnit, executeAlu, computeBranchOffset, computeSignExtend, ALU_OP_NAMES } from '../../core/simulator/hardware';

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

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.max(0.55, Math.min(2.4, Math.round(z * factor * 100) / 100)));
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

  // Derivar datos unificados para Monociclo o Segmentado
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
        ifBubble: pipeSnap.halted,
        idBubble: pipeSnap.ifId.isBubble,
        exBubble: pipeSnap.idEx.isBubble,
        memBubble: pipeSnap.exMem.isBubble,
        wbBubble: pipeSnap.memWb.isBubble,
      };
    }

    // Monociclo: derivar señales combinacionales reales de la instrucción actual en singleSnap.pc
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
    const branchTaken: 0 | 1 = ((condBit & cu.branch) === 1 ? 1 : 0);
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

  const wireColor = (active: boolean, kind: 'normal' | 'fwd' | 'stall' | 'flush' = 'normal') => {
    if (!active) return 'var(--signal-wire-idle)';
    if (kind === 'flush') return 'var(--signal-flush)';
    if (kind === 'stall') return 'var(--signal-stall)';
    if (kind === 'fwd') return 'var(--signal-fwd)';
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

  return (
    <div
      className="datapath-wrap relative flex h-full w-full flex-col overflow-hidden rounded border"
      style={{
        backgroundColor: 'var(--bg-editor)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Barra superior del esquemático: leyenda + Pan/Zoom */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="font-mono-tech flex flex-wrap items-center gap-2">
          <span className="font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Datapath {mode === 'pipelined' ? 'Segmentado (Top.vhd)' : 'Monociclo'}
          </span>
          <span className="flex items-center gap-1" style={{ color: 'var(--signal-ok)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-ok)' }} />
            Activo
          </span>
          <span className="flex items-center gap-1" style={{ color: 'var(--signal-fwd)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-fwd)' }} />
            Forwarding
          </span>
          <span className="flex items-center gap-1" style={{ color: 'var(--signal-stall)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-stall)' }} />
            Load-Use Stall
          </span>
          <span className="flex items-center gap-1" style={{ color: 'var(--signal-flush)' }}>
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--signal-flush)' }} />
            Branch Flush
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Math.round((z - 0.15) * 100) / 100))}
            className="rounded border p-1 hover:opacity-80"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            title="Alejar"
            aria-label="Alejar zoom"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="font-mono-tech w-11 text-center text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Math.round((z + 0.15) * 100) / 100))}
            className="rounded border p-1 hover:opacity-80"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            title="Acercar"
            aria-label="Acercar zoom"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] hover:opacity-80"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)', color: 'var(--text-primary)' }}
            title="Restablecer vista"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Reset Vista</span>
          </button>
        </div>
      </div>

      {/* Lienzo SVG interactivo */}
      <div
        className={`relative min-h-0 flex-1 overflow-hidden ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <svg
          viewBox="0 0 1560 760"
          className="h-full w-full select-none"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            fontFamily: "'JetBrains Mono', monospace",
          }}
        >
          <defs>
            <marker id="arr-ok" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="var(--signal-ok)" />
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

          {/* Cabeceras de las 5 Etapas */}
          {[
            { name: '1. IF · Fetch', x: 20, w: 274, asm: viewData.stageAsm.IF, bubble: viewData.ifBubble },
            { name: '2. ID · Decode', x: 350, w: 316, asm: viewData.stageAsm.ID, bubble: viewData.idBubble },
            { name: '3. EX · Execute', x: 726, w: 342, asm: viewData.stageAsm.EX, bubble: viewData.exBubble },
            { name: '4. MEM · Memory', x: 1128, w: 192, asm: viewData.stageAsm.MEM, bubble: viewData.memBubble },
            { name: '5. WB · Write-Back', x: 1380, w: 160, asm: viewData.stageAsm.WB, bubble: viewData.wbBubble },
          ].map((st) => (
            <g key={st.name}>
              <rect
                x={st.x}
                y={10}
                width={st.w}
                height={44}
                rx={4}
                fill="var(--bg-surface)"
                stroke={st.bubble ? 'var(--border-subtle)' : 'var(--border-strong)'}
                strokeWidth={1}
              />
              <text x={st.x + 10} y={26} fontSize={11} fontWeight="700" fill="var(--accent)">
                {st.name}
              </text>
              <text
                x={st.x + 10}
                y={44}
                fontSize={10.5}
                fill={st.bubble ? 'var(--text-muted)' : 'var(--text-primary)'}
              >
                {st.asm.length > 26 ? st.asm.slice(0, 25) + '…' : st.asm}
              </text>
            </g>
          ))}

          {/* ==================== CABLES / BUSES ORTOGONALES ==================== */}
          {/* U1 -> U2 (next_PC -> PC_Register) */}
          <path
            d="M 76 265 L 102 265"
            fill="none"
            stroke={wireColor(!isStall, isFlush ? 'flush' : 'normal')}
            strokeWidth={2.5}
            className={!isStall ? 'wire-animated' : ''}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-ok)'}
          />
          {/* U2 -> U3 y U2 -> U4 */}
          <path
            d="M 178 265 L 202 265"
            fill="none"
            stroke={wireColor(!viewData.ifBubble)}
            strokeWidth={2.5}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-ok)"
          />
          <path
            d="M 190 265 L 190 135 L 178 135"
            fill="none"
            stroke="none"
          />
          <path
            d="M 190 265 L 190 78 L 140 78 L 140 110"
            fill="none"
            stroke={wireColor(!viewData.ifBubble)}
            strokeWidth={1.8}
          />
          {/* U4 (PC+4) -> U1 (in0) */}
          <path
            d="M 102 135 L 24 135 L 24 248 L 40 248"
            fill="none"
            stroke={wireColor(!isFlush)}
            strokeWidth={1.8}
            markerEnd="url(#arr-ok)"
          />
          {/* U3 -> IF/ID */}
          <path
            d="M 290 265 L 306 265"
            fill="none"
            stroke={wireColor(!viewData.ifBubble, isFlush ? 'flush' : isStall ? 'stall' : 'normal')}
            strokeWidth={2.5}
            className={!viewData.ifBubble ? 'wire-animated' : ''}
          />
          {/* PC_IF -> IF/ID */}
          <path d="M 190 185 L 306 185" fill="none" stroke={wireColor(!viewData.ifBubble)} strokeWidth={1.5} />

          {/* IF/ID -> CU, RegFile, Mux5, Orden_Sign_Extend, Hazard */}
          <path d="M 336 125 L 370 125" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={2} />
          <path d="M 336 250 L 370 250" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={2} />
          <path d="M 336 295 L 370 295" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={2} />
          <path d="M 352 295 L 352 413 L 370 413" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.6} />
          <path d="M 352 413 L 352 495 L 470 495" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.6} />
          <path d="M 438 413 L 470 413" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.8} />

          {/* ID -> ID/EX */}
          <path d="M 486 125 L 680 125" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.8} />
          <path d="M 510 245 L 680 245" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={2.2} />
          <path d="M 510 315 L 680 315" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={2.2} />
          <path d="M 574 413 L 680 413" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.8} />
          <path d="M 574 495 L 680 495" fill="none" stroke={wireColor(!viewData.idBubble)} strokeWidth={1.8} />

          {/* ID/EX -> EX */}
          <path d="M 710 220 L 755 220" fill="none" stroke={wireColor(!viewData.exBubble)} strokeWidth={2.2} />
          <path d="M 710 330 L 755 330" fill="none" stroke={wireColor(!viewData.exBubble)} strokeWidth={2.2} />
          <path d="M 710 413 L 822 413 L 822 378 L 838 378" fill="none" stroke={wireColor(!viewData.exBubble)} strokeWidth={1.8} />
          <path d="M 710 465 L 912 465" fill="none" stroke={wireColor(!viewData.exBubble)} strokeWidth={1.8} />
          {/* Mux A -> ALU */}
          <path
            d="M 803 238 L 912 238"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdA ? 'fwd' : 'normal')}
            strokeWidth={2.5}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd={isFwdA ? 'url(#arr-fwd)' : 'url(#arr-ok)'}
          />
          {/* Mux B -> Mux alu_src y hacia EX/MEM.do2 */}
          <path
            d="M 803 348 L 838 348"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB ? 'fwd' : 'normal')}
            strokeWidth={2.2}
          />
          <path
            d="M 818 348 L 818 408 L 1082 408"
            fill="none"
            stroke={wireColor(viewData.cu.wem === 1 || !viewData.exBubble, isFwdB ? 'fwd' : 'normal')}
            strokeWidth={1.6}
          />
          {/* Mux alu_src -> ALU */}
          <path
            d="M 878 364 L 896 364 L 896 310 L 912 310"
            fill="none"
            stroke={wireColor(!viewData.exBubble, isFwdB && viewData.idExAluSrc === 0 ? 'fwd' : 'normal')}
            strokeWidth={2.5}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd={isFwdB && viewData.idExAluSrc === 0 ? 'url(#arr-fwd)' : 'url(#arr-ok)'}
          />

          {/* ALU -> EX/MEM */}
          <path
            d="M 998 270 L 1082 270"
            fill="none"
            stroke={wireColor(!viewData.exBubble)}
            strokeWidth={2.5}
            className={!viewData.exBubble ? 'wire-animated' : ''}
            markerEnd="url(#arr-ok)"
          />
          {/* ALU alu_res0 -> Branch logic */}
          <path
            d="M 955 346 L 955 520"
            fill="none"
            stroke={wireColor(viewData.idExBranch === 1, isFlush ? 'flush' : 'normal')}
            strokeWidth={1.8}
          />

          {/* EX/MEM -> Data_Memory & MEM/WB */}
          <path d="M 1112 270 L 1156 270" fill="none" stroke={wireColor(!viewData.memBubble)} strokeWidth={2.5} />
          <path d="M 1112 336 L 1156 336" fill="none" stroke={wireColor(viewData.exMemWem === 1)} strokeWidth={2} />
          <path d="M 1134 270 L 1134 205 L 1334 205" fill="none" stroke={wireColor(!viewData.memBubble)} strokeWidth={2} />
          <path d="M 1288 300 L 1334 300" fill="none" stroke={wireColor(!viewData.memBubble)} strokeWidth={2.2} />

          {/* MEM/WB -> Mux WB */}
          <path d="M 1364 268 L 1406 268" fill="none" stroke={wireColor(!viewData.wbBubble)} strokeWidth={2.2} />
          <path d="M 1364 316 L 1406 316" fill="none" stroke={wireColor(!viewData.wbBubble)} strokeWidth={2.2} />

          {/* ---- BUSES DE RETORNO DEDICADOS (parte inferior, cero cruces) ---- */}
          {/* Bus 1 (y=680): Forwarding EX/MEM.alu_res -> Mux32_3to1 A & B */}
          <path
            d="M 1134 270 L 1134 680 L 736 680 L 736 258 L 755 258"
            fill="none"
            stroke={wireColor(viewData.forwardA === 2 || viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardA === 2 || viewData.forwardB === 2 ? 2.5 : 1.4}
            className={viewData.forwardA === 2 || viewData.forwardB === 2 ? 'wire-animated' : ''}
            markerEnd={viewData.forwardA === 2 ? 'url(#arr-fwd)' : undefined}
          />
          <path
            d="M 736 368 L 755 368"
            fill="none"
            stroke={wireColor(viewData.forwardB === 2, 'fwd')}
            strokeWidth={viewData.forwardB === 2 ? 2.5 : 1.4}
          />

          {/* Bus 2 (y=706): Write-Back wb_data -> BancoDeRegistros & Forwarding MEM/WB */}
          <path
            d="M 1450 292 L 1516 292 L 1516 706 L 356 706 L 356 325 L 370 325"
            fill="none"
            stroke={wireColor(viewData.memWbWer === 1 && viewData.memWbRd !== 0, isFwdA || isFwdB ? 'fwd' : 'normal')}
            strokeWidth={viewData.memWbWer === 1 ? 2.2 : 1.4}
            className={viewData.memWbWer === 1 && viewData.memWbRd !== 0 ? 'wire-animated' : ''}
            markerEnd="url(#arr-ok)"
          />
          <path
            d="M 744 706 L 744 238 L 755 238"
            fill="none"
            stroke={wireColor(viewData.forwardA === 1, 'fwd')}
            strokeWidth={viewData.forwardA === 1 ? 2.4 : 1.2}
          />
          <path
            d="M 744 348 L 755 348"
            fill="none"
            stroke={wireColor(viewData.forwardB === 1, 'fwd')}
            strokeWidth={viewData.forwardB === 1 ? 2.4 : 1.2}
          />

          {/* Bus 3 (y=732): PC_branch_EX -> U1 (Mux32 in1) */}
          <path
            d="M 1004 466 L 1066 466 L 1066 732 L 14 732 L 14 282 L 40 282"
            fill="none"
            stroke={wireColor(isFlush, 'flush')}
            strokeWidth={isFlush ? 2.8 : 1.4}
            className={isFlush ? 'wire-animated' : ''}
            markerEnd={isFlush ? 'url(#arr-flush)' : 'url(#arr-idle)'}
          />

          {/* Señales Hazard Detection -> PC / IF_ID / ID_EX */}
          {isStall && (
            <path
              d="M 410 600 L 140 600 L 140 294"
              fill="none"
              stroke="var(--signal-stall)"
              strokeWidth={2.2}
              strokeDasharray="4 3"
              markerEnd="url(#arr-stall)"
            />
          )}

          {/* ==================== BARRERAS DE SEGMENTACIÓN ==================== */}
          {[
            { name: 'IF/ID', x: 306, active: mode === 'pipelined', flush: isFlush, stall: isStall },
            { name: 'ID/EX', x: 680, active: mode === 'pipelined', flush: isFlush, stall: isStall },
            { name: 'EX/MEM', x: 1082, active: mode === 'pipelined', flush: false, stall: false },
            { name: 'MEM/WB', x: 1334, active: mode === 'pipelined', flush: false, stall: false },
          ].map((bar) => {
            const borderColor = !bar.active
              ? 'var(--border-subtle)'
              : bar.flush
                ? 'var(--signal-flush)'
                : bar.stall
                  ? 'var(--signal-stall)'
                  : 'var(--accent)';
            return (
              <g key={bar.name}>
                <rect
                  x={bar.x}
                  y={66}
                  width={30}
                  height={600}
                  rx={4}
                  fill="var(--bg-surface)"
                  stroke={borderColor}
                  strokeWidth={bar.flush || bar.stall ? 2.4 : 1.4}
                  strokeDasharray={!bar.active ? '4 4' : undefined}
                  opacity={!bar.active ? 0.45 : 1}
                />
                <text
                  x={bar.x + 15}
                  y={366}
                  fontSize={12}
                  fontWeight="700"
                  fill={borderColor}
                  textAnchor="middle"
                  transform={`rotate(-90 ${bar.x + 15} 366)`}
                >
                  {bar.active ? bar.name : `${bar.name} (BYPASS)`}
                </text>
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
              points="40,226 76,238 76,292 40,304"
              fill="var(--bg-elevated)"
              stroke={isFlush ? 'var(--signal-flush)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={58} y={260} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Mux32
            </text>
            <text x={58} y={276} fontSize={9} fill="var(--accent)" textAnchor="middle">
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
              y={236}
              width={76}
              height={58}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isStall ? 'var(--signal-stall)' : 'var(--accent)'}
              strokeWidth={1.8}
            />
            <text x={140} y={254} fontSize={10.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              PC_Reg
            </text>
            <text x={140} y={271} fontSize={10} fill="var(--signal-ok)" textAnchor="middle">
              {hexShort(viewData.pcIf)}
            </text>
            <text x={140} y={286} fontSize={8.5} fill={isStall ? 'var(--signal-stall)' : 'var(--text-muted)'} textAnchor="middle">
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
              y={110}
              width={76}
              height={50}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.4}
            />
            <text x={140} y={130} fontSize={10} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              PC + 4
            </text>
            <text x={140} y={147} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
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
              x={198}
              y={214}
              width={96}
              height={102}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.6}
            />
            <text x={246} y={236} fontSize={10} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Instr_Mem
            </text>
            <text x={246} y={252} fontSize={9} fill="var(--text-muted)" textAnchor="middle">
              ROM 1024×32
            </text>
            <text x={246} y={276} fontSize={9.5} fill="var(--accent)" textAnchor="middle">
              {hex32(viewData.instrIf)}
            </text>
            <text x={246} y={298} fontSize={8.2} fill="var(--signal-ok)" textAnchor="middle">
              {viewData.stageAsm.IF.length > 17 ? viewData.stageAsm.IF.slice(0, 16) + '…' : viewData.stageAsm.IF}
            </text>
          </g>

          {/* U6: CU */}
          <g
            onMouseEnter={(e) => showTip(e, 'U6', getBlock('U6').title, getBlock('U6').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={370}
              y={80}
              width={140}
              height={90}
              rx={4}
              fill="var(--bg-elevated)"
              stroke="var(--accent)"
              strokeWidth={1.5}
            />
            <text x={440} y={98} fontSize={10.5} fontWeight="700" fill="var(--accent)" textAnchor="middle">
              CU (Control Unit)
            </text>
            <text x={440} y={118} fontSize={9.5} fill="var(--text-primary)" textAnchor="middle">
              wer={viewData.cu.wer} wem={viewData.cu.wem} br={viewData.cu.branch}
            </text>
            <text x={440} y={135} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
              alu2reg={viewData.cu.alu2reg} src={viewData.cu.alu_src}
            </text>
            <text x={440} y={154} fontSize={9.5} fill="var(--signal-ok)" textAnchor="middle">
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
              x={370}
              y={204}
              width={140}
              height={146}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={viewData.wbBypass ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={440} y={224} fontSize={10} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              BancoDeRegistros
            </text>
            <text x={380} y={248} fontSize={9.5} fill="var(--text-secondary)">
              rs1=x{viewData.rs1Id}
            </text>
            <text x={500} y={248} fontSize={9.5} fill="var(--signal-ok)" textAnchor="end">
              {hexShort(viewData.do1Id)}
            </text>
            <text x={380} y={280} fontSize={9.5} fill="var(--text-secondary)">
              rs2=x{viewData.rs2Id}
            </text>
            <text x={500} y={280} fontSize={9.5} fill="var(--signal-ok)" textAnchor="end">
              {hexShort(viewData.do2Id)}
            </text>
            <text x={440} y={316} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
              WB: x{viewData.memWbRd} (we={viewData.memWbWer})
            </text>
            {viewData.wbBypass && (
              <text x={440} y={336} fontSize={9} fontWeight="700" fill="var(--signal-fwd)" textAnchor="middle">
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
            <rect x={370} y={388} width={68} height={48} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={404} y={408} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Mux5</text>
            <text x={404} y={424} fontSize={9} fill="var(--accent)" textAnchor="middle">imm_rd={viewData.cu.imm_rd}</text>

            <rect x={470} y={386} width={104} height={54} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={522} y={406} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Sign_Extend</text>
            <text x={522} y={426} fontSize={9.5} fill="var(--signal-ok)" textAnchor="middle">{viewData.immExtId}</text>
          </g>

          {/* U10: Orden_Sign_Extend */}
          <g
            onMouseEnter={(e) => showTip(e, 'U10', getBlock('U10').title, getBlock('U10').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect x={470} y={466} width={104} height={54} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={522} y={486} fontSize={9} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Orden_Sign_Ext</text>
            <text x={522} y={506} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">imm_b={viewData.immBId}</text>
          </g>

          {/* U11: Hazard_Detection_Unit */}
          <g
            onMouseEnter={(e) => showTip(e, 'U11', getBlock('U11').title, getBlock('U11').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect
              x={410}
              y={562}
              width={196}
              height={74}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isStall ? 'var(--signal-stall)' : 'var(--border-strong)'}
              strokeWidth={isStall ? 2.2 : 1.4}
            />
            <text x={508} y={582} fontSize={10} fontWeight="700" fill={isStall ? 'var(--signal-stall)' : 'var(--text-primary)'} textAnchor="middle">
              Hazard_Detection_Unit
            </text>
            <text x={508} y={602} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
              pc_wr={viewData.pcWrite} · if_id_wr={viewData.ifIdWrite}
            </text>
            <text x={508} y={622} fontSize={9.5} fontWeight="700" fill={isStall ? 'var(--signal-stall)' : 'var(--text-muted)'} textAnchor="middle">
              id_ex_bubble={viewData.idExBubble} {isStall ? '(STALL!)' : ''}
            </text>
          </g>

          {/* U14 / U15: Mux32_3to1 A & B */}
          <g
            onMouseEnter={(e) => showTip(e, 'U14', getBlock('U14').title, getBlock('U14').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="755,196 803,210 803,270 755,284"
              fill="var(--bg-elevated)"
              stroke={isFwdA ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdA ? 2 : 1.4}
            />
            <text x={779} y={236} fontSize={9} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">MuxA</text>
            <text x={779} y={252} fontSize={9} fill={isFwdA ? 'var(--signal-fwd)' : 'var(--text-secondary)'} textAnchor="middle">
              {viewData.forwardA.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="755,306 803,320 803,380 755,394"
              fill="var(--bg-elevated)"
              stroke={isFwdB ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdB ? 2 : 1.4}
            />
            <text x={779} y={346} fontSize={9} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">MuxB</text>
            <text x={779} y={362} fontSize={9} fill={isFwdB ? 'var(--signal-fwd)' : 'var(--text-secondary)'} textAnchor="middle">
              {viewData.forwardB.toString(2).padStart(2, '0')}
            </text>

            <polygon
              points="838,326 878,338 878,390 838,402"
              fill="var(--bg-elevated)"
              stroke="var(--border-strong)"
              strokeWidth={1.4}
            />
            <text x={858} y={360} fontSize={8.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">src</text>
            <text x={858} y={376} fontSize={9} fill="var(--accent)" textAnchor="middle">s={viewData.idExAluSrc}</text>
          </g>

          {/* U17: ALU */}
          <g
            onMouseEnter={(e) => showTip(e, 'U17', getBlock('U17').title, getBlock('U17').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <polygon
              points="912,216 998,242 998,324 912,350 912,298 932,283 912,268"
              fill="var(--bg-elevated)"
              stroke="var(--accent)"
              strokeWidth={1.8}
            />
            <text x={960} y={262} fontSize={11} fontWeight="700" fill="var(--accent)" textAnchor="middle">
              ALU
            </text>
            <text x={960} y={280} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              {viewData.aluOpName}
            </text>
            <text x={960} y={300} fontSize={9.5} fill="var(--signal-ok)" textAnchor="middle">
              {hexShort(viewData.aluResEx)}
            </text>
            <text x={960} y={316} fontSize={8.5} fill="var(--text-secondary)" textAnchor="middle">
              res0={viewData.aluRes0}
            </text>
          </g>

          {/* U18 / U19 / U20 / U21: Sumador_PC + NOT/Mux1/AND */}
          <g
            onMouseEnter={(e) => showTip(e, 'U18', getBlock('U18').title, getBlock('U18').lines)}
            onMouseLeave={hideTip}
            className="cursor-pointer"
          >
            <rect x={912} y={438} width={92} height={56} rx={4} fill="var(--bg-elevated)" stroke="var(--border-strong)" strokeWidth={1.4} />
            <text x={958} y={458} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">Sumador_PC</text>
            <text x={958} y={478} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">{hexShort(viewData.pcBranchEx)}</text>

            <rect
              x={912}
              y={520}
              width={142}
              height={58}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isFlush ? 'var(--signal-flush)' : 'var(--border-strong)'}
              strokeWidth={isFlush ? 2.2 : 1.4}
            />
            <text x={983} y={539} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              NOT + Mux1 + AND
            </text>
            <text x={983} y={556} fontSize={9} fill="var(--text-secondary)" textAnchor="middle">
              br={viewData.idExBranch} neg={viewData.idExBrNeg}
            </text>
            <text x={983} y={571} fontSize={9.5} fontWeight="700" fill={isFlush ? 'var(--signal-flush)' : 'var(--text-muted)'} textAnchor="middle">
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
              x={755}
              y={590}
              width={142}
              height={64}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={isFwdA || isFwdB ? 'var(--signal-fwd)' : 'var(--border-strong)'}
              strokeWidth={isFwdA || isFwdB ? 2 : 1.4}
            />
            <text x={826} y={610} fontSize={9.5} fontWeight="700" fill={isFwdA || isFwdB ? 'var(--signal-fwd)' : 'var(--text-primary)'} textAnchor="middle">
              Forwarding_Unit
            </text>
            <text x={826} y={628} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
              fwdA={viewData.forwardA.toString(2).padStart(2, '0')} · fwdB={viewData.forwardB.toString(2).padStart(2, '0')}
            </text>
            <text x={826} y={644} fontSize={8.5} fill="var(--text-muted)" textAnchor="middle">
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
              x={1156}
              y={236}
              width={132}
              height={128}
              rx={4}
              fill="var(--bg-elevated)"
              stroke={viewData.exMemWem === 1 ? 'var(--accent)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={1222} y={260} fontSize={10.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              Data_Memory
            </text>
            <text x={1222} y={278} fontSize={9} fill="var(--text-muted)" textAnchor="middle">
              RAM 1024×32
            </text>
            <text x={1222} y={304} fontSize={9.5} fill="var(--text-secondary)" textAnchor="middle">
              a={hexShort(viewData.exMemAluRes)}
            </text>
            <text x={1222} y={324} fontSize={9.5} fill="var(--signal-ok)" textAnchor="middle">
              do={hexShort(viewData.memDo)}
            </text>
            <text x={1222} y={346} fontSize={9} fill={viewData.exMemWem === 1 ? 'var(--accent)' : 'var(--text-muted)'} textAnchor="middle">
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
              points="1406,246 1450,260 1450,324 1406,338"
              fill="var(--bg-elevated)"
              stroke={viewData.memWbWer === 1 ? 'var(--signal-ok)' : 'var(--border-strong)'}
              strokeWidth={1.6}
            />
            <text x={1428} y={284} fontSize={9.5} fontWeight="700" fill="var(--text-primary)" textAnchor="middle">
              MuxWB
            </text>
            <text x={1428} y={302} fontSize={9} fill="var(--accent)" textAnchor="middle">
              s={viewData.memWbAlu2Reg}
            </text>
          </g>

          {/* Badge de valor WB */}
          <g>
            <rect
              x={1458}
              y={260}
              width={86}
              height={32}
              rx={3}
              fill="var(--bg-surface)"
              stroke="var(--border-subtle)"
            />
            <text x={1501} y={273} fontSize={8.5} fill="var(--text-muted)" textAnchor="middle">
              wb_data
            </text>
            <text x={1501} y={286} fontSize={9.5} fontWeight="700" fill="var(--signal-ok)" textAnchor="middle">
              {hexShort(viewData.wbData)}
            </text>
          </g>

          {/* Etiquetas discretas de los 3 buses inferiores */}
          <text x={920} y={675} fontSize={8.5} fill="var(--signal-fwd)">
            alu_res_MEM ({hexShort(viewData.exMemAluRes)})
          </text>
          <text x={920} y={702} fontSize={8.5} fill="var(--signal-ok)">
            wb_data ({hexShort(viewData.wbData)}) → rd=x{viewData.memWbRd}
          </text>
          <text x={520} y={728} fontSize={8.5} fill={isFlush ? 'var(--signal-flush)' : 'var(--text-muted)'}>
            PC_branch_EX ({hexShort(viewData.pcBranchEx)})
          </text>
        </svg>

        {/* Tooltip flotante */}
        {tooltip && (
          <div
            className="pointer-events-none absolute z-30 max-w-xs rounded border px-3 py-2 text-[11px] shadow-xl"
            style={{
              left: Math.max(8, Math.min(tooltip.x, tooltip.containerW - 280)),
              top:
                tooltip.y > tooltip.containerH - 135
                  ? Math.max(40, tooltip.y - 125)
                  : Math.max(40, tooltip.y),
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--accent)',
              color: 'var(--text-primary)',
            }}
          >
            <div className="font-mono-tech font-bold" style={{ color: 'var(--accent)' }}>
              {tooltip.title}
            </div>
            <div className="font-mono-tech mt-1 space-y-0.5 text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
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
