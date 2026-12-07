import React, { useEffect } from 'react';
import { ExternalLink, ShieldAlert, Cpu, X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<Props> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Guía técnica y emuladores"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-sm font-semibold tracking-tight">
              Guía de Arquitectura UTM RV32I &amp; Emuladores Recomendados
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="eda-btn p-1"
            aria-label="Cerrar guía"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-5 text-xs leading-relaxed">
          {/* Set de Instrucciones UTM */}
          <section className="space-y-2.5">
            <h3 className="font-mono-tech text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              1. Set de Instrucciones RV32I — Procesador UTM (Control_Unit.vhd)
            </h3>
            <p style={{ color: 'var(--text-secondary)' }}>
              El procesador segmentado de 5 etapas implementado en VHDL soporta exclusivamente los formatos{' '}
              <strong style={{ color: 'var(--text-primary)' }}>R, I, L, S y B</strong> (27 instrucciones reales). No
              incluye <code>jal</code>, <code>jalr</code>, <code>lui</code> ni <code>auipc</code> en modo básico: los
              saltos incondicionales se codifican con <code>beq x0, x0, etiqueta</code> y las constantes de 32 bits se
              sintetizan con <code>addi</code> + <code>slli</code>.
            </p>
            <div className="grid gap-2 md:grid-cols-2">
              {[
                {
                  fmt: 'Tipo R (opcode 0110011)',
                  list: 'add, sub, sll, slt, sltu, xor, srl, sra, or, and',
                },
                {
                  fmt: 'Tipo I (opcode 0010011)',
                  list: 'addi, slti, sltiu, xori, ori, andi, slli, srli, srai',
                },
                {
                  fmt: 'Tipo L / S (0000011 / 0100011)',
                  list: 'lw rd, imm(rs1)  |  sw rs2, imm(rs1)',
                },
                {
                  fmt: 'Tipo B (opcode 1100011)',
                  list: 'beq, bne, blt, bge, bltu, bgeu (evaluados en EX)',
                },
              ].map((row) => (
                <div
                  key={row.fmt}
                  className="rounded-md border p-2.5"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="font-mono-tech text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {row.fmt}
                  </div>
                  <div className="font-mono-tech mt-1 text-[11px]" style={{ color: 'var(--signal-ok)' }}>
                    {row.list}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Riesgos en el Pipeline */}
          <section className="space-y-2.5">
            <h3 className="font-mono-tech flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              <ShieldAlert className="h-3.5 w-3.5" />
              2. Resolución de Riesgos en Hardware (Top.vhd)
            </h3>
            <div className="grid gap-2 md:grid-cols-3">
              <div
                className="rounded-md border p-2.5"
                style={{ backgroundColor: 'var(--signal-fwd-bg)', borderColor: 'var(--stage-wb-border)' }}
              >
                <div className="font-mono-tech font-bold" style={{ color: 'var(--signal-fwd)' }}>
                  Forwarding Unit (EX→EX / MEM→EX)
                </div>
                <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Reenvía <code>alu_res_MEM</code> (<code>10</code>) o <code>wb_data</code> (<code>01</code>) hacia las
                  entradas de la ALU y hacia <code>do2_fwd_EX</code> (para <code>sw</code>). Además,{' '}
                  <code>BancoDeRegistros</code> aplica bypass combinacional WB→ID en el mismo ciclo.
                </p>
              </div>
              <div
                className="rounded-md border p-2.5"
                style={{ backgroundColor: 'var(--signal-stall-bg)', borderColor: 'var(--stage-ex-border)' }}
              >
                <div className="font-mono-tech font-bold" style={{ color: 'var(--signal-stall)' }}>
                  Load-Use Stall (id_ex_bubble=1)
                </div>
                <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Cuando <code>lw</code> está en EX (<code>alu2reg_EX=1</code>) y la instrucción en ID lee su{' '}
                  <code>rd</code>, <code>Hazard_Detection_Unit</code> congela <code>PC</code> e <code>IF/ID</code> (
                  <code>pc_write=0</code>, <code>if_id_write=0</code>) e inserta 1 burbuja en <code>ID/EX</code>.
                </p>
              </div>
              <div
                className="rounded-md border p-2.5"
                style={{ backgroundColor: 'var(--signal-flush-bg)', borderColor: 'rgba(244, 63, 94, 0.45)' }}
              >
                <div className="font-mono-tech font-bold" style={{ color: 'var(--signal-flush)' }}>
                  Branch Flush (branch_taken=1)
                </div>
                <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Los saltos Tipo B se resuelven en etapa EX (<code>ALU + Compuerta_NOT + Mux1 + AND</code>). Si{' '}
                  <code>branch_taken=1</code>, se anulan las 2 instrucciones especulativas en <code>IF/ID</code> e{' '}
                  <code>ID/EX</code> y <code>PC</code> salta a <code>PC_branch_EX</code>.
                </p>
              </div>
            </div>
          </section>

          {/* Emuladores externos */}
          <section className="space-y-2.5">
            <h3 className="font-mono-tech text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent)' }}>
              3. Emuladores Externos para Validar Otras ISAs
            </h3>
            <div className="grid gap-2 md:grid-cols-2">
              {[
                {
                  name: 'RARS — RISC-V Assembler & Runtime Simulator',
                  isa: 'RV32I Estándar',
                  desc: 'Simulador de escritorio para validar el código generado con ISA RV32I Estándar.',
                  url: 'https://github.com/TheThirdOne/rars',
                },
                {
                  name: 'MARS — MIPS Assembler and Runtime Simulator',
                  isa: 'MIPS32',
                  desc: 'Estándar académico para probar ensamblador MIPS32 ($a0-$a3, $v0, $fp, $ra).',
                  url: 'https://courses.missouristate.edu/KenVollmar/MARS/',
                },
                {
                  name: 'QtSPIM — SPIM MIPS32 Simulator',
                  isa: 'MIPS32',
                  desc: 'Alternativa multiplataforma para ejecutar programas MIPS32 con punto de entrada __start.',
                  url: 'https://spimsimulator.sourceforge.net/',
                },
                {
                  name: 'CPUlator ARMv7 DE1-SoC Simulator',
                  isa: 'ARM32 / ARMv7 UAL',
                  desc: 'Simulador web en tiempo real para ARMv7 con sintaxis .syntax unified.',
                  url: 'https://cpulator.01xz.net/?sys=arm-de1soc',
                },
              ].map((emu) => (
                <a
                  key={emu.name}
                  href={emu.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-start justify-between gap-2 rounded-md border p-2.5 transition-colors hover:opacity-90"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {emu.name}
                    </div>
                    <div className="font-mono-tech text-[10px]" style={{ color: 'var(--signal-fwd)' }}>
                      {emu.isa}
                    </div>
                    <p className="mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {emu.desc}
                    </p>
                  </div>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                </a>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
