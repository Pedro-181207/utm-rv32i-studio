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

function getHazardMeta(h: StaticHazard): {
  kindLabel: string;
  resolutionChip: string;
  distanceChip: string;
  color: string;
  borderColor: string;
  bg: string;
} {
  if (h.kind === 'load-use') {
    return {
      kindLabel: 'LOAD-USE',
      resolutionChip: 'STALL 1c + FWD',
      distanceChip: `Δ${h.distance} ciclo`,
      color: 'var(--signal-stall)',
      borderColor: 'var(--signal-stall-border)',
      bg: 'var(--signal-stall-bg)',
    };
  }
  if (h.kind === 'control') {
    return {
      kindLabel: 'CONTROL',
      resolutionChip: 'BRANCH FLUSH 2c',
      distanceChip: 'Etapa EX',
      color: 'var(--signal-flush)',
      borderColor: 'var(--signal-flush-border)',
      bg: 'var(--signal-flush-bg)',
    };
  }
  if (h.kind === 'raw-ex') {
    return {
      kindLabel: 'RAW',
      resolutionChip: 'FWD EX→EX',
      distanceChip: `Δ${h.distance} ciclo`,
      color: 'var(--signal-fwd)',
      borderColor: 'var(--stage-mem-border)',
      bg: 'var(--signal-fwd-bg)',
    };
  }
  return {
    kindLabel: 'RAW',
    resolutionChip: 'FWD MEM→EX',
    distanceChip: `Δ${h.distance} ciclos`,
    color: 'var(--signal-fwd)',
    borderColor: 'var(--stage-mem-border)',
    bg: 'var(--signal-fwd-bg)',
  };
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
        className="eda-rail flex min-h-9 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-stall)' }} />
          <span
            className="font-mono-tech crt-glow-text whitespace-nowrap text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Analizador de Riesgos
          </span>
          {summary && (
            <div className="font-mono-tech flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              <span
                className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-semibold leading-tight"
                style={{
                  backgroundColor: 'var(--signal-fwd-bg)',
                  borderColor: 'var(--stage-mem-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="eda-led h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: 'var(--signal-fwd)', color: 'var(--signal-fwd)' }}
                />
                RAW {summary.rawExCount + summary.rawMemCount}
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-semibold leading-tight"
                style={{
                  backgroundColor: 'var(--signal-stall-bg)',
                  borderColor: 'var(--signal-stall-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="eda-led h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: 'var(--signal-stall)', color: 'var(--signal-stall)' }}
                />
                Load-Use {summary.loadUseCount}
              </span>
              <span
                className="inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-semibold leading-tight"
                style={{
                  backgroundColor: 'var(--signal-flush-bg)',
                  borderColor: 'var(--signal-flush-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="eda-led h-1.5 w-1.5 shrink-0"
                  style={{ backgroundColor: 'var(--signal-flush)', color: 'var(--signal-flush)' }}
                />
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
          className="eda-keycap flex h-7 shrink-0 cursor-pointer items-center gap-2 px-2 text-xs font-semibold transition-[background-color,border-color,color,transform,box-shadow] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none motion-reduce:transform-none"
          style={{
            backgroundColor: autoNopEnabled ? 'var(--signal-stall-bg)' : 'var(--bg-elevated)',
            borderColor: autoNopEnabled ? 'var(--signal-stall-border)' : 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full transition-[background-color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] ${autoNopEnabled ? 'eda-led' : ''}`}
            style={{
              backgroundColor: autoNopEnabled ? 'var(--signal-stall)' : 'var(--text-muted)',
              color: 'var(--signal-stall)',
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
        <div className="eda-well min-h-0 flex-1 overflow-y-auto rounded-none border-0 p-1.5">
          <div className="space-y-1.5">
            {summary.hazards.map((h) => {
              const active = h.id === selectedHazardId;
              const meta = getHazardMeta(h);
              const Icon = h.severity === 'flush' ? GitBranch : h.severity === 'stall' ? Cpu : Zap;
              const prodHex = `0x${h.producerAddr.toString(16).toUpperCase().padStart(2, '0')}`;
              const consHex = `0x${h.consumerAddr.toString(16).toUpperCase().padStart(2, '0')}`;

              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onSelectHazard(h)}
                  className="flex w-full cursor-pointer flex-col gap-1.5 rounded-md border px-2.5 py-2 text-left text-xs transition-[background-color,border-color,transform] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--bg-hover)] active:[transform:scale(0.99)] motion-reduce:transition-none motion-reduce:transform-none"
                  style={{
                    backgroundColor: active ? meta.bg : 'var(--bg-surface)',
                    borderColor: active ? meta.borderColor : 'var(--border-subtle)',
                    boxShadow: active ? `inset 3px 0 0 ${meta.color}` : `inset 3px 0 0 transparent`,
                  }}
                >
                  {/* Fila superior: badges de severidad, distancia y resolución + transición de PC */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="font-mono-tech inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                        style={{
                          backgroundColor: meta.bg,
                          borderColor: meta.borderColor,
                          color: 'var(--text-primary)',
                        }}
                      >
                        <Icon className="h-3 w-3 shrink-0" style={{ color: meta.color }} />
                        <span>{meta.kindLabel}</span>
                      </span>

                      <span
                        className="font-mono-tech rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {meta.distanceChip}
                      </span>

                      <span
                        className="font-mono-tech inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold leading-none"
                        style={{
                          backgroundColor: 'var(--bg-editor)',
                          borderColor: meta.borderColor,
                          color: meta.color,
                        }}
                      >
                        <span
                          aria-hidden="true"
                          className="eda-led h-1.5 w-1.5 shrink-0"
                          style={{ backgroundColor: meta.color, color: meta.color }}
                        />
                        {meta.resolutionChip}
                      </span>
                    </div>

                    <span
                      className="eda-well font-mono-tech shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {prodHex} → {consHex}
                    </span>
                  </div>

                  {/* Fila inferior: título y explicación de hardware */}
                  <div className="min-w-0 pl-0.5">
                    <div className="font-mono-tech truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {h.title}
                    </div>
                    <div className="truncate text-[11.5px]" style={{ color: 'var(--text-secondary)' }}>
                      {h.hardwareResolution}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
