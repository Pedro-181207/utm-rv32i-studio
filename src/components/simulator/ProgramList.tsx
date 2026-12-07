import React, { useEffect, useMemo, useRef } from 'react';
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
      className="flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden rounded-md border"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
      aria-label="Programa ensamblado"
    >
      <div
        className="flex h-8 shrink-0 items-center justify-between border-b px-2.5"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-1.5">
          <ListOrdered className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="font-mono-tech text-[10.5px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Programa
          </span>
        </div>
        <span
          className="font-mono-tech rounded border px-1.5 py-0.5 text-[9.5px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {program.instructions.length} ins
        </span>
      </div>

      <div ref={listRef} className="font-mono-tech min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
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
                  className="px-1.5 pt-1 text-[9.5px] font-semibold"
                  style={{ color: 'var(--stage-id)' }}
                >
                  {label}:
                </div>
              )}
              <div
                className="flex items-center justify-between gap-1.5 rounded border px-1.5 py-1 text-[10.5px] transition-all duration-150"
                style={{
                  backgroundColor: primaryStyle ? primaryStyle.bg : 'transparent',
                  borderColor: primaryStyle ? primaryStyle.border : 'transparent',
                  borderLeftWidth: primaryStyle ? '2.5px' : '1px',
                  borderLeftColor: primaryStyle ? primaryStyle.color : 'transparent',
                }}
                title={`${addrHex}  ${asmText}`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="shrink-0 text-[10px]"
                    style={{ color: primaryStyle ? primaryStyle.color : 'var(--text-muted)' }}
                  >
                    {addrHex}
                  </span>
                  <span
                    className="truncate font-medium"
                    style={{ color: primaryStyle ? 'var(--text-primary)' : 'var(--text-secondary)' }}
                  >
                    {asmText}
                  </span>
                </div>

                {pills.length > 0 && (
                  <div className="flex shrink-0 items-center gap-0.5">
                    {pills.map((stage, pIdx) => {
                      const sty = STAGE_STYLE_MAP[stage];
                      return (
                        <span
                          key={`${stage}-${pIdx}`}
                          className="rounded border px-1 py-px text-[8.5px] font-bold leading-none"
                          style={{
                            backgroundColor: sty.bg,
                            borderColor: sty.border,
                            color: sty.color,
                          }}
                        >
                          {stage}
                        </span>
                      );
                    })}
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
