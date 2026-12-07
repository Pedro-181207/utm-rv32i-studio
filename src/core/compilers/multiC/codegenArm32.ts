import { CompilerError } from '../../errors';
import { FunctionDecl, MultiCExpr, MultiCProgram, MultiCStmt } from './parser';
import { MultiCSemanticAnalyzer } from './semantic';

const ARG_REGS = ['r0', 'r1', 'r2', 'r3'];

export class CodeGeneratorARM32 {
  private lines: string[] = [];
  private labelCounter = 0;
  private readonly symbols = new Map<string, number>();
  private stackOffset = 0;
  private currentFuncEnd = '';
  private readonly usedHelpers = new Set<string>();

  private emit(inst: string): void {
    this.lines.push(`    ${inst}`);
  }

  private emitLabel(label: string): void {
    this.lines.push(`${label}:`);
  }

  private newLabel(prefix = 'L'): string {
    this.labelCounter++;
    return `.L_${prefix}_${this.labelCounter}`;
  }

  private collectLocals(stmt: MultiCStmt): number {
    switch (stmt.kind) {
      case 'block':
        return stmt.statements.reduce((acc, s) => acc + this.collectLocals(s), 0);
      case 'varDecl':
        return 1;
      case 'if':
        return this.collectLocals(stmt.thenBranch) + (stmt.elseBranch ? this.collectLocals(stmt.elseBranch) : 0);
      case 'while':
        return this.collectLocals(stmt.body);
      default:
        return 0;
    }
  }

  private pushR0(): void {
    this.emit('SUB sp, sp, #4');
    this.emit('STR r0, [sp]');
  }

  private popR1(): void {
    this.emit('LDR r1, [sp]');
    this.emit('ADD sp, sp, #4');
  }

  generate(program: MultiCProgram): string {
    new MultiCSemanticAnalyzer().analyze(program);
    this.usedHelpers.clear();

    for (const fn of program.functions) {
      if (fn.params.length > 4) {
        throw new CompilerError(
          `la función '${fn.name}' supera el máximo de 4 parámetros en ARM32 / ARMv7 (r0-r3)`,
          { file: '<c>', line: fn.line, column: fn.column },
          'codegen',
        );
      }
    }

    this.lines = [];
    this.emitLabel('_start');
    this.emit('BL main');
    this.emitLabel('_halt');
    this.emit('B _halt             @ fin de programa (resultado en r0)');
    this.lines.push('');

    for (const fn of program.functions) {
      this.genFunction(fn);
    }

    const helpers = this.buildHelpers();
    const header = [
      '@ Código generado por C-to-ARM32 Compiler (32-bit ARMv7 UAL)',
      '.syntax unified',
      '.text',
      '.globl _start',
      '',
    ];
    return [...header, ...this.lines, ...helpers].join('\n');
  }

  private genFunction(fn: FunctionDecl): void {
    this.symbols.clear();
    this.stackOffset = 0;
    this.currentFuncEnd = `.L_end_${fn.name}`;

    const totalVars = fn.params.length + this.collectLocals(fn.body);
    const rawBytes = totalVars * 4;
    const localsSize = (rawBytes + 7) & ~7;

    this.emitLabel(fn.name);
    this.emit('PUSH {fp, lr}');
    this.emit('ADD fp, sp, #4');
    if (localsSize > 0) {
      this.emit(`SUB sp, sp, #${localsSize}`);
    }

    fn.params.forEach((paramName, idx) => {
      this.stackOffset += 4;
      this.symbols.set(paramName, this.stackOffset);
      this.emit(`STR ${ARG_REGS[idx]}, [fp, #-${4 + this.stackOffset}]  @ param ${paramName}`);
    });

    this.genStmt(fn.body);

    this.emit('MOV r0, #0');
    this.emitLabel(this.currentFuncEnd);
    this.emit('SUB sp, fp, #4');
    this.emit('POP {fp, pc}');
    this.emit('.ltorg');
    this.lines.push('');
  }

  private genStmt(stmt: MultiCStmt): void {
    switch (stmt.kind) {
      case 'block':
        for (const s of stmt.statements) this.genStmt(s);
        return;
      case 'varDecl': {
        this.stackOffset += 4;
        this.symbols.set(stmt.name, this.stackOffset);
        const fpDisp = 4 + this.stackOffset;
        if (stmt.init) {
          this.genExpr(stmt.init);
          this.emit(`STR r0, [fp, #-${fpDisp}]  @ int ${stmt.name}`);
        } else {
          this.emit('MOV r0, #0');
          this.emit(`STR r0, [fp, #-${fpDisp}]  @ int ${stmt.name}`);
        }
        return;
      }
      case 'assign': {
        this.genExpr(stmt.value);
        const fpDisp = 4 + this.symbols.get(stmt.name)!;
        this.emit(`STR r0, [fp, #-${fpDisp}]  @ ${stmt.name}`);
        return;
      }
      case 'return':
        if (stmt.value) this.genExpr(stmt.value);
        else this.emit('MOV r0, #0');
        this.emit(`B ${this.currentFuncEnd}`);
        return;
      case 'if': {
        const elseLbl = this.newLabel('else');
        const endLbl = this.newLabel('endif');
        this.genExpr(stmt.condition);
        this.emit('CMP r0, #0');
        this.emit(`BEQ ${stmt.elseBranch ? elseLbl : endLbl}`);
        this.genStmt(stmt.thenBranch);
        if (stmt.elseBranch) {
          this.emit(`B ${endLbl}`);
          this.emitLabel(elseLbl);
          this.genStmt(stmt.elseBranch);
        }
        this.emitLabel(endLbl);
        return;
      }
      case 'while': {
        const startLbl = this.newLabel('while_start');
        const endLbl = this.newLabel('while_end');
        this.emitLabel(startLbl);
        this.genExpr(stmt.condition);
        this.emit('CMP r0, #0');
        this.emit(`BEQ ${endLbl}`);
        this.genStmt(stmt.body);
        this.emit(`B ${startLbl}`);
        this.emitLabel(endLbl);
        return;
      }
      case 'expr':
        this.genExpr(stmt.expr);
    }
  }

  private genExpr(expr: MultiCExpr): void {
    switch (expr.kind) {
      case 'int': {
        const val32 = expr.value >>> 0;
        if (expr.value >= 0 && expr.value <= 255) {
          this.emit(`MOV r0, #${expr.value}`);
        } else {
          this.emit(`LDR r0, =${val32}`);
        }
        return;
      }
      case 'var': {
        const fpDisp = 4 + this.symbols.get(expr.name)!;
        this.emit(`LDR r0, [fp, #-${fpDisp}]  @ ${expr.name}`);
        return;
      }
      case 'unary':
        this.genExpr(expr.operand);
        if (expr.op === '-') this.emit('RSB r0, r0, #0');
        else if (expr.op === '~') this.emit('MVN r0, r0');
        else if (expr.op === '!') {
          this.emit('CMP r0, #0');
          this.emit('MOV r0, #0');
          this.emit('MOVEQ r0, #1');
        }
        return;
      case 'binary': {
        this.genExpr(expr.left);
        this.pushR0();
        this.genExpr(expr.right);
        this.emit('MOV r2, r0');
        this.popR1();

        switch (expr.op) {
          case '+':
            this.emit('ADD r0, r1, r2');
            break;
          case '-':
            this.emit('SUB r0, r1, r2');
            break;
          case '*':
            this.emit('MUL r0, r1, r2');
            break;
          case '&':
            this.emit('AND r0, r1, r2');
            break;
          case '|':
            this.emit('ORR r0, r1, r2');
            break;
          case '^':
            this.emit('EOR r0, r1, r2');
            break;
          case '<<':
            this.emit('LSL r0, r1, r2');
            break;
          case '>>':
            this.emit('ASR r0, r1, r2');
            break;
          case '/':
            this.usedHelpers.add('div');
            this.emit('MOV r0, r1');
            this.emit('MOV r1, r2');
            this.emit('BL __arm32_div');
            break;
          case '%':
            this.usedHelpers.add('rem');
            this.emit('MOV r0, r1');
            this.emit('MOV r1, r2');
            this.emit('BL __arm32_rem');
            break;
          case '==':
          case '!=':
          case '<':
          case '<=':
          case '>':
          case '>=': {
            const condMap: Record<string, string> = {
              '==': 'EQ',
              '!=': 'NE',
              '<': 'LT',
              '<=': 'LE',
              '>': 'GT',
              '>=': 'GE',
            };
            this.emit('CMP r1, r2');
            this.emit('MOV r0, #0');
            this.emit(`MOV${condMap[expr.op]} r0, #1`);
            break;
          }
          case '&&':
            this.emit('CMP r1, #0');
            this.emit('MOVNE r1, #1');
            this.emit('CMP r2, #0');
            this.emit('MOVNE r2, #1');
            this.emit('AND r0, r1, r2');
            break;
          case '||':
            this.emit('ORR r0, r1, r2');
            this.emit('CMP r0, #0');
            this.emit('MOV r0, #0');
            this.emit('MOVNE r0, #1');
            break;
        }
        return;
      }
      case 'call': {
        for (const arg of expr.args) {
          this.genExpr(arg);
          this.pushR0();
        }
        for (let idx = expr.args.length - 1; idx >= 0; idx--) {
          this.emit(`LDR ${ARG_REGS[idx]}, [sp]`);
          this.emit('ADD sp, sp, #4');
        }
        this.emit(`BL ${expr.callee}`);
      }
    }
  }

  private buildHelpers(): string[] {
    const out: string[] = [];
    if (this.usedHelpers.has('div') || this.usedHelpers.has('rem')) {
      out.push(
        '__arm32_udivmod:',
        '    @ r0 = dividendo, r1 = divisor -> r0 = cociente, r2 = residuo',
        '    PUSH {r4, lr}',
        '    MOV r2, #0',
        '    CMP r1, #0',
        '    BEQ .L_udm_done',
        '    MOV r3, #32',
        '    MOV r4, #0',
        '.L_udm_loop:',
        '    LSL r2, r2, #1',
        '    LSR r12, r0, #31',
        '    ORR r2, r2, r12',
        '    LSL r0, r0, #1',
        '    LSL r4, r4, #1',
        '    CMP r2, r1',
        '    BLO .L_udm_no_sub',
        '    SUB r2, r2, r1',
        '    ADD r4, r4, #1',
        '.L_udm_no_sub:',
        '    SUBS r3, r3, #1',
        '    BNE .L_udm_loop',
        '    MOV r0, r4',
        '.L_udm_done:',
        '    POP {r4, pc}',
        '',
      );
      if (this.usedHelpers.has('div')) {
        out.push('__arm32_div:', '    PUSH {lr}', '    BL __arm32_udivmod', '    POP {pc}', '');
      }
      if (this.usedHelpers.has('rem')) {
        out.push(
          '__arm32_rem:',
          '    PUSH {lr}',
          '    BL __arm32_udivmod',
          '    MOV r0, r2',
          '    POP {pc}',
          '',
        );
      }
    }
    return out;
  }
}
