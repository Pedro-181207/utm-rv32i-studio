import { InputFormat, TargetIsaId } from './compilerHub';

export interface StudioExample {
  id: string;
  label: string;
  description: string;
  recommendedIsa: TargetIsaId;
  inputFormat: Exclude<InputFormat, 'auto'>;
  code: string;
}

export const STUDIO_EXAMPLES: readonly StudioExample[] = [
  {
    id: 'fib10',
    label: 'Fibonacci (10 términos en RAM — ASM RV32I)',
    description: 'Calcula los primeros 10 términos de Fibonacci y los almacena en mem[0..9] = [0,1,1,2,3,5,8,13,21,34].',
    recommendedIsa: 'rv32i_utm',
    inputFormat: 'asm',
    code: `# Fibonacci 10 términos en RAM: mem[0..9] = 0, 1, 1, 2, 3, 5, 8, 13, 21, 34
# x1 = a, x2 = b, x3 = contador, x4 = límite (10), x6 = puntero byte en RAM
        addi x1, x0, 0
        addi x2, x0, 1
        addi x3, x0, 0
        addi x4, x0, 10
        addi x6, x0, 0
loop:   beq  x3, x4, fin
        sw   x1, 0(x6)
        add  x5, x1, x2
        addi x1, x2, 0
        addi x2, x5, 0
        addi x6, x6, 4
        addi x3, x3, 1
        beq  x0, x0, loop
fin:    beq  x0, x0, 0
`,
  },
  {
    id: 'collatz_c',
    label: 'Conjetura de Collatz (N = 5000 — Mini-C)',
    description: 'Compila Mini-C a RV32I básico sin lui/jal/jalr; converge en x10 = 28 iteraciones.',
    recommendedIsa: 'rv32i_utm',
    inputFormat: 'c',
    code: `/* Conjetura de Collatz desde N = 5000 (Mini-C -> RV32I UTM Básico) */
int main(void) {
    int n = 5000;
    int it = 0;
    while (n != 1) {
        if (n & 1) {
            n = 3 * n + 1;
        } else {
            n = n >> 1;
        }
        it = it + 1;
    }
    return it;
}
`,
  },
  {
    id: 'fib5000',
    label: 'Fibonacci (5000 iteraciones — ASM RV32I)',
    description: 'Programa real de Instruction_Memory.vhd: termina con mem[0] = 5000 y mem[1] = 2448710421.',
    recommendedIsa: 'rv32i_utm',
    inputFormat: 'asm',
    code: `# Fibonacci 5000 iteraciones (módulo 2^32) — Instruction_Memory.vhd
# Resultado esperado: mem[0] = 5000, mem[1] = 2448710421 (0x91F38115)
        addi x1, x0, 0
        addi x2, x0, 1
        addi x3, x0, 0
        addi x4, x0, 1250
        slli x4, x4, 2
loop:   beq  x3, x4, fin
        add  x5, x1, x2
        addi x1, x2, 0
        addi x2, x5, 0
        addi x3, x3, 1
        beq  x0, x0, loop
fin:    sw   x3, 0(x0)
        sw   x1, 4(x0)
        beq  x0, x0, 0
`,
  },
  {
    id: 'hazards',
    label: 'Laboratorio de Riesgos (ASM RV32I)',
    description: 'Dispara en pocos ciclos Forwarding EX→EX, Forwarding MEM→EX, Load-Use Stall y Branch Flush.',
    recommendedIsa: 'rv32i_utm',
    inputFormat: 'asm',
    code: `# Laboratorio de Riesgos del Procesador Segmentado UTM
        addi x1, x0, 10
        addi x2, x1, 5       # Forwarding EX->EX (x1)
        add  x3, x1, x2      # Forwarding MEM->EX (x1) + EX->EX (x2)
        sw   x3, 0(x0)       # mem[0] = 25 (Forwarding EX->EX en rs2)
        lw   x4, 0(x0)       # Carga x4 = 25
        addi x5, x4, 15      # Load-Use Stall (1 ciclo, id_ex_bubble=1) + Fwd MEM->EX
        beq  x5, x5, salto   # Branch Flush de 2 ciclos (branch_taken=1)
        addi x7, x0, 999     # Flushed (nunca se ejecuta)
        addi x8, x0, 888     # Flushed (nunca se ejecuta)
salto:  sw   x5, 4(x0)       # mem[1] = 40
        beq  x0, x0, 0       # halt
`,
  },
  {
    id: 'multi_isa_c',
    label: 'Ejemplo Multi-ISA con funciones (C)',
    description: 'Funciones con parámetros para probar RV32I Estándar, MIPS32, ARMv7 y x86-32.',
    recommendedIsa: 'mips32',
    inputFormat: 'c',
    code: `int sumar_cuadrados(int a, int b) {
    int sa = a * a;
    int sb = b * b;
    return sa + sb;
}

int main() {
    int n = 5;
    int acum = 0;

    while (n > 0) {
        if (n % 2 == 1) {
            acum = acum + n;
        }
        n = n - 1;
    }

    return sumar_cuadrados(acum, 2);
}
`,
  },
];
