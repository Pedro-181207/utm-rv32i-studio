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
    <div
      className="flex flex-col gap-2 rounded border p-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4" style={{ color: 'var(--signal-stall)' }} />
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Analizador Estático de Dependencias y Riesgos
          </span>
          {summary && (
            <div className="font-mono-tech flex items-center gap-1.5 text-[11px]">
              <span className="rounded border px-1.5 py-0.5" style={{ borderColor: 'var(--signal-fwd)', color: 'var(--signal-fwd)' }}>
                RAW: {summary.rawExCount + summary.rawMemCount}
              </span>
              <span className="rounded border px-1.5 py-0.5" style={{ borderColor: 'var(--signal-stall)', color: 'var(--signal-stall)' }}>
                Load-Use: {summary.loadUseCount}
              </span>
              <span className="rounded border px-1.5 py-0.5" style={{ borderColor: 'var(--signal-flush)', color: 'var(--signal-flush)' }}>
                Control: {summary.controlCount}
              </span>
            </div>
          )}
        </div>

        <label
          className="flex cursor-pointer items-center gap-2 rounded border px-2 py-1 text-[11px] font-medium"
          style={{
            backgroundColor: autoNopEnabled ? 'rgba(234, 179, 8, 0.12)' : 'var(--bg-elevated)',
            borderColor: autoNopEnabled ? 'var(--signal-stall)' : 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <input
            type="checkbox"
            checked={autoNopEnabled}
            onChange={(e) => onToggleAutoNop(e.target.checked)}
            className="accent-amber-500"
          />
          <span>Modo Pipeline sin Forwarding (Auto-NOP)</span>
        </label>
      </div>

      {!summary || summary.hazards.length === 0 ? (
        <div className="font-mono-tech py-2 text-xs" style={{ color: 'var(--text-muted)' }}>
          {summary
            ? 'Sin riesgos de datos o control detectados en el programa actual.'
            : 'Disponible para programas RV32I.'}
        </div>
      ) : (
        <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
          {summary.hazards.map((h) => {
            const active = h.id === selectedHazardId;
            const color =
              h.severity === 'stall'
                ? 'var(--signal-stall)'
                : h.severity === 'flush'
                  ? 'var(--signal-flush)'
                  : 'var(--signal-fwd)';
            const Icon = h.severity === 'flush' ? GitBranch : h.severity === 'stall' ? Cpu : Zap;
            return (
              <button
                key={h.id}
                type="button"
                onClick={() => onSelectHazard(h)}
                className="flex w-full items-start justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-xs transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-hover)' : 'var(--bg-elevated)',
                  borderColor: active ? color : 'var(--border-subtle)',
                }}
              >
                <div className="flex items-start gap-2">
                  <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color }} />
                  <div>
                    <div className="font-mono-tech text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {h.title}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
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
