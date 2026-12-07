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
      <div className="eda-well font-mono-tech flex h-full items-center p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Avanza al menos 1 ciclo en modo Segmentado para ver el diagrama de Gantt.
      </div>
    );
  }

  const totalCols = Math.min(Math.max(maxCycle + 1, 10), 80);
  const cycles = Array.from({ length: totalCols }, (_, i) => i);

  return (
    <div
      className="h-full min-h-0 w-full min-w-0 overflow-auto"
      style={{ backgroundColor: 'var(--bg-editor)' }}
    >
      <table className="font-mono-tech w-full border-separate border-spacing-0 text-xs tabular-nums">
        <thead>
          <tr style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <th
              className="sticky left-0 top-0 z-20 border-b border-r px-3 py-2 text-left font-bold uppercase tracking-wider"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
                minWidth: '234px',
              }}
            >
              PC · Instrucción
            </th>
            {cycles.map((c) => {
              const isCurrent = c === currentCycle;
              return (
                <th
                  key={c}
                  className="sticky top-0 z-10 border-b border-r p-0 text-center font-semibold"
                  style={{
                    borderColor: isCurrent ? 'var(--border-active)' : 'var(--border-subtle)',
                    backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    color: isCurrent ? 'var(--text-primary)' : 'var(--text-secondary)',
                    boxShadow: isCurrent
                      ? 'inset 0 2px 0 var(--accent), inset 0 -2px 0 var(--accent)'
                      : undefined,
                    minWidth: '66px',
                  }}
                >
                  {onSelectCycle ? (
                    <button
                      type="button"
                      onClick={() => onSelectCycle(c)}
                      className="inline-flex h-full w-full cursor-pointer items-center justify-center gap-1.5 px-2 py-2 font-bold hover:bg-[var(--bg-hover)] active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100"
                      style={{ transition: 'background-color 150ms var(--ease-out), transform 150ms var(--ease-out)' }}
                      title={`Ir al ciclo C${c}`}
                    >
                      {isCurrent && (
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent)' }}
                        />
                      )}
                      <span className={isCurrent ? 'crt-glow-text' : ''}>C{c}</span>
                    </button>
                  ) : (
                    <span className="block px-2 py-2">C{c}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 60).map((row) => (
            <tr key={row.seqId}>
              <td
                className="sticky left-0 z-10 whitespace-nowrap border-b border-r px-3 py-1.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                  0x{row.pc.toString(16).toUpperCase().padStart(3, '0')}
                </span>{' '}
                <span className="font-medium">{row.asm}</span>
              </td>
              {cycles.map((c) => {
                const st = row.stages.get(c);
                const sty = st ? STAGE_STYLE_MAP[st] : null;
                const isCurrent = c === currentCycle;
                return (
                  <td
                    key={c}
                    className="border-b border-r p-1 text-center"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: isCurrent ? 'var(--accent-soft)' : undefined,
                      boxShadow: isCurrent
                        ? 'inset 1px 0 0 var(--border-active), inset -1px 0 0 var(--border-active)'
                        : undefined,
                    }}
                  >
                    {st && sty ? (
                      onSelectCycle ? (
                        <button
                          type="button"
                          onClick={() => onSelectCycle(c)}
                          className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded border px-1.5 py-1 text-xs font-bold leading-none hover:brightness-110 active:scale-[0.96] motion-reduce:transition-none motion-reduce:active:scale-100"
                          style={{
                            backgroundColor: sty.bg,
                            color: 'var(--text-primary)',
                            borderColor: sty.border,
                            boxShadow: isCurrent ? `0 0 0 1px ${sty.color}` : undefined,
                            transition: 'transform 150ms var(--ease-out), filter 150ms var(--ease-out)',
                          }}
                          title={`Ciclo C${c}: ${sty.label}`}
                        >
                          <span
                            aria-hidden="true"
                            className="eda-led h-1.5 w-1.5 shrink-0"
                            style={{ backgroundColor: sty.color, color: sty.color }}
                          />
                          <span>{st}</span>
                        </button>
                      ) : (
                        <span
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded border px-1.5 py-1 text-xs font-bold leading-none"
                          style={{
                            backgroundColor: sty.bg,
                            color: 'var(--text-primary)',
                            borderColor: sty.border,
                          }}
                        >
                          <span
                            aria-hidden="true"
                            className="eda-led h-1.5 w-1.5 shrink-0"
                            style={{ backgroundColor: sty.color, color: sty.color }}
                          />
                          <span>{st}</span>
                        </span>
                      )
                    ) : onSelectCycle ? (
                      <button
                        type="button"
                        onClick={() => onSelectCycle(c)}
                        className="block h-5 w-full cursor-pointer rounded hover:bg-[var(--bg-hover)] motion-reduce:transition-none"
                        style={{ transition: 'background-color 150ms var(--ease-out)' }}
                        aria-label={`Seleccionar ciclo C${c}`}
                      />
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
