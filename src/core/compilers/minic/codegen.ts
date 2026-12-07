import { CompilerError } from '../../errors';
import { VariableMeta } from '../../ir';
import { s32, u32 } from '../../isa/formats';
import { MiniCDecl, MiniCExpr, MiniCProgram, MiniCStmt } from './ast';

export type MiniCTarget = 'basico' | 'completo';

function isPow2(val: number): boolean {
  return val > 0 && (val & (val - 1)) === 0;
}

function trailingZeros32(u: number): number {
  if (u === 0) return 32;
  const lsb = (u & -u) >>> 0;
  return 31 - Math.clz32(lsb);
}

function bitLengthPositive(val: number): number {
  return 32 - Math.clz32(val >>> 0);
}

function evalConst(op: string, rawA: number, rawB: number): number {
  const a = s32(rawA);
  const b = s32(rawB);
  switch (op) {
    case '+':
      return s32(a + b);
    case '-':
      return s32(a - b);
    case '*':
      return s32(Math.imul(a, b));
    case '/':
    case '%': {
      if (b === 0) {
        throw new CompilerError('división por cero en una expresión constante', undefined, 'codegen');
      }
      const q = Math.trunc(a / b);
      return s32(op === '/' ? q : a - q * b);
    }
    case '&':
      return s32(a & b);
    case '|':
      return s32(a | b);
    case '^':
      return s32(a ^ b);
    case '<<':
      return s32(a << (b & 31));
    case '>>':
      return s32(a >> (b & 31));
    case '<':
      return a < b ? 1 : 0;
    case '<=':
      return a <= b ? 1 : 0;
    case '>':
      return a > b ? 1 : 0;
    case '>=':
      return a >= b ? 1 : 0;
    case '==':
      return a === b ? 1 : 0;
    case '!=':
      return a !== b ? 1 : 0;
    case '&&':
      return a !== 0 && b !== 0 ? 1 : 0;
    case '||':
      return a !== 0 || b !== 0 ? 1 : 0;
    default:
      throw new CompilerError(`operador no soportado: ${op}`, undefined, 'codegen');
  }
}

export function foldConstants(expr: MiniCExpr): MiniCExpr {
  if (expr.kind === 'unary') {
    const sub = foldConstants(expr.expr);
    if (sub.kind === 'num') {
      const v = sub.value;
      if (expr.op === '-') return { kind: 'num', value: s32(-v) };
      if (expr.op === '+') return { kind: 'num', value: s32(v) };
      if (expr.op === '~') return { kind: 'num', value: s32(~v) };
      if (expr.op === '!') return { kind: 'num', value: u32(v) === 0 ? 1 : 0 };
    }
    return { kind: 'unary', op: expr.op, expr: sub };
  }
  if (expr.kind === 'binary') {
    const left = foldConstants(expr.left);
    const right = foldConstants(expr.right);
    if (left.kind === 'num' && right.kind === 'num') {
      return { kind: 'num', value: evalConst(expr.op, left.value, right.value) };
    }
    return { kind: 'binary', op: expr.op, left, right };
  }
  if (expr.kind === 'index') {
    return { kind: 'index', name: expr.name, index: foldConstants(expr.index) };
  }
  return expr;
}

interface VarInfo {
  name: string;
  offset: number;
  isArray: boolean;
  size: number;
  isGlobal: boolean;
}

export class MiniCCodegen {
  private readonly lines: string[] = [];
  private counter = 0;
  private offset = 0;
  private readonly scopes: Array<Map<string, VarInfo>> = [new Map()];
  private readonly globals: VarInfo[] = [];
  private readonly allVars: VarInfo[] = [];
  private readonly loops: Array<[string, string]> = [];
  private readonly finLabel = 'fin_programa';
  private readonly temporales = [
    'x5', 'x6', 'x7', 'x9', 'x18', 'x19', 'x20', 'x21',
    'x22', 'x23', 'x24', 'x25', 'x26', 'x27', 'x30', 'x31',
  ];
  private readonly freeRegs: string[];

  constructor(
    private readonly program: MiniCProgram,
    private readonly target: MiniCTarget = 'basico',
    private readonly baseAddr = 0x100,
  ) {
    this.freeRegs = [...this.temporales].reverse();
  }

  private emit(line: string): void {
    this.lines.push(`    ${line}`);
  }

  private label(name: string): void {
    this.lines.push(`${name}:`);
  }

  private nextLabel(prefix: string): string {
    this.counter++;
    return `${prefix}_${this.counter}`;
  }

  private alloc(): string {
    const reg = this.freeRegs.pop();
    if (!reg) {
      throw new CompilerError(
        'expresión demasiado compleja: se agotaron los registros temporales',
        undefined,
        'codegen',
      );
    }
    return reg;
  }

  private free(reg: string): void {
    if (!this.freeRegs.includes(reg)) {
      this.freeRegs.push(reg);
    }
  }

  private findVar(name: string): VarInfo {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const found = this.scopes[i].get(name);
      if (found) return found;
    }
    throw new CompilerError(`variable no declarada: '${name}'`, undefined, 'semántico');
  }

  get publicVariables(): VariableMeta[] {
    return this.allVars.map((v) => ({
      name: v.name,
      offset: v.offset,
      address: this.baseAddr + v.offset,
      isArray: v.isArray,
      size: v.size,
      isGlobal: v.isGlobal,
    }));
  }

  private loadImmediate(reg: string, rawVal: number, comment?: string): void {
    const val = u32(rawVal);
    const signed = s32(val);

    if (signed >= -2048 && signed <= 2047) {
      let line = `addi ${reg}, x0, ${signed}`;
      if (comment) line += `  # ${comment}`;
      this.emit(line);
      return;
    }

    if (this.target === 'completo') {
      const high = ((val + 0x800) >>> 12) & 0xfffff;
      const low = s32(val - ((high << 12) >>> 0));
      this.emit(`lui ${reg}, ${high}`);
      if (low !== 0) {
        this.emit(`addi ${reg}, ${reg}, ${low}`);
      }
      return;
    }

    // Perfil básico UTM: sin lui, sintetizar con addi + slli
    if (val !== 0) {
      const zeros = trailingZeros32(val);
      const base = val >>> zeros;
      if (base <= 2047 && ((base << zeros) >>> 0) === val) {
        this.emit(`addi ${reg}, x0, ${base}`);
        this.emit(`slli ${reg}, ${reg}, ${zeros}`);
        return;
      }
    }

    const octets = [24, 16, 8, 0].map((shift) => (val >>> shift) & 0xff);
    while (octets.length > 1 && octets[0] === 0) {
      octets.shift();
    }
    this.emit(`addi ${reg}, x0, ${octets[0]}`);
    for (let k = 1; k < octets.length; k++) {
      this.emit(`slli ${reg}, ${reg}, 8`);
      if (octets[k] !== 0) {
        this.emit(`addi ${reg}, ${reg}, ${octets[k]}`);
      }
    }
  }

  private loadWord(reg: string, disp: number): void {
    if (disp <= 2047) {
      this.emit(`lw ${reg}, ${disp}(x3)`);
      return;
    }
    const aux = this.alloc();
    this.loadImmediate(aux, disp);
    this.emit(`add ${aux}, x3, ${aux}`);
    this.emit(`lw ${reg}, 0(${aux})`);
    this.free(aux);
  }

  private storeWord(reg: string, disp: number): void {
    if (disp <= 2047) {
      this.emit(`sw ${reg}, ${disp}(x3)`);
      return;
    }
    const aux = this.alloc();
    this.loadImmediate(aux, disp);
    this.emit(`add ${aux}, x3, ${aux}`);
    this.emit(`sw ${reg}, 0(${aux})`);
    this.free(aux);
  }

  private indexAddress(v: VarInfo, idxReg: string): { addrReg: string; disp: number } {
    const addrReg = this.alloc();
    this.emit(`slli ${addrReg}, ${idxReg}, 2`);
    this.emit(`add ${addrReg}, ${addrReg}, x3`);
    if (v.offset <= 2047) {
      return { addrReg, disp: v.offset };
    }
    const aux = this.alloc();
    this.loadImmediate(aux, v.offset);
    this.emit(`add ${addrReg}, ${addrReg}, ${aux}`);
    this.free(aux);
    return { addrReg, disp: 0 };
  }

  private reserveVar(decl: MiniCDecl, isGlobal: boolean): VarInfo {
    const top = this.scopes[this.scopes.length - 1];
    if (top.has(decl.name)) {
      throw new CompilerError(`variable duplicada: '${decl.name}'`, undefined, 'semántico');
    }
    const isArray = decl.size !== null;
    const size = isArray ? decl.size! : 1;
    this.offset = (this.offset + 3) & ~3;
    if (this.baseAddr + this.offset + 4 * size > 4096) {
      throw new CompilerError(
        `'${decl.name}' no entra en la memoria de datos (4 KiB)`,
        undefined,
        'semántico',
      );
    }
    const info: VarInfo = { name: decl.name, offset: this.offset, isArray, size, isGlobal };
    this.offset += 4 * size;
    top.set(decl.name, info);
    this.allVars.push(info);
    if (isGlobal) this.globals.push(info);
    return info;
  }

  private declareVar(decl: MiniCDecl, isGlobal: boolean): VarInfo {
    const info = this.reserveVar(decl, isGlobal);
    this.initVar(decl, info, isGlobal);
    return info;
  }

  private initVar(decl: MiniCDecl, info: VarInfo, isGlobal: boolean): void {
    if (decl.size === null) {
      if (decl.init !== null) {
        if (Array.isArray(decl.init)) {
          throw new CompilerError(`inicializador inválido para '${decl.name}'`, undefined, 'semántico');
        }
        const reg = this.genExpr(decl.init);
        this.storeWord(reg, info.offset);
        this.free(reg);
      } else if (isGlobal) {
        const reg = this.alloc();
        this.loadImmediate(reg, 0);
        this.storeWord(reg, info.offset);
        this.free(reg);
      }
      return;
    }

    let values: MiniCExpr[];
    if (decl.init === null) {
      if (!isGlobal) return;
      values = [];
    } else {
      if (!Array.isArray(decl.init)) {
        throw new CompilerError(`inicializador inválido para '${decl.name}'`, undefined, 'semántico');
      }
      values = decl.init;
    }

    if (values.length > info.size) {
      throw new CompilerError(
        `'${decl.name}' tiene ${info.size} elementos y se inicializan ${values.length}`,
        undefined,
        'semántico',
      );
    }

    const zeroReg = this.alloc();
    this.loadImmediate(zeroReg, 0);
    for (let idx = 0; idx < info.size; idx++) {
      this.storeWord(zeroReg, info.offset + 4 * idx);
    }
    this.free(zeroReg);

    for (let idx = 0; idx < values.length; idx++) {
      const reg = this.genExpr(values[idx]);
      this.storeWord(reg, info.offset + 4 * idx);
      this.free(reg);
    }
  }

  private genExpr(rawExpr: MiniCExpr): string {
    const expr = foldConstants(rawExpr);

    if (expr.kind === 'num') {
      const reg = this.alloc();
      this.loadImmediate(reg, expr.value);
      return reg;
    }

    if (expr.kind === 'var') {
      const v = this.findVar(expr.name);
      if (v.isArray) {
        throw new CompilerError(`'${expr.name}' es un arreglo: hace falta un índice`, undefined, 'semántico');
      }
      const reg = this.alloc();
      this.loadWord(reg, v.offset);
      return reg;
    }

    if (expr.kind === 'index') {
      const v = this.findVar(expr.name);
      if (!v.isArray) {
        throw new CompilerError(`'${expr.name}' no es un arreglo`, undefined, 'semántico');
      }
      const idxReg = this.genExpr(expr.index);
      const { addrReg, disp } = this.indexAddress(v, idxReg);
      this.emit(`lw ${idxReg}, ${disp}(${addrReg})`);
      this.free(addrReg);
      return idxReg;
    }

    if (expr.kind === 'unary') {
      const reg = this.genExpr(expr.expr);
      if (expr.op === '-') {
        this.emit(`sub ${reg}, x0, ${reg}`);
      } else if (expr.op === '~') {
        this.emit(`xori ${reg}, ${reg}, -1`);
      } else if (expr.op === '!') {
        this.emit(`sltiu ${reg}, ${reg}, 1`);
      }
      return reg;
    }

    return this.genBinary(expr);
  }

  private genBinary(expr: Extract<MiniCExpr, { kind: 'binary' }>): string {
    let { op, left, right } = expr;

    if (op === '&&' || op === '||') {
      return this.genLogical(op, left, right);
    }

    if (op === '*' && left.kind === 'num' && right.kind !== 'num') {
      [left, right] = [right, left];
    }

    if (op === '*' && right.kind === 'num') {
      const reg = this.genExpr(left);
      return this.mulConst(reg, right.value);
    }

    if (op === '*') {
      throw new CompilerError(
        "'*' entre variables no está soportado en RV32I básico (sin extensión M): multiplicá por una constante",
        undefined,
        'codegen',
      );
    }

    if ((op === '/' || op === '%') && right.kind !== 'num') {
      throw new CompilerError(
        `'${op}' por una variable no está soportado en RV32I básico (sin extensión M): usá un divisor constante potencia de 2`,
        undefined,
        'codegen',
      );
    }

    const leftReg = this.genExpr(left);

    if (right.kind === 'num') {
      const c = s32(right.value);
      const immMap: Record<string, string> = {
        '+': 'addi',
        '-': 'addi',
        '&': 'andi',
        '|': 'ori',
        '^': 'xori',
      };
      const immInstr = immMap[op];
      if (immInstr && c >= -2048 && c <= 2047) {
        const val = op === '-' ? -c : c;
        if (val !== 0) {
          this.emit(`${immInstr} ${leftReg}, ${leftReg}, ${val}`);
        }
        return leftReg;
      }
      if ((op === '<<' || op === '>>') && c >= 0 && c <= 31) {
        this.emit(`${op === '<<' ? 'slli' : 'srai'} ${leftReg}, ${leftReg}, ${c}`);
        return leftReg;
      }
      if (op === '/') return this.divConst(leftReg, c);
      if (op === '%') return this.modConst(leftReg, c);
    }

    const rightReg = this.genExpr(right);
    switch (op) {
      case '+':
        this.emit(`add ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '-':
        this.emit(`sub ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '&':
        this.emit(`and ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '|':
        this.emit(`or ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '^':
        this.emit(`xor ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '<<':
        this.emit(`sll ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '>>':
        this.emit(`sra ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '<':
        this.emit(`slt ${leftReg}, ${leftReg}, ${rightReg}`);
        break;
      case '>':
        this.emit(`slt ${leftReg}, ${rightReg}, ${leftReg}`);
        break;
      case '<=':
        this.emit(`slt ${leftReg}, ${rightReg}, ${leftReg}`);
        this.emit(`xori ${leftReg}, ${leftReg}, 1`);
        break;
      case '>=':
        this.emit(`slt ${leftReg}, ${leftReg}, ${rightReg}`);
        this.emit(`xori ${leftReg}, ${leftReg}, 1`);
        break;
      case '==':
        this.emit(`xor ${leftReg}, ${leftReg}, ${rightReg}`);
        this.emit(`sltiu ${leftReg}, ${leftReg}, 1`);
        break;
      case '!=':
        this.emit(`xor ${leftReg}, ${leftReg}, ${rightReg}`);
        this.emit(`sltu ${leftReg}, x0, ${leftReg}`);
        break;
      default:
        throw new CompilerError(`operador no soportado: ${op}`, undefined, 'codegen');
    }

    this.free(rightReg);
    return leftReg;
  }

  private genLogical(op: string, leftExpr: MiniCExpr, rightExpr: MiniCExpr): string {
    const isAnd = op === '&&';
    const result = this.alloc();
    const shortLbl = this.nextLabel('corto');
    const endLbl = this.nextLabel('fin_logico');

    const leftReg = this.genExpr(leftExpr);
    this.emit(`${isAnd ? 'beq' : 'bne'} ${leftReg}, x0, ${shortLbl}`);
    this.free(leftReg);

    const rightReg = this.genExpr(rightExpr);
    this.emit(`${isAnd ? 'beq' : 'bne'} ${rightReg}, x0, ${shortLbl}`);
    this.free(rightReg);

    this.emit(`addi ${result}, x0, ${isAnd ? 1 : 0}`);
    this.emit(`beq x0, x0, ${endLbl}`);
    this.label(shortLbl);
    this.emit(`addi ${result}, x0, ${isAnd ? 0 : 1}`);
    this.label(endLbl);
    return result;
  }

  private mulConst(reg: string, rawConst: number): string {
    const c = s32(rawConst);
    if (c === 0) {
      this.loadImmediate(reg, 0);
      return reg;
    }
    if (c === 1) return reg;
    if (c === -1) {
      this.emit(`sub ${reg}, x0, ${reg}`);
      return reg;
    }
    const neg = c < 0;
    const val = Math.abs(c);

    if (isPow2(val)) {
      const zeros = bitLengthPositive(val) - 1;
      this.emit(`slli ${reg}, ${reg}, ${zeros}`);
      if (neg) this.emit(`sub ${reg}, x0, ${reg}`);
      return reg;
    }

    const res = this.alloc();
    this.emit(`addi ${res}, ${reg}, 0`);
    const bits = bitLengthPositive(val);
    for (let pos = bits - 2; pos >= 0; pos--) {
      this.emit(`slli ${res}, ${res}, 1`);
      if (((val >>> pos) & 1) !== 0) {
        this.emit(`add ${res}, ${res}, ${reg}`);
      }
    }
    if (neg) this.emit(`sub ${res}, x0, ${res}`);
    this.free(reg);
    return res;
  }

  private divConst(reg: string, rawDivisor: number): string {
    const divisor = s32(rawDivisor);
    if (divisor === 0) throw new CompilerError('división por cero', undefined, 'codegen');
    if (divisor === 1) return reg;
    if (divisor === -1) {
      this.emit(`sub ${reg}, x0, ${reg}`);
      return reg;
    }
    const absDiv = Math.abs(divisor);
    if (!isPow2(absDiv)) {
      throw new CompilerError(
        `división por ${divisor} no soportada: RV32I básico solo permite divisores potencia de 2`,
        undefined,
        'codegen',
      );
    }
    const zeros = bitLengthPositive(absDiv) - 1;
    const res = this.alloc();
    const adj = this.alloc();
    this.emit(`srai ${adj}, ${reg}, 31`);
    this.emit(`srli ${adj}, ${adj}, ${32 - zeros}`);
    this.emit(`add ${adj}, ${reg}, ${adj}`);
    this.emit(`srai ${res}, ${adj}, ${zeros}`);
    if (divisor < 0) this.emit(`sub ${res}, x0, ${res}`);
    this.free(adj);
    this.free(reg);
    return res;
  }

  private modConst(reg: string, rawDivisor: number): string {
    const divisor = s32(rawDivisor);
    if (divisor === 0) throw new CompilerError('módulo por cero', undefined, 'codegen');
    const absDiv = Math.abs(divisor);
    if (absDiv === 1) {
      this.loadImmediate(reg, 0);
      return reg;
    }
    if (!isPow2(absDiv)) {
      throw new CompilerError(
        `módulo por ${divisor} no soportado: RV32I básico solo permite divisores potencia de 2`,
        undefined,
        'codegen',
      );
    }
    const zeros = bitLengthPositive(absDiv) - 1;
    const adj = this.alloc();
    this.emit(`srai ${adj}, ${reg}, 31`);
    this.emit(`srli ${adj}, ${adj}, ${32 - zeros}`);
    this.emit(`add ${adj}, ${reg}, ${adj}`);
    this.emit(`srai ${adj}, ${adj}, ${zeros}`);
    this.emit(`slli ${adj}, ${adj}, ${zeros}`);
    this.emit(`sub ${reg}, ${reg}, ${adj}`);
    this.free(adj);
    return reg;
  }

  private genStmt(stmt: MiniCStmt): void {
    switch (stmt.kind) {
      case 'block':
        this.scopes.push(new Map());
        for (const child of stmt.body) {
          this.genStmt(child);
        }
        this.scopes.pop();
        return;

      case 'decl':
        for (const d of stmt.decls) {
          this.declareVar(d, false);
        }
        return;

      case 'assign': {
        if (stmt.target.kind === 'var') {
          const v = this.findVar(stmt.target.name);
          if (v.isArray) {
            throw new CompilerError(`no se puede asignar a un arreglo: '${stmt.target.name}'`, undefined, 'semántico');
          }
          const reg = this.genExpr(stmt.expr);
          this.storeWord(reg, v.offset);
          this.free(reg);
          return;
        }
        const v = this.findVar(stmt.target.name);
        if (!v.isArray) {
          throw new CompilerError(`'${stmt.target.name}' no es un arreglo`, undefined, 'semántico');
        }
        const idxReg = this.genExpr(stmt.target.index);
        const valReg = this.genExpr(stmt.expr);
        const { addrReg, disp } = this.indexAddress(v, idxReg);
        this.emit(`sw ${valReg}, ${disp}(${addrReg})`);
        this.free(valReg);
        this.free(addrReg);
        this.free(idxReg);
        return;
      }

      case 'if': {
        const fin = this.nextLabel('fin_if');
        const sino = stmt.elseBranch ? this.nextLabel('sino') : null;
        const condReg = this.genExpr(stmt.cond);
        this.emit(`beq ${condReg}, x0, ${sino ?? fin}`);
        this.free(condReg);
        this.genStmt(stmt.thenBranch);
        if (sino && stmt.elseBranch) {
          this.emit(`beq x0, x0, ${fin}`);
          this.label(sino);
          this.genStmt(stmt.elseBranch);
        }
        this.label(fin);
        return;
      }

      case 'while': {
        const start = this.nextLabel('while');
        const fin = this.nextLabel('fin_while');
        this.label(start);
        const condReg = this.genExpr(stmt.cond);
        this.emit(`beq ${condReg}, x0, ${fin}`);
        this.free(condReg);
        this.loops.push([fin, start]);
        this.genStmt(stmt.body);
        this.loops.pop();
        this.emit(`beq x0, x0, ${start}`);
        this.label(fin);
        return;
      }

      case 'for': {
        this.scopes.push(new Map());
        if (stmt.init) this.genStmt(stmt.init);
        const condLbl = this.nextLabel('for_cond');
        const stepLbl = this.nextLabel('for_paso');
        const fin = this.nextLabel('fin_for');
        this.label(condLbl);
        if (stmt.cond) {
          const condReg = this.genExpr(stmt.cond);
          this.emit(`beq ${condReg}, x0, ${fin}`);
          this.free(condReg);
        }
        this.loops.push([fin, stepLbl]);
        this.genStmt(stmt.body);
        this.loops.pop();
        this.label(stepLbl);
        if (stmt.step) this.genStmt(stmt.step);
        this.emit(`beq x0, x0, ${condLbl}`);
        this.label(fin);
        this.scopes.pop();
        return;
      }

      case 'return':
        if (stmt.expr) {
          const reg = this.genExpr(stmt.expr);
          if (reg !== 'x10') {
            this.emit(`addi x10, ${reg}, 0`);
          }
          this.free(reg);
        }
        this.emit(`beq x0, x0, ${this.finLabel}  # return`);
        return;

      case 'break':
        if (this.loops.length === 0) {
          throw new CompilerError("'break' fuera de un bucle", undefined, 'semántico');
        }
        this.emit(`beq x0, x0, ${this.loops[this.loops.length - 1][0]}  # break`);
        return;

      case 'continue':
        if (this.loops.length === 0) {
          throw new CompilerError("'continue' fuera de un bucle", undefined, 'semántico');
        }
        this.emit(`beq x0, x0, ${this.loops[this.loops.length - 1][1]}  # continue`);
        return;

      case 'expr': {
        const reg = this.genExpr(stmt.expr);
        this.free(reg);
        return;
      }

      case 'empty':
        return;
    }
  }

  generate(): string {
    for (const decl of this.program.globals) {
      this.reserveVar(decl, true);
    }

    this.loadImmediate('x3', this.baseAddr, `gp = base de datos (0x${this.baseAddr.toString(16).toUpperCase()})`);

    for (const decl of this.program.globals) {
      const info = this.scopes[0].get(decl.name)!;
      this.initVar(decl, info, true);
    }

    this.genStmt(this.program.main);

    this.label(this.finLabel);
    this.emit('beq x0, x0, 0  # halt');

    const header: string[] = [
      '# Compilado desde Mini-C -> RV32I',
      `# objetivo: ${this.target} | base de datos: 0x${this.baseAddr.toString(16).toUpperCase()} (gp = x3)`,
    ];
    if (this.allVars.length > 0) {
      header.push('# variables:');
      for (const v of this.allVars) {
        const tipo = v.isArray ? `int[${v.size}]` : 'int';
        const ambito = v.isGlobal ? 'global' : 'local';
        header.push(`#   ${v.name.padEnd(14)} @ +${String(v.offset).padEnd(5)} ${tipo.padEnd(9)} ${ambito}`);
      }
    }
    header.push('');
    return [...header, ...this.lines].join('\n') + '\n';
  }
}
