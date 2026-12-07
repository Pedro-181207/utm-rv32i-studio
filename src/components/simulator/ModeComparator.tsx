import React from 'react';
import { CheckCircle2, AlertTriangle, Play } from 'lucide-react';
import { ComparisonResult } from '../../core/simulator/comparator';

interface Props {
  result: ComparisonResult | null;
  onRunCompare: () => void;
}

export const ModeComparator: React.FC<Props> = ({ result, onRunCompare }) => {
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <div
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="min-w-0">
          <h3
            className="text-xs font-semibold uppercase tracking-wider leading-snug"
            style={{ color: 'var(--text-primary)' }}
          >
            Comparador de Rendimiento: Monociclo vs. Segmentado (5 Etapas)
          </h3>
          <p className="text-xs leading-snug" style={{ color: 'var(--text-secondary)' }}>
            Ejecuta ambos procesadores hasta Halt y valida equivalencia bit-a-bit de registros y RAM.
          </p>
        </div>
        <button
          type="button"
          onClick={onRunCompare}
          className="eda-btn-cta flex shrink-0 cursor-pointer items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Comparar Ambos Modos</span>
        </button>
      </div>

      <div
        className="min-h-0 flex-1 overflow-auto"
        style={{ backgroundColor: 'var(--bg-editor)' }}
      >
        {!result ? (
          <div
            className="border-b px-3 py-2.5 text-xs leading-relaxed"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Pulsa <strong style={{ color: 'var(--text-primary)' }}>Comparar Ambos Modos</strong> para ejecutar el programa completo en ambos procesadores, medir ciclos reales, CPI, stalls Load-Use, flushes de salto y forwarding, y verificar la equivalencia bit-a-bit de los 32 registros y las 1024 palabras de RAM.
          </div>
        ) : (
          <div className="flex flex-col">
            <div
              className="font-mono-tech flex items-center gap-2 border-b px-3 py-2 text-xs tabular-nums"
              style={{
                backgroundColor: result.statesMatch ? 'var(--signal-ok-bg)' : 'var(--signal-flush-bg)',
                borderColor: result.statesMatch ? 'var(--stage-mem-border)' : 'var(--signal-flush-border)',
                color: 'var(--text-primary)',
              }}
            >
              {result.statesMatch ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--signal-ok)' }} />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--signal-flush)' }} />
              )}
              <span>
                {result.statesMatch
                  ? 'Equivalencia verificada: los 32 registros y las 1024 palabras de RAM son idénticos.'
                  : result.mismatchDetail}
              </span>
            </div>

            <table className="font-mono-tech w-full border-separate border-spacing-0 text-xs tabular-nums">
              <thead className="sticky top-0 z-10">
                <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                  <th
                    className="border-b border-r px-3 py-2 text-left font-semibold"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Métrica
                  </th>
                  <th
                    className="border-b border-r px-3 py-2 text-right font-semibold"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Monociclo
                  </th>
                  <th
                    className="border-b px-3 py-2 text-right font-semibold"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    Segmentado (5 Etapas)
                  </th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Ciclos de reloj totales', result.singleCycle.cycles, result.pipelined.cycles],
                  ['Instrucciones retiradas', result.singleCycle.retired, result.pipelined.retired],
                  ['CPI real', result.singleCycle.cpi.toFixed(3), result.pipelined.cpi.toFixed(3)],
                  ['Stalls Load-Use (burbujas)', 0, result.pipelined.stalls],
                  ['Branch Flushes (2 ciclos)', 0, result.pipelined.flushes],
                  ['Forwardings EX→EX / MEM→EX', '0 / 0', `${result.pipelined.forwardingEx} / ${result.pipelined.forwardingMem}`],
                  ['Tiempo de simulación', `${result.singleCycle.ms} ms`, `${result.pipelined.ms} ms`],
                  ['Speedup teórico (5 etapas)', '1.00x (base)', `${result.theoreticalStageSpeedup.toFixed(2)}x`],
                ].map(([label, monoVal, pipeVal]) => (
                  <tr key={String(label)} style={{ backgroundColor: 'var(--bg-surface)' }}>
                    <td
                      className="border-b border-r px-3 py-1.5"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                    >
                      {label}
                    </td>
                    <td
                      className="border-b border-r px-3 py-1.5 text-right"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                    >
                      {monoVal}
                    </td>
                    <td
                      className="border-b px-3 py-1.5 text-right font-semibold"
                      style={{ borderColor: 'var(--border-subtle)', color: 'var(--signal-ok)' }}
                    >
                      {pipeVal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
