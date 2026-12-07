import React from 'react';
import { CheckCircle2, AlertTriangle, Play } from 'lucide-react';
import { ComparisonResult } from '../../core/simulator/comparator';

interface Props {
  result: ComparisonResult | null;
  onRunCompare: () => void;
}

export const ModeComparator: React.FC<Props> = ({ result, onRunCompare }) => {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto p-2.5 text-xs">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Comparador de Rendimiento: Monociclo vs. Segmentado (5 Etapas)
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            Ejecuta ambos procesadores hasta Halt y valida equivalencia bit-a-bit de registros y RAM.
          </div>
        </div>
        <button
          type="button"
          onClick={onRunCompare}
          className="eda-btn-cta flex shrink-0 items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Comparar Ambos Modos</span>
        </button>
      </div>

      {result && (
        <div className="flex flex-col gap-2">
          <div
            className="font-mono-tech flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-[11px]"
            style={{
              backgroundColor: result.statesMatch ? 'var(--signal-ok-bg)' : 'var(--signal-flush-bg)',
              borderColor: result.statesMatch ? 'var(--signal-ok)' : 'var(--signal-flush)',
              color: result.statesMatch ? 'var(--signal-ok)' : 'var(--signal-flush)',
            }}
          >
            {result.statesMatch ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="h-3.5 w-3.5 shrink-0" />}
            <span>
              {result.statesMatch
                ? 'Equivalencia verificada: los 32 registros y las 1024 palabras de RAM son idénticos.'
                : result.mismatchDetail}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table
              className="font-mono-tech w-full border-collapse rounded border text-[11px]"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                  <th className="border-b border-r px-2.5 py-1 text-left" style={{ borderColor: 'var(--border-subtle)' }}>
                    Métrica
                  </th>
                  <th className="border-b border-r px-2.5 py-1 text-right" style={{ borderColor: 'var(--border-subtle)' }}>
                    Monociclo
                  </th>
                  <th className="border-b px-2.5 py-1 text-right" style={{ borderColor: 'var(--border-subtle)' }}>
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
                    <td className="border-b border-r px-2.5 py-1" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      {label}
                    </td>
                    <td className="border-b border-r px-2.5 py-1 text-right" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                      {monoVal}
                    </td>
                    <td className="border-b px-2.5 py-1 text-right font-semibold" style={{ borderColor: 'var(--border-subtle)', color: 'var(--signal-ok)' }}>
                      {pipeVal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
