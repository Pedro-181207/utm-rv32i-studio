import { CompilerError } from '../../errors';
import { MiniCBlock, MiniCDecl, MiniCExpr, MiniCLvalue, MiniCProgram, MiniCStmt } from './ast';
import { MiniCToken, tokenizeMiniC } from './lexer';

const PRECEDENCE: Record<string, number> = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5,
  '==': 6, '!=': 6, '<': 7, '<=': 7, '>': 7, '>=': 7,
  '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
};

const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

function parseLiteralInt(raw: string): number {
  const clean = raw.replace(/_/g, '');
  if (/^0[xX]/.test(clean)) return parseInt(clean.slice(2), 16);
  if (/^0[bB]/.test(clean)) return parseInt(clean.slice(2), 2);
  return parseInt(clean, 10);
}

class TokenStream {
  private i = 0;

  constructor(private readonly tokens: MiniCToken[], private readonly file: string) {}

  peek(offset = 0): MiniCToken {
    const pos = Math.min(this.i + offset, this.tokens.length - 1);
    return this.tokens[pos];
  }

  eat(): MiniCToken {
    const tok = this.tokens[this.i];
    if (tok.type !== 'eof') this.i++;
    return tok;
  }

  eof(): boolean {
    return this.peek().type === 'eof';
  }

  accept(value: string): MiniCToken | null {
    if (this.peek().value === value) return this.eat();
    return null;
  }

  save(): number {
    return this.i;
  }

  restore(pos: number): void {
    this.i = pos;
  }

  error(message: string, token?: MiniCToken): CompilerError {
    const t = token ?? this.peek();
    return new CompilerError(message, { file: this.file, line: t.line, column: t.column }, 'sintaxis');
  }

  expect(value: string, what?: string): MiniCToken {
    const tok = this.peek();
    if (tok.value !== value) {
      const found = tok.type !== 'eof' ? `'${tok.value}'` : 'fin de archivo';
      throw this.error(`se esperaba ${what ?? `'${value}'`} y vino ${found}`);
    }
    return this.eat();
  }

  expectId(what = 'un identificador'): MiniCToken {
    const tok = this.peek();
    if (tok.type !== 'id') {
      const found = tok.type !== 'eof' ? `'${tok.value}'` : 'fin de archivo';
      throw this.error(`se esperaba ${what} y vino ${found}`);
    }
    return this.eat();
  }

  expectNum(): MiniCToken {
    const tok = this.peek();
    if (tok.type !== 'num') {
      const found = tok.type !== 'eof' ? `'${tok.value}'` : 'fin de archivo';
      throw this.error(`se esperaba un número y vino ${found}`);
    }
    return this.eat();
  }
}

export function parseMiniC(text: string, file = '<c>'): MiniCProgram {
  const stream = new TokenStream(tokenizeMiniC(text, file), file);
  const program: MiniCProgram = { globals: [], main: { kind: 'block', body: [] } };
  let seenMain = false;

  while (!stream.eof()) {
    if (stream.peek().value !== 'int') {
      throw stream.error("se esperaba una declaración 'int ...' o 'int main(...)'");
    }
    if (stream.peek(1).type === 'id' && stream.peek(2).value === '(') {
      if (stream.peek(1).value !== 'main') {
        throw stream.error(
          `las funciones auxiliares ('${stream.peek(1).value}') no están soportadas en RV32I — Procesador UTM Básico (solo se admite 'main'). Cambiá la ISA a "RV32I — Estándar" para compilar funciones con parámetros.`,
          stream.peek(1),
        );
      }
      if (seenMain) {
        throw stream.error("hay más de un 'main'");
      }
      seenMain = true;
      program.main = parseMain(stream);
    } else {
      program.globals.push(...parseDecl(stream));
    }
  }

  if (!seenMain) {
    throw stream.error("falta 'int main(void) { ... }'");
  }
  return program;
}

function parseMain(stream: TokenStream): MiniCBlock {
  stream.expect('int');
  stream.expect('main');
  stream.expect('(');
  if (!stream.accept(')')) {
    stream.expect('void', "'void'");
    stream.expect(')');
  }
  if (stream.peek().value !== '{') {
    throw stream.error("se esperaba '{' para el cuerpo de main");
  }
  return parseBlock(stream);
}

function parseDecl(stream: TokenStream): MiniCDecl[] {
  stream.expect('int');
  const decls: MiniCDecl[] = [];
  while (true) {
    const tok = stream.expectId('un nombre de variable');
    const name = tok.value;
    let size: number | null = null;
    let init: MiniCExpr | MiniCExpr[] | null = null;

    if (stream.accept('[')) {
      const numTok = stream.expectNum();
      size = parseLiteralInt(numTok.value);
      if (size <= 0) {
        throw stream.error('el tamaño del arreglo debe ser positivo', numTok);
      }
      stream.expect(']');
    }
    if (stream.accept('=')) {
      init = size !== null ? parseInitializer(stream) : parseExpr(stream);
    }
    decls.push({ name, size, init });
    if (stream.accept(',')) continue;
    break;
  }
  stream.expect(';');
  return decls;
}

function parseInitializer(stream: TokenStream): MiniCExpr[] {
  stream.expect('{');
  const values: MiniCExpr[] = [];
  if (stream.accept('}')) return values;
  while (true) {
    values.push(parseExpr(stream));
    if (stream.accept(',')) {
      if (stream.peek().value === '}') break;
      continue;
    }
    break;
  }
  stream.expect('}');
  return values;
}

function parseBlock(stream: TokenStream): MiniCBlock {
  stream.expect('{');
  const body: MiniCStmt[] = [];
  while (!stream.accept('}')) {
    if (stream.eof()) {
      throw stream.error("bloque '{' sin cerrar");
    }
    body.push(parseStmt(stream));
  }
  return { kind: 'block', body };
}

function parseBody(stream: TokenStream): MiniCBlock {
  if (stream.peek().value === '{') {
    return parseBlock(stream);
  }
  return { kind: 'block', body: [parseStmt(stream)] };
}

function parseStmt(stream: TokenStream): MiniCStmt {
  const tok = stream.peek();
  if (tok.value === ';') {
    stream.eat();
    return { kind: 'empty' };
  }
  if (tok.value === '{') {
    return parseBlock(stream);
  }
  if (tok.value === 'int') {
    return { kind: 'decl', decls: parseDecl(stream) };
  }
  if (tok.value === 'if') {
    stream.eat();
    stream.expect('(');
    const cond = parseExpr(stream);
    stream.expect(')');
    const thenBranch = parseBody(stream);
    let elseBranch: MiniCBlock | null = null;
    if (stream.accept('else')) {
      elseBranch = parseBody(stream);
    }
    return { kind: 'if', cond, thenBranch, elseBranch };
  }
  if (tok.value === 'while') {
    stream.eat();
    stream.expect('(');
    const cond = parseExpr(stream);
    stream.expect(')');
    return { kind: 'while', cond, body: parseBody(stream) };
  }
  if (tok.value === 'for') {
    return parseFor(stream);
  }
  if (tok.value === 'return') {
    stream.eat();
    let expr: MiniCExpr | null = null;
    if (stream.peek().value !== ';') {
      expr = parseExpr(stream);
    }
    stream.expect(';');
    return { kind: 'return', expr };
  }
  if (tok.value === 'break') {
    stream.eat();
    stream.expect(';');
    return { kind: 'break' };
  }
  if (tok.value === 'continue') {
    stream.eat();
    stream.expect(';');
    return { kind: 'continue' };
  }
  if (tok.type === 'kw' && ['char', 'unsigned', 'signed', 'long', 'short'].includes(tok.value)) {
    throw stream.error(`solo se admite 'int' como tipo (vino '${tok.value}')`);
  }
  if (tok.value === 'void' && stream.peek(1).value === 'main') {
    throw stream.error('main ya está declarado o está mal ubicado');
  }

  return parseSimple(stream, true);
}

function parseFor(stream: TokenStream): MiniCStmt {
  stream.expect('for');
  stream.expect('(');
  let init: MiniCStmt | null = null;
  if (stream.peek().value === ';') {
    stream.eat();
  } else if (stream.peek().value === 'int') {
    init = { kind: 'decl', decls: parseDecl(stream) };
  } else {
    init = parseSimple(stream, true);
  }

  let cond: MiniCExpr | null = null;
  if (stream.peek().value !== ';') {
    cond = parseExpr(stream);
  }
  stream.expect(';');

  let step: MiniCStmt | null = null;
  if (stream.peek().value !== ')') {
    step = parseSimple(stream, false);
  }
  stream.expect(')');
  return { kind: 'for', init, cond, step, body: parseBody(stream) };
}

function parseLvalue(stream: TokenStream): MiniCLvalue {
  const tok = stream.expectId('una variable');
  if (stream.accept('[')) {
    const index = parseExpr(stream);
    stream.expect(']');
    return { kind: 'index', name: tok.value, index };
  }
  return { kind: 'var', name: tok.value };
}

function lvalueToExpr(lv: MiniCLvalue): MiniCExpr {
  if (lv.kind === 'var') return { kind: 'var', name: lv.name };
  return { kind: 'index', name: lv.name, index: lv.index };
}

function parseSimple(stream: TokenStream, consumeSemicolon: boolean): MiniCStmt {
  if ((stream.peek().value === '++' || stream.peek().value === '--') && stream.peek(1).type === 'id') {
    const op = stream.eat().value;
    const tok = stream.eat();
    const target: MiniCLvalue = { kind: 'var', name: tok.value };
    if (consumeSemicolon) stream.expect(';');
    return {
      kind: 'assign',
      target,
      expr: {
        kind: 'binary',
        op: op === '++' ? '+' : '-',
        left: { kind: 'var', name: tok.value },
        right: { kind: 'num', value: 1 },
      },
    };
  }

  if (stream.peek().type === 'id') {
    const start = stream.save();
    const target = parseLvalue(stream);
    const tok = stream.peek();
    if (ASSIGNMENTS.has(tok.value)) {
      const op = stream.eat().value;
      let expr = parseExpr(stream);
      if (consumeSemicolon) stream.expect(';');
      if (op !== '=') {
        expr = {
          kind: 'binary',
          op: op.slice(0, -1),
          left: lvalueToExpr(target),
          right: expr,
        };
      }
      return { kind: 'assign', target, expr };
    }
    if (tok.value === '++' || tok.value === '--') {
      const op = stream.eat().value;
      if (consumeSemicolon) stream.expect(';');
      return {
        kind: 'assign',
        target,
        expr: {
          kind: 'binary',
          op: op === '++' ? '+' : '-',
          left: lvalueToExpr(target),
          right: { kind: 'num', value: 1 },
        },
      };
    }
    stream.restore(start);
  }

  const expr = parseExpr(stream);
  if (stream.peek().value === '=') {
    throw stream.error('el lado izquierdo de la asignación no es una variable');
  }
  if (consumeSemicolon) stream.expect(';');
  return { kind: 'expr', expr };
}

function parseExpr(stream: TokenStream, minPrec = 1): MiniCExpr {
  let left = parseUnary(stream);
  while (true) {
    const tok = stream.peek();
    if (tok.type !== 'op' || PRECEDENCE[tok.value] === undefined) break;
    const prec = PRECEDENCE[tok.value];
    if (prec < minPrec) break;
    const op = stream.eat().value;
    const right = parseExpr(stream, prec + 1);
    left = { kind: 'binary', op, left, right };
  }
  return left;
}

function parseUnary(stream: TokenStream): MiniCExpr {
  const tok = stream.peek();
  if (tok.value === '-' || tok.value === '+' || tok.value === '!' || tok.value === '~') {
    stream.eat();
    return { kind: 'unary', op: tok.value, expr: parseUnary(stream) };
  }
  return parsePrimary(stream);
}

function parsePrimary(stream: TokenStream): MiniCExpr {
  const tok = stream.peek();
  if (tok.type === 'num') {
    stream.eat();
    return { kind: 'num', value: parseLiteralInt(tok.value) };
  }
  if (tok.type === 'id') {
    stream.eat();
    if (stream.peek().value === '(') {
      throw stream.error(
        `las llamadas a función ('${tok.value}()') no están soportadas en RV32I — Procesador UTM Básico (sin jal/jalr). Cambiá la ISA a "RV32I — Estándar".`,
        tok,
      );
    }
    if (stream.accept('[')) {
      const index = parseExpr(stream);
      stream.expect(']');
      return { kind: 'index', name: tok.value, index };
    }
    return { kind: 'var', name: tok.value };
  }
  if (tok.value === '(') {
    stream.eat();
    const expr = parseExpr(stream);
    stream.expect(')');
    return expr;
  }
  const found = tok.type !== 'eof' ? `'${tok.value}'` : 'fin de archivo';
  throw stream.error(`se esperaba una expresión y vino ${found}`);
}
