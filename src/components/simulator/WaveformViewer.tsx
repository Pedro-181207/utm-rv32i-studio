import React from 'react';
import { WaveformSample } from '../../core/simulator/pipelineSim';
import { u32 } from '../../core/isa/formats';

interface Props {
  samples: readonly WaveformSample[];
  selectedCycle: number;
  onSelectCycle?: (cycle: number) => void;
}

function hexS(v: number): string {
  return u32(v).toString(16).toUpperCase().padStart(4, '0');
}

export const WaveformViewer: React.FC<Props> = ({ samples, selectedCycle, onSelectCycle }) => {
  if (samples.length === 0) {
    return (
      <div className="font-mono-tech p-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Sin muestras de onda registradas todavía.
      </div>
    );
  }

  const shown = samples.slice(0, 60);
  const labelW = 140;
  const colW = 46;
  const rowH = 26;
  const headerH = 24;

  const signals: Array<{
    name: string;
    kind: 'clk' | 'bit' | 'bus';
    color: string;
    getVal: (s: WaveformSample) => number | string;
  }> = [
    { name: 'CLK', kind: 'clk', color: 'var(--signal-ok)', getVal: () => 1 },
    { name: 'PC_IF', kind: 'bus', color: 'var(--text-primary)', getVal: (s) => hexS(s.pcIf) },
    { name: 'Instr_IF', kind: 'bus', color: 'var(--accent)', getVal: (s) => hexS(s.instrIf) },
    { name: 'branch_taken', kind: 'bit', color: 'var(--signal-flush)', getVal: (s) => s.branchTaken },
    { name: 'id_ex_bubble', kind: 'bit', color: 'var(--signal-stall)', getVal: (s) => s.idExBubble },
    { name: 'forward_a', kind: 'bus', color: 'var(--signal-fwd)', getVal: (s) => s.forwardA.toString(2).padStart(2, '0') },
    { name: 'forward_b', kind: 'bus', color: 'var(--signal-fwd)', getVal: (s) => s.forwardB.toString(2).padStart(2, '0') },
    { name: 'alu_res_EX', kind: 'bus', color: 'var(--signal-ok)', getVal: (s) => hexS(s.aluResEx) },
    { name: 'wb_data', kind: 'bus', color: 'var(--signal-ok)', getVal: (s) => hexS(s.wbData) },
  ];

  const totalW = labelW + shown.length * colW + 16;
  const totalH = headerH + signals.length * rowH + 8;

  return (
    <div className="h-full overflow-auto" style={{ backgroundColor: 'var(--bg-editor)' }}>
      <svg
        width={totalW}
        height={totalH}
        className="block select-none"
        style={{ fontFamily: "'JetBrains Mono', monospace" }}
      >
        {/* Cabecera de ciclos */}
        <rect x={0} y={0} width={totalW} height={headerH} fill="var(--bg-elevated)" />
        <text x={10} y={16} fontSize={10} fontWeight="700" fill="var(--text-secondary)">
          Señal VHDL
        </text>
        {shown.map((s, i) => {
          const x = labelW + i * colW;
          const active = s.cycle === selectedCycle;
          return (
            <g
              key={s.cycle}
              className="cursor-pointer"
              onClick={() => onSelectCycle?.(s.cycle)}
            >
              <rect
                x={x}
                y={0}
                width={colW}
                height={totalH}
                fill={active ? 'rgba(245, 158, 11, 0.11)' : 'transparent'}
              />
              <line x1={x} y1={0} x2={x} y2={totalH} stroke="var(--border-subtle)" strokeWidth={1} />
              <text
                x={x + colW / 2}
                y={16}
                fontSize={10}
                fontWeight={active ? '700' : '500'}
                fill={active ? 'var(--accent)' : 'var(--text-muted)'}
                textAnchor="middle"
              >
                {s.cycle}ns
              </text>
            </g>
          );
        })}

        {/* Filas de señales */}
        {signals.map((sig, rowIdx) => {
          const yTop = headerH + rowIdx * rowH;
          const yLow = yTop + rowH - 5;
          const yHigh = yTop + 5;
          const yMid = yTop + rowH / 2;

          return (
            <g key={sig.name}>
              <line x1={0} y1={yTop + rowH} x2={totalW} y2={yTop + rowH} stroke="var(--border-subtle)" strokeWidth={0.7} />
              <text x={10} y={yMid + 3} fontSize={10.5} fontWeight="600" fill="var(--text-primary)">
                {sig.name}
              </text>

              {sig.kind === 'clk' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const half = colW / 2;
                  return (
                    <path
                      key={s.cycle}
                      d={`M ${x} ${yLow} L ${x} ${yHigh} L ${x + half} ${yHigh} L ${x + half} ${yLow} L ${x + colW} ${yLow}`}
                      fill="none"
                      stroke={sig.color}
                      strokeWidth={1.6}
                    />
                  );
                })}

              {sig.kind === 'bit' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const val = Number(sig.getVal(s));
                  const prevVal = i > 0 ? Number(sig.getVal(shown[i - 1])) : val;
                  const y = val === 1 ? yHigh : yLow;
                  const yPrev = prevVal === 1 ? yHigh : yLow;
                  return (
                    <g key={s.cycle}>
                      {i > 0 && val !== prevVal && (
                        <line x1={x} y1={yPrev} x2={x} y2={y} stroke={sig.color} strokeWidth={1.8} />
                      )}
                      <line x1={x} y1={y} x2={x + colW} y2={y} stroke={sig.color} strokeWidth={1.8} />
                    </g>
                  );
                })}

              {sig.kind === 'bus' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const txt = String(sig.getVal(s));
                  return (
                    <g key={s.cycle}>
                      <polygon
                        points={`${x + 3},${yMid} ${x + 6},${yHigh} ${x + colW - 6},${yHigh} ${x + colW - 3},${yMid} ${x + colW - 6},${yLow} ${x + 6},${yLow}`}
                        fill="var(--bg-surface)"
                        stroke={sig.color}
                        strokeWidth={1}
                        opacity={0.9}
                      />
                      <text x={x + colW / 2} y={yMid + 3} fontSize={8.5} fill={sig.color} textAnchor="middle">
                        {txt}
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
