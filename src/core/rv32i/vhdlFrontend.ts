import { CompilerError, DecodeError, SourceOrigin } from '../errors';
import { createProgram, Instruction, NOP, Program } from '../ir';
import { RV32I_ISA, Rv32iIsa } from '../isa/rv32iSpec';

const RE_ENTITY = /\bentity\s+([A-Za-z_]\w*)\s+is\b/i;
const RE_CONSTANT = /\bconstant\s+([A-Za-z_]\w*)\s*:\s*([A-Za-z_]\w*)\s*:=\s*\(/i;
const RE_ENTRY =
  /(others|\d+(?:\s+(?:to|downto)\s+\d+)?)\s*=>\s*(x"[0-9A-Fa-f_]+"|"[01_]+"|16#[0-9A-Fa-f_]+#|0x[0-9A-Fa-f_]+)/gi;

function parseVhdlValue(raw: string): number {
  const t = raw.trim().replace(/_/g, '');
  if (t.slice(0, 2).toLowerCase() === 'x"') {
    return parseInt(t.slice(2, -1), 16) >>> 0;
  }
  if (t.toLowerCase().startsWith('16#')) {
    return parseInt(t.slice(3, -1), 16) >>> 0;
  }
  if (t.startsWith('"')) {
    return parseInt(t.slice(1, -1), 2) >>> 0;
  }
  return parseInt(t, 16) >>> 0;
}

function stripLastParen(line: string): string {
  const idx = line.indexOf('--');
  const code = idx === -1 ? line : line.slice(0, idx);
  const comment = idx === -1 ? '' : line.slice(idx);
  const pos = code.lastIndexOf(')');
  const newCode = pos === -1 ? code : code.slice(0, pos) + code.slice(pos + 1);
  return newCode + comment;
}

function extractRomBlock(text: string): { startLine: number; block: string } {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const noComment = line.split('--')[0];
    const m = RE_CONSTANT.exec(noComment);
    if (!m) continue;

    let depth = (noComment.match(/\(/g)?.length ?? 0) - (noComment.match(/\)/g)?.length ?? 0);
    const acc = [line.slice(m.index + m[0].length)];
    let cursor = i;
    while (depth > 0 && cursor + 1 < lines.length) {
      cursor++;
      const current = lines[cursor];
      const visible = current.split('--')[0];
      depth += (visible.match(/\(/g)?.length ?? 0) - (visible.match(/\)/g)?.length ?? 0);
      if (depth > 0) {
        acc.push(current);
      } else {
        acc.push(stripLastParen(current));
      }
    }
    return { startLine: i + 2, block: acc.join('\n') };
  }
  throw new CompilerError("no se encontró el bloque 'constant ROM : ... := ( ... );'", undefined, 'vhdl');
}

export function parseVhdl(
  text: string,
  isa: Rv32iIsa = RV32I_ISA,
  file = '<vhdl>',
): Program {
  const { startLine, block } = extractRomBlock(text);
  const entries: Array<{ selector: string; value: number; comment: string | null }> = [];

  for (const line of block.split(/\r?\n/)) {
    const dashIdx = line.indexOf('--');
    const code = dashIdx === -1 ? line : line.slice(0, dashIdx);
    const comment = dashIdx === -1 ? null : line.slice(dashIdx + 2).trim() || null;
    RE_ENTRY.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = RE_ENTRY.exec(code)) !== null) {
      entries.push({
        selector: m[1].trim().toLowerCase(),
        value: parseVhdlValue(m[2]),
        comment,
      });
    }
  }

  if (entries.length === 0) {
    throw new CompilerError('el bloque ROM no contiene ninguna palabra', undefined, 'vhdl');
  }

  const values = new Map<number, number>();
  const comments = new Map<number, string>();
  let fill: number | null = null;
  let maxIndex = -1;

  for (const entry of entries) {
    if (entry.selector === 'others') {
      fill = entry.value;
      continue;
    }
    let indices: number[];
    if (entry.selector.includes(' to ') || entry.selector.includes(' downto ')) {
      const [fromStr, toStr] = entry.selector.split(/\s+(?:to|downto)\s+/);
      const from = parseInt(fromStr, 10);
      const to = parseInt(toStr, 10);
      const step = from <= to ? 1 : -1;
      indices = [];
      for (let k = from; step > 0 ? k <= to : k >= to; k += step) {
        indices.push(k);
      }
    } else {
      indices = [parseInt(entry.selector, 10)];
    }

    for (const idx of indices) {
      values.set(idx, entry.value);
      if (idx > maxIndex) maxIndex = idx;
    }
    if (entry.comment && indices.length > 0) {
      comments.set(indices[indices.length - 1], entry.comment);
    }
  }

  if (maxIndex < 0) {
    throw new CompilerError("la ROM solo tiene 'others': no hay programa", undefined, 'vhdl');
  }

  const effectiveFill = fill ?? NOP;
  const program = createProgram(isa.name, file);
  const entityMatch = RE_ENTITY.exec(text);
  program.comment = entityMatch ? entityMatch[1] : null;
  program.metadata.entityName = entityMatch ? entityMatch[1] : undefined;

  for (let idx = 0; idx <= maxIndex; idx++) {
    const word = (values.get(idx) ?? effectiveFill) >>> 0;
    const address = idx * 4;
    const origin: SourceOrigin = { file, line: startLine + idx, column: 1 };
    const comment = comments.get(idx) ?? null;

    let ins: Instruction;
    try {
      const { spec, fields, target } = isa.decode(word, address);
      ins = {
        address,
        word,
        mnem: spec.mnem,
        format: spec.format,
        fields,
        target,
        label: null,
        comment,
        origin,
        sourceLine: origin.line,
        size: 4,
      };
    } catch (e) {
      if (e instanceof DecodeError) {
        ins = {
          address,
          word,
          mnem: '.word',
          format: '',
          fields: { imm: word },
          target: null,
          label: null,
          comment,
          origin,
          sourceLine: origin.line,
          size: 4,
        };
      } else {
        throw e;
      }
    }
    program.instructions.push(ins);
  }

  return program;
}
