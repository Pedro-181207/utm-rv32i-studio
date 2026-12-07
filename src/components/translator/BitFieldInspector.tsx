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
  funct7: { bg: 'rgba(168, 85, 247, 0.14)', border: '#A855F7', text: '#C084FC' },
  rs2: { bg: 'rgba(6, 182, 212, 0.14)', border: '#06B6D4', text: '#22D3EE' },
  rs1: { bg: 'rgba(16, 185, 129, 0.14)', border: '#10B981', text: '#34D399' },
  funct3: { bg: 'rgba(59, 130, 246, 0.14)', border: '#3B82F6', text: '#60A5FA' },
  rd: { bg: 'rgba(245, 158, 11, 0.14)', border: '#F59E0B', text: '#FBBF24' },
  opcode: { bg: 'rgba(239, 68, 68, 0.14)', border: '#EF4444', text: '#F87171' },
  imm: { bg: 'rgba(234, 179, 8, 0.14)', border: '#EAB308', text: '#FACC15' },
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
        className="flex h-full items-center justify-center rounded border p-3 text-xs"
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

  return (
    <div
      className="flex flex-col gap-2.5 rounded border p-3"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Binary className="h-4 w-4" style={{ color: 'var(--accent)' }} />
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
            Inspector de Bits (32-bit)
          </span>
          <span
            className="font-mono-tech rounded border px-1.5 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--accent)',
            }}
          >
            Formato {info.format}
          </span>
          <span className="font-mono-tech text-xs font-semibold" style={{ color: 'var(--signal-ok)' }}>
            {renderInstructionInline(instruction, RV32I_ISA)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tech text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            PC 0x{instruction.address.toString(16).toUpperCase().padStart(4, '0')} · {info.hex}
          </span>
          {instructions.length > 0 && (
            <select
              aria-label="Seleccionar instrucción para inspeccionar bits"
              value={selectedIndex}
              onChange={(e) => onSelectIndex(Number(e.target.value))}
              className="font-mono-tech max-w-[200px] rounded border px-1.5 py-0.5 text-[11px] outline-none"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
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

      {/* Barra horizontal interactiva de 32 bits (31..0) */}
      <div className="flex w-full gap-1.5 overflow-x-auto pb-1">
        {info.segments.map((seg, idx) => {
          const widthBits = seg.msb - seg.lsb + 1;
          const palette = ROLE_COLORS[seg.role];
          const rangeText = seg.msb === seg.lsb ? `[${seg.msb}]` : `[${seg.msb}:${seg.lsb}]`;
          return (
            <div
              key={`${seg.name}-${idx}`}
              style={{
                flexGrow: widthBits,
                flexShrink: 0,
                minWidth: `${Math.max(78, widthBits * 14)}px`,
                backgroundColor: palette.bg,
                borderColor: palette.border,
              }}
              className="flex flex-col justify-between overflow-hidden rounded border px-2 py-1.5"
              title={`${seg.name} ${rangeText}: ${seg.meaning}`}
            >
              <div className="flex items-center justify-between gap-1.5 text-[10px]">
                <span className="font-mono-tech whitespace-nowrap font-bold" style={{ color: palette.text }}>
                  {seg.name}
                </span>
                <span className="font-mono-tech whitespace-nowrap opacity-75" style={{ color: 'var(--text-secondary)' }}>
                  {rangeText}
                </span>
              </div>
              <div className="font-mono-tech my-1 text-center text-xs font-bold tracking-wider" style={{ color: 'var(--text-primary)' }}>
                {seg.bits}
              </div>
              <div className="font-mono-tech flex items-center justify-between gap-1 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                <span className="shrink-0">d:{seg.value}</span>
                <span className="truncate" title={seg.meaning}>{seg.meaning}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Resumen numérico compacto */}
      <div
        className="font-mono-tech flex flex-wrap items-center gap-x-4 gap-y-1 rounded border px-2.5 py-1.5 text-[11px]"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          <strong style={{ color: 'var(--text-primary)' }}>HEX:</strong> {info.hex}
        </span>
        <span>
          <strong style={{ color: 'var(--text-primary)' }}>opcode:</strong>{' '}
          {info.summary.opcode.toString(2).padStart(7, '0')} ({info.summary.opcode})
        </span>
        {info.summary.rd !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>rd:</strong> x{info.summary.rd}
          </span>
        )}
        {info.summary.funct3 !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>funct3:</strong>{' '}
            {info.summary.funct3.toString(2).padStart(3, '0')}
          </span>
        )}
        {info.summary.rs1 !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>rs1:</strong> x{info.summary.rs1}
          </span>
        )}
        {info.summary.rs2 !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>rs2:</strong> x{info.summary.rs2}
          </span>
        )}
        {info.summary.funct7 !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>funct7:</strong>{' '}
            {info.summary.funct7.toString(2).padStart(7, '0')}
          </span>
        )}
        {info.summary.imm !== undefined && (
          <span>
            <strong style={{ color: 'var(--text-primary)' }}>imm:</strong> {info.summary.imm}
          </span>
        )}
      </div>
    </div>
  );
};
