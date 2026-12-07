import { FunctionDecl, MultiCExpr, MultiCProgram, MultiCStmt } from './parser';
import { MultiCSemanticAnalyzer } from './semantic';

export class CodeGeneratorX86_32 {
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

  generate(program: MultiCProgram): string {
    new MultiCSemanticAnalyzer().analyze(program);

    this.lines = [
      '; Código generado por C-to-NASM x86-32 Compiler',
      'bits 32',
      '',
      'section .text',
      'global _start',
      '',
    ];

    this.emitLabel('_start');
    this.emit('call main');
    this.emit('mov ebx, eax        ; código de salida = retorno de main');
    this.emit('mov eax, 1          ; syscall: sys_exit (32-bit)');
    this.emit('int 0x80');
    this.lines.push('');

    for (const fn of program.functions) {
      this.genFunction(fn);
    }

    return this.lines.join('\n');
  }

  private genFunction(fn: FunctionDecl): void {
    this.symbols.clear();
    this.stackOffset = 0;
    this.currentFuncEnd = `.end_${fn.name}`;

    const paramOffsets = new Map<string, number>();
    fn.params.forEach((paramName, idx) => {
      paramOffsets.set(paramName, 8 + idx * 4);
    });

    const totalLocals = this.collectLocals(fn.body);
    const alignedSpace = (totalLocals * 4 + 15) & ~15;

    this.emitLabel(fn.name);
    this.emit('push ebp');
    this.emit('mov ebp, esp');
    if (alignedSpace > 0) {
      this.emit(`sub esp, ${alignedSpace}`);
    }

    for (const [paramName, pOff] of paramOffsets.entries()) {
      this.stackOffset += 4;
      this.symbols.set(paramName, this.stackOffset);
      this.emit(`mov eax, [ebp + ${pOff}]`);
      this.emit(`mov [ebp - ${this.stackOffset}], eax  ; param ${paramName}`);
    }

    this.genStmt(fn.body);

    this.emit('mov eax, 0');
    this.emitLabel(this.currentFuncEnd);
    this.emit('mov esp, ebp');
    this.emit('pop ebp');
    this.emit('ret');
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
          this.emit(`mov [ebp - ${this.stackOffset}], eax  ; int ${stmt.name}`);
        } else {
          this.emit(`mov dword [ebp - ${this.stackOffset}], 0 ; int ${stmt.name}`);
        }
        return;
      case 'assign': {
        this.genExpr(stmt.value);
        const offset = this.symbols.get(stmt.name)!;
        this.emit(`mov [ebp - ${offset}], eax  ; ${stmt.name}`);
        return;
      }
      case 'return':
        if (stmt.value) this.genExpr(stmt.value);
        else this.emit('mov eax, 0');
        this.emit(`jmp ${this.currentFuncEnd}`);
        return;
      case 'if': {
        const elseLbl = this.newLabel('else');
        const endLbl = this.newLabel('endif');
        this.genExpr(stmt.condition);
        this.emit('cmp eax, 0');
        this.emit(`je ${stmt.elseBranch ? elseLbl : endLbl}`);
        this.genStmt(stmt.thenBranch);
        if (stmt.elseBranch) {
          this.emit(`jmp ${endLbl}`);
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
        this.emit('cmp eax, 0');
        this.emit(`je ${endLbl}`);
        this.genStmt(stmt.body);
        this.emit(`jmp ${startLbl}`);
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
        this.emit(`mov eax, ${expr.value}`);
        return;
      case 'var': {
        const offset = this.symbols.get(expr.name)!;
        this.emit(`mov eax, [ebp - ${offset}]  ; ${expr.name}`);
        return;
      }
      case 'unary':
        this.genExpr(expr.operand);
        if (expr.op === '-') this.emit('neg eax');
        else if (expr.op === '~') this.emit('not eax');
        else if (expr.op === '!') {
          this.emit('cmp eax, 0');
          this.emit('sete al');
          this.emit('movzx eax, al');
        }
        return;
      case 'binary': {
        this.genExpr(expr.left);
        this.emit('push eax');
        this.genExpr(expr.right);
        this.emit('mov ebx, eax');
        this.emit('pop eax');

        switch (expr.op) {
          case '+':
            this.emit('add eax, ebx');
            break;
          case '-':
            this.emit('sub eax, ebx');
            break;
          case '*':
            this.emit('imul eax, ebx');
            break;
          case '&':
            this.emit('and eax, ebx');
            break;
          case '|':
            this.emit('or eax, ebx');
            break;
          case '^':
            this.emit('xor eax, ebx');
            break;
          case '<<':
            this.emit('mov ecx, ebx');
            this.emit('shl eax, cl');
            break;
          case '>>':
            this.emit('mov ecx, ebx');
            this.emit('sar eax, cl');
            break;
          case '/':
            this.emit('cdq');
            this.emit('idiv ebx');
            break;
          case '%':
            this.emit('cdq');
            this.emit('idiv ebx');
            this.emit('mov eax, edx');
            break;
          case '==':
          case '!=':
          case '<':
          case '<=':
          case '>':
          case '>=': {
            const setMap: Record<string, string> = {
              '==': 'sete',
              '!=': 'setne',
              '<': 'setl',
              '<=': 'setle',
              '>': 'setg',
              '>=': 'setge',
            };
            this.emit('cmp eax, ebx');
            this.emit(`${setMap[expr.op]} al`);
            this.emit('movzx eax, al');
            break;
          }
          case '&&':
            this.emit('cmp eax, 0');
            this.emit('setne al');
            this.emit('cmp ebx, 0');
            this.emit('setne bl');
            this.emit('and al, bl');
            this.emit('movzx eax, al');
            break;
          case '||':
            this.emit('or eax, ebx');
            this.emit('setne al');
            this.emit('movzx eax, al');
            break;
        }
        return;
      }
      case 'call': {
        for (let i = expr.args.length - 1; i >= 0; i--) {
          this.genExpr(expr.args[i]);
          this.emit('push eax');
        }
        this.emit(`call ${expr.callee}`);
        if (expr.args.length > 0) {
          this.emit(`add esp, ${expr.args.length * 4}  ; limpiar argumentos cdecl`);
        }
      }
    }
  }
}
