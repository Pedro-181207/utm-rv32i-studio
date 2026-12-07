import React from 'react';
import { AlertTriangle, Cpu, GitBranch, Zap } from 'lucide-react';
import { HazardSummary, StaticHazard } from '../../core/analyzer/hazardAnalyzer';

interface Props {
  summary: HazardSummary | null;
  selectedHazardId: string | null;
  onSelectHazard: (hazard: StaticHazard) => void;
  autoNopEnabled: boolean;
  onToggleAutoNop: (enabled: boolean) => void;
}

export const HazardPanel: React.FC<Props> = ({
  summary,
  selectedHazardId,
  onSelectHazard,
  autoNopEnabled,
  onToggleAutoNop,
}) => {
  return (
    <div className="eda-panel flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      <div
        className="eda-rail flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-stall)' }} />
          <span
            className="font-mono-tech whitespace-nowrap text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Analizador de Riesgos
          </span>
          {summary && (
            <div className="font-mono-tech flex flex-wrap items-center gap-1.5 text-xs">
              <span
                className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 leading-tight"
                style={{
                  backgroundColor: 'var(--signal-fwd-bg)',
                  borderColor: 'var(--stage-wb-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--signal-fwd)' }} />
                RAW {summary.rawExCount + summary.rawMemCount}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 leading-tight"
                style={{
                  backgroundColor: 'var(--signal-stall-bg)',
                  borderColor: 'var(--signal-stall-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--signal-stall)' }} />
                Load-Use {summary.loadUseCount}
              </span>
              <span
                className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 leading-tight"
                style={{
                  backgroundColor: 'var(--signal-flush-bg)',
                  borderColor: 'var(--signal-flush-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: 'var(--signal-flush)' }} />
                Control {summary.controlCount}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-pressed={autoNopEnabled}
          onClick={() => onToggleAutoNop(!autoNopEnabled)}
          title="Inserta instrucciones NOP automáticamente para hardware sin Forwarding Unit"
          className="eda-keycap flex h-7 shrink-0 items-center gap-2 px-2 text-xs font-semibold transition-[background-color,border-color,color,transform,box-shadow] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:transform-none"
          style={{
            backgroundColor: autoNopEnabled ? 'var(--signal-stall-bg)' : 'var(--bg-elevated)',
            borderColor: autoNopEnabled ? 'var(--signal-stall-border)' : 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            aria-hidden="true"
            className="h-2 w-2 shrink-0 rounded-full transition-[background-color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={{
              backgroundColor: autoNopEnabled ? 'var(--signal-stall)' : 'var(--text-muted)',
            }}
          />
          <span className="whitespace-nowrap">Auto-NOP</span>
          <span
            aria-hidden="true"
            className="inline-flex h-4 w-7 shrink-0 items-center rounded-full border p-0.5 transition-[background-color,border-color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)]"
            style={{
              backgroundColor: autoNopEnabled ? 'var(--bg-editor)' : 'var(--bg-app)',
              borderColor: autoNopEnabled ? 'var(--signal-stall-border)' : 'var(--border-strong)',
            }}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full transition-[transform] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:transform-none ${
                autoNopEnabled ? '[transform:translateX(12px)]' : '[transform:translateX(0px)]'
              }`}
              style={{
                backgroundColor: autoNopEnabled ? 'var(--signal-stall)' : 'var(--text-secondary)',
              }}
            />
          </span>
          <span className="font-mono-tech w-[26px] text-center text-xs font-bold">
            {autoNopEnabled ? 'ON' : 'OFF'}
          </span>
        </button>
      </div>

      {!summary || summary.hazards.length === 0 ? (
        <div
          className="eda-well font-mono-tech flex min-h-0 flex-1 items-center justify-center rounded-none border-0 px-4 text-center text-xs leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {summary
            ? 'Sin riesgos de datos o control detectados en el programa actual.'
            : 'Disponible para programas RV32I.'}
        </div>
      ) : (
        <div className="eda-well min-h-0 flex-1 overflow-y-auto rounded-none border-0">
          <div className="divide-y divide-[var(--border-subtle)]">
            {summary.hazards.map((h) => {
              const active = h.id === selectedHazardId;
              const color =
                h.severity === 'stall'
                  ? 'var(--signal-stall)'
                  : h.severity === 'flush'
                    ? 'var(--signal-flush)'
                    : 'var(--signal-fwd)';
              const borderColor =
                h.severity === 'stall'
                  ? 'var(--signal-stall-border)'
                  : h.severity === 'flush'
                    ? 'var(--signal-flush-border)'
                    : 'var(--stage-wb-border)';
              const bgActive =
                h.severity === 'stall'
                  ? 'var(--signal-stall-bg)'
                  : h.severity === 'flush'
                    ? 'var(--signal-flush-bg)'
                    : 'var(--signal-fwd-bg)';
              const Icon = h.severity === 'flush' ? GitBranch : h.severity === 'stall' ? Cpu : Zap;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHazard(h)}
                  className="flex w-full items-start justify-between gap-2.5 px-3 py-2 text-left text-xs transition-[background-color,color,transform] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--bg-hover)] active:[transform:scale(0.99)] motion-reduce:transition-none motion-reduce:transform-none"
                  style={{
                    backgroundColor: active ? bgActive : 'transparent',
                    boxShadow: active ? `inset 0 0 0 1px ${borderColor}` : 'none',
                  }}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color }} />
                    <div className="min-w-0">
                      <div className="font-mono-tech truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {h.title}
                      </div>
                      <div className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {h.hardwareResolution}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-tech shrink-0 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    0x{h.producerAddr.toString(16).toUpperCase()}→0x{h.consumerAddr.toString(16).toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
