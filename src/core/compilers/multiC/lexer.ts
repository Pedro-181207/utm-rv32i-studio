import { CompilerError } from '../../errors';

export type MultiCTokenType =
  | 'COMMENT_MULTI'
  | 'COMMENT_SINGLE'
  | 'WHITESPACE'
  | 'NEWLINE'
  | 'NUMBER'
  | 'EQ'
  | 'NEQ'
  | 'LE'
  | 'GE'
  | 'LSHIFT'
  | 'RSHIFT'
  | 'AND_LOG'
  | 'OR_LOG'
  | 'INC'
  | 'DEC'
  | 'PLUS_EQ'
  | 'MINUS_EQ'
  | 'LT'
  | 'GT'
  | 'ASSIGN'
  | 'PLUS'
  | 'MINUS'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'BIT_AND'
  | 'BIT_OR'
  | 'BIT_XOR'
  | 'BIT_NOT'
  | 'NOT'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACE'
  | 'RBRACE'
  | 'SEMICOLON'
  | 'COMMA'
  | 'ID'
  | 'INT'
  | 'IF'
  | 'ELSE'
  | 'WHILE'
  | 'FOR'
  | 'RETURN'
  | 'VOID'
  | 'EOF';

export interface MultiCToken {
  type: MultiCTokenType;
  value: string;
  line: number;
  column: number;
}

const KEYWORDS = new Set(['int', 'if', 'else', 'while', 'for', 'return', 'void']);

const TOKEN_SPECS: Array<[string, RegExp]> = [
  ['COMMENT_MULTI', /\/\*[\s\S]*?\*\//y],
  ['COMMENT_SINGLE', /\/\/.*/y],
  ['PREPROC', /#[^\n]*/y],
  ['WHITESPACE', /[ \t\r]+/y],
  ['NEWLINE', /\n/y],
  ['NUMBER', /0[xX][0-9A-Fa-f]+|0[bB][01]+|\d+/y],
  ['EQ', /==/y],
  ['NEQ', /!=/y],
  ['LE', /<=/y],
  ['GE', />=/y],
  ['LSHIFT', /<</y],
  ['RSHIFT', />>/y],
  ['AND_LOG', /&&/y],
  ['OR_LOG', /\|\|/y],
  ['INC', /\+\+/y],
  ['DEC', /--/y],
  ['PLUS_EQ', /\+=/y],
  ['MINUS_EQ', /-=/y],
  ['LT', /</y],
  ['GT', />/y],
  ['ASSIGN', /=/y],
  ['PLUS', /\+/y],
  ['MINUS', /-/y],
  ['MUL', /\*/y],
  ['DIV', /\//y],
  ['MOD', /%/y],
  ['BIT_AND', /&/y],
  ['BIT_OR', /\|/y],
  ['BIT_XOR', /\^/y],
  ['BIT_NOT', /~/y],
  ['NOT', /!/y],
  ['LPAREN', /\(/y],
  ['RPAREN', /\)/y],
  ['LBRACE', /\{/y],
  ['RBRACE', /\}/y],
  ['SEMICOLON', /;/y],
  ['COMMA', /,/y],
  ['ID', /[A-Za-z_][A-Za-z0-9_]*/y],
];

export function tokenizeMultiC(code: string, file = '<c>'): MultiCToken[] {
  const tokens: MultiCToken[] = [];
  let pos = 0;
  let line = 1;
  let lineStart = 0;

  while (pos < code.length) {
    let matched = false;
    const column = pos - lineStart + 1;

    for (const [kind, regex] of TOKEN_SPECS) {
      regex.lastIndex = pos;
      const m = regex.exec(code);
      if (!m) continue;
      matched = true;
      const value = m[0];
      pos = regex.lastIndex;

      if (kind === 'NEWLINE') {
        line++;
        lineStart = pos;
      } else if (kind === 'WHITESPACE' || kind === 'COMMENT_SINGLE' || kind === 'PREPROC') {
        // ignore
      } else if (kind === 'COMMENT_MULTI') {
        const newlines = value.split('\n').length - 1;
        if (newlines > 0) {
          line += newlines;
          lineStart = m.index + value.lastIndexOf('\n') + 1;
        }
      } else if (kind === 'ID') {
        const type = (KEYWORDS.has(value) ? value.toUpperCase() : 'ID') as MultiCTokenType;
        tokens.push({ type, value, line, column });
      } else {
        tokens.push({ type: kind as MultiCTokenType, value, line, column });
      }
      break;
    }

    if (!matched) {
      const ch = code[pos];
      throw new CompilerError(`carácter inesperado '${ch}'`, { file, line, column }, 'léxico');
    }
  }

  tokens.push({ type: 'EOF', value: '', line, column: 1 });
  return tokens;
}
