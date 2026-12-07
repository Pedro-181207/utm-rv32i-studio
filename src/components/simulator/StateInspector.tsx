import React, { useMemo, useState } from 'react';
import { VariableMeta } from '../../core/ir';
import { s32, u32 } from '../../core/isa/formats';
import { ABI_REG_NAMES } from '../../core/isa/rv32iSpec';
import { ALU_OP_NAMES, decodeControlUnit, computeBranchOffset, computeSignExtend, executeAlu } from '../../core/simulator/hardware';
import { PipelineSnapshot } from '../../core/simulator/pipelineSim';
import { SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { SimMode } from './DatapathSvg';
import { SegmentedControl } from '../ui/SegmentedControl';

type NumDisplay = 'hex' | 'dec' | 'signed';
type RegFilter = 'all' | 'modified';
type InspectorTab = 'regs' | 'ram' | 'signals';

interface Props {
  mode: SimMode;
  pipeSnap: PipelineSnapshot;
  singleSnap: SingleCycleSnapshot;
  regs: Uint32Array;
  ram: Uint32Array;
  lastRegWritten: number | null;
  lastRamWordWritten: number | null;
  variables?: VariableMeta[];
}

function fmtVal(val: number, fmt: NumDisplay): string {
  const u = u32(val);
  if (fmt === 'hex') return '0x' + u.toString(16).toUpperCase().padStart(8, '0');
  if (fmt === 'signed') return String(s32(u));
  return String(u);
}

function hexShort(val: number): string {
  const u = u32(val);
  if (u <= 0xffff) return '0x' + u.toString(16).toUpperCase().padStart(4, '0');
  return '0x' + u.toString(16).toUpperCase().padStart(8, '0');
}

export const StateInspector: React.FC<Props> = ({
  mode,
  pipeSnap,
  singleSnap,
  regs,
  ram,
  lastRegWritten,
  lastRamWordWritten,
  variables,
}) => {
  const [tab, setTab] = useState<InspectorTab>('regs');
  const [regFilter, setRegFilter] = useState<RegFilter>('all');
  const [fmt, setFmt] = useState<NumDisplay>('hex');
  const [showAllRam, setShowAllRam] = useState(false);

  const activeCycle = mode === 'pipelined' ? pipeSnap.cycle : singleSnap.cycle;

  const varByWordIdx = useMemo(() => {
    const map = new Map<number, string>();
    if (variables) {
      for (const v of variables) {
        const baseIdx = v.address >>> 2;
        if (v.isArray) {
          for (let k = 0; k < v.size; k++) map.set(baseIdx + k, `${v.name}[${k}]`);
        } else {
          map.set(baseIdx, v.name);
        }
      }
    }
    return map;
  }, [variables]);

  const modifiedRegIndices = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < 32; i++) {
      if (regs[i] !== 0 || lastRegWritten === i) {
        out.push(i);
      }
    }
    return out;
  }, [regs, lastRegWritten]);

  const visibleRegIndices = useMemo(() => {
    if (regFilter === 'all') return Array.from({ length: 32 }, (_, i) => i);
    return modifiedRegIndices;
  }, [regFilter, modifiedRegIndices]);

  const ramEntries = useMemo(() => {
    const entries: number[] = [];
    for (let i = 0; i < ram.length; i++) {
      if (showAllRam) {
        if (i < 64) entries.push(i);
      } else if (ram[i] !== 0 || i === lastRamWordWritten || varByWordIdx.has(i) || i < 12) {
        entries.push(i);
      }
    }
    return entries;
  }, [ram, showAllRam, lastRamWordWritten, varByWordIdx]);

  const signalGroups = useMemo(() => {
    if (mode === 'pipelined') {
      const s = pipeSnap.signals;
      return [
        {
          title: 'Control Unit (ID)',
          items: [
            { name: 'wer / wem', val: `${s.cu.wer} / ${s.cu.wem}`, active: s.cu.wer === 1 || s.cu.wem === 1, color: 'var(--stage-id)' },
            { name: 'alu2reg / src', val: `${s.cu.alu2reg} / ${s.cu.alu_src}`, active: s.cu.alu2reg === 1 || s.cu.alu_src === 1, color: 'var(--stage-id)' },
            { name: 'branch / neg', val: `${s.cu.branch} / ${s.cu.br_neg}`, active: s.cu.branch === 1, color: 'var(--stage-ex)' },
            { name: 'alu_op', val: ALU_OP_NAMES[s.cu.alu_op] ?? String(s.cu.alu_op), active: true, color: 'var(--stage-ex)' },
          ],
        },
        {
          title: 'Riesgos & Forwarding',
          items: [
            { name: 'pc_write', val: String(s.pc_write), active: s.pc_write === 0, color: 'var(--signal-stall)' },
            { name: 'if_id_write', val: String(s.if_id_write), active: s.if_id_write === 0, color: 'var(--signal-stall)' },
            { name: 'id_ex_bubble', val: String(s.id_ex_bubble), active: s.id_ex_bubble === 1, color: 'var(--signal-stall)' },
            { name: 'branch_taken', val: String(s.branch_taken), active: s.branch_taken === 1, color: 'var(--signal-flush)' },
            { name: 'forward_a', val: s.forward_a.toString(2).padStart(2, '0'), active: s.forward_a !== 0, color: 'var(--signal-fwd)' },
            { name: 'forward_b', val: s.forward_b.toString(2).padStart(2, '0'), active: s.forward_b !== 0, color: 'var(--signal-fwd)' },
            { name: 'wb_bypass', val: s.wb_bypass_rs1 || s.wb_bypass_rs2 ? '1' : '0', active: s.wb_bypass_rs1 || s.wb_bypass_rs2, color: 'var(--signal-fwd)' },
          ],
        },
        {
          title: 'Buses Datapath',
          items: [
            { name: 'PC_IF', val: hexShort(s.pc_if), active: !pipeSnap.halted, color: 'var(--stage-if)' },
            { name: 'next_PC', val: hexShort(s.next_pc), active: true, color: 'var(--stage-if)' },
            { name: 'Instr_IF', val: '0x' + u32(s.instr_if).toString(16).toUpperCase().padStart(8, '0'), active: true, color: 'var(--stage-if)' },
            { name: 'alu_a_EX', val: hexShort(s.alu_a_ex), active: !pipeSnap.idEx.isBubble, color: 'var(--stage-ex)' },
            { name: 'alu_b_EX', val: hexShort(s.alu_b_ex), active: !pipeSnap.idEx.isBubble, color: 'var(--stage-ex)' },
            { name: 'alu_res_EX', val: hexShort(s.alu_res_ex), active: !pipeSnap.idEx.isBubble, color: 'var(--stage-ex)' },
            { name: 'PC_branch', val: hexShort(s.pc_branch_ex), active: s.branch_taken === 1, color: 'var(--signal-flush)' },
            { name: 'mem_do', val: hexShort(s.mem_do), active: !pipeSnap.exMem.isBubble, color: 'var(--stage-mem)' },
            { name: 'wb_data', val: hexShort(s.wb_data), active: pipeSnap.memWb.wer === 1 && pipeSnap.memWb.rd !== 0, color: 'var(--stage-wb)' },
          ],
        },
        {
          title: 'Barreras Pipeline',
          items: [
            { name: 'IF/ID', val: pipeSnap.ifId.isBubble ? 'BUBBLE' : hexShort(pipeSnap.ifId.pc), active: !pipeSnap.ifId.isBubble, color: 'var(--stage-if)' },
            { name: 'ID/EX', val: pipeSnap.idEx.isBubble ? 'BUBBLE' : `rd=x${pipeSnap.idEx.rd}`, active: !pipeSnap.idEx.isBubble, color: 'var(--stage-id)' },
            { name: 'EX/MEM', val: pipeSnap.exMem.isBubble ? 'BUBBLE' : `rd=x${pipeSnap.exMem.rd} we=${pipeSnap.exMem.wer}`, active: !pipeSnap.exMem.isBubble, color: 'var(--stage-ex)' },
            { name: 'MEM/WB', val: pipeSnap.memWb.isBubble ? 'BUBBLE' : `rd=x${pipeSnap.memWb.rd} we=${pipeSnap.memWb.wer}`, active: !pipeSnap.memWb.isBubble, color: 'var(--stage-wb)' },
          ],
        },
      ];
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
    const branchTaken = (condBit & cu.branch) === 1;
    const memDo = singleSnap.ram[(aluRes >>> 2) & 0x3ff];
    const wbData = cu.alu2reg === 1 ? memDo : aluRes;

    return [
      {
        title: 'Control Unit',
        items: [
          { name: 'wer / wem', val: `${cu.wer} / ${cu.wem}`, active: cu.wer === 1 || cu.wem === 1, color: 'var(--stage-id)' },
          { name: 'alu2reg / src', val: `${cu.alu2reg} / ${cu.alu_src}`, active: true, color: 'var(--stage-id)' },
          { name: 'branch / taken', val: `${cu.branch} / ${branchTaken ? 1 : 0}`, active: branchTaken, color: 'var(--signal-flush)' },
          { name: 'alu_op', val: ALU_OP_NAMES[cu.alu_op] ?? 'ADD', active: true, color: 'var(--stage-ex)' },
        ],
      },
      {
        title: 'Buses Monociclo',
        items: [
          { name: 'PC', val: hexShort(singleSnap.pc), active: !singleSnap.halted, color: 'var(--stage-if)' },
          { name: 'rs1 / rs2 / rd', val: `x${rs1} / x${rs2} / x${rd}`, active: true, color: 'var(--stage-id)' },
          { name: 'alu_res', val: `${hexShort(aluRes)} (z=${aluRes0})`, active: true, color: 'var(--stage-ex)' },
          { name: 'PC_branch', val: hexShort((singleSnap.pc + immB) >>> 0), active: branchTaken, color: 'var(--signal-flush)' },
          { name: 'mem_do', val: hexShort(memDo), active: cu.alu2reg === 1, color: 'var(--stage-mem)' },
          { name: 'wb_data', val: hexShort(wbData), active: cu.wer === 1 && rd !== 0, color: 'var(--stage-wb)' },
        ],
      },
    ];
  }, [mode, pipeSnap, singleSnap]);

  const hasRegLatch = lastRegWritten !== null && lastRegWritten !== 0;
  const hasRamLatch = lastRamWordWritten !== null;

  return (
    <aside
      className="eda-panel @container flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      aria-label="Inspector en vivo"
    >
      {/* Cabecera de pestañas */}
      <div
        className="eda-rail flex h-9 shrink-0 items-center justify-between gap-2 border-b px-2.5 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <SegmentedControl
          ariaLabel="Pestañas del inspector"
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'regs', label: 'Registros', title: 'Registros (x0–x31)' },
            { id: 'ram', label: 'RAM', title: 'Memoria de Datos (1024×32)' },
            { id: 'signals', label: 'Señales', title: 'Señales de Control y Buses' },
          ]}
        />

        <span
          className="font-mono-tech hidden shrink-0 text-xs tabular-nums @[270px]:inline"
          style={{ color: 'var(--text-muted)' }}
        >
          {tab === 'regs' ? 'x0–x31' : tab === 'ram' ? '1024×32' : 'RTL'}
        </span>
      </div>

      {/* Sub-barra de filtros y formato (para Registros y RAM) */}
      {tab !== 'signals' && (
        <>
          <div
            className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1.5"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {tab === 'regs' ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRegFilter('all')}
                  className="cursor-pointer rounded border px-2 py-0.5 text-xs font-medium"
                  style={{
                    backgroundColor: regFilter === 'all' ? 'var(--accent-soft)' : 'transparent',
                    borderColor: regFilter === 'all' ? 'var(--border-active)' : 'transparent',
                    color: regFilter === 'all' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    transition: 'background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                  }}
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setRegFilter('modified')}
                  className="cursor-pointer rounded border px-2 py-0.5 text-xs font-medium tabular-nums"
                  style={{
                    backgroundColor: regFilter === 'modified' ? 'var(--accent-soft)' : 'transparent',
                    borderColor: regFilter === 'modified' ? 'var(--border-active)' : 'transparent',
                    color: regFilter === 'modified' ? 'var(--text-primary)' : 'var(--text-secondary)',
                    transition: 'background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                  }}
                >
                  Mod ({modifiedRegIndices.length})
                </button>
              </div>
            ) : (
              <label
                className="flex cursor-pointer items-center gap-1.5 text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                <input
                  type="checkbox"
                  checked={showAllRam}
                  onChange={(e) => setShowAllRam(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>Primeras 64</span>
              </label>
            )}

            <div className="font-mono-tech flex items-center gap-0.5 tabular-nums">
              {(['hex', 'dec', 'signed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFmt(m)}
                  className="cursor-pointer rounded border px-1.5 py-0.5 text-xs font-semibold"
                  style={{
                    backgroundColor: fmt === m ? 'var(--bg-surface)' : 'transparent',
                    borderColor: fmt === m ? 'var(--border-active)' : 'transparent',
                    color: fmt === m ? 'var(--text-primary)' : 'var(--text-secondary)',
                    transition: 'background-color 140ms var(--ease-out), border-color 140ms var(--ease-out), color 140ms var(--ease-out)',
                  }}
                >
                  {m === 'hex' ? 'Hex' : m === 'dec' ? 'Dec' : 'Signed'}
                </button>
              ))}
            </div>
          </div>

          {/* Indicador fijo de último latch WB / MEM (altura constante = cero layout shift) */}
          <div
            className="font-mono-tech flex h-7 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-xs tabular-nums"
            style={{
              backgroundColor:
                tab === 'regs'
                  ? hasRegLatch
                    ? 'var(--stage-wb-bg)'
                    : 'var(--bg-editor)'
                  : hasRamLatch
                    ? 'var(--stage-mem-bg)'
                    : 'var(--bg-editor)',
              borderColor: 'var(--border-subtle)',
              transition: 'background-color 150ms var(--ease-out)',
            }}
          >
            {tab === 'regs' ? (
              hasRegLatch ? (
                <>
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-bold" style={{ color: 'var(--text-primary)' }}>
                    <span
                      aria-hidden="true"
                      className="eda-led h-2 w-2 shrink-0"
                      style={{ backgroundColor: 'var(--stage-wb)', color: 'var(--stage-wb)' }}
                    />
                    <span className="truncate">
                      WB · x{lastRegWritten} ({ABI_REG_NAMES[lastRegWritten]})
                    </span>
                  </span>
                  <span className="crt-glow-text shrink-0 font-bold" style={{ color: 'var(--stage-wb)' }}>
                    {fmtVal(regs[lastRegWritten], fmt)}
                  </span>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--text-muted)', opacity: 0.45 }} />
                  <span>Sin escritura WB en C{activeCycle}</span>
                </span>
              )
            ) : hasRamLatch ? (
              <>
                <span className="inline-flex min-w-0 items-center gap-1.5 font-bold" style={{ color: 'var(--text-primary)' }}>
                  <span
                    aria-hidden="true"
                    className="eda-led h-2 w-2 shrink-0"
                    style={{ backgroundColor: 'var(--stage-mem)', color: 'var(--stage-mem)' }}
                  />
                  <span className="truncate">MEM · mem[{lastRamWordWritten}]</span>
                </span>
                <span className="crt-glow-text shrink-0 font-bold" style={{ color: 'var(--stage-mem)' }}>
                  {fmtVal(ram[lastRamWordWritten], fmt)}
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--text-muted)', opacity: 0.45 }} />
                <span>Sin escritura RAM en C{activeCycle}</span>
              </span>
            )}
          </div>
        </>
      )}

      {/* Contenido de pestaña */}
      {tab === 'regs' && (
        <div
          key="regs-tab"
          className="eda-panel-enter font-mono-tech min-h-0 flex-1 overflow-y-auto p-2 text-xs tabular-nums"
        >
          {visibleRegIndices.length === 0 ? (
            <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Ningún registro modificado todavía.
            </div>
          ) : (
            <div className="space-y-0.5">
              {visibleRegIndices.map((i) => {
                const val = regs[i];
                const written = lastRegWritten === i && i !== 0;
                const nonZero = val !== 0;
                return (
                  <div
                    key={i}
                    className="relative flex min-h-[26px] items-center justify-between gap-2 overflow-hidden rounded border px-2 py-0.5"
                    style={{
                      backgroundColor: written ? 'var(--stage-wb-bg)' : 'transparent',
                      borderColor: written ? 'var(--stage-wb-border)' : 'transparent',
                      boxShadow: written ? 'inset 3px 0 0 var(--stage-wb)' : undefined,
                      transition: 'background-color 150ms var(--ease-out), border-color 150ms var(--ease-out)',
                    }}
                  >
                    {written && (
                      <span
                        key={`latch-${activeCycle}-${i}`}
                        className="eda-wb-flash pointer-events-none absolute inset-0 rounded"
                        style={{ backgroundColor: 'var(--stage-wb)' }}
                      />
                    )}
                    <div className="relative z-10 flex min-w-0 items-center gap-1.5 pl-0.5">
                      <span
                        className="w-7 shrink-0 font-bold"
                        style={{
                          color: written
                            ? 'var(--stage-wb)'
                            : nonZero
                              ? 'var(--text-primary)'
                              : 'var(--text-secondary)',
                        }}
                      >
                        x{i}
                      </span>
                      <span
                        className="min-w-0 truncate"
                        style={{ color: written ? 'var(--text-primary)' : 'var(--text-muted)' }}
                      >
                        {ABI_REG_NAMES[i]}
                      </span>
                    </div>
                    <div className="relative z-10 flex shrink-0 items-center gap-1.5">
                      <span className="inline-flex w-14 shrink-0 justify-center">
                        {written && (
                          <span
                            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                            style={{
                              backgroundColor: 'var(--stage-wb-bg)',
                              borderColor: 'var(--stage-wb-border)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="eda-led h-1.5 w-1.5 shrink-0"
                              style={{ backgroundColor: 'var(--stage-wb)', color: 'var(--stage-wb)' }}
                            />
                            <span>← WB</span>
                          </span>
                        )}
                      </span>
                      <span
                        className={`shrink-0 tabular-nums ${written ? 'crt-glow-text font-bold' : 'font-semibold'}`}
                        style={{
                          color: written
                            ? 'var(--text-primary)'
                            : nonZero
                              ? 'var(--text-primary)'
                              : 'var(--text-muted)',
                        }}
                      >
                        {fmtVal(val, fmt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'ram' && (
        <div
          key="ram-tab"
          className="eda-panel-enter font-mono-tech min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2 text-xs tabular-nums"
        >
          {ramEntries.map((wordIdx) => {
            const val = ram[wordIdx];
            const written = lastRamWordWritten === wordIdx;
            const varName = varByWordIdx.get(wordIdx);
            const addrHex = `0x${(wordIdx * 4).toString(16).toUpperCase().padStart(3, '0')}`;
            return (
              <div
                key={wordIdx}
                className="relative flex min-h-[28px] items-center justify-between gap-2 overflow-hidden rounded border px-2 py-1.5"
                style={{
                  backgroundColor: written ? 'var(--stage-mem-bg)' : 'transparent',
                  borderColor: written ? 'var(--stage-mem-border)' : 'var(--border-subtle)',
                  boxShadow: written ? 'inset 3px 0 0 var(--stage-mem)' : undefined,
                  transition: 'background-color 150ms var(--ease-out), border-color 150ms var(--ease-out)',
                }}
                title={`mem[${wordIdx}] (${addrHex})${varName ? ` · ${varName}` : ''}`}
              >
                {written && (
                  <span
                    key={`ram-latch-${activeCycle}-${wordIdx}`}
                    className="eda-wb-flash pointer-events-none absolute inset-0 rounded"
                    style={{ backgroundColor: 'var(--stage-mem)' }}
                  />
                )}
                <div className="relative z-10 flex min-w-0 items-center gap-1.5 pl-0.5">
                  <span className="shrink-0 font-semibold" style={{ color: written ? 'var(--stage-mem)' : 'var(--text-primary)' }}>
                    mem[{wordIdx}]
                  </span>
                  <span className="hidden shrink-0 @[265px]:inline" style={{ color: 'var(--text-muted)' }}>
                    {addrHex}
                  </span>
                  {varName && (
                    <span
                      className="min-w-0 truncate rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--accent)',
                      }}
                    >
                      {varName}
                    </span>
                  )}
                </div>
                <div className="relative z-10 flex shrink-0 items-center gap-1.5">
                  <span className="inline-flex w-14 shrink-0 justify-center">
                    {written && (
                      <span
                        className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                        style={{
                          backgroundColor: 'var(--stage-mem-bg)',
                          borderColor: 'var(--stage-mem-border)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: 'var(--stage-mem)', color: 'var(--stage-mem)' }}
                        />
                        <span>← MEM</span>
                      </span>
                    )}
                  </span>
                  <span
                    className={`shrink-0 tabular-nums ${written ? 'crt-glow-text font-bold' : 'font-semibold'}`}
                    style={{
                      color: written
                        ? 'var(--text-primary)'
                        : val !== 0
                          ? 'var(--text-primary)'
                          : 'var(--text-muted)',
                    }}
                  >
                    {fmtVal(val, fmt)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'signals' && (
        <div
          key="signals-tab"
          className="eda-panel-enter font-mono-tech min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5 text-xs tabular-nums"
        >
          {signalGroups.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <div
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-secondary)' }}
              >
                {group.title}
              </div>
              <div className="eda-well divide-y overflow-hidden" style={{ borderColor: 'var(--border-subtle)' }}>
                {group.items.map((sig) => (
                  <div
                    key={sig.name}
                    className="flex items-center justify-between gap-2.5 px-2.5 py-1.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{sig.name}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${sig.active ? 'crt-glow-text' : ''}`}
                      style={{ color: sig.active ? 'var(--text-primary)' : 'var(--text-muted)' }}
                    >
                      {sig.active && (
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: sig.color, color: sig.color }}
                        />
                      )}
                      <span>{sig.val}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
};
