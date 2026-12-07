import React from 'react';
import { Binary } from 'lucide-react';
import { Instruction } from '../../core/ir';
import {
  BitFieldRole,
  inspectInstructionBits,
  InstructionBitInspection,
  RV32I_ISA,
} from '../../core/isa/rv32iSpec';
import { renderInstructionInline } from '../../core/rv32i/asmBackend';

interface Props {
  instruction: Instruction | null;
  instructions: Instruction[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
}

const ROLE_SCOPE_STYLES: Record<BitFieldRole, { bg: string; border: string; accent: string }> = {
  funct7: {
    bg: 'rgba(167, 139, 250, 0.13)',
    border: 'rgba(167, 139, 250, 0.48)',
    accent: 'var(--scope-stage-id)',
  },
  rs2: {
    bg: 'rgba(16, 185, 129, 0.13)',
    border: 'rgba(16, 185, 129, 0.48)',
    accent: 'var(--scope-stage-wb)',
  },
  rs1: {
    bg: 'rgba(34, 211, 238, 0.13)',
    border: 'rgba(34, 211, 238, 0.48)',
    accent: 'var(--scope-stage-mem)',
  },
  funct3: {
    bg: 'rgba(56, 189, 248, 0.14)',
    border: 'rgba(56, 189, 248, 0.50)',
    accent: 'var(--scope-stage-if)',
  },
  rd: {
    bg: 'rgba(245, 158, 11, 0.14)',
    border: 'rgba(245, 158, 11, 0.52)',
    accent: 'var(--scope-stage-ex)',
  },
  opcode: {
    bg: 'rgba(244, 63, 94, 0.14)',
    border: 'rgba(244, 63, 94, 0.52)',
    accent: 'var(--scope-signal-flush)',
  },
  imm: {
    bg: 'rgba(245, 158, 11, 0.13)',
    border: 'rgba(245, 158, 11, 0.48)',
    accent: 'var(--scope-accent)',
  },
};

function fmtSignedOffset(imm: number): string {
  return imm >= 0 ? `+ ${imm}` : `− ${Math.abs(imm)}`;
}

function fmtHexAddr(addr: number): string {
  return '0x' + (addr >>> 0).toString(16).toUpperCase().padStart(4, '0');
}

function describeInstructionHuman(instruction: Instruction, info: InstructionBitInspection): string {
  if (!info.valid) {
    return `Palabra cruda ${info.hex} (no decodificada como RV32I)`;
  }

  const mnem = info.mnem.toLowerCase();
  const rd = info.summary.rd ?? 0;
  const rs1 = info.summary.rs1 ?? 0;
  const rs2 = info.summary.rs2 ?? 0;
  const imm = info.summary.imm ?? 0;

  if (info.word === 0x00000013 || (mnem === 'addi' && rd === 0 && rs1 === 0 && imm === 0)) {
    return 'NOP · sin operación (x0 permanece en 0)';
  }

  const rOps: Record<string, string> = {
    add: `x${rd} ← x${rs1} + x${rs2}`,
    sub: `x${rd} ← x${rs1} − x${rs2}`,
    sll: `x${rd} ← x${rs1} << (x${rs2} & 31)`,
    slt: `x${rd} ← (x${rs1} < x${rs2}) ? 1 : 0`,
    sltu: `x${rd} ← (x${rs1} <u x${rs2}) ? 1 : 0`,
    xor: `x${rd} ← x${rs1} ^ x${rs2}`,
    srl: `x${rd} ← x${rs1} >>> (x${rs2} & 31)`,
    sra: `x${rd} ← x${rs1} >> (x${rs2} & 31)`,
    or: `x${rd} ← x${rs1} | x${rs2}`,
    and: `x${rd} ← x${rs1} & x${rs2}`,
  };
  if (mnem in rOps) {
    return rd === 0 ? `${rOps[mnem]} (resultado descartado en x0)` : rOps[mnem];
  }

  if (mnem === 'addi') {
    if (rd === 0) return `Descarta x${rs1} ${fmtSignedOffset(imm)} (destino x0)`;
    if (rs1 === 0) return `x${rd} ← ${imm}  (x0 + ${imm})`;
    return `x${rd} ← x${rs1} ${fmtSignedOffset(imm)}`;
  }

  const iOps: Record<string, string> = {
    slti: `x${rd} ← (x${rs1} < ${imm}) ? 1 : 0`,
    sltiu: `x${rd} ← (x${rs1} <u ${imm}) ? 1 : 0`,
    xori: `x${rd} ← x${rs1} ^ ${imm}`,
    ori: `x${rd} ← x${rs1} | ${imm}`,
    andi: `x${rd} ← x${rs1} & ${imm}`,
    slli: `x${rd} ← x${rs1} << ${imm}`,
    srli: `x${rd} ← x${rs1} >>> ${imm}`,
    srai: `x${rd} ← x${rs1} >> ${imm}`,
  };
  if (mnem in iOps) return iOps[mnem];

  if (mnem === 'lw') {
    return `x${rd} ← RAM[x${rs1} ${fmtSignedOffset(imm)}]`;
  }

  if (mnem === 'sw') {
    return `RAM[x${rs1} ${fmtSignedOffset(imm)}] ← x${rs2}`;
  }

  const branchTarget = instruction.target ?? ((instruction.address + imm) >>> 0);
  const branchOps: Record<string, string> = {
    beq: '==',
    bne: '!=',
    blt: '<',
    bge: '>=',
    bltu: '<u',
    bgeu: '>=u',
  };
  if (mnem in branchOps) {
    if ((mnem === 'beq' || mnem === 'bge' || mnem === 'bgeu') && rs1 === rs2) {
      if (imm === 0) {
        return `HALT · bucle infinito en ${fmtHexAddr(instruction.address)}`;
      }
      return `Salto incondicional → ${fmtHexAddr(branchTarget)} (PC ${fmtSignedOffset(imm)})`;
    }
    return `si (x${rs1} ${branchOps[mnem]} x${rs2}) → saltar a ${fmtHexAddr(branchTarget)}`;
  }

  if (mnem === 'lui') {
    return `x${rd} ← 0x${((imm >>> 0) & 0xfffff).toString(16).toUpperCase()} << 12`;
  }

  if (mnem === 'auipc') {
    return `x${rd} ← PC + (0x${((imm >>> 0) & 0xfffff).toString(16).toUpperCase()} << 12)`;
  }

  if (mnem === 'jal') {
    if (rd === 0) {
      return imm === 0
        ? `HALT · salto sobre PC ${fmtHexAddr(instruction.address)}`
        : `Salto incondicional → ${fmtHexAddr(branchTarget)}`;
    }
    return `x${rd} ← PC + 4; saltar → ${fmtHexAddr(branchTarget)}`;
  }

  if (mnem === 'jalr') {
    if (rd === 0 && rs1 === 1 && imm === 0) {
      return 'ret · regresar a dirección en x1 (ra)';
    }
    return `x${rd} ← PC + 4; saltar → (x${rs1} ${fmtSignedOffset(imm)}) & ~1`;
  }

  return renderInstructionInline(instruction, RV32I_ISA);
}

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
          className="eda-oled-screen flex min-h-0 flex-1 items-center justify-center px-4 text-center text-xs leading-relaxed"
          style={{ color: 'var(--scope-text-sec)' }}
        >
          Traduce un programa RV32I y haz clic en cualquier instrucción para inspeccionar sus 32 bits exactos.
        </div>
      </div>
    );
  }

  const info = inspectInstructionBits(instruction.word, instruction.address);
  const humanExpr = describeInstructionHuman(instruction, info);

  const gridCols = info.segments
    .map((seg) => {
      const widthBits = seg.msb - seg.lsb + 1;
      const nameMinPx = Math.ceil(seg.name.length * 8.4) + 30;
      const bitsMinPx = Math.ceil(widthBits * 9.0) + 18;
      const minPx = Math.max(76, nameMinPx, bitsMinPx);
      return `minmax(${minPx}px, ${widthBits}fr)`;
    })
    .join(' ');

  return (
    <div className="eda-panel flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      {/* Cabecera */}
      <div
        className="eda-rail flex min-h-9 shrink-0 min-w-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Binary className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          <span
            className="font-mono-tech crt-glow-text whitespace-nowrap text-xs font-bold uppercase tracking-wider"
            style={{ color: 'var(--text-primary)' }}
          >
            Inspector de Bits
          </span>
          <span
            className="font-mono-tech inline-flex shrink-0 items-center gap-1.5 rounded border px-1.5 py-0.5 text-xs font-bold leading-tight"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--border-active)',
              color: 'var(--text-primary)',
            }}
          >
            <span
              aria-hidden="true"
              className="eda-led h-1.5 w-1.5 shrink-0"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent)' }}
            />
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
            className="font-mono-tech hidden whitespace-nowrap text-xs tabular-nums sm:inline"
            style={{ color: 'var(--text-secondary)' }}
          >
            {fmtHexAddr(instruction.address)} · {info.hex}
          </span>
          {instructions.length > 0 && (
            <select
              aria-label="Seleccionar instrucción para inspeccionar bits"
              value={selectedIndex}
              onChange={(e) => onSelectIndex(Number(e.target.value))}
              className="eda-select font-mono-tech h-7 max-w-[192px] truncate px-2 text-xs"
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

      {/* Píldora de traducción humana en tiempo real */}
      <div
        className="font-mono-tech flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex shrink-0 items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-bold uppercase leading-none tracking-wide"
            style={{
              backgroundColor: 'var(--stage-mem-bg)',
              borderColor: 'var(--stage-mem-border)',
              color: 'var(--text-primary)',
            }}
          >
            <span
              aria-hidden="true"
              className="eda-led h-1.5 w-1.5 shrink-0"
              style={{ backgroundColor: 'var(--stage-mem)', color: 'var(--stage-mem)' }}
            />
            Efecto
          </span>
          <span
            className="crt-glow-text truncate font-semibold tabular-nums"
            style={{ color: 'var(--text-primary)' }}
            title={humanExpr}
          >
            {humanExpr}
          </span>
        </div>
        <span className="hidden shrink-0 text-[11px] uppercase sm:inline" style={{ color: 'var(--text-muted)' }}>
          32 bits · MSB→LSB
        </span>
      </div>

      {/* Bloques táctiles de 32 bits dentro de pantalla OLED */}
      <div className="eda-oled-screen flex min-h-0 min-w-0 flex-1 items-stretch overflow-x-auto p-2">
        <div
          className="grid min-h-full w-full min-w-0 gap-1.5"
          style={{ gridTemplateColumns: gridCols }}
        >
          {info.segments.map((seg, idx) => {
            const widthBits = seg.msb - seg.lsb + 1;
            const palette = ROLE_SCOPE_STYLES[seg.role];
            const rangeText = seg.msb === seg.lsb ? `${seg.msb}` : `${seg.msb}:${seg.lsb}`;
            const shortMeaning = seg.meaning.startsWith(`${seg.name} = `)
              ? seg.meaning.slice(seg.name.length + 3)
              : seg.meaning;

            return (
              <div
                key={`${seg.name}-${idx}`}
                style={{
                  backgroundColor: palette.bg,
                  borderColor: palette.border,
                  boxShadow: `inset 0 3px 0 ${palette.accent}`,
                }}
                className="flex min-w-0 flex-col justify-between rounded-md border px-2 py-1.5 transition-[transform,box-shadow,filter] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:-translate-y-0.5 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-110 motion-reduce:transition-none motion-reduce:transform-none"
                title={`${seg.name} [${rangeText}] (${widthBits}b): ${seg.bits} · ${seg.meaning}`}
              >
                {/* Nombre completo sin truncar + rango de bits adaptable */}
                <div className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 leading-tight">
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="eda-led h-1.5 w-1.5 shrink-0"
                      style={{ backgroundColor: palette.accent, color: palette.accent }}
                    />
                    <span
                      className="font-mono-tech whitespace-nowrap text-xs font-bold"
                      style={{ color: 'var(--scope-text)' }}
                    >
                      {seg.name}
                    </span>
                  </span>
                  <span
                    className="font-mono-tech whitespace-nowrap text-[11px] font-medium tabular-nums"
                    style={{ color: 'var(--scope-text-muted)' }}
                  >
                    [{rangeText}]
                  </span>
                </div>

                {/* Secuencia binaria nítida */}
                <div
                  className="font-mono-tech crt-glow-text my-1 text-center text-[13px] font-bold tracking-wider tabular-nums"
                  style={{ color: 'var(--scope-text)' }}
                >
                  {seg.bits}
                </div>

                {/* Valor decimal + significado */}
                <div
                  className="font-mono-tech flex items-center justify-between gap-1 text-[11px] leading-tight tabular-nums"
                  style={{ color: 'var(--scope-text-sec)' }}
                >
                  <span className="shrink-0 font-semibold" style={{ color: palette.accent }}>
                    d:{seg.value}
                  </span>
                  <span className="truncate" title={shortMeaning}>
                    {shortMeaning}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Resumen numérico compacto */}
      <div
        className="eda-rail font-mono-tech flex min-h-8 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-1 text-xs tabular-nums"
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
