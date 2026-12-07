import React from 'react';
import { CheckCircle2, AlertTriangle, Play } from 'lucide-react';
import { ComparisonResult } from '../../core/simulator/comparator';

interface Props {
  result: ComparisonResult | null;
  onRunCompare: () => void;
}

export const ModeComparator: React.FC<Props> = ({ result, onRunCompare }) => {
  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Comparador de Rendimiento: Monociclo vs. Segmentado (5 Etapas)
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            Ejecuta el programa completo en ambos procesadores y valida equivalencia bit-a-bit de registros y RAM.
          </div>
        </div>
        <button
          type="button"
          onClick={onRunCompare}
          className="flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-bold"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
        >
          <Play className="h-3.5 w-3.5" />
          <span>Comparar Ambos Modos</span>
        </button>
      </div>

      {result && (
        <>
          <div
            className="font-mono-tech flex items-center gap-2 rounded border px-3 py-2 text-xs"
            style={{
              backgroundColor: result.statesMatch ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.14)',
              borderColor: result.statesMatch ? 'var(--signal-ok)' : 'var(--signal-flush)',
              color: result.statesMatch ? 'var(--signal-ok)' : 'var(--signal-flush)',
            }}
          >
            {result.statesMatch ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            <span>
              {result.statesMatch
                ? 'Equivalencia verificada: los 32 registros y las 1024 palabras de RAM son idénticos.'
                : result.mismatchDetail}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table
              className="font-mono-tech w-full border-collapse rounded border text-xs"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}>
                  <th className="border-b border-r px-3 py-1.5 text-left" style={{ borderColor: 'var(--border-subtle)' }}>
                    Métrica
                  </th>
                  <th className="border-b border-r px-3 py-1.5 text-right" style={{ borderColor: 'var(--border-subtle)' }}>
                    Monociclo
                  </th>
                  <th className="border-b px-3 py-1.5 text-right" style={{ borderColor: 'var(--border-subtle)' }}>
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
                  ['Tiempo de simulación (ms)', `${result.singleCycle.ms} ms`, `${result.pipelined.ms} ms`],
                  [
                    'Speedup teórico (5 etapas)',
                    '1.00x (base)',
                    `${result.theoreticalStageSpeedup.toFixed(2)}x`,
                  ],
                ].map(([label, monoVal, pipeVal]) => (
                  <tr key={String(label)} style={{ backgroundColor: 'var(--bg-surface)' }}>
                    <td className="border-b border-r px-3 py-1.5" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                      {label}
                    </td>
                    <td className="border-b border-r px-3 py-1.5 text-right" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}>
                      {monoVal}
                    </td>
                    <td className="border-b px-3 py-1.5 text-right font-semibold" style={{ borderColor: 'var(--border-subtle)', color: 'var(--signal-ok)' }}>
                      {pipeVal}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
