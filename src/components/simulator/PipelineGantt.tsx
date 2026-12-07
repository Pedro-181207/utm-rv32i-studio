import React from 'react';
import { GanttRow } from '../../core/simulator/pipelineSim';

interface Props {
  rows: readonly GanttRow[];
  currentCycle: number;
  maxCycle: number;
}

const STAGE_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  IF: { bg: 'rgba(56, 189, 248, 0.14)', fg: '#38BDF8', border: '#0284C7' },
  ID: { bg: 'rgba(16, 185, 129, 0.14)', fg: '#10B981', border: '#059669' },
  EX: { bg: 'rgba(245, 158, 11, 0.16)', fg: '#F59E0B', border: '#D97706' },
  MEM: { bg: 'rgba(6, 182, 212, 0.16)', fg: '#06B6D4', border: '#0891B2' },
  WB: { bg: 'rgba(34, 197, 94, 0.2)', fg: '#22C55E', border: '#16A34A' },
  STALL: { bg: 'rgba(234, 179, 8, 0.22)', fg: '#EAB308', border: '#CA8A04' },
  FLUSH: { bg: 'rgba(239, 68, 68, 0.22)', fg: '#EF4444', border: '#DC2626' },
};

export const PipelineGantt: React.FC<Props> = ({ rows, currentCycle, maxCycle }) => {
  if (rows.length === 0) {
    return (
      <div className="font-mono-tech p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Avanza al menos 1 ciclo en modo Segmentado para ver el diagrama de Gantt.
      </div>
    );
  }

  const totalCols = Math.min(Math.max(maxCycle + 1, 8), 80);
  const cycles = Array.from({ length: totalCols }, (_, i) => i);

  return (
    <div className="h-full overflow-auto">
      <table className="font-mono-tech w-full border-collapse text-[11px]">
        <thead>
          <tr style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <th
              className="sticky left-0 z-10 border-b border-r px-2.5 py-1.5 text-left font-bold"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
                minWidth: '210px',
              }}
            >
              PC · Instrucción
            </th>
            {cycles.map((c) => (
              <th
                key={c}
                className="border-b border-r px-1.5 py-1 text-center font-semibold"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: c === currentCycle ? 'var(--accent)' : 'var(--bg-elevated)',
                  color: c === currentCycle ? 'var(--accent-fg)' : 'var(--text-secondary)',
                  minWidth: '42px',
                }}
              >
                C{c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 60).map((row) => (
            <tr key={row.seqId} className="hover:opacity-95">
              <td
                className="sticky left-0 z-10 border-b border-r px-2.5 py-1 whitespace-nowrap"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span style={{ color: 'var(--text-muted)' }}>
                  0x{row.pc.toString(16).toUpperCase().padStart(3, '0')}
                </span>{' '}
                <span>{row.asm}</span>
              </td>
              {cycles.map((c) => {
                const st = row.stages.get(c);
                const sty = st ? STAGE_STYLE[st] : null;
                return (
                  <td
                    key={c}
                    className="border-b border-r p-0.5 text-center"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: c === currentCycle ? 'rgba(245, 158, 11, 0.08)' : undefined,
                    }}
                  >
                    {st && sty ? (
                      <span
                        className="block rounded border px-1 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor: sty.bg,
                          color: sty.fg,
                          borderColor: sty.border,
                        }}
                      >
                        {st}
                      </span>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
