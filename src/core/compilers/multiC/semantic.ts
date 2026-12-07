import { CompilerError } from '../../errors';
import { FunctionDecl, MultiCExpr, MultiCProgram, MultiCStmt } from './parser';

export class MultiCSemanticAnalyzer {
  private readonly functions = new Map<string, { name: string; paramCount: number }>();
  private readonly scopes: Array<Set<string>> = [];

  private pushScope(): void {
    this.scopes.push(new Set());
  }

  private popScope(): void {
    this.scopes.pop();
  }

  private declareVar(name: string): void {
    const top = this.scopes[this.scopes.length - 1];
    if (!top) {
      throw new CompilerError(`declaración '${name}' fuera de un ámbito válido`, undefined, 'semántico');
    }
    if (top.has(name)) {
      throw new CompilerError(`la variable '${name}' ya fue declarada en este ámbito`, undefined, 'semántico');
    }
    top.add(name);
  }

  private resolveVar(name: string): void {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      if (this.scopes[i].has(name)) return;
    }
    throw new CompilerError(`la variable '${name}' no ha sido declarada`, undefined, 'semántico');
  }

  analyze(program: MultiCProgram): void {
    this.functions.clear();
    this.scopes.length = 0;

    for (const fn of program.functions) {
      if (this.functions.has(fn.name)) {
        throw new CompilerError(`función '${fn.name}' redeclarada`, { file: '<c>', line: fn.line, column: fn.column }, 'semántico');
      }
      if (fn.params.length > 6) {
        throw new CompilerError(
          `la función '${fn.name}' excede el límite de 6 parámetros`,
          { file: '<c>', line: fn.line, column: fn.column },
          'semántico',
        );
      }
      this.functions.set(fn.name, { name: fn.name, paramCount: fn.params.length });
    }

    if (!this.functions.has('main')) {
      throw new CompilerError("se requiere una función 'main'", undefined, 'semántico');
    }

    for (const fn of program.functions) {
      this.analyzeFunction(fn);
    }
  }

  private analyzeFunction(fn: FunctionDecl): void {
    this.pushScope();
    for (const p of fn.params) {
      this.declareVar(p);
    }
    for (const s of fn.body.statements) {
      this.analyzeStmt(s);
    }
    this.popScope();
  }

  private analyzeStmt(stmt: MultiCStmt): void {
    switch (stmt.kind) {
      case 'block':
        this.pushScope();
        for (const s of stmt.statements) this.analyzeStmt(s);
        this.popScope();
        return;
      case 'varDecl':
        if (stmt.init) this.analyzeExpr(stmt.init);
        this.declareVar(stmt.name);
        return;
      case 'assign':
        this.resolveVar(stmt.name);
        this.analyzeExpr(stmt.value);
        return;
      case 'return':
        if (stmt.value) this.analyzeExpr(stmt.value);
        return;
      case 'if':
        this.analyzeExpr(stmt.condition);
        this.analyzeStmt(stmt.thenBranch);
        if (stmt.elseBranch) this.analyzeStmt(stmt.elseBranch);
        return;
      case 'while':
        this.analyzeExpr(stmt.condition);
        this.analyzeStmt(stmt.body);
        return;
      case 'expr':
        this.analyzeExpr(stmt.expr);
    }
  }

  private analyzeExpr(expr: MultiCExpr): void {
    switch (expr.kind) {
      case 'int':
        return;
      case 'var':
        this.resolveVar(expr.name);
        return;
      case 'unary':
        this.analyzeExpr(expr.operand);
        return;
      case 'binary':
        this.analyzeExpr(expr.left);
        this.analyzeExpr(expr.right);
        return;
      case 'call': {
        const info = this.functions.get(expr.callee);
        if (!info) {
          throw new CompilerError(`llamada a función no definida '${expr.callee}'`, undefined, 'semántico');
        }
        if (expr.args.length !== info.paramCount) {
          throw new CompilerError(
            `'${expr.callee}' espera ${info.paramCount} argumento(s), pero recibió ${expr.args.length}`,
            undefined,
            'semántico',
          );
        }
        for (const arg of expr.args) this.analyzeExpr(arg);
      }
    }
  }
}
