import React from 'react';
import { AlertTriangle, Cpu, GitBranch, Sparkles, Zap } from 'lucide-react';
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
    <div
      className="flex h-full min-h-0 min-w-0 flex-col gap-2 overflow-hidden rounded-md border p-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-stall)' }} />
          <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Analizador de Riesgos
          </span>
          {summary && (
            <div className="font-mono-tech flex items-center gap-1 text-[10px]">
              <span
                className="rounded border px-1.5 py-0.5"
                style={{
                  backgroundColor: 'var(--signal-fwd-bg)',
                  borderColor: 'var(--stage-wb-border)',
                  color: 'var(--signal-fwd)',
                }}
              >
                RAW {summary.rawExCount + summary.rawMemCount}
              </span>
              <span
                className="rounded border px-1.5 py-0.5"
                style={{
                  backgroundColor: 'var(--signal-stall-bg)',
                  borderColor: 'var(--stage-ex-border)',
                  color: 'var(--signal-stall)',
                }}
              >
                Load-Use {summary.loadUseCount}
              </span>
              <span
                className="rounded border px-1.5 py-0.5"
                style={{
                  backgroundColor: 'var(--signal-flush-bg)',
                  borderColor: 'rgba(244, 63, 94, 0.42)',
                  color: 'var(--signal-flush)',
                }}
              >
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
          className="flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[10.5px] font-semibold transition-all"
          style={{
            backgroundColor: autoNopEnabled ? 'var(--signal-stall-bg)' : 'var(--bg-elevated)',
            borderColor: autoNopEnabled ? 'var(--signal-stall)' : 'var(--border-strong)',
            color: autoNopEnabled ? 'var(--signal-stall)' : 'var(--text-secondary)',
          }}
        >
          <Sparkles className="h-3 w-3" />
          <span>Auto-NOP{autoNopEnabled ? ' · ON' : ''}</span>
        </button>
      </div>

      {!summary || summary.hazards.length === 0 ? (
        <div
          className="font-mono-tech flex min-h-0 flex-1 items-center justify-center rounded border px-3 text-center text-[11px]"
          style={{
            backgroundColor: 'var(--bg-editor)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          {summary
            ? 'Sin riesgos de datos o control detectados en el programa actual.'
            : 'Disponible para programas RV32I.'}
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
          {summary.hazards.map((h) => {
            const active = h.id === selectedHazardId;
            const color =
              h.severity === 'stall'
                ? 'var(--signal-stall)'
                : h.severity === 'flush'
                  ? 'var(--signal-flush)'
                  : 'var(--signal-fwd)';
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
                className="flex w-full items-start justify-between gap-2 rounded border px-2 py-1 text-left text-xs transition-colors"
                style={{
                  backgroundColor: active ? bgActive : 'var(--bg-elevated)',
                  borderColor: active ? color : 'var(--border-subtle)',
                }}
              >
                <div className="flex min-w-0 items-start gap-1.5">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color }} />
                  <div className="min-w-0">
                    <div className="font-mono-tech truncate text-[10.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {h.title}
                    </div>
                    <div className="truncate text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {h.hardwareResolution}
                    </div>
                  </div>
                </div>
                <span className="font-mono-tech shrink-0 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  0x{h.producerAddr.toString(16).toUpperCase()}→0x{h.consumerAddr.toString(16).toUpperCase()}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
