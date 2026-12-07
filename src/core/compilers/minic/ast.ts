export type MiniCExpr =
  | { kind: 'num'; value: number }
  | { kind: 'var'; name: string }
  | { kind: 'index'; name: string; index: MiniCExpr }
  | { kind: 'unary'; op: string; expr: MiniCExpr }
  | { kind: 'binary'; op: string; left: MiniCExpr; right: MiniCExpr };

export type MiniCLvalue =
  | { kind: 'var'; name: string }
  | { kind: 'index'; name: string; index: MiniCExpr };

export interface MiniCDecl {
  name: string;
  size: number | null;
  init: MiniCExpr | MiniCExpr[] | null;
}

export type MiniCStmt =
  | { kind: 'block'; body: MiniCStmt[] }
  | { kind: 'decl'; decls: MiniCDecl[] }
  | { kind: 'assign'; target: MiniCLvalue; expr: MiniCExpr }
  | { kind: 'if'; cond: MiniCExpr; thenBranch: MiniCBlock; elseBranch: MiniCBlock | null }
  | { kind: 'while'; cond: MiniCExpr; body: MiniCBlock }
  | { kind: 'for'; init: MiniCStmt | null; cond: MiniCExpr | null; step: MiniCStmt | null; body: MiniCBlock }
  | { kind: 'return'; expr: MiniCExpr | null }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'expr'; expr: MiniCExpr }
  | { kind: 'empty' };

export interface MiniCBlock {
  kind: 'block';
  body: MiniCStmt[];
}

export interface MiniCProgram {
  globals: MiniCDecl[];
  main: MiniCBlock;
}
