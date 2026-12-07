import { FunctionDecl, MultiCExpr, MultiCProgram, MultiCStmt } from './parser';
import { MultiCSemanticAnalyzer } from './semantic';

const ARG_REGS = ['a0', 'a1', 'a2', 'a3', 'a4', 'a5'];

export class CodeGeneratorRISCV32Std {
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
    return `.${prefix}_${this.labelCounter}`;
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

  private pushT0(): void {
    this.emit('addi sp, sp, -4');
    this.emit('sw t0, 0(sp)');
  }

  private popT1(): void {
    this.emit('lw t1, 0(sp)');
    this.emit('addi sp, sp, 4');
  }

  generate(program: MultiCProgram): string {
    new MultiCSemanticAnalyzer().analyze(program);
    this.usedHelpers.clear();
    this.lines = [];

    this.emitLabel('_start');
    this.emit('jal ra, main');
    this.emitLabel('_halt');
    this.emit('beq zero, zero, _halt   # fin de programa (resultado en a0)');
    this.lines.push('');

    for (const fn of program.functions) {
      this.genFunction(fn);
    }

    const helpers = this.buildHelpers();
    const header = [
      '# Código generado por C-to-RV32I Estándar (32-bit RISC-V)',
      '.option norvc',
      '.text',
      '.globl _start',
      '',
    ];
    return [...header, ...this.lines, ...helpers].join('\n');
  }

  private genFunction(fn: FunctionDecl): void {
    this.symbols.clear();
    this.stackOffset = 0;
    this.currentFuncEnd = `.end_${fn.name}`;

    const totalVars = fn.params.length + this.collectLocals(fn.body);
    const rawBytes = 8 + totalVars * 4;
    const frameSize = (rawBytes + 15) & ~15;

    this.emitLabel(fn.name);
    this.emit(`addi sp, sp, -${frameSize}`);
    this.emit(`sw ra, ${frameSize - 4}(sp)`);
    this.emit(`sw s0, ${frameSize - 8}(sp)`);
    this.emit(`addi s0, sp, ${frameSize}`);

    fn.params.forEach((paramName, idx) => {
      this.stackOffset += 4;
      this.symbols.set(paramName, this.stackOffset);
      this.emit(`sw ${ARG_REGS[idx]}, -${this.stackOffset}(s0)  # param ${paramName}`);
    });

    this.genStmt(fn.body);

    this.emit('addi t0, zero, 0');
    this.emitLabel(this.currentFuncEnd);
    this.emit('addi a0, t0, 0');
    this.emit(`lw ra, ${frameSize - 4}(sp)`);
    this.emit(`lw s0, ${frameSize - 8}(sp)`);
    this.emit(`addi sp, sp, ${frameSize}`);
    this.emit('jalr zero, ra, 0');
    this.lines.push('');
  }

  private genStmt(stmt: MultiCStmt): void {
    switch (stmt.kind) {
      case 'block':
        for (const s of stmt.statements) this.genStmt(s);
        return;
      case 'varDecl':
        this.stackOffset += 4;
        this.symbols.set(stmt.name, this.stackOffset);
        if (stmt.init) {
          this.genExpr(stmt.init);
          this.emit(`sw t0, -${this.stackOffset}(s0)  # int ${stmt.name}`);
        } else {
          this.emit(`sw zero, -${this.stackOffset}(s0) # int ${stmt.name}`);
        }
        return;
      case 'assign': {
        this.genExpr(stmt.value);
        const offset = this.symbols.get(stmt.name)!;
        this.emit(`sw t0, -${offset}(s0)  # ${stmt.name}`);
        return;
      }
      case 'return':
        if (stmt.value) {
          this.genExpr(stmt.value);
        } else {
          this.emit('addi t0, zero, 0');
        }
        this.emit(`beq zero, zero, ${this.currentFuncEnd}`);
        return;
      case 'if': {
        const elseLbl = this.newLabel('else');
        const endLbl = this.newLabel('endif');
        this.genExpr(stmt.condition);
        this.emit(`beq t0, zero, ${stmt.elseBranch ? elseLbl : endLbl}`);
        this.genStmt(stmt.thenBranch);
        if (stmt.elseBranch) {
          this.emit(`beq zero, zero, ${endLbl}`);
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
        this.emit(`beq t0, zero, ${endLbl}`);
        this.genStmt(stmt.body);
        this.emit(`beq zero, zero, ${startLbl}`);
        this.emitLabel(endLbl);
        return;
      }
      case 'expr':
        this.genExpr(stmt.expr);
    }
  }

  private genExpr(expr: MultiCExpr): void {
    switch (expr.kind) {
      case 'int':
        if (expr.value >= -2048 && expr.value <= 2047) {
          this.emit(`addi t0, zero, ${expr.value}`);
        } else {
          const upper = ((expr.value + 0x800) >> 12) & 0xfffff;
          const lower = expr.value - ((upper << 12) | 0);
          this.emit(`lui t0, ${upper}`);
          if (lower !== 0) this.emit(`addi t0, t0, ${lower}`);
        }
        return;
      case 'var': {
        const offset = this.symbols.get(expr.name)!;
        this.emit(`lw t0, -${offset}(s0)  # ${expr.name}`);
        return;
      }
      case 'unary':
        this.genExpr(expr.operand);
        if (expr.op === '-') this.emit('sub t0, zero, t0');
        else if (expr.op === '~') this.emit('xori t0, t0, -1');
        else if (expr.op === '!') this.emit('sltiu t0, t0, 1');
        return;
      case 'binary': {
        this.genExpr(expr.left);
        this.pushT0();
        this.genExpr(expr.right);
        this.emit('addi t2, t0, 0');
        this.popT1();

        switch (expr.op) {
          case '+':
            this.emit('add t0, t1, t2');
            break;
          case '-':
            this.emit('sub t0, t1, t2');
            break;
          case '&':
            this.emit('and t0, t1, t2');
            break;
          case '|':
            this.emit('or t0, t1, t2');
            break;
          case '^':
            this.emit('xor t0, t1, t2');
            break;
          case '<<':
            this.emit('sll t0, t1, t2');
            break;
          case '>>':
            this.emit('sra t0, t1, t2');
            break;
          case '*':
            this.usedHelpers.add('mul');
            this.emit('addi a0, t1, 0');
            this.emit('addi a1, t2, 0');
            this.emit('jal ra, __rv32_mul');
            this.emit('addi t0, a0, 0');
            break;
          case '/':
            this.usedHelpers.add('div');
            this.emit('addi a0, t1, 0');
            this.emit('addi a1, t2, 0');
            this.emit('jal ra, __rv32_div');
            this.emit('addi t0, a0, 0');
            break;
          case '%':
            this.usedHelpers.add('rem');
            this.emit('addi a0, t1, 0');
            this.emit('addi a1, t2, 0');
            this.emit('jal ra, __rv32_rem');
            this.emit('addi t0, a0, 0');
            break;
          case '<':
            this.emit('slt t0, t1, t2');
            break;
          case '>':
            this.emit('slt t0, t2, t1');
            break;
          case '<=':
            this.emit('slt t0, t2, t1');
            this.emit('xori t0, t0, 1');
            break;
          case '>=':
            this.emit('slt t0, t1, t2');
            this.emit('xori t0, t0, 1');
            break;
          case '==':
            this.emit('xor t0, t1, t2');
            this.emit('sltiu t0, t0, 1');
            break;
          case '!=':
            this.emit('xor t0, t1, t2');
            this.emit('sltu t0, zero, t0');
            break;
          case '&&':
            this.emit('sltu t1, zero, t1');
            this.emit('sltu t2, zero, t2');
            this.emit('and t0, t1, t2');
            break;
          case '||':
            this.emit('or t0, t1, t2');
            this.emit('sltu t0, zero, t0');
            break;
        }
        return;
      }
      case 'call': {
        for (const arg of expr.args) {
          this.genExpr(arg);
          this.pushT0();
        }
        for (let idx = expr.args.length - 1; idx >= 0; idx--) {
          this.emit(`lw ${ARG_REGS[idx]}, 0(sp)`);
          this.emit('addi sp, sp, 4');
        }
        this.emit(`jal ra, ${expr.callee}`);
        this.emit('addi t0, a0, 0');
      }
    }
  }

  private buildHelpers(): string[] {
    const out: string[] = [];
    if (this.usedHelpers.has('mul')) {
      out.push(
        '__rv32_mul:',
        '    addi t3, zero, 0',
        '    beq a1, zero, .mul_done',
        '.mul_loop:',
        '    andi t4, a1, 1',
        '    beq t4, zero, .mul_skip',
        '    add t3, t3, a0',
        '.mul_skip:',
        '    add a0, a0, a0',
        '    srli a1, a1, 1',
        '    bne a1, zero, .mul_loop',
        '.mul_done:',
        '    addi a0, t3, 0',
        '    jalr zero, ra, 0',
        '',
      );
    }
    if (this.usedHelpers.has('div') || this.usedHelpers.has('rem')) {
      out.push(
        '__rv32_divrem:',
        '    addi t3, zero, 0',
        '    addi a2, zero, 0',
        '    beq a1, zero, .dr_done',
        '    addi t4, zero, 32',
        '.dr_loop:',
        '    add a2, a2, a2',
        '    srli t5, a0, 31',
        '    or a2, a2, t5',
        '    add a0, a0, a0',
        '    add t3, t3, t3',
        '    bltu a2, a1, .dr_no_sub',
        '    sub a2, a2, a1',
        '    addi t3, t3, 1',
        '.dr_no_sub:',
        '    addi t4, t4, -1',
        '    bne t4, zero, .dr_loop',
        '.dr_done:',
        '    addi a0, t3, 0',
        '    jalr zero, ra, 0',
        '',
      );
      if (this.usedHelpers.has('div')) {
        out.push(
          '__rv32_div:',
          '    addi sp, sp, -4',
          '    sw ra, 0(sp)',
          '    jal ra, __rv32_divrem',
          '    lw ra, 0(sp)',
          '    addi sp, sp, 4',
          '    jalr zero, ra, 0',
          '',
        );
      }
      if (this.usedHelpers.has('rem')) {
        out.push(
          '__rv32_rem:',
          '    addi sp, sp, -4',
          '    sw ra, 0(sp)',
          '    jal ra, __rv32_divrem',
          '    addi a0, a2, 0',
          '    lw ra, 0(sp)',
          '    addi sp, sp, 4',
          '    jalr zero, ra, 0',
          '',
        );
      }
    }
    return out;
  }
}
