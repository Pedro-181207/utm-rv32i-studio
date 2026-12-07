import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListOrdered } from 'lucide-react';
import { labelsByAddress, Program } from '../../core/ir';
import { RV32I_ISA } from '../../core/isa/rv32iSpec';
import { renderInstructionInline } from '../../core/rv32i/asmBackend';
import { PipelineSnapshot } from '../../core/simulator/pipelineSim';
import { SingleCycleSnapshot } from '../../core/simulator/singleCycleSim';
import { STAGE_STYLE_MAP, StageBadgeKind } from '../../theme/themes';
import { SimMode } from './DatapathSvg';

interface Props {
  program: Program;
  mode: SimMode;
  pipeSnap: PipelineSnapshot;
  singleSnap: SingleCycleSnapshot;
}

const StagePill: React.FC<{ stage: StageBadgeKind }> = ({ stage }) => {
  const [entered, setEntered] = useState(false);
  const sty = STAGE_STYLE_MAP[stage];
  const reduceMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(raf);
  }, []);

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums"
      style={{
        backgroundColor: sty.bg,
        borderColor: sty.border,
        color: 'var(--text-primary)',
        opacity: entered ? 1 : 0,
        transform: reduceMotion || entered ? 'scale(1)' : 'scale(0.94)',
        transition: 'transform 150ms var(--ease-out), opacity 150ms var(--ease-out)',
      }}
    >
      <span
        aria-hidden="true"
        className="eda-led h-1.5 w-1.5 shrink-0"
        style={{ backgroundColor: sty.color, color: sty.color }}
      />
      <span>{stage}</span>
    </span>
  );
};

export const ProgramList: React.FC<Props> = ({ program, mode, pipeSnap, singleSnap }) => {
  const listRef = useRef<HTMLDivElement | null>(null);
  const labelMap = useMemo(() => labelsByAddress(program), [program]);

  const isStall = mode === 'pipelined' && pipeSnap.signals.id_ex_bubble === 1 && pipeSnap.signals.branch_taken === 0;
  const isFlush = mode === 'pipelined' && pipeSnap.signals.branch_taken === 1;
  const ifBubble =
    mode === 'pipelined' &&
    (pipeSnap.halted || pipeSnap.stageAsm.IF.startsWith('NOP (burbuja)'));

  const activePc = mode === 'pipelined' ? pipeSnap.pcIf : singleSnap.pc;
  const activeCycle = mode === 'pipelined' ? pipeSnap.cycle : singleSnap.cycle;

  useEffect(() => {
    const container = listRef.current;
    if (!container) return;
    const row = container.querySelector<HTMLElement>(`[data-pc="${activePc}"]`);
    if (row) {
      row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [activePc, activeCycle]);

  return (
    <aside
      className="eda-panel flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden"
      aria-label="Programa ensamblado"
    >
      <div
        className="eda-rail flex h-9 shrink-0 items-center justify-between border-b px-3 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <ListOrdered className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span
            className="font-mono-tech crt-glow-text text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Programa
          </span>
        </div>
        <span
          className="eda-well font-mono-tech rounded border px-2 py-0.5 text-xs tabular-nums"
          style={{
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {program.instructions.length} ins
        </span>
      </div>

      <div ref={listRef} className="font-mono-tech min-h-0 flex-1 space-y-1 overflow-y-auto p-2 tabular-nums">
        {program.instructions.map((ins, idx) => {
          const pills: StageBadgeKind[] = [];
          if (mode === 'pipelined') {
            if (!ifBubble && pipeSnap.pcIf === ins.address) {
              pills.push(isFlush ? 'FLUSH' : isStall ? 'STALL' : 'IF');
            }
            if (!pipeSnap.ifId.isBubble && pipeSnap.ifId.pc === ins.address) {
              pills.push(isFlush ? 'FLUSH' : isStall ? 'STALL' : 'ID');
            }
            if (!pipeSnap.idEx.isBubble && pipeSnap.idEx.pc === ins.address) {
              pills.push('EX');
            }
            if (!pipeSnap.exMem.isBubble && pipeSnap.exMem.pc === ins.address) {
              pills.push('MEM');
            }
            if (!pipeSnap.memWb.isBubble && pipeSnap.memWb.pc === ins.address) {
              pills.push('WB');
            }
          } else if (!singleSnap.halted && singleSnap.pc === ins.address) {
            pills.push('EX');
          }

          const primary = pills[0] ?? null;
          const primaryStyle = primary ? STAGE_STYLE_MAP[primary] : null;
          const label = labelMap.get(ins.address);
          const asmText = renderInstructionInline(ins, RV32I_ISA);
          const addrHex = `0x${ins.address.toString(16).toUpperCase().padStart(4, '0')}`;

          return (
            <div key={`${ins.address}-${idx}`} data-pc={ins.address}>
              {label && (
                <div
                  className="crt-glow-text px-2 pt-1.5 pb-0.5 text-xs font-bold"
                  style={{ color: 'var(--accent)' }}
                >
                  {label}:
                </div>
              )}
              <div
                className="flex min-h-[28px] items-center justify-between gap-2 rounded border px-2 py-1 text-xs"
                style={{
                  backgroundColor: primaryStyle ? primaryStyle.bg : 'transparent',
                  borderColor: primaryStyle ? primaryStyle.border : 'transparent',
                  boxShadow: primaryStyle ? `inset 3px 0 0 ${primaryStyle.color}` : undefined,
                  transition: 'background-color 150ms var(--ease-out), border-color 150ms var(--ease-out)',
                }}
                title={`${addrHex}  ${asmText}`}
              >
                <div className="flex min-w-0 items-center gap-2 pl-0.5">
                  <span
                    className={`shrink-0 text-xs ${primaryStyle ? 'crt-glow-text font-semibold' : ''}`}
                    style={{ color: primaryStyle ? primaryStyle.color : 'var(--text-muted)' }}
                  >
                    {addrHex}
                  </span>
                  <span
                    className={`truncate ${primaryStyle ? 'font-semibold' : 'font-medium'}`}
                    style={{ color: primaryStyle ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {asmText}
                  </span>
                </div>

                {pills.length > 0 && (
                  <div className="flex shrink-0 items-center gap-1">
                    {pills.map((stage, pIdx) => (
                      <StagePill key={`${stage}-${pIdx}`} stage={stage} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};
