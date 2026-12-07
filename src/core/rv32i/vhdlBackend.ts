import { CompilerError } from '../errors';
import { Instruction, labelsByAddress, NOP, Program, programToWords } from '../ir';
import { u32 } from '../isa/formats';
import { RV32I_ISA, Rv32iIsa } from '../isa/rv32iSpec';
import { renderInstructionInline } from './asmBackend';

export type VhdlProfile = 'instruction_memory' | 'memoria_instrucciones';

export interface VhdlEmitOptions {
  profile?: VhdlProfile;
  depth?: number;
  withComments?: boolean;
  comment?: string;
}

export function emitVhdl(
  program: Program,
  isa: Rv32iIsa = RV32I_ISA,
  options: VhdlEmitOptions = {},
): string {
  const words = programToWords(program);
  if (words.length === 0) {
    throw new CompilerError('no hay instrucciones para emitir', undefined, 'vhdl');
  }

  const profile = options.profile ?? 'instruction_memory';
  const withComments = options.withComments ?? true;

  let depth = Math.max(options.depth ?? 1024, words.length);
  if ((depth & (depth - 1)) !== 0) {
    depth = 1 << Math.ceil(Math.log2(depth));
  }
  if (depth < 2) depth = 2;

  const addrBits = Math.round(Math.log2(depth));
  const highBit = addrBits + 1;

  const byAddr = new Map<number, Instruction>();
  for (const ins of program.instructions) {
    byAddr.set(ins.address, ins);
  }
  const labels = labelsByAddress(program);
  const padWidth = Math.max(4, String(words.length - 1).length);

  const romLines: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = u32(words[i]);
    const ins = byAddr.get(i * 4);
    const idxStr = String(i).padEnd(padWidth, ' ');
    let line = `        ${idxStr} => x"${word.toString(16).toUpperCase().padStart(8, '0')}",`;
    if (withComments && ins) {
      line += ` -- ${renderInstructionInline(ins, isa, labels)}`;
    }
    romLines.push(line);
  }
  const nopHex = NOP.toString(16).toUpperCase().padStart(8, '0');
  romLines.push(`        others => x"${nopHex}"`);

  const title =
    options.comment ??
    `Memoria de instrucciones generada por UTM · RV32I Studio (${words.length} palabras, ${words.length * 4} bytes).`;

  if (profile === 'memoria_instrucciones') {
    return `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

-- ${title}
-- Las palabras no usadas contienen NOP (addi x0, x0, 0).

entity MemoriaInstrucciones is
    port (
        ad    : in  std_logic_vector(31 downto 0); -- PC (dirección de byte)
        instr : out std_logic_vector(31 downto 0)
    );
end entity MemoriaInstrucciones;

architecture MemoriaInstrucciones of MemoriaInstrucciones is

    constant DEPTH : natural := ${depth};

    type ROM_ARRAY is array (0 to DEPTH-1) of std_logic_vector(31 downto 0);

    constant ROM : ROM_ARRAY := (
${romLines.join('\n')}
    );

    signal idx : integer range 0 to DEPTH-1;

begin

    -- Se protege contra valores no inicializados ('U'/'X').
    process(ad)
    begin
        if is_x(ad(${highBit} downto 2)) then
            idx <= 0;
        else
            idx <= to_integer(unsigned(ad(${highBit} downto 2)));
        end if;
    end process;

    instr <= ROM(idx);

end architecture MemoriaInstrucciones;
`;
  }

  // Perfil por defecto: 100% compatible con _referencia/procesador_vhdl/Instruction_Memory.vhd
  return `library ieee;
use ieee.std_logic_1164.all;
use ieee.numeric_std.all;

-- ${title}
-- Compatible con Procesador Segmentado UTM (Active-HDL / GHDL).

entity Instruction_Memory is
    port (
        a  : in  std_logic_vector(31 downto 0);
        do : out std_logic_vector(31 downto 0)
    );
end entity Instruction_Memory;

architecture Instruction_Memory of Instruction_Memory is

    constant DEPTH : natural := ${depth};

    type ROM_ARRAY is array (0 to DEPTH-1) of std_logic_vector(31 downto 0);

    constant ROM : ROM_ARRAY := (
${romLines.join('\n')}
    );

    signal word_addr : integer range 0 to DEPTH-1;

begin
    word_addr <= 0 when is_x(a(${highBit} downto 2)) else to_integer(unsigned(a(${highBit} downto 2)));
    do <= ROM(word_addr);
end architecture Instruction_Memory;
`;
}
