export interface SourceOrigin {
  file: string;
  line?: number;
  column?: number;
}

export type CompilerPhase = 'léxico' | 'sintaxis' | 'semántico' | 'codegen' | 'ensamblador' | 'binario' | 'vhdl' | 'general';

export class CompilerError extends Error {
  public readonly origin?: SourceOrigin;
  public readonly phase: CompilerPhase;
  public readonly rawMessage: string;

  constructor(message: string, origin?: SourceOrigin, phase: CompilerPhase = 'general') {
    const formatted = CompilerError.format(message, origin);
    super(formatted);
    this.name = 'CompilerError';
    this.rawMessage = message;
    this.origin = origin;
    this.phase = phase;
  }

  static format(message: string, origin?: SourceOrigin): string {
    if (!origin || origin.line === undefined) {
      return message;
    }
    if (origin.column !== undefined) {
      return `línea ${origin.line}:${origin.column} — ${message}`;
    }
    return `línea ${origin.line} — ${message}`;
  }
}

export class DecodeError extends Error {
  public readonly word: number;

  constructor(word: number) {
    const u = word >>> 0;
    super(`palabra 0x${u.toString(16).toUpperCase().padStart(8, '0')} no decodificable`);
    this.name = 'DecodeError';
    this.word = u;
  }
}
