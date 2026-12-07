import { CompilerError, SourceOrigin } from '../errors';
import { createProgram, Instruction, Program } from '../ir';
import { DecodedFields, sext } from '../isa/formats';
import { InstrSpec, RV32I_ISA, Rv32iIsa, UTM_BASIC_MNEMS } from '../isa/rv32iSpec';

const RE_LABEL = /^\s*([A-Za-z_.$][\w.$]*)\s*:/;
const RE_MEMORY = /^(.*?)\(\s*([A-Za-z_.$][\w.$]*)\s*\)$/;
const RE_HEX = /^[+-]?0[xX][0-9A-Fa-f_]+$/;
const RE_BIN = /^[+-]?0[bB][01_]+$/;
const RE_DEC = /^[+-]?\d+$/;
const RE_HEX_NO_PREFIX = /^[+-]?[0-9A-Fa-f_]+$/;

const PSEUDOS = new Set([
  'nop', 'mv', 'li', 'j', 'jr', 'ret', 'call', 'tail',
  'beqz', 'bnez', 'blez', 'bgez', 'bltz', 'bgtz',
  'neg', 'not', 'seqz', 'snez',
]);

const IGNORED_DIRECTIVES = new Set([
  '.text', '.globl', '.global', '.align', '.p2align', '.section',
  '.file', '.type', '.size', '.option', '.attribute',
]);

function splitComment(line: string): { code: string; comment: string | null } {
  let cut = line.length;
  for (const mark of ['#', '//', ';']) {
    const pos = line.indexOf(mark);
    if (pos !== -1 && pos < cut) {
      cut = pos;
    }
  }
  const code = line.slice(0, cut);
  let comment = line.slice(cut);
  for (const mark of ['#', '//', ';']) {
    if (comment.startsWith(mark)) {
      comment = comment.slice(mark.length);
      break;
    }
  }
  const trimmed = comment.trim();
  return { code, comment: trimmed || null };
}

function splitOperands(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') {
      depth++;
      current += ch;
    } else if (ch === ')') {
      depth--;
      current += ch;
    } else if (ch === ',' && depth === 0) {
      const trimmed = current.trim();
      if (trimmed) parts.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const rest = current.trim();
  if (rest) parts.push(rest);
  return parts;
}

export function parseInteger(text: string, origin?: SourceOrigin): number {
  const clean = text.trim().replace(/_/g, '');
  if (!clean) {
    throw new CompilerError(`se esperaba un número y vino '${text}'`, origin, 'ensamblador');
  }
  if (RE_HEX.test(clean)) {
    const sign = clean.startsWith('-') ? -1 : 1;
    const body = clean.replace(/^[+-]?0[xX]/, '');
    return sign * parseInt(body, 16);
  }
  if (RE_BIN.test(clean)) {
    const sign = clean.startsWith('-') ? -1 : 1;
    const body = clean.replace(/^[+-]?0[bB]/, '');
    return sign * parseInt(body, 2);
  }
  if (RE_DEC.test(clean)) {
    return parseInt(clean, 10);
  }
  if (RE_HEX_NO_PREFIX.test(clean) && /[a-fA-F]/.test(clean)) {
    const sign = clean.startsWith('-') ? -1 : 1;
    const body = clean.replace(/^[+-]/, '');
    return sign * parseInt(body, 16);
  }
  throw new CompilerError(`se esperaba un número y vino '${text}'`, origin, 'ensamblador');
}

function isNumber(text: string): boolean {
  try {
    parseInteger(text);
    return true;
  } catch {
    return false;
  }
}

function expandPseudo(
  mnem: string,
  ops: string[],
  isa: Rv32iIsa,
  origin: SourceOrigin,
  strictUtm: boolean,
): Array<[string, string[]]> {
  const m = mnem.toLowerCase();

  if (!PSEUDOS.has(m)) {
    if (!isa.instructions.has(m)) {
      throw new CompilerError(`instrucción desconocida: '${mnem}'`, origin, 'ensamblador');
    }
    if (strictUtm && !UTM_BASIC_MNEMS.has(m)) {
      throw new CompilerError(
        `la instrucción '${m}' no está implementada en el Procesador UTM Básico (solo R/I/L/S/B). Cambiá la ISA a "RV32I — Estándar" si la necesitás.`,
        origin,
        'ensamblador',
      );
    }
    return [[m, ops]];
  }

  const reg = (pos: number): string => {
    if (pos >= ops.length) {
      throw new CompilerError(`falta el operando ${pos + 1} en '${mnem}'`, origin, 'ensamblador');
    }
    try {
      return isa.resolveRegister(ops[pos]);
    } catch (e) {
      throw new CompilerError((e as Error).message, origin, 'ensamblador');
    }
  };

  if (m === 'nop') return [['addi', ['x0', 'x0', '0']]];
  if (m === 'mv') return [['addi', [reg(0), reg(1), '0']]];
  if (m === 'neg') return [['sub', [reg(0), 'x0', reg(1)]]];
  if (m === 'not') return [['xori', [reg(0), reg(1), '-1']]];
  if (m === 'seqz') return [['sltiu', [reg(0), reg(1), '1']]];
  if (m === 'snez') return [['sltu', [reg(0), 'x0', reg(1)]]];

  if (m === 'beqz' || m === 'bnez' || m === 'blez' || m === 'bgez' || m === 'bltz' || m === 'bgtz') {
    if (ops.length < 2) {
      throw new CompilerError(`'${mnem}' requiere registro y destino`, origin, 'ensamblador');
    }
    const baseMap: Record<string, string> = {
      beqz: 'beq',
      bnez: 'bne',
      blez: 'bge',
      bgez: 'bge',
      bltz: 'blt',
      bgtz: 'blt',
    };
    const base = baseMap[m];
    const rs = reg(0);
    const target = ops[1];
    if (m === 'beqz' || m === 'bnez' || m === 'bltz') {
      return [[base, [rs, 'x0', target]]];
    }
    return [[base, ['x0', rs, target]]];
  }

  if (m === 'ret') {
    if (strictUtm) {
      throw new CompilerError(
        "la pseudo-instrucción 'ret' (jalr) no está soportada en RV32I — Procesador UTM Básico",
        origin,
        'ensamblador',
      );
    }
    return [['jalr', ['x0', '0(x1)']]];
  }
  if (m === 'jr') {
    if (strictUtm) {
      throw new CompilerError(
        "la pseudo-instrucción 'jr' (jalr) no está soportada en RV32I — Procesador UTM Básico",
        origin,
        'ensamblador',
      );
    }
    return [['jalr', ['x0', `0(${reg(0)})`]]];
  }
  if (m === 'j') {
    if (ops.length < 1) throw new CompilerError("'j' requiere destino", origin, 'ensamblador');
    if (strictUtm) {
      return [['beq', ['x0', 'x0', ops[0]]]];
    }
    return [['jal', ['x0', ops[0]]]];
  }
  if (m === 'call') {
    if (ops.length < 1) throw new CompilerError("'call' requiere destino", origin, 'ensamblador');
    if (strictUtm) {
      throw new CompilerError(
        "la pseudo-instrucción 'call' (jal) no está soportada en RV32I — Procesador UTM Básico",
        origin,
        'ensamblador',
      );
    }
    return [['jal', ['x1', ops[0]]]];
  }
  if (m === 'tail') {
    if (ops.length < 1) throw new CompilerError("'tail' requiere destino", origin, 'ensamblador');
    if (strictUtm) {
      throw new CompilerError(
        "la pseudo-instrucción 'tail' (jal) no está soportada en RV32I — Procesador UTM Básico",
        origin,
        'ensamblador',
      );
    }
    return [['jal', ['x0', ops[0]]]];
  }
  if (m === 'li') {
    const dest = reg(0);
    if (ops.length < 2) {
      throw new CompilerError('li requiere registro e inmediato', origin, 'ensamblador');
    }
    const value = parseInteger(ops[1], origin);
    if (value < -(2 ** 31) || value >= 2 ** 32) {
      throw new CompilerError(`li: ${value} no entra en 32 bits`, origin, 'ensamblador');
    }
    const u = value >>> 0;
    const signed = sext(u, 32);
    if (signed >= -2048 && signed <= 2047) {
      return [['addi', [dest, 'x0', String(signed)]]];
    }
    if (strictUtm) {
      throw new CompilerError(
        `li con constante grande (${signed}) requiere 'lui' o síntesis con addi+slli en RV32I — Procesador UTM Básico`,
        origin,
        'ensamblador',
      );
    }
    let high = ((u + 0x800) >>> 12) & 0xfffff;
    let low = (u - ((high << 12) >>> 0)) | 0;
    if (low >= 2048) {
      low -= 4096;
      high = (high + 1) & 0xfffff;
    }
    return [
      ['lui', [dest, String(high)]],
      ['addi', [dest, dest, String(low)]],
    ];
  }

  throw new CompilerError(`pseudo-instrucción no soportada: '${mnem}'`, origin, 'ensamblador');
}

function parseMemoryOperand(text: string, isa: Rv32iIsa, origin: SourceOrigin): { base: string; offset: number } {
  const m = RE_MEMORY.exec(text);
  if (!m) {
    throw new CompilerError(
      `se esperaba un operando de memoria tipo 'imm(reg)' y vino '${text}'`,
      origin,
      'ensamblador',
    );
  }
  const offsetText = m[1].trim() || '0';
  try {
    return {
      base: isa.resolveRegister(m[2]),
      offset: parseInteger(offsetText, origin),
    };
  } catch (e) {
    if (e instanceof CompilerError) throw e;
    throw new CompilerError((e as Error).message, origin, 'ensamblador');
  }
}

function expectOperands(ops: string[], count: number, name: string, origin: SourceOrigin): void {
  if (ops.length !== count) {
    throw new CompilerError(
      `'${name}' espera ${count} operandos y recibió ${ops.length}`,
      origin,
      'ensamblador',
    );
  }
}

function regNum(isa: Rv32iIsa, text: string, origin: SourceOrigin): number {
  try {
    return isa.registerNumber(text);
  } catch (e) {
    throw new CompilerError((e as Error).message, origin, 'ensamblador');
  }
}

function parseOperands(
  spec: InstrSpec,
  ops: string[],
  isa: Rv32iIsa,
  origin: SourceOrigin,
): { fields: DecodedFields; symbolicTarget: string | null } {
  if (spec.syntax === 'normal') {
    if (spec.format === 'R') {
      expectOperands(ops, 3, spec.mnem, origin);
      return {
        fields: {
          rd: regNum(isa, ops[0], origin),
          rs1: regNum(isa, ops[1], origin),
          rs2: regNum(isa, ops[2], origin),
        },
        symbolicTarget: null,
      };
    }
    if (spec.format === 'I') {
      expectOperands(ops, 3, spec.mnem, origin);
      return {
        fields: {
          rd: regNum(isa, ops[0], origin),
          rs1: regNum(isa, ops[1], origin),
          imm: parseInteger(ops[2], origin),
        },
        symbolicTarget: null,
      };
    }
    if (spec.format === 'U') {
      expectOperands(ops, 2, spec.mnem, origin);
      return {
        fields: {
          rd: regNum(isa, ops[0], origin),
          imm: parseInteger(ops[1], origin),
        },
        symbolicTarget: null,
      };
    }
  }

  if (spec.syntax === 'carga') {
    expectOperands(ops, 2, spec.mnem, origin);
    const { base, offset } = parseMemoryOperand(ops[1], isa, origin);
    return {
      fields: {
        rd: regNum(isa, ops[0], origin),
        rs1: regNum(isa, base, origin),
        imm: offset,
      },
      symbolicTarget: null,
    };
  }

  if (spec.syntax === 'almacenamiento') {
    expectOperands(ops, 2, spec.mnem, origin);
    const { base, offset } = parseMemoryOperand(ops[1], isa, origin);
    return {
      fields: {
        rs2: regNum(isa, ops[0], origin),
        rs1: regNum(isa, base, origin),
        imm: offset,
      },
      symbolicTarget: null,
    };
  }

  if (spec.syntax === 'jalr') {
    if (ops.length === 1) {
      return {
        fields: { rd: 1, rs1: regNum(isa, ops[0], origin), imm: 0 },
        symbolicTarget: null,
      };
    }
    if (ops.length === 2 && RE_MEMORY.test(ops[1])) {
      const { base, offset } = parseMemoryOperand(ops[1], isa, origin);
      return {
        fields: { rd: regNum(isa, ops[0], origin), rs1: regNum(isa, base, origin), imm: offset },
        symbolicTarget: null,
      };
    }
    if (ops.length === 2) {
      return {
        fields: { rd: regNum(isa, ops[0], origin), rs1: regNum(isa, ops[1], origin), imm: 0 },
        symbolicTarget: null,
      };
    }
    if (ops.length === 3) {
      return {
        fields: {
          rd: regNum(isa, ops[0], origin),
          rs1: regNum(isa, ops[1], origin),
          imm: parseInteger(ops[2], origin),
        },
        symbolicTarget: null,
      };
    }
    throw new CompilerError(`jalr: operandos inválidos: ${ops.join(', ')}`, origin, 'ensamblador');
  }

  if (spec.syntax === 'salto') {
    expectOperands(ops, 3, spec.mnem, origin);
    return {
      fields: {
        rs1: regNum(isa, ops[0], origin),
        rs2: regNum(isa, ops[1], origin),
      },
      symbolicTarget: ops[2],
    };
  }

  if (spec.syntax === 'salto_j') {
    if (ops.length === 1) {
      return { fields: { rd: 1 }, symbolicTarget: ops[0] };
    }
    if (ops.length === 2) {
      return { fields: { rd: regNum(isa, ops[0], origin) }, symbolicTarget: ops[1] };
    }
    throw new CompilerError(`jal: operandos inválidos: ${ops.join(', ')}`, origin, 'ensamblador');
  }

  if (spec.syntax === 'inmediato_u') {
    expectOperands(ops, 2, spec.mnem, origin);
    return {
      fields: {
        rd: regNum(isa, ops[0], origin),
        imm: parseInteger(ops[1], origin),
      },
      symbolicTarget: null,
    };
  }

  throw new CompilerError(`sintaxis no soportada para '${spec.mnem}': ${spec.syntax}`, origin, 'ensamblador');
}

function resolveTarget(
  target: string,
  address: number,
  symbols: Map<string, number>,
  origin: SourceOrigin,
): { offset: number; label: string | null } {
  const symAddr = symbols.get(target);
  if (symAddr !== undefined) {
    return { offset: symAddr - address, label: target };
  }
  if (isNumber(target)) {
    return { offset: parseInteger(target, origin), label: null };
  }
  throw new CompilerError(`etiqueta desconocida: '${target}'`, origin, 'ensamblador');
}

export interface AsmParseOptions {
  strictUtm?: boolean;
  file?: string;
}

export function parseAsm(
  text: string,
  isa: Rv32iIsa = RV32I_ISA,
  options: AsmParseOptions = {},
): Program {
  const file = options.file ?? '<asm>';
  const strictUtm = options.strictUtm ?? false;
  const program = createProgram(isa.name, file);

  interface PendingInstr {
    address: number;
    mnem: string;
    ops: string[];
    comment: string | null;
    origin: SourceOrigin;
  }

  const pending: PendingInstr[] = [];
  let textAddr = 0;
  let dataAddr = 0;
  let section: 'texto' | 'datos' = 'texto';

  const lines = text.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    const origin: SourceOrigin = { file, line: lineNum, column: 1 };
    const { code: rawCode, comment } = splitComment(lines[idx]);
    let code = rawCode;

    while (true) {
      const m = RE_LABEL.exec(code);
      if (!m) break;
      const name = m[1];
      if (program.symbols.has(name)) {
        throw new CompilerError(`etiqueta duplicada: '${name}'`, origin, 'ensamblador');
      }
      program.symbols.set(name, section === 'texto' ? textAddr : dataAddr);
      code = code.slice(m[0].length);
    }

    code = code.trim();
    if (!code) continue;

    if (code.startsWith('.')) {
      const wsMatch = /^(\S+)(?:\s+(.*))?$/.exec(code);
      const dirName = (wsMatch?.[1] ?? code).toLowerCase();
      const rest = wsMatch?.[2] ?? '';

      if (dirName === '.data') {
        section = 'datos';
      } else if (dirName === '.text' || dirName === '.section') {
        if (strictUtm) {
          throw new CompilerError(
            `directiva '${dirName}' no permitida en modo RV32I — Procesador UTM Básico`,
            origin,
            'ensamblador',
          );
        }
        section = 'texto';
      } else if (dirName === '.word') {
        for (const tok of splitOperands(rest)) {
          const val = parseInteger(tok, origin) >>> 0;
          program.data.set(dataAddr, val);
          dataAddr += 4;
        }
      } else if (IGNORED_DIRECTIVES.has(dirName)) {
        if (strictUtm && (dirName === '.globl' || dirName === '.global' || dirName === '.option')) {
          throw new CompilerError(
            `directiva '${dirName}' no permitida en modo RV32I — Procesador UTM Básico`,
            origin,
            'ensamblador',
          );
        }
        continue;
      } else {
        throw new CompilerError(`directiva no soportada: '${dirName}'`, origin, 'ensamblador');
      }
      continue;
    }

    if (section === 'datos') {
      throw new CompilerError('solo se admiten directivas .word en la sección .data', origin, 'ensamblador');
    }

    const parts = /^(\S+)(?:\s+(.*))?$/.exec(code);
    const mnem = (parts?.[1] ?? '').toLowerCase();
    const ops = parts?.[2] ? splitOperands(parts[2]) : [];

    for (const [realMnem, realOps] of expandPseudo(mnem, ops, isa, origin, strictUtm)) {
      pending.push({
        address: textAddr,
        mnem: realMnem,
        ops: realOps,
        comment,
        origin,
      });
      textAddr += 4;
    }
  }

  for (const item of pending) {
    const spec = isa.instructions.get(item.mnem);
    if (!spec) {
      throw new CompilerError(`instrucción desconocida: '${item.mnem}'`, item.origin, 'ensamblador');
    }
    const { fields, symbolicTarget } = parseOperands(spec, item.ops, isa, item.origin);
    let label: string | null = null;
    if (symbolicTarget !== null) {
      const resolved = resolveTarget(symbolicTarget, item.address, program.symbols, item.origin);
      fields.imm = resolved.offset;
      label = resolved.label;
    }
    let word: number;
    try {
      word = isa.encode(spec, fields);
    } catch (e) {
      throw new CompilerError(`${item.mnem}: ${(e as Error).message}`, item.origin, 'ensamblador');
    }

    const ins: Instruction = {
      address: item.address,
      word,
      mnem: item.mnem,
      format: spec.format,
      fields,
      target: symbolicTarget !== null ? (item.address + (fields.imm ?? 0)) | 0 : null,
      label,
      comment: item.comment,
      origin: item.origin,
      sourceLine: item.origin.line,
      size: 4,
    };
    program.instructions.push(ins);
  }

  return program;
}
