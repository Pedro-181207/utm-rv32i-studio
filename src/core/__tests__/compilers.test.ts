import { describe, expect, it } from 'vitest';
import { compileOrTranslate } from '../compilerHub';
import { CompilerError } from '../errors';
import { STUDIO_EXAMPLES } from '../examples';
import { PipelineSimulator } from '../simulator/pipelineSim';

describe('Compilador Mini-C (RV32I UTM Básico) y Multi-ISA', () => {
  it('RV32I UTM Básico jamás emite jal, jalr, lui, auipc, li ni directivas .text/.globl/.option', () => {
    const constants = [0, 1, -1, 2047, 2048, 5000, -5000, 0x12345678, 0x7fffffff, -2147483648];
    for (const val of constants) {
      const code = `int main(void) { return ${val}; }`;
      const res = compileOrTranslate(code, { isa: 'rv32i_utm', from: 'c', to: 'asm' });
      expect(res.output).not.toMatch(/\b(jal|jalr|lui|auipc|li)\b/i);
      expect(res.output).not.toMatch(/\.(text|globl|option)\b/i);

      const sim = new PipelineSimulator(res.program!).runToHalt();
      expect(sim.halted).toBe(true);
      expect(sim.regs[10]).toBe(val >>> 0);
    }
  });

  it('Mini-C soporta arreglos 1D, globales, for, break, continue y bit a bit', () => {
    const code = `
      int v[5];
      int g = 7;
      int main(void) {
        int s = 0;
        for (int i = 0; i < 6; i++) {
          if (i == 2) continue;
          if (i == 5) break;
          v[i] = i * 3;
          s += v[i];
        }
        return s + g + (12 & 10) + (1 << 2);
      }
    `;
    const res = compileOrTranslate(code, { isa: 'rv32i_utm', from: 'c', to: 'asm' });
    const sim = new PipelineSimulator(res.program!).runToHalt();
    // i=0->0, i=1->3, i=2->skip, i=3->9, i=4->12 => s = 24. g=7, (12&10)=8, (1<<2)=4 => 43
    expect(sim.regs[10]).toBe(43);
  });

  it('RV32I UTM Básico rechaza jal/lui manuales en ensamblador con línea:columna', () => {
    expect(() =>
      compileOrTranslate('addi x1, x0, 1\nlui x2, 1\n', {
        isa: 'rv32i_utm',
        from: 'asm',
        to: 'bin',
      }),
    ).toThrowError(CompilerError);
  });

  it('Multi-ISA compila ejemplo con funciones a RV32I Estándar, MIPS32, ARMv7 y x86-32', () => {
    const ex = STUDIO_EXAMPLES.find((e) => e.id === 'multi_isa_c')!;

    const rvStd = compileOrTranslate(ex.code, { isa: 'rv32i_std', from: 'c', to: 'asm' });
    expect(rvStd.output).toContain('jal ra, main');
    expect(rvStd.output).toContain('sumar_cuadrados:');
    expect(rvStd.output).toContain('__rv32_mul:');

    const mips = compileOrTranslate(ex.code, { isa: 'mips32', from: 'c', to: 'asm' });
    expect(mips.output).toContain('jal main');
    expect(mips.output).toContain('mult $t1, $t2');
    expect(mips.output).toContain('jr $ra');

    const arm = compileOrTranslate(ex.code, { isa: 'arm32', from: 'c', to: 'asm' });
    expect(arm.output).toContain('.syntax unified');
    expect(arm.output).toContain('BL main');
    expect(arm.output).toContain('POP {fp, pc}');

    const x86 = compileOrTranslate(ex.code, { isa: 'x86_32', from: 'c', to: 'asm' });
    expect(x86.output).toContain('bits 32');
    expect(x86.output).toContain('call main');
    expect(x86.output).toContain('imul eax, ebx');
  });

  it('ARMv7 y MIPS32 atrapan funciones con más de 4 parámetros', () => {
    const code5Params = `
      int suma5(int a, int b, int c, int d, int e) {
        return a + b + c + d + e;
      }
      int main() {
        return suma5(1, 2, 3, 4, 5);
      }
    `;

    expect(() =>
      compileOrTranslate(code5Params, { isa: 'arm32', from: 'c', to: 'asm' }),
    ).toThrow(/máximo de 4 parámetros/i);

    expect(() =>
      compileOrTranslate(code5Params, { isa: 'mips32', from: 'c', to: 'asm' }),
    ).toThrow(/máximo de 4 parámetros/i);

    // RV32I Estándar y x86-32 sí soportan hasta 6 parámetros
    const rvStd = compileOrTranslate(code5Params, { isa: 'rv32i_std', from: 'c', to: 'asm' });
    expect(rvStd.output).toContain('sw a4,');
    const x86 = compileOrTranslate(code5Params, { isa: 'x86_32', from: 'c', to: 'asm' });
    expect(x86.output).toContain('[ebp + 24]');
  });
});
