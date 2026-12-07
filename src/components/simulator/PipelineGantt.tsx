import React from 'react';
import { GanttRow } from '../../core/simulator/pipelineSim';
import { STAGE_STYLE_MAP } from '../../theme/themes';

interface Props {
  rows: readonly GanttRow[];
  currentCycle: number;
  maxCycle: number;
  onSelectCycle?: (cycle: number) => void;
}

export const PipelineGantt: React.FC<Props> = ({ rows, currentCycle, maxCycle, onSelectCycle }) => {
  if (rows.length === 0) {
    return (
      <div className="font-mono-tech p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Avanza al menos 1 ciclo en modo Segmentado para ver el diagrama de Gantt.
      </div>
    );
  }

  const totalCols = Math.min(Math.max(maxCycle + 1, 10), 80);
  const cycles = Array.from({ length: totalCols }, (_, i) => i);

  return (
    <div className="h-full min-h-0 w-full min-w-0 overflow-auto" style={{ backgroundColor: 'var(--bg-editor)' }}>
      <table className="font-mono-tech w-full border-collapse text-[10.5px]">
        <thead>
          <tr style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <th
              className="sticky left-0 top-0 z-20 border-b border-r px-2.5 py-1 text-left font-semibold"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
                minWidth: '215px',
              }}
            >
              PC · Instrucción
            </th>
            {cycles.map((c) => {
              const isCurrent = c === currentCycle;
              return (
                <th
                  key={c}
                  onClick={() => onSelectCycle?.(c)}
                  className={`sticky top-0 z-10 border-b border-r px-1 py-1 text-center font-semibold ${onSelectCycle ? 'cursor-pointer hover:opacity-90' : ''}`}
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: isCurrent ? 'var(--stage-if-bg)' : 'var(--bg-elevated)',
                    color: isCurrent ? 'var(--stage-if)' : 'var(--text-secondary)',
                    boxShadow: isCurrent ? 'inset 0 -2px 0 var(--stage-if)' : undefined,
                    minWidth: '42px',
                  }}
                >
                  C{c}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 60).map((row) => (
            <tr key={row.seqId}>
              <td
                className="sticky left-0 z-10 whitespace-nowrap border-b border-r px-2.5 py-0.5"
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
                const sty = st ? STAGE_STYLE_MAP[st] : null;
                const isCurrent = c === currentCycle;
                return (
                  <td
                    key={c}
                    onClick={() => onSelectCycle?.(c)}
                    className={`border-b border-r p-0.5 text-center ${onSelectCycle ? 'cursor-pointer' : ''}`}
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: isCurrent ? 'var(--accent-soft)' : undefined,
                    }}
                  >
                    {st && sty ? (
                      <span
                        className="block rounded border px-1 py-px text-[9.5px] font-bold"
                        style={{
                          backgroundColor: sty.bg,
                          color: sty.color,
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
