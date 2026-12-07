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
  funct7: { bg: 'rgba(167, 139, 250, 0.14)', border: 'rgba(167, 139, 250, 0.45)', text: 'var(--stage-id)' },
  rs2: { bg: 'rgba(34, 211, 238, 0.14)', border: 'rgba(34, 211, 238, 0.45)', text: 'var(--stage-wb)' },
  rs1: { bg: 'rgba(52, 211, 153, 0.14)', border: 'rgba(52, 211, 153, 0.45)', text: 'var(--stage-mem)' },
  funct3: { bg: 'rgba(96, 165, 250, 0.14)', border: 'rgba(96, 165, 250, 0.45)', text: 'var(--stage-if)' },
  rd: { bg: 'rgba(245, 158, 11, 0.14)', border: 'rgba(245, 158, 11, 0.45)', text: 'var(--stage-ex)' },
  opcode: { bg: 'rgba(244, 63, 94, 0.14)', border: 'rgba(244, 63, 94, 0.45)', text: 'var(--signal-flush)' },
  imm: { bg: 'rgba(245, 158, 11, 0.13)', border: 'rgba(245, 158, 11, 0.40)', text: 'var(--stage-ex)' },
};

export const BitFieldInspector: React.FC<Props> = ({
  instruction,
  instructions,
  selectedIndex,
  onSelectIndex,
}) => {
  if (!instruction) {
    return (
      <div
        className="flex h-full min-h-0 min-w-0 items-center justify-center rounded-md border p-3 text-center text-xs"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        Traduce un programa RV32I y haz clic en cualquier instrucción para inspeccionar sus 32 bits exactos.
      </div>
    );
  }

  const info = inspectInstructionBits(instruction.word, instruction.address);
  const gridCols = info.segments
    .map((seg) => {
      const widthBits = seg.msb - seg.lsb + 1;
      const minPx =
        widthBits === 1
          ? 42
          : seg.name.length >= 6 || widthBits <= 3
            ? 94
            : widthBits <= 5
              ? 82
              : 94;
      return `minmax(${minPx}px, ${widthBits}fr)`;
    })
    .join(' ');

  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-md border p-2.5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Cabecera */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <Binary className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Inspector de Bits (32-bit)
          </span>
          <span
            className="font-mono-tech shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-active)',
              color: 'var(--accent)',
            }}
          >
            Formato {info.format}
          </span>
          <span className="font-mono-tech truncate text-[11px] font-semibold" style={{ color: 'var(--signal-ok)' }}>
            {renderInstructionInline(instruction, RV32I_ISA)}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1.5">
          <span className="font-mono-tech hidden whitespace-nowrap text-[10px] sm:inline" style={{ color: 'var(--text-secondary)' }}>
            0x{instruction.address.toString(16).toUpperCase().padStart(4, '0')} · {info.hex}
          </span>
          {instructions.length > 0 && (
            <select
              aria-label="Seleccionar instrucción para inspeccionar bits"
              value={selectedIndex}
              onChange={(e) => onSelectIndex(Number(e.target.value))}
              className="eda-select font-mono-tech h-6 max-w-[185px] truncate px-1.5 text-[10.5px]"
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

      {/* Barra proporcional de 32 bits (31..0) */}
      <div className="min-w-0 overflow-x-auto pb-0.5">
        <div
          className="grid w-full gap-1"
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
                  borderColor: palette.border,
                }}
                className="flex min-w-0 flex-col justify-between overflow-hidden rounded border px-1.5 py-1"
                title={`${seg.name} [${rangeText}] (${widthBits}b): ${seg.bits} · ${seg.meaning}`}
              >
                <div className="flex items-center justify-between gap-0.5 text-[9.5px]">
                  <span className="font-mono-tech shrink-0 font-bold" style={{ color: palette.text }}>
                    {seg.name}
                  </span>
                  <span className="font-mono-tech shrink-0 text-[9px] opacity-80" style={{ color: 'var(--text-secondary)' }}>
                    [{rangeText}]
                  </span>
                </div>
                <div
                  className="font-mono-tech my-1 truncate text-center text-[11px] font-bold tracking-wide"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {seg.bits}
                </div>
                <div
                  className="font-mono-tech flex items-center justify-between gap-1 text-[9.5px]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <span className="shrink-0">d:{seg.value}</span>
                  <span className="truncate opacity-85">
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
        className="font-mono-tech flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded border px-2 py-1 text-[10.5px]"
        style={{
          backgroundColor: 'var(--bg-elevated)',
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
