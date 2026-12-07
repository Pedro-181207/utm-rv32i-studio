import { parseMiniC } from './compilers/minic/parser';
import { MiniCCodegen } from './compilers/minic/codegen';
import { parseMultiC } from './compilers/multiC/parser';
import { CodeGeneratorRISCV32Std } from './compilers/multiC/codegenRiscv32';
import { CodeGeneratorMIPS32 } from './compilers/multiC/codegenMips32';
import { CodeGeneratorARM32 } from './compilers/multiC/codegenArm32';
import { CodeGeneratorX86_32 } from './compilers/multiC/codegenX86_32';
import { CompilerError } from './errors';
import { Program, programSizeBytes, programToWords } from './ir';
import { RV32I_ISA } from './isa/rv32iSpec';
import { parseAsm } from './rv32i/asmFrontend';
import { parseBin } from './rv32i/binFrontend';
import { parseVhdl } from './rv32i/vhdlFrontend';
import { emitAsm } from './rv32i/asmBackend';
import { BinOutputFormat, emitBin } from './rv32i/binBackend';
import { emitVhdl, VhdlProfile } from './rv32i/vhdlBackend';

export type TargetIsaId = 'rv32i_utm' | 'rv32i_std' | 'mips32' | 'arm32' | 'x86_32';
export type InputFormat = 'auto' | 'c' | 'asm' | 'bin' | 'vhdl';
export type OutputFormat = 'asm' | 'bin' | 'vhdl';

export interface IsaOptionMeta {
  id: TargetIsaId;
  label: string;
  shortBadge: string;
  extension: string;
  supportsRv32iPipeline: boolean;
  supportsBitFormats: boolean;
}

export const ISA_OPTIONS: readonly IsaOptionMeta[] = [
  {
    id: 'rv32i_utm',
    label: 'RV32I — Procesador UTM (Básico)',
    shortBadge: 'RV32I · UTM Básico',
    extension: '.s',
    supportsRv32iPipeline: true,
    supportsBitFormats: true,
  },
  {
    id: 'rv32i_std',
    label: 'RV32I — Estándar (32-bit)',
    shortBadge: 'RV32I · Estándar',
    extension: '.s',
    supportsRv32iPipeline: false,
    supportsBitFormats: true,
  },
  {
    id: 'mips32',
    label: 'MIPS32 (32-bit)',
    shortBadge: 'MIPS32',
    extension: '.s',
    supportsRv32iPipeline: false,
    supportsBitFormats: false,
  },
  {
    id: 'arm32',
    label: 'ARM32 / ARMv7 (32-bit UAL)',
    shortBadge: 'ARMv7 UAL',
    extension: '.s',
    supportsRv32iPipeline: false,
    supportsBitFormats: false,
  },
  {
    id: 'x86_32',
    label: 'x86-32 (NASM)',
    shortBadge: 'x86-32 NASM',
    extension: '.asm',
    supportsRv32iPipeline: false,
    supportsBitFormats: false,
  },
];

const RE_VHDL = /\b(entity|architecture|library\s+ieee)\b/i;
const RE_C =
  /(^\s*#\s*include\b)|(\b(int|void|char|unsigned)\s+\w+\s*[(=;[])|(\bint\s+main\s*\()/m;
const RE_ASM =
  /^\s*(\.\w+|[A-Za-z_.$][\w.$]*:\s*)?(add|addi|sub|and|andi|or|ori|xor|xori|sll|slli|srl|srli|sra|srai|slt|slti|sltu|sltiu|lw|sw|beq|bne|blt|bge|bltu|bgeu|jal|jalr|lui|auipc|nop|li|mv|j|ret|call)\b/im;

export function detectInputFormat(text: string): Exclude<InputFormat, 'auto'> {
  if (RE_VHDL.test(text)) return 'vhdl';
  if (RE_C.test(text)) return 'c';
  if (RE_ASM.test(text)) return 'asm';
  return 'bin';
}

export interface CompileOptions {
  isa: TargetIsaId;
  from: InputFormat;
  to: OutputFormat;
  bonito?: boolean;
  withComments?: boolean;
  vhdlProfile?: VhdlProfile;
  vhdlDepth?: number;
  binFormat?: BinOutputFormat;
  binPrefix?: boolean;
  baseDatos?: number;
}

export interface CompileResult {
  output: string;
  detectedFrom: Exclude<InputFormat, 'auto'>;
  actualTo: OutputFormat;
  program: Program | null;
  meta: {
    isa: TargetIsaId;
    instructions: number;
    bytes: number;
    words: number;
    ms: number;
    tokenCount?: number;
    functionCount?: number;
    variables?: Program['metadata']['variables'];
  };
}

function usesMiniCOnlyFeatures(code: string): boolean {
  // Arreglos, globales, break/continue o ausencia de funciones auxiliares
  return /\[[^\]]+\]|\b(break|continue)\b/.test(code);
}

function hasCustomFunctions(code: string): boolean {
  const matches = code.match(/\bint\s+([A-Za-z_]\w*)\s*\(/g) ?? [];
  return matches.some((m) => !/\bint\s+main\s*\(/.test(m));
}

export function compileOrTranslate(text: string, opts: CompileOptions): CompileResult {
  const start = performance.now();
  if (!text.trim()) {
    throw new CompilerError('la entrada está vacía');
  }

  const detectedFrom = opts.from === 'auto' ? detectInputFormat(text) : opts.from;
  const baseDatos = opts.baseDatos ?? 0x100;

  if (opts.isa === 'mips32' || opts.isa === 'arm32' || opts.isa === 'x86_32') {
    if (detectedFrom !== 'c') {
      throw new CompilerError(
        `la ISA ${opts.isa.toUpperCase()} compila desde código fuente C (entrada detectada: ${detectedFrom.toUpperCase()}). Seleccioná C o cambiá a RV32I.`,
      );
    }
    const { program: ast, tokenCount } = parseMultiC(text);
    let asm: string;
    if (opts.isa === 'mips32') {
      asm = new CodeGeneratorMIPS32().generate(ast);
    } else if (opts.isa === 'arm32') {
      asm = new CodeGeneratorARM32().generate(ast);
    } else {
      asm = new CodeGeneratorX86_32().generate(ast);
    }
    const ms = Math.round((performance.now() - start) * 100) / 100;
    return {
      output: asm,
      detectedFrom,
      actualTo: 'asm',
      program: null,
      meta: {
        isa: opts.isa,
        instructions: asm.split('\n').filter((l) => l.trim().startsWith('    ') || /^\s+[a-zA-Z]/.test(l)).length,
        bytes: 0,
        words: 0,
        ms,
        tokenCount,
        functionCount: ast.functions.length,
      },
    };
  }

  // RV32I UTM Básico o RV32I Estándar
  const strictUtm = opts.isa === 'rv32i_utm';
  let program: Program;
  let tokenCount: number | undefined;
  let functionCount: number | undefined;

  if (detectedFrom === 'c') {
    if (strictUtm) {
      const ast = parseMiniC(text);
      const gen = new MiniCCodegen(ast, 'basico', baseDatos);
      const asmSource = gen.generate();
      program = parseAsm(asmSource, RV32I_ISA, { strictUtm: true, file: '<c>' });
      program.metadata.asm = asmSource;
      program.metadata.objetivo = 'basico';
      program.metadata.baseDatos = baseDatos;
      program.metadata.variables = gen.publicVariables;
      functionCount = 1;
    } else {
      // rv32i_std: soporta funciones con parámetros (multiC) y también Mini-C (arreglos/globales) si no hay funciones auxiliares
      if (!hasCustomFunctions(text) && usesMiniCOnlyFeatures(text)) {
        const ast = parseMiniC(text);
        const gen = new MiniCCodegen(ast, 'completo', baseDatos);
        const asmSource = gen.generate();
        program = parseAsm(asmSource, RV32I_ISA, { strictUtm: false, file: '<c>' });
        program.metadata.asm = asmSource;
        program.metadata.objetivo = 'completo';
        program.metadata.baseDatos = baseDatos;
        program.metadata.variables = gen.publicVariables;
        functionCount = 1;
      } else {
        const parsed = parseMultiC(text);
        tokenCount = parsed.tokenCount;
        functionCount = parsed.program.functions.length;
        const asmSource = new CodeGeneratorRISCV32Std().generate(parsed.program);
        program = parseAsm(asmSource, RV32I_ISA, { strictUtm: false, file: '<c>' });
        program.metadata.asm = asmSource;
        program.metadata.objetivo = 'completo';
      }
    }
  } else if (detectedFrom === 'asm') {
    program = parseAsm(text, RV32I_ISA, { strictUtm });
  } else if (detectedFrom === 'bin') {
    program = parseBin(text, RV32I_ISA);
  } else {
    program = parseVhdl(text, RV32I_ISA);
  }

  let output: string;
  if (opts.to === 'asm') {
    if (program.metadata.asm && !opts.bonito) {
      output = program.metadata.asm;
    } else {
      output = emitAsm(program, RV32I_ISA, {
        bonito: strictUtm ? false : (opts.bonito ?? false),
        withComments: opts.withComments ?? true,
      });
    }
  } else if (opts.to === 'bin') {
    output = emitBin(program, {
      format: opts.binFormat ?? 'hex',
      prefix: opts.binPrefix ?? false,
    });
  } else {
    output = emitVhdl(program, RV32I_ISA, {
      profile: opts.vhdlProfile ?? 'instruction_memory',
      depth: opts.vhdlDepth ?? 1024,
      withComments: opts.withComments ?? true,
    });
  }

  const words = programToWords(program);
  const ms = Math.round((performance.now() - start) * 100) / 100;

  return {
    output,
    detectedFrom,
    actualTo: opts.to,
    program,
    meta: {
      isa: opts.isa,
      instructions: program.instructions.length,
      bytes: programSizeBytes(program),
      words: words.length,
      ms,
      tokenCount,
      functionCount,
      variables: program.metadata.variables,
    },
  };
}
