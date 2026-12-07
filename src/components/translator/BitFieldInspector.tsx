import React from 'react';
import { Binary } from 'lucide-react';
import { Instruction } from '../../core/ir';
import { BitFieldRole, inspectInstructionBits, RV32I_ISA } from '../../core/isa/rv32iSpec';
import { renderInstructionInline } from '../../core/rv32i/asmBackend';

interface Props {
  instruction: Instruction | null;
  instructions: Instruction[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
}

const ROLE_COLORS: Record<BitFieldRole, { bg: string; border: string; text: string }> = {
  funct7: { bg: 'var(--stage-id-bg)', border: 'var(--stage-id-border)', text: 'var(--stage-id)' },
  rs2: { bg: 'var(--stage-wb-bg)', border: 'var(--stage-wb-border)', text: 'var(--stage-wb)' },
  rs1: { bg: 'var(--stage-mem-bg)', border: 'var(--stage-mem-border)', text: 'var(--stage-mem)' },
  funct3: { bg: 'var(--stage-if-bg)', border: 'var(--stage-if-border)', text: 'var(--stage-if)' },
  rd: { bg: 'var(--stage-ex-bg)', border: 'var(--stage-ex-border)', text: 'var(--stage-ex)' },
  opcode: { bg: 'var(--signal-flush-bg)', border: 'var(--signal-flush-border)', text: 'var(--signal-flush)' },
  imm: { bg: 'var(--stage-ex-bg)', border: 'var(--stage-ex-border)', text: 'var(--stage-ex)' },
};

export const BitFieldInspector: React.FC<Props> = ({
  instruction,
  instructions,
  selectedIndex,
  onSelectIndex,
}) => {
  if (!instruction) {
    return (
      <div className="eda-panel flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        <div
          className="eda-rail flex shrink-0 items-center gap-2 border-b px-3 py-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Binary className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span
            className="font-mono-tech whitespace-nowrap text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Inspector de Bits (32-bit)
          </span>
        </div>
        <div
          className="eda-well flex min-h-0 flex-1 items-center justify-center rounded-none border-0 px-4 text-center text-xs leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          Traduce un programa RV32I y haz clic en cualquier instrucción para inspeccionar sus 32 bits exactos.
        </div>
      </div>
    );
  }

  const info = inspectInstructionBits(instruction.word, instruction.address);
  const gridCols = info.segments
    .map((seg) => {
      const widthBits = seg.msb - seg.lsb + 1;
      const rangeText = seg.msb === seg.lsb ? `${seg.msb}` : `${seg.msb}:${seg.lsb}`;
      const headerMinPx = Math.ceil((seg.name.length + rangeText.length + 2) * 6.4) + 20;
      const bitsMinPx = Math.ceil(widthBits * 7.2) + 12;
      const minPx = Math.max(64, headerMinPx, bitsMinPx);
      return `minmax(${minPx}px, ${widthBits}fr)`;
    })
    .join(' ');

  return (
    <div className="eda-panel flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      {/* Cabecera */}
      <div
        className="eda-rail flex min-h-10 shrink-0 min-w-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Binary className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span
            className="font-mono-tech whitespace-nowrap text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Inspector de Bits
          </span>
          <span
            className="font-mono-tech shrink-0 rounded border px-1.5 py-0.5 text-xs font-semibold leading-tight"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-active)',
              color: 'var(--text-primary)',
            }}
          >
            Fmt {info.format}
          </span>
          <span
            className="font-mono-tech truncate text-xs font-semibold"
            style={{ color: 'var(--text-primary)' }}
            title={renderInstructionInline(instruction, RV32I_ISA)}
          >
            {renderInstructionInline(instruction, RV32I_ISA)}
          </span>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-2">
          <span
            className="font-mono-tech hidden whitespace-nowrap text-xs sm:inline"
            style={{ color: 'var(--text-secondary)' }}
          >
            0x{instruction.address.toString(16).toUpperCase().padStart(4, '0')} · {info.hex}
          </span>
          {instructions.length > 0 && (
            <select
              aria-label="Seleccionar instrucción para inspeccionar bits"
              value={selectedIndex}
              onChange={(e) => onSelectIndex(Number(e.target.value))}
              className="eda-select font-mono-tech h-7 max-w-[196px] truncate px-2 text-xs"
            >
              {instructions.map((ins, idx) => (
                <option key={`${ins.address}-${idx}`} value={idx}>
                  [0x{ins.address.toString(16).toUpperCase().padStart(3, '0')}] {renderInstructionInline(ins, RV32I_ISA)}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Pista del analizador de bits + resumen */}
      <div
        className="flex min-h-0 min-w-0 flex-1 items-stretch overflow-x-auto"
        style={{ backgroundColor: 'var(--bg-editor)' }}
      >
        <div
          className="grid min-h-full w-full min-w-0 divide-x divide-[var(--border-subtle)]"
          style={{ gridTemplateColumns: gridCols }}
        >
          {info.segments.map((seg, idx) => {
            const widthBits = seg.msb - seg.lsb + 1;
            const palette = ROLE_COLORS[seg.role];
            const rangeText = seg.msb === seg.lsb ? `${seg.msb}` : `${seg.msb}:${seg.lsb}`;
            return (
              <div
                key={`${seg.name}-${idx}`}
                style={{
                  backgroundColor: palette.bg,
                  ['--seg-border' as string]: palette.border,
                }}
                className="flex min-w-0 flex-col justify-between px-1.5 py-2 transition-[box-shadow] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:[box-shadow:inset_0_0_0_1px_var(--seg-border)] motion-reduce:transition-none"
                title={`${seg.name} [${rangeText}] (${widthBits}b): ${seg.bits} · ${seg.meaning}`}
              >
                <div className="flex items-center justify-between gap-1 text-xs leading-tight">
                  <span className="flex min-w-0 items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: palette.text }}
                    />
                    <span className="font-mono-tech truncate font-bold" style={{ color: 'var(--text-primary)' }}>
                      {seg.name}
                    </span>
                  </span>
                  <span className="font-mono-tech shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    [{rangeText}]
                  </span>
                </div>
                <div
                  className="font-mono-tech my-1.5 truncate text-center text-xs font-bold tracking-wider"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {seg.bits}
                </div>
                <div
                  className="font-mono-tech flex items-center justify-between gap-1 text-xs leading-tight"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span className="shrink-0">d:{seg.value}</span>
                  <span className="truncate">
                    {seg.meaning.startsWith(`${seg.name} = `)
                      ? seg.meaning.slice(seg.name.length + 3)
                      : seg.meaning}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Resumen numérico compacto */}
      <div
        className="eda-rail font-mono-tech flex min-h-8 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-1.5 text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          <strong style={{ color: 'var(--text-primary)' }}>HEX</strong> {info.hex}
        </span>
        <span>
          <strong style={{ color: 'var(--text-primary)' }}>opcode</strong>{' '}
          {info.summary.opcode.toString(2).padStart(7, '0')}
        </span>
        {info.summary.rd !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-ex)' }}>rd</strong> x{info.summary.rd}
          </span>
        )}
        {info.summary.funct3 !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-if)' }}>f3</strong>{' '}
            {info.summary.funct3.toString(2).padStart(3, '0')}
          </span>
        )}
        {info.summary.rs1 !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-mem)' }}>rs1</strong> x{info.summary.rs1}
          </span>
        )}
        {info.summary.rs2 !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-wb)' }}>rs2</strong> x{info.summary.rs2}
          </span>
        )}
        {info.summary.funct7 !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-id)' }}>f7</strong>{' '}
            {info.summary.funct7.toString(2).padStart(7, '0')}
          </span>
        )}
        {info.summary.imm !== undefined && (
          <span>
            <strong style={{ color: 'var(--stage-ex)' }}>imm</strong> {info.summary.imm}
          </span>
        )}
      </div>
    </div>
  );
};
