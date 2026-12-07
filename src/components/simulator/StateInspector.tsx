import React, { useMemo, useState } from 'react';
import { VariableMeta } from '../../core/ir';
import { s32, u32 } from '../../core/isa/formats';
import { ABI_REG_NAMES } from '../../core/isa/rv32iSpec';
import { ALU_OP_NAMES, decodeControlUnit, computeBranchOffset, computeSignExtend, executeAlu } from '../../core/simulator/hardware';
import { PipelineSnapshot } from '../../core/simulator/pipelineSim';
import { SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { SimMode } from './DatapathSvg';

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

  return (
    <aside
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-md border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
      aria-label="Inspector en vivo"
    >
      {/* Cabecera de pestañas */}
      <div
        className="flex h-8 shrink-0 items-center justify-between gap-1 border-b px-1.5"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex min-w-0 items-center gap-0.5" role="tablist" aria-label="Pestañas del inspector">
          {(
            [
              { id: 'regs', label: 'Registros', title: 'Registros (x0–x31)' },
              { id: 'ram', label: 'RAM', title: 'Memoria de Datos (1024×32)' },
              { id: 'signals', label: 'Señales', title: 'Señales de Control y Buses' },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={t.title}
                onClick={() => setTab(t.id)}
                className="whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-all"
                style={{
                  backgroundColor: active ? 'var(--bg-surface)' : 'transparent',
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? 'inset 0 0 0 1px var(--border-active)' : 'none',
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <span className="font-mono-tech shrink-0 text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
          {tab === 'regs' ? 'x0–x31' : tab === 'ram' ? '1024×32' : 'RTL'}
        </span>
      </div>

      {/* Sub-barra de filtros y formato (para Registros y RAM) */}
      {tab !== 'signals' && (
        <div
          className="flex shrink-0 items-center justify-between gap-1 border-b px-2 py-1"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {tab === 'regs' ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setRegFilter('all')}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                style={{
                  backgroundColor: regFilter === 'all' ? 'var(--accent-soft)' : 'transparent',
                  color: regFilter === 'all' ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setRegFilter('modified')}
                className="rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors"
                style={{
                  backgroundColor: regFilter === 'modified' ? 'var(--accent-soft)' : 'transparent',
                  color: regFilter === 'modified' ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                Mod ({modifiedRegIndices.length})
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center gap-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
              <input
                type="checkbox"
                checked={showAllRam}
                onChange={(e) => setShowAllRam(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
              <span>Primeras 64</span>
            </label>
          )}

          <div className="font-mono-tech flex items-center gap-0.5">
            {(['hex', 'dec', 'signed'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFmt(m)}
                className="rounded border px-1.5 py-0.5 text-[9.5px] font-semibold"
                style={{
                  backgroundColor: fmt === m ? 'var(--bg-elevated)' : 'transparent',
                  borderColor: fmt === m ? 'var(--border-active)' : 'transparent',
                  color: fmt === m ? 'var(--accent)' : 'var(--text-muted)',
                }}
              >
                {m === 'hex' ? 'Hex' : m === 'dec' ? 'Dec' : 'Signed'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Contenido de pestaña */}
      {tab === 'regs' && (
        <div className="font-mono-tech min-h-0 flex-1 overflow-y-auto p-1.5">
          {visibleRegIndices.length === 0 ? (
            <div className="py-6 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Ningún registro modificado todavía.
            </div>
          ) : (
            <div className="space-y-0.5 text-[11px]">
              {visibleRegIndices.map((i) => {
                const val = regs[i];
                const written = lastRegWritten === i && i !== 0;
                const nonZero = val !== 0;
                return (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-1 rounded border px-2 py-0.5 transition-colors"
                    style={{
                      backgroundColor: written ? 'var(--stage-wb-bg)' : 'transparent',
                      borderColor: written ? 'var(--stage-wb-border)' : 'transparent',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="w-6 shrink-0 font-semibold"
                        style={{ color: written ? 'var(--stage-wb)' : 'var(--text-primary)' }}
                      >
                        x{i}
                      </span>
                      <span className="truncate text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {ABI_REG_NAMES[i]}
                      </span>
                      {written && (
                        <span
                          className="rounded border px-1 py-px text-[8.5px] font-bold leading-none"
                          style={{
                            backgroundColor: 'var(--stage-wb-bg)',
                            borderColor: 'var(--stage-wb-border)',
                            color: 'var(--stage-wb)',
                          }}
                        >
                          WB
                        </span>
                      )}
                    </div>
                    <span
                      className="shrink-0 font-semibold"
                      style={{
                        color: written
                          ? 'var(--stage-wb)'
                          : nonZero
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                      }}
                    >
                      {fmtVal(val, fmt)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'ram' && (
        <div className="font-mono-tech min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5 text-[11px]">
          {ramEntries.map((wordIdx) => {
            const val = ram[wordIdx];
            const written = lastRamWordWritten === wordIdx;
            const varName = varByWordIdx.get(wordIdx);
            return (
              <div
                key={wordIdx}
                className="flex items-center justify-between gap-1 rounded border px-2 py-0.5"
                style={{
                  backgroundColor: written ? 'var(--stage-mem-bg)' : 'transparent',
                  borderColor: written ? 'var(--stage-mem-border)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span style={{ color: written ? 'var(--stage-mem)' : 'var(--text-primary)' }}>
                    mem[{wordIdx}]
                  </span>
                  <span className="text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                    0x{(wordIdx * 4).toString(16).toUpperCase().padStart(3, '0')}
                  </span>
                  {varName && (
                    <span
                      className="truncate rounded px-1 text-[9px]"
                      style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--signal-fwd)' }}
                    >
                      {varName}
                    </span>
                  )}
                </div>
                <span
                  className="shrink-0 font-semibold"
                  style={{
                    color: written
                      ? 'var(--stage-mem)'
                      : val !== 0
                        ? 'var(--text-primary)'
                        : 'var(--text-muted)',
                  }}
                >
                  {fmtVal(val, fmt)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'signals' && (
        <div className="font-mono-tech min-h-0 flex-1 space-y-2 overflow-y-auto p-2 text-[10.5px]">
          {signalGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div
                className="text-[9.5px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.title}
              </div>
              <div
                className="divide-y rounded border"
                style={{
                  backgroundColor: 'var(--bg-editor)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {group.items.map((sig) => (
                  <div
                    key={sig.name}
                    className="flex items-center justify-between gap-2 px-2 py-1"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <span style={{ color: 'var(--text-secondary)' }}>{sig.name}</span>
                    <span
                      className="font-semibold"
                      style={{ color: sig.active ? sig.color : 'var(--text-muted)' }}
                    >
                      {sig.val}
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
