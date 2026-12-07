import { CompilerError } from '../../errors';

export type TokenType = 'id' | 'num' | 'op' | 'punct' | 'kw' | 'eof';

export interface MiniCToken {
  type: TokenType;
  value: string;
  line: number;
  column: number;
}

const KEYWORDS = new Set([
  'int', 'if', 'else', 'while', 'for', 'return', 'break', 'continue',
  'void', 'unsigned', 'signed', 'long', 'short', 'char',
]);

const OPS3 = ['<<=', '>>='];
const OPS2 = [
  '<<', '>>', '<=', '>=', '==', '!=', '&&', '||',
  '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=',
];
const PUNCT_OPS = new Set([...'+-*/%&|^~!<>=']);
const DELIMS = new Set([...'(){}[];,']);

export function tokenizeMiniC(text: string, file = '<c>'): MiniCToken[] {
  const tokens: MiniCToken[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const peek = (offset = 0): string => (i + offset < text.length ? text[i + offset] : '');

  const advance = (n = 1): void => {
    for (let k = 0; k < n && i < text.length; k++) {
      if (text[i] === '\n') {
        line++;
        column = 1;
      } else {
        column++;
      }
      i++;
    }
  };

  while (i < text.length) {
    const c = peek();

    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') {
      advance();
      continue;
    }

    if (c === '#') {
      while (i < text.length && peek() !== '\n') advance();
      continue;
    }

    if (c === '/' && peek(1) === '/') {
      while (i < text.length && peek() !== '\n') advance();
      continue;
    }

    if (c === '/' && peek(1) === '*') {
      const startLine = line;
      const startCol = column;
      advance(2);
      let closed = false;
      while (i < text.length) {
        if (peek() === '*' && peek(1) === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        throw new CompilerError('comentario /* sin cerrar', { file, line: startLine, column: startCol }, 'léxico');
      }
      continue;
    }

    const tokLine = line;
    const tokCol = column;

    if (c >= '0' && c <= '9') {
      const start = i;
      if (peek() === '0' && (peek(1) === 'x' || peek(1) === 'X')) {
        advance(2);
        while (/[0-9a-fA-F]/.test(peek())) advance();
      } else if (peek() === '0' && (peek(1) === 'b' || peek(1) === 'B')) {
        advance(2);
        while (peek() === '0' || peek() === '1') advance();
      } else {
        while (/[0-9]/.test(peek())) advance();
      }
      const value = text.slice(start, i);
      while (/[uUlL]/.test(peek())) advance();
      if (value === '0x' || value === '0X' || value === '0b' || value === '0B') {
        throw new CompilerError(`número inválido: ${value}`, { file, line: tokLine, column: tokCol }, 'léxico');
      }
      tokens.push({ type: 'num', value, line: tokLine, column: tokCol });
      continue;
    }

    if (/[A-Za-z_]/.test(c)) {
      const start = i;
      while (/[A-Za-z0-9_]/.test(peek())) advance();
      const value = text.slice(start, i);
      tokens.push({
        type: KEYWORDS.has(value) ? 'kw' : 'id',
        value,
        line: tokLine,
        column: tokCol,
      });
      continue;
    }

    let matchedOp: string | null = null;
    for (const op3 of OPS3) {
      if (text.startsWith(op3, i)) {
        advance(3);
        matchedOp = op3;
        break;
      }
    }
    if (!matchedOp) {
      for (const op2 of OPS2) {
        if (text.startsWith(op2, i)) {
          advance(2);
          matchedOp = op2;
          break;
        }
      }
    }
    if (!matchedOp && PUNCT_OPS.has(c)) {
      advance();
      matchedOp = c;
    }
    if (matchedOp) {
      tokens.push({ type: 'op', value: matchedOp, line: tokLine, column: tokCol });
      continue;
    }

    if (DELIMS.has(c)) {
      advance();
      tokens.push({ type: 'punct', value: c, line: tokLine, column: tokCol });
      continue;
    }

    throw new CompilerError(`carácter inesperado: '${c}'`, { file, line: tokLine, column: tokCol }, 'léxico');
  }

  tokens.push({ type: 'eof', value: '', line, column });
  return tokens;
}
