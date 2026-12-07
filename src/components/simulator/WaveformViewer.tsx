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
      <div
        className="eda-oled-screen font-mono-tech flex h-full items-center p-4 text-xs"
        style={{ color: 'var(--scope-text-muted)' }}
      >
        Sin muestras de onda registradas todavía.
      </div>
    );
  }

  const shown = samples.slice(0, 60);
  const labelW = 176;
  const colW = 86;
  const rowH = 27;
  const headerH = 30;

  const signals: Array<{
    name: string;
    widthTag: string;
    kind: 'clk' | 'bit' | 'bus';
    color: string;
    fillBg?: string;
    getVal: (s: WaveformSample) => number | string;
    isSpecial?: (s: WaveformSample) => boolean;
  }> = [
    { name: 'CLK', widthTag: '50MHz', kind: 'clk', color: 'var(--scope-stage-mem)', getVal: () => 1 },
    { name: 'PC_IF', widthTag: '32b', kind: 'bus', color: 'var(--scope-stage-if)', getVal: (s) => hexS(s.pcIf) },
    { name: 'Instr_IF', widthTag: '32b', kind: 'bus', color: 'var(--scope-stage-id)', getVal: (s) => hexS(s.instrIf) },
    {
      name: 'branch_taken',
      widthTag: '1b',
      kind: 'bit',
      color: 'var(--scope-signal-flush)',
      fillBg: 'var(--scope-signal-flush-bg)',
      getVal: (s) => s.branchTaken,
    },
    {
      name: 'id_ex_bubble',
      widthTag: '1b',
      kind: 'bit',
      color: 'var(--scope-signal-stall)',
      fillBg: 'var(--scope-signal-stall-bg)',
      getVal: (s) => s.idExBubble,
    },
    {
      name: 'forward_a',
      widthTag: '2b',
      kind: 'bus',
      color: 'var(--scope-signal-fwd)',
      getVal: (s) => s.forwardA.toString(2).padStart(2, '0'),
      isSpecial: (s) => s.forwardA !== 0,
    },
    {
      name: 'forward_b',
      widthTag: '2b',
      kind: 'bus',
      color: 'var(--scope-signal-fwd)',
      getVal: (s) => s.forwardB.toString(2).padStart(2, '0'),
      isSpecial: (s) => s.forwardB !== 0,
    },
    { name: 'alu_res_EX', widthTag: '32b', kind: 'bus', color: 'var(--scope-stage-ex)', getVal: (s) => hexS(s.aluResEx) },
    { name: 'wb_data', widthTag: '32b', kind: 'bus', color: 'var(--scope-stage-wb)', getVal: (s) => hexS(s.wbData) },
  ];

  const totalW = labelW + shown.length * colW + 14;
  const totalH = headerH + signals.length * rowH + 8;
  const activeIdx = shown.findIndex((s) => s.cycle === selectedCycle);
  const cursorX = activeIdx >= 0 ? labelW + activeIdx * colW : null;

  return (
    <div className="eda-oled-screen h-full min-h-0 w-full min-w-0 overflow-auto">
      <svg
        width={totalW}
        height={totalH}
        className="crt-svg-bloom block select-none"
        style={{ fontFamily: "'IBM Plex Mono', monospace", fontVariantNumeric: 'tabular-nums' }}
      >
        {/* Cabecera de regla temporal: C0 · 0ns, C1 · 20ns... */}
        <rect x={0} y={0} width={totalW} height={headerH} fill="var(--scope-elevated)" />
        <line x1={0} y1={headerH} x2={totalW} y2={headerH} stroke="var(--scope-border-strong)" strokeWidth={1} />
        <text x={12} y={19} fontSize={11.5} fontWeight="700" letterSpacing="0.05em" fill="var(--scope-text-sec)">
          CANAL VHDL
        </text>
        <line x1={labelW} y1={0} x2={labelW} y2={totalH} stroke="var(--scope-border-strong)" strokeWidth={1.2} />

        {shown.map((s, i) => {
          const x = labelW + i * colW;
          const active = s.cycle === selectedCycle;
          const ns = s.cycle * 20;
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
                fill={active ? 'var(--scope-accent-soft)' : 'transparent'}
              />
              {active && (
                <rect x={x} y={0} width={colW} height={3} fill="var(--scope-accent)" />
              )}
              <line
                x1={x}
                y1={0}
                x2={x}
                y2={totalH}
                stroke={active ? 'var(--scope-border-strong)' : 'var(--scope-border)'}
                strokeWidth={active ? 1.1 : 0.8}
                strokeDasharray={active ? undefined : '2 3'}
              />
              <text
                x={x + colW / 2}
                y={19.5}
                fontSize={12}
                fontWeight={active ? '700' : '500'}
                fill={active ? 'var(--scope-text)' : 'var(--scope-text-sec)'}
                textAnchor="middle"
              >
                C{s.cycle} · {ns}ns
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
              <rect
                x={0}
                y={yTop}
                width={labelW}
                height={rowH}
                fill={rowIdx % 2 === 0 ? 'var(--scope-surface)' : 'var(--scope-bg)'}
              />
              <line
                x1={0}
                y1={yTop + rowH}
                x2={totalW}
                y2={yTop + rowH}
                stroke="var(--scope-border)"
                strokeWidth={0.75}
              />

              {/* Indicador de canal tipo Saleae Logic */}
              <circle cx={12} cy={yMid} r={3} fill={sig.color} />
              <text x={22} y={yMid + 4} fontSize={12} fontWeight="600" fill="var(--scope-text)">
                {sig.name}
              </text>
              <text x={labelW - 8} y={yMid + 4} fontSize={11.5} fill="var(--scope-text-muted)" textAnchor="end">
                {sig.widthTag}
              </text>

              {sig.kind === 'clk' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const half = colW / 2;
                  return (
                    <g key={s.cycle}>
                      <path
                        d={`M ${x} ${yLow} L ${x} ${yHigh} L ${x + half} ${yHigh} L ${x + half} ${yLow} L ${x + colW} ${yLow}`}
                        fill="none"
                        stroke={sig.color}
                        strokeWidth={1.9}
                      />
                      <polygon
                        points={`${x - 2.5},${yMid + 1.5} ${x + 2.5},${yMid + 1.5} ${x},${yMid - 3.5}`}
                        fill={sig.color}
                        opacity={0.9}
                      />
                    </g>
                  );
                })}

              {sig.kind === 'bit' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const val = Number(sig.getVal(s));
                  const prevVal = i > 0 ? Number(sig.getVal(shown[i - 1])) : val;
                  const y = val === 1 ? yHigh : yLow;
                  const yPrev = prevVal === 1 ? yHigh : yLow;
                  const edgeChanged = i > 0 && val !== prevVal;
                  return (
                    <g
                      key={s.cycle}
                      className="cursor-pointer"
                      onClick={() => onSelectCycle?.(s.cycle)}
                    >
                      {val === 1 && sig.fillBg && (
                        <rect x={x} y={yHigh} width={colW} height={yLow - yHigh} fill={sig.fillBg} />
                      )}
                      {edgeChanged && (
                        <line x1={x} y1={yPrev} x2={x} y2={y} stroke={sig.color} strokeWidth={2.1} />
                      )}
                      <line x1={x} y1={y} x2={x + colW} y2={y} stroke={sig.color} strokeWidth={2} />
                      {edgeChanged && (
                        <circle cx={x} cy={y} r={2.8} fill={sig.color} />
                      )}
                    </g>
                  );
                })}

              {sig.kind === 'bus' &&
                shown.map((s, i) => {
                  const x = labelW + i * colW;
                  const txt = String(sig.getVal(s));
                  const special = sig.isSpecial?.(s) ?? false;
                  return (
                    <g
                      key={s.cycle}
                      className="cursor-pointer"
                      onClick={() => onSelectCycle?.(s.cycle)}
                    >
                      <polygon
                        points={`${x + 2},${yMid} ${x + 6},${yHigh} ${x + colW - 6},${yHigh} ${x + colW - 2},${yMid} ${x + colW - 6},${yLow} ${x + 6},${yLow}`}
                        fill={special ? 'var(--scope-signal-fwd-bg)' : 'var(--scope-surface)'}
                        stroke={sig.color}
                        strokeWidth={special ? 1.8 : 1.05}
                      />
                      <text
                        x={x + colW / 2}
                        y={yMid + 4}
                        fontSize={12}
                        fontWeight={special ? '700' : '500'}
                        fill={special ? sig.color : 'var(--scope-text)'}
                        textAnchor="middle"
                      >
                        {txt}
                      </text>
                    </g>
                  );
                })}
            </g>
          );
        })}

        {/* Cursor luminoso del ciclo seleccionado */}
        {cursorX !== null && (
          <g className="pointer-events-none">
            <line
              x1={cursorX}
              y1={0}
              x2={cursorX}
              y2={totalH}
              stroke="var(--scope-accent)"
              strokeWidth={5}
              opacity={0.22}
            />
            <line
              x1={cursorX}
              y1={0}
              x2={cursorX}
              y2={totalH}
              stroke="var(--scope-accent)"
              strokeWidth={2}
            />
            <polygon
              points={`${cursorX - 5},0 ${cursorX + 5},0 ${cursorX},7`}
              fill="var(--scope-accent)"
            />
          </g>
        )}
      </svg>
    </div>
  );
};
