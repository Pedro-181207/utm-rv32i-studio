import { describe, expect, it } from 'vitest';
import { compileOrTranslate, detectInputFormat } from '../compilerHub';
import { STUDIO_EXAMPLES } from '../examples';
import { analyzeHazards, insertAutoNops } from '../analyzer/hazardAnalyzer';
import { inspectInstructionBits, RV32I_ISA } from '../isa/rv32iSpec';
import { parseAsm } from '../rv32i/asmFrontend';
import { parseBin } from '../rv32i/binFrontend';
import { parseVhdl } from '../rv32i/vhdlFrontend';
import { compareExecutionModes } from '../simulator/comparator';
import { PipelineSimulator } from '../simulator/pipelineSim';
import { SingleCycleSimulator } from '../simulator/singleCycleSim';

describe('Simulador Monociclo y Segmentado UTM — Fidelidad Hardware', () => {
  it('Collatz N=5000 en Mini-C converge a x10 = 28 en ambos modos', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'collatz_c')!;
    const res = compileOrTranslate(ex.code, {
      isa: 'rv32i_utm',
      from: 'c',
      to: 'asm',
    });
    expect(res.program).not.toBeNull();
    const prog = res.program!;

    const cmp = compareExecutionModes(prog);
    expect(cmp.singleCycle.halted).toBe(true);
    expect(cmp.pipelined.halted).toBe(true);
    expect(cmp.statesMatch).toBe(true);

    const mono = new SingleCycleSimulator(prog).runToHalt();
    const pipe = new PipelineSimulator(prog).runToHalt();
    expect(mono.regs[10]).toBe(28);
    expect(pipe.regs[10]).toBe(28);
  });

  it('Fibonacci 10 términos guarda [0,1,1,2,3,5,8,13,21,34] en mem[0..9] en ambos modos', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'fib10')!;
    const prog = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });
    const cmp = compareExecutionModes(prog);
    expect(cmp.statesMatch).toBe(true);

    const pipe = new PipelineSimulator(prog).runToHalt();
    expect(pipe.halted).toBe(true);
    expect(Array.from(pipe.ram.slice(0, 10))).toEqual([0, 1, 1, 2, 3, 5, 8, 13, 21, 34]);
  });

  it('Fibonacci 5000 iteraciones termina con mem[0]=5000 y mem[1]=2448710421 en ambos modos', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'fib5000')!;
    const prog = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });
    const cmp = compareExecutionModes(prog);
    expect(cmp.singleCycle.halted).toBe(true);
    expect(cmp.pipelined.halted).toBe(true);
    expect(cmp.statesMatch).toBe(true);

    const pipe = new PipelineSimulator(prog).runToHalt();
    expect(pipe.ram[0]).toBe(5000);
    expect(pipe.ram[1]).toBe(2448710421);
  });

  it('Laboratorio de Riesgos dispara Forwarding EX→EX, MEM→EX, Load-Use Stall y Branch Flush con mismo estado final', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'hazards')!;
    const prog = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });

    const staticSummary = analyzeHazards(prog);
    expect(staticSummary.rawExCount).toBeGreaterThanOrEqual(1);
    expect(staticSummary.loadUseCount).toBeGreaterThanOrEqual(1);
    expect(staticSummary.controlCount).toBeGreaterThanOrEqual(1);

    const cmp = compareExecutionModes(prog);
    expect(cmp.statesMatch).toBe(true);
    expect(cmp.pipelined.forwardingEx).toBeGreaterThanOrEqual(1);
    expect(cmp.pipelined.forwardingMem).toBeGreaterThanOrEqual(1);
    expect(cmp.pipelined.stalls).toBeGreaterThanOrEqual(1);
    expect(cmp.pipelined.flushes).toBeGreaterThanOrEqual(1);

    const pipe = new PipelineSimulator(prog).runToHalt();
    expect(pipe.regs[7]).toBe(0); // flushed
    expect(pipe.regs[8]).toBe(0); // flushed
    expect(pipe.ram[0]).toBe(25);
    expect(pipe.ram[1]).toBe(40);
  });

  it('Paso atrás en PipelineSimulator restaura exactamente el ciclo anterior', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'hazards')!;
    const prog = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });
    const sim = new PipelineSimulator(prog);

    const s0 = sim.getSnapshot();
    const s1 = sim.step();
    const s2 = sim.step();
    expect(s2.cycle).toBe(2);
    expect(sim.canStepBack()).toBe(true);

    const back1 = sim.stepBack()!;
    expect(back1.cycle).toBe(s1.cycle);
    expect(back1.pcIf).toBe(s1.pcIf);

    const back0 = sim.stepBack()!;
    expect(back0.cycle).toBe(s0.cycle);
    expect(back0.pcIf).toBe(0);
  });

  it('Auto-NOP inserta NOPs, recalcula saltos y ejecuta igual sin Forwarding Unit', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'hazards')!;
    const prog = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });
    const nopProg = insertAutoNops(prog, RV32I_ISA);
    expect(nopProg.instructions.length).toBeGreaterThan(prog.instructions.length);

    const monoRef = new SingleCycleSimulator(prog).runToHalt();
    const pipeNoFwd = new PipelineSimulator(nopProg, {
      enableForwarding: false,
      enableHazardDetection: false,
    }).runToHalt();

    expect(pipeNoFwd.halted).toBe(true);
    expect(Array.from(pipeNoFwd.regs)).toEqual(Array.from(monoRef.regs));
    expect(Array.from(pipeNoFwd.ram.slice(0, 16))).toEqual(Array.from(monoRef.ram.slice(0, 16)));
  });
});

describe('Traductor bidireccional exacto y VHDL Active-HDL', () => {
  it('Round-trip ASM -> BIN (hex/bin/bytes) -> VHDL -> ASM preserva los 32 bits exactos', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'fib5000')!;
    const orig = parseAsm(ex.code, RV32I_ISA, { strictUtm: true });
    const origWords = orig.instructions.map((i) => i.word);

    for (const binFormat of ['hex', 'bin', 'bytes'] as const) {
      const binOut = compileOrTranslate(ex.code, {
        isa: 'rv32i_utm',
        from: 'asm',
        to: 'bin',
        binFormat,
      });
      const fromBin = parseBin(binOut.output, RV32I_ISA);
      expect(fromBin.instructions.map((i) => i.word)).toEqual(origWords);
    }

    const vhdlOut = compileOrTranslate(ex.code, {
      isa: 'rv32i_utm',
      from: 'asm',
      to: 'vhdl',
      vhdlProfile: 'instruction_memory',
      vhdlDepth: 1024,
    });

    expect(vhdlOut.output).toContain('entity Instruction_Memory is');
    expect(vhdlOut.output).toContain('a  : in  std_logic_vector(31 downto 0);');
    expect(vhdlOut.output).toContain('do : out std_logic_vector(31 downto 0)');
    expect(vhdlOut.output).toContain('constant DEPTH : natural := 1024;');
    expect(vhdlOut.output).toContain('is_x(a(11 downto 2))');
    expect(vhdlOut.output).toContain('others => x"00000013"');

    const fromVhdl = parseVhdl(vhdlOut.output, RV32I_ISA);
    expect(fromVhdl.instructions.map((i) => i.word)).toEqual(origWords);

    const backToAsm = compileOrTranslate(vhdlOut.output, {
      isa: 'rv32i_utm',
      from: 'vhdl',
      to: 'asm',
    });
    const reassembled = parseAsm(backToAsm.output, RV32I_ISA, { strictUtm: true });
    expect(reassembled.instructions.map((i) => i.word)).toEqual(origWords);
  });

  it('Bit-Field Inspector decodifica exactamente los 32 bits para formatos R/I/S/B', () => {
    // addi x4, x0, 1250 -> 0x4E200213
    const infoI = inspectInstructionBits(0x4e200213);
    expect(infoI.mnem).toBe('addi');
    expect(infoI.format).toBe('I');
    expect(infoI.summary.rd).toBe(4);
    expect(infoI.summary.rs1).toBe(0);
    expect(infoI.summary.imm).toBe(1250);

    // beq x0, x0, -20 -> 0xFE0006E3
    const infoB = inspectInstructionBits(0xfe0006e3);
    expect(infoB.mnem).toBe('beq');
    expect(infoB.format).toBe('B');
    expect(infoB.summary.imm).toBe(-20);

    // add x5, x1, x2 -> 0x002082B3
    const infoR = inspectInstructionBits(0x002082b3);
    expect(infoR.mnem).toBe('add');
    expect(infoR.format).toBe('R');
    expect(infoR.summary.rd).toBe(5);
    expect(infoR.summary.rs1).toBe(1);
    expect(infoR.summary.rs2).toBe(2);
  });

  it('Detección automática de formato distingue C, ASM, BIN y VHDL', () => {
    expect(detectInputFormat('int main(void) { return 0; }')).toBe('c');
    expect(detectInputFormat('addi x1, x0, 5\nbeq x0, x0, 0')).toBe('asm');
    expect(detectInputFormat('4E200093\n00109093')).toBe('bin');
    expect(detectInputFormat('library ieee;\nentity Instruction_Memory is')).toBe('vhdl');
  });
});
