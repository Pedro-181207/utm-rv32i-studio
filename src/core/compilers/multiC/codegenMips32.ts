import { CompilerError } from '../../errors';
import { FunctionDecl, MultiCExpr, MultiCProgram, MultiCStmt } from './parser';
import { MultiCSemanticAnalyzer } from './semantic';

const ARG_REGS = ['$a0', '$a1', '$a2', '$a3'];

export class CodeGeneratorMIPS32 {
  private lines: string[] = [];
  private labelCounter = 0;
  private readonly symbols = new Map<string, number>();
  private stackOffset = 0;
  private currentFuncEnd = '';

  private emit(inst: string): void {
    this.lines.push(`    ${inst}`);
  }

  private emitLabel(label: string): void {
    this.lines.push(`${label}:`);
  }

  private newLabel(prefix = 'L'): string {
    this.labelCounter++;
    return `_${prefix}_${this.labelCounter}`;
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
    this.emit('addi $sp, $sp, -4');
    this.emit('sw $t0, 0($sp)');
  }

  private popT1(): void {
    this.emit('lw $t1, 0($sp)');
    this.emit('addi $sp, $sp, 4');
  }

  generate(program: MultiCProgram): string {
    new MultiCSemanticAnalyzer().analyze(program);

    for (const fn of program.functions) {
      if (fn.params.length > 4) {
        throw new CompilerError(
          `la función '${fn.name}' supera el máximo de 4 parámetros en MIPS32 ($a0-$a3)`,
          { file: '<c>', line: fn.line, column: fn.column },
          'codegen',
        );
      }
    }

    this.lines = [
      '# Código generado por C-to-MIPS32 Compiler (32-bit RISC / MARS / QtSPIM)',
      '.text',
      '.globl __start',
      '',
      '__start:',
      '    jal main',
      '_halt:',
      '    j _halt             # fin de programa (resultado en $v0)',
      '',
    ];

    for (const fn of program.functions) {
      this.genFunction(fn);
    }

    return this.lines.join('\n');
  }

  private genFunction(fn: FunctionDecl): void {
    this.symbols.clear();
    this.stackOffset = 0;
    this.currentFuncEnd = `_end_${fn.name}`;

    const totalVars = fn.params.length + this.collectLocals(fn.body);
    const rawBytes = 8 + totalVars * 4;
    const frameSize = (rawBytes + 7) & ~7;

    this.emitLabel(fn.name);
    this.emit(`addi $sp, $sp, -${frameSize}`);
    this.emit(`sw $ra, ${frameSize - 4}($sp)`);
    this.emit(`sw $fp, ${frameSize - 8}($sp)`);
    this.emit(`addi $fp, $sp, ${frameSize}`);

    fn.params.forEach((paramName, idx) => {
      this.stackOffset += 4;
      this.symbols.set(paramName, this.stackOffset);
      this.emit(`sw ${ARG_REGS[idx]}, -${this.stackOffset}($fp)  # param ${paramName}`);
    });

    this.genStmt(fn.body);

    this.emit('addi $t0, $zero, 0');
    this.emitLabel(this.currentFuncEnd);
    this.emit('add $v0, $t0, $zero');
    this.emit(`lw $ra, ${frameSize - 4}($sp)`);
    this.emit(`lw $fp, ${frameSize - 8}($sp)`);
    this.emit(`addi $sp, $sp, ${frameSize}`);
    this.emit('jr $ra');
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
          this.emit(`sw $t0, -${this.stackOffset}($fp)  # int ${stmt.name}`);
        } else {
          this.emit(`sw $zero, -${this.stackOffset}($fp) # int ${stmt.name}`);
        }
        return;
      case 'assign': {
        this.genExpr(stmt.value);
        const offset = this.symbols.get(stmt.name)!;
        this.emit(`sw $t0, -${offset}($fp)  # ${stmt.name}`);
        return;
      }
      case 'return':
        if (stmt.value) this.genExpr(stmt.value);
        else this.emit('addi $t0, $zero, 0');
        this.emit(`j ${this.currentFuncEnd}`);
        return;
      case 'if': {
        const elseLbl = this.newLabel('else');
        const endLbl = this.newLabel('endif');
        this.genExpr(stmt.condition);
        this.emit(`beq $t0, $zero, ${stmt.elseBranch ? elseLbl : endLbl}`);
        this.genStmt(stmt.thenBranch);
        if (stmt.elseBranch) {
          this.emit(`j ${endLbl}`);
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
        this.emit(`beq $t0, $zero, ${endLbl}`);
        this.genStmt(stmt.body);
        this.emit(`j ${startLbl}`);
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
        if (expr.value >= -32768 && expr.value <= 32767) {
          this.emit(`addi $t0, $zero, ${expr.value}`);
        } else {
          const val = expr.value >>> 0;
          const upper = (val >>> 16) & 0xffff;
          const lower = val & 0xffff;
          this.emit(`lui $t0, ${upper}`);
          if (lower !== 0) this.emit(`ori $t0, $t0, ${lower}`);
        }
        return;
      case 'var': {
        const offset = this.symbols.get(expr.name)!;
        this.emit(`lw $t0, -${offset}($fp)  # ${expr.name}`);
        return;
      }
      case 'unary':
        this.genExpr(expr.operand);
        if (expr.op === '-') this.emit('sub $t0, $zero, $t0');
        else if (expr.op === '~') this.emit('nor $t0, $t0, $zero');
        else if (expr.op === '!') this.emit('sltiu $t0, $t0, 1');
        return;
      case 'binary': {
        this.genExpr(expr.left);
        this.pushT0();
        this.genExpr(expr.right);
        this.emit('add $t2, $t0, $zero');
        this.popT1();

        switch (expr.op) {
          case '+':
            this.emit('add $t0, $t1, $t2');
            break;
          case '-':
            this.emit('sub $t0, $t1, $t2');
            break;
          case '&':
            this.emit('and $t0, $t1, $t2');
            break;
          case '|':
            this.emit('or $t0, $t1, $t2');
            break;
          case '^':
            this.emit('xor $t0, $t1, $t2');
            break;
          case '<<':
            this.emit('sllv $t0, $t1, $t2');
            break;
          case '>>':
            this.emit('srav $t0, $t1, $t2');
            break;
          case '*':
            this.emit('mult $t1, $t2');
            this.emit('mflo $t0');
            break;
          case '/':
            this.emit('div $t1, $t2');
            this.emit('mflo $t0');
            break;
          case '%':
            this.emit('div $t1, $t2');
            this.emit('mfhi $t0');
            break;
          case '<':
            this.emit('slt $t0, $t1, $t2');
            break;
          case '>':
            this.emit('slt $t0, $t2, $t1');
            break;
          case '<=':
            this.emit('slt $t0, $t2, $t1');
            this.emit('xori $t0, $t0, 1');
            break;
          case '>=':
            this.emit('slt $t0, $t1, $t2');
            this.emit('xori $t0, $t0, 1');
            break;
          case '==': {
            this.emit('xor $t0, $t1, $t2');
            const lEq = this.newLabel('eq_t');
            const lEnd = this.newLabel('eq_end');
            this.emit(`beq $t0, $zero, ${lEq}`);
            this.emit('addi $t0, $zero, 0');
            this.emit(`j ${lEnd}`);
            this.emitLabel(lEq);
            this.emit('addi $t0, $zero, 1');
            this.emitLabel(lEnd);
            break;
          }
          case '!=': {
            this.emit('xor $t0, $t1, $t2');
            const lNe = this.newLabel('ne_t');
            const lEnd = this.newLabel('ne_end');
            this.emit(`bne $t0, $zero, ${lNe}`);
            this.emit('addi $t0, $zero, 0');
            this.emit(`j ${lEnd}`);
            this.emitLabel(lNe);
            this.emit('addi $t0, $zero, 1');
            this.emitLabel(lEnd);
            break;
          }
          case '&&':
            this.emit('sltu $t1, $zero, $t1');
            this.emit('sltu $t2, $zero, $t2');
            this.emit('and $t0, $t1, $t2');
            break;
          case '||':
            this.emit('or $t0, $t1, $t2');
            this.emit('sltu $t0, $zero, $t0');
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
          this.emit(`lw ${ARG_REGS[idx]}, 0($sp)`);
          this.emit('addi $sp, $sp, 4');
        }
        this.emit(`jal ${expr.callee}`);
        this.emit('add $t0, $v0, $zero');
      }
    }
  }
}
