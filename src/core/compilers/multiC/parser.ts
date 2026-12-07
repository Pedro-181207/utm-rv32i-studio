import { CompilerError } from '../../errors';
import { MultiCToken, MultiCTokenType, tokenizeMultiC } from './lexer';

export interface MultiCProgram {
  functions: FunctionDecl[];
}

export interface FunctionDecl {
  returnType: string;
  name: string;
  params: string[];
  body: BlockStmt;
  line: number;
  column: number;
}

export interface BlockStmt {
  kind: 'block';
  statements: MultiCStmt[];
}

export type MultiCStmt =
  | BlockStmt
  | { kind: 'varDecl'; name: string; init: MultiCExpr | null }
  | { kind: 'assign'; name: string; value: MultiCExpr }
  | { kind: 'return'; value: MultiCExpr | null }
  | { kind: 'if'; condition: MultiCExpr; thenBranch: MultiCStmt; elseBranch: MultiCStmt | null }
  | { kind: 'while'; condition: MultiCExpr; body: MultiCStmt }
  | { kind: 'expr'; expr: MultiCExpr };

export type MultiCExpr =
  | { kind: 'int'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'unary'; op: string; operand: MultiCExpr }
  | { kind: 'binary'; op: string; left: MultiCExpr; right: MultiCExpr }
  | { kind: 'call'; callee: string; args: MultiCExpr[] };

function parseNum(raw: string): number {
  if (/^0[xX]/.test(raw)) return parseInt(raw.slice(2), 16) | 0;
  if (/^0[bB]/.test(raw)) return parseInt(raw.slice(2), 2) | 0;
  return parseInt(raw, 10) | 0;
}

class MultiCParser {
  private pos = 0;

  constructor(private readonly tokens: MultiCToken[], private readonly file: string) {}

  private current(): MultiCToken {
    return this.tokens[this.pos];
  }

  private peek(offset = 1): MultiCToken {
    const idx = this.pos + offset;
    return idx < this.tokens.length ? this.tokens[idx] : this.tokens[this.tokens.length - 1];
  }

  private match(...types: MultiCTokenType[]): boolean {
    if (types.includes(this.current().type)) {
      this.pos++;
      return true;
    }
    return false;
  }

  private consume(expected: MultiCTokenType, msg: string): MultiCToken {
    const tok = this.current();
    if (tok.type === expected) {
      this.pos++;
      return tok;
    }
    throw new CompilerError(
      `${msg} (se encontró '${tok.value || 'fin de archivo'}')`,
      { file: this.file, line: tok.line, column: tok.column },
      'sintaxis',
    );
  }

  parse(): MultiCProgram {
    const functions: FunctionDecl[] = [];
    while (this.current().type !== 'EOF') {
      functions.push(this.parseFunction());
    }
    return { functions };
  }

  private parseFunction(): FunctionDecl {
    this.consume('INT', "Se esperaba tipo de retorno 'int'");
    const nameTok = this.consume('ID', 'Se esperaba nombre de función');
    this.consume('LPAREN', "Se esperaba '(' después del nombre de la función");

    const params: string[] = [];
    if (this.current().type !== 'RPAREN') {
      if (this.current().type === 'VOID' && this.peek().type === 'RPAREN') {
        this.pos++;
      } else {
        this.consume('INT', "Se esperaba tipo 'int' en parámetro");
        const firstParam = this.consume('ID', 'Se esperaba nombre del parámetro');
        params.push(firstParam.value);
        while (this.match('COMMA')) {
          this.consume('INT', "Se esperaba tipo 'int' en parámetro");
          const pTok = this.consume('ID', 'Se esperaba nombre del parámetro');
          params.push(pTok.value);
        }
      }
    }

    this.consume('RPAREN', "Se esperaba ')' después de los parámetros");
    const body = this.parseBlock();
    return {
      returnType: 'int',
      name: nameTok.value,
      params,
      body,
      line: nameTok.line,
      column: nameTok.column,
    };
  }

  private parseBlock(): BlockStmt {
    this.consume('LBRACE', "Se esperaba '{'");
    const statements: MultiCStmt[] = [];
    while (this.current().type !== 'RBRACE' && this.current().type !== 'EOF') {
      statements.push(this.parseStatement());
    }
    this.consume('RBRACE', "Se esperaba '}'");
    return { kind: 'block', statements };
  }

  private parseStatement(): MultiCStmt {
    const tok = this.current();
    if (tok.type === 'INT') return this.parseVarDecl();
    if (tok.type === 'IF') return this.parseIf();
    if (tok.type === 'WHILE') return this.parseWhile();
    if (tok.type === 'FOR') return this.parseFor();
    if (tok.type === 'RETURN') return this.parseReturn();
    if (tok.type === 'LBRACE') return this.parseBlock();

    if (tok.type === 'ID' && this.peek().type === 'ASSIGN') {
      return this.parseAssign(true);
    }
    if (tok.type === 'ID' && (this.peek().type === 'PLUS_EQ' || this.peek().type === 'MINUS_EQ')) {
      return this.parseCompoundAssign(true);
    }
    if (tok.type === 'ID' && (this.peek().type === 'INC' || this.peek().type === 'DEC')) {
      return this.parseIncDec(true);
    }

    const expr = this.parseExpression();
    this.consume('SEMICOLON', "Se esperaba ';' después de la expresión");
    return { kind: 'expr', expr };
  }

  private parseVarDecl(): MultiCStmt {
    this.consume('INT', "Se esperaba 'int'");
    const nameTok = this.consume('ID', 'Se esperaba nombre de variable');
    let init: MultiCExpr | null = null;
    if (this.match('ASSIGN')) {
      init = this.parseExpression();
    }
    this.consume('SEMICOLON', "Se esperaba ';' después de la declaración");
    return { kind: 'varDecl', name: nameTok.value, init };
  }

  private parseAssign(consumeSemi: boolean): MultiCStmt {
    const nameTok = this.consume('ID', 'Se esperaba identificador');
    this.consume('ASSIGN', "Se esperaba '='");
    const value = this.parseExpression();
    if (consumeSemi) this.consume('SEMICOLON', "Se esperaba ';' después de la asignación");
    return { kind: 'assign', name: nameTok.value, value };
  }

  private parseCompoundAssign(consumeSemi: boolean): MultiCStmt {
    const nameTok = this.consume('ID', 'Se esperaba identificador');
    const opTok = this.current();
    this.pos++;
    const rhs = this.parseExpression();
    if (consumeSemi) this.consume('SEMICOLON', "Se esperaba ';' después de la asignación");
    const op = opTok.type === 'PLUS_EQ' ? '+' : '-';
    return {
      kind: 'assign',
      name: nameTok.value,
      value: { kind: 'binary', op, left: { kind: 'var', name: nameTok.value }, right: rhs },
    };
  }

  private parseIncDec(consumeSemi: boolean): MultiCStmt {
    const nameTok = this.consume('ID', 'Se esperaba identificador');
    const opTok = this.current();
    this.pos++;
    if (consumeSemi) this.consume('SEMICOLON', "Se esperaba ';'");
    const op = opTok.type === 'INC' ? '+' : '-';
    return {
      kind: 'assign',
      name: nameTok.value,
      value: { kind: 'binary', op, left: { kind: 'var', name: nameTok.value }, right: { kind: 'int', value: 1 } },
    };
  }

  private parseIf(): MultiCStmt {
    this.consume('IF', "Se esperaba 'if'");
    this.consume('LPAREN', "Se esperaba '(' después de 'if'");
    const condition = this.parseExpression();
    this.consume('RPAREN', "Se esperaba ')' después de la condición");
    const thenBranch = this.parseStatement();
    const elseBranch = this.match('ELSE') ? this.parseStatement() : null;
    return { kind: 'if', condition, thenBranch, elseBranch };
  }

  private parseWhile(): MultiCStmt {
    this.consume('WHILE', "Se esperaba 'while'");
    this.consume('LPAREN', "Se esperaba '(' después de 'while'");
    const condition = this.parseExpression();
    this.consume('RPAREN', "Se esperaba ')' después de la condición");
    const body = this.parseStatement();
    return { kind: 'while', condition, body };
  }

  private parseFor(): MultiCStmt {
    this.consume('FOR', "Se esperaba 'for'");
    this.consume('LPAREN', "Se esperaba '(' después de 'for'");
    let init: MultiCStmt | null = null;
    if (this.current().type === 'SEMICOLON') {
      this.pos++;
    } else if (this.current().type === 'INT') {
      init = this.parseVarDecl();
    } else if (this.current().type === 'ID' && this.peek().type === 'ASSIGN') {
      init = this.parseAssign(true);
    } else {
      const e = this.parseExpression();
      this.consume('SEMICOLON', "Se esperaba ';'");
      init = { kind: 'expr', expr: e };
    }

    let condition: MultiCExpr = { kind: 'int', value: 1 };
    if (this.current().type !== 'SEMICOLON') {
      condition = this.parseExpression();
    }
    this.consume('SEMICOLON', "Se esperaba ';' en 'for'");

    let step: MultiCStmt | null = null;
    if (this.current().type !== 'RPAREN') {
      if (this.current().type === 'ID' && this.peek().type === 'ASSIGN') {
        step = this.parseAssign(false);
      } else if (this.current().type === 'ID' && (this.peek().type === 'PLUS_EQ' || this.peek().type === 'MINUS_EQ')) {
        step = this.parseCompoundAssign(false);
      } else if (this.current().type === 'ID' && (this.peek().type === 'INC' || this.peek().type === 'DEC')) {
        step = this.parseIncDec(false);
      } else {
        step = { kind: 'expr', expr: this.parseExpression() };
      }
    }
    this.consume('RPAREN', "Se esperaba ')' en 'for'");
    const body = this.parseStatement();
    const whileBody: BlockStmt = step ? { kind: 'block', statements: [body, step] } : { kind: 'block', statements: [body] };
    const loop: MultiCStmt = { kind: 'while', condition, body: whileBody };
    return init ? { kind: 'block', statements: [init, loop] } : loop;
  }

  private parseReturn(): MultiCStmt {
    this.consume('RETURN', "Se esperaba 'return'");
    let value: MultiCExpr | null = null;
    if (this.current().type !== 'SEMICOLON') {
      value = this.parseExpression();
    }
    this.consume('SEMICOLON', "Se esperaba ';' después de 'return'");
    return { kind: 'return', value };
  }

  private parseExpression(): MultiCExpr {
    return this.parseOrLog();
  }

  private parseOrLog(): MultiCExpr {
    let expr = this.parseAndLog();
    while (this.current().type === 'OR_LOG') {
      this.pos++;
      expr = { kind: 'binary', op: '||', left: expr, right: this.parseAndLog() };
    }
    return expr;
  }

  private parseAndLog(): MultiCExpr {
    let expr = this.parseBitOr();
    while (this.current().type === 'AND_LOG') {
      this.pos++;
      expr = { kind: 'binary', op: '&&', left: expr, right: this.parseBitOr() };
    }
    return expr;
  }

  private parseBitOr(): MultiCExpr {
    let expr = this.parseBitXor();
    while (this.current().type === 'BIT_OR') {
      this.pos++;
      expr = { kind: 'binary', op: '|', left: expr, right: this.parseBitXor() };
    }
    return expr;
  }

  private parseBitXor(): MultiCExpr {
    let expr = this.parseBitAnd();
    while (this.current().type === 'BIT_XOR') {
      this.pos++;
      expr = { kind: 'binary', op: '^', left: expr, right: this.parseBitAnd() };
    }
    return expr;
  }

  private parseBitAnd(): MultiCExpr {
    let expr = this.parseEquality();
    while (this.current().type === 'BIT_AND') {
      this.pos++;
      expr = { kind: 'binary', op: '&', left: expr, right: this.parseEquality() };
    }
    return expr;
  }

  private parseEquality(): MultiCExpr {
    let expr = this.parseRelational();
    while (this.current().type === 'EQ' || this.current().type === 'NEQ') {
      const op = this.current().value;
      this.pos++;
      expr = { kind: 'binary', op, left: expr, right: this.parseRelational() };
    }
    return expr;
  }

  private parseRelational(): MultiCExpr {
    let expr = this.parseShift();
    while (['LT', 'LE', 'GT', 'GE'].includes(this.current().type)) {
      const op = this.current().value;
      this.pos++;
      expr = { kind: 'binary', op, left: expr, right: this.parseShift() };
    }
    return expr;
  }

  private parseShift(): MultiCExpr {
    let expr = this.parseAdditive();
    while (this.current().type === 'LSHIFT' || this.current().type === 'RSHIFT') {
      const op = this.current().value;
      this.pos++;
      expr = { kind: 'binary', op, left: expr, right: this.parseAdditive() };
    }
    return expr;
  }

  private parseAdditive(): MultiCExpr {
    let expr = this.parseMultiplicative();
    while (this.current().type === 'PLUS' || this.current().type === 'MINUS') {
      const op = this.current().value;
      this.pos++;
      expr = { kind: 'binary', op, left: expr, right: this.parseMultiplicative() };
    }
    return expr;
  }

  private parseMultiplicative(): MultiCExpr {
    let expr = this.parseUnary();
    while (this.current().type === 'MUL' || this.current().type === 'DIV' || this.current().type === 'MOD') {
      const op = this.current().value;
      this.pos++;
      expr = { kind: 'binary', op, left: expr, right: this.parseUnary() };
    }
    return expr;
  }

  private parseUnary(): MultiCExpr {
    if (['MINUS', 'PLUS', 'NOT', 'BIT_NOT'].includes(this.current().type)) {
      const op = this.current().value;
      this.pos++;
      return { kind: 'unary', op, operand: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): MultiCExpr {
    const tok = this.current();
    if (tok.type === 'NUMBER') {
      this.pos++;
      return { kind: 'int', value: parseNum(tok.value) };
    }
    if (tok.type === 'ID') {
      this.pos++;
      if (this.match('LPAREN')) {
        const args: MultiCExpr[] = [];
        if (this.current().type !== 'RPAREN') {
          args.push(this.parseExpression());
          while (this.match('COMMA')) {
            args.push(this.parseExpression());
          }
        }
        this.consume('RPAREN', "Se esperaba ')' en la llamada a función");
        return { kind: 'call', callee: tok.value, args };
      }
      return { kind: 'var', name: tok.value };
    }
    if (this.match('LPAREN')) {
      const expr = this.parseExpression();
      this.consume('RPAREN', "Se esperaba ')'");
      return expr;
    }
    throw new CompilerError(
      `expresión inválida '${tok.value || 'fin de archivo'}'`,
      { file: this.file, line: tok.line, column: tok.column },
      'sintaxis',
    );
  }
}

export function parseMultiC(code: string, file = '<c>'): { program: MultiCProgram; tokenCount: number } {
  const tokens = tokenizeMultiC(code, file);
  const parser = new MultiCParser(tokens, file);
  return {
    program: parser.parse(),
    tokenCount: tokens.length - 1,
  };
}
