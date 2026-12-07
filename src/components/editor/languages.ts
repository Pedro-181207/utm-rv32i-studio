import { cpp } from '@codemirror/lang-cpp';
import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { Extension } from '@codemirror/state';
import { tags } from '@lezer/highlight';

export type EditorLang = 'c' | 'asm' | 'bin' | 'vhdl';

const ASM_MNEMS = new Set([
  'add', 'addi', 'sub', 'and', 'andi', 'or', 'ori', 'xor', 'xori',
  'sll', 'slli', 'srl', 'srli', 'sra', 'srai', 'slt', 'slti', 'sltu', 'sltiu',
  'lw', 'sw', 'beq', 'bne', 'blt', 'bge', 'bltu', 'bgeu', 'jal', 'jalr', 'lui', 'auipc',
  'nop', 'mv', 'li', 'j', 'jr', 'ret', 'call', 'tail', 'beqz', 'bnez', 'blez', 'bgez', 'bltz', 'bgtz',
  'neg', 'not', 'seqz', 'snez',
  // MIPS32 / ARMv7 / x86-32
  'mult', 'mflo', 'mfhi', 'div', 'sllv', 'srav',
  'mov', 'ldr', 'str', 'cmp', 'b', 'bl', 'push', 'pop', 'rsb', 'mul', 'orr', 'eor', 'lsl', 'lsr', 'asr',
  'moveq', 'movne', 'movlt', 'movle', 'movgt', 'movge', 'subs', 'blo', 'bne', 'mvn',
  'imul', 'idiv', 'cqo', 'cdq', 'jmp', 'je', 'sete', 'setne', 'setl', 'setle', 'setg', 'setge', 'movzx', 'int', 'syscall',
]);

const asmLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;

    if (stream.match(/^#[^\n]*/) || stream.match(/^\/\/[^\n]*/) || stream.match(/^;[^\n]*/) || stream.match(/^@[^\n]*/)) {
      return 'comment';
    }

    if (stream.sol() && stream.match(/^[A-Za-z_.$][\w.$]*:/)) {
      return 'labelName';
    }

    if (stream.match(/^\.[A-Za-z_][\w]*/)) {
      return 'meta';
    }

    if (stream.match(/^\$[A-Za-z0-9_]+/)) {
      return 'variableName.special';
    }

    if (stream.match(/^#?-?(?:0[xX][0-9A-Fa-f_]+|0[bB][01_]+|\d+)/)) {
      return 'number';
    }

    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const word = stream.current().toLowerCase();
      if (ASM_MNEMS.has(word)) return 'keyword';
      if (/^(x(?:[0-9]|[12][0-9]|3[01])|zero|ra|sp|gp|tp|t[0-6]|s(?:[0-9]|1[01])|a[0-7]|r[0-9]|r1[0-5]|fp|lr|pc|eax|ebx|ecx|edx|ebp|esp|rax|rbx|rcx|rdx|rbp|rsp|rdi|rsi|r8|r9|al|bl|cl)$/.test(word)) {
        return 'variableName.special';
      }
      return 'variableName';
    }

    stream.next();
    return null;
  },
});

const binLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^#[^\n]*/) || stream.match(/^\/\/[^\n]*/) || stream.match(/^;[^\n]*/)) {
      return 'comment';
    }
    if (stream.match(/^@[0-9A-Fa-fxX]+/)) {
      return 'meta';
    }
    if (stream.match(/^x"[0-9A-Fa-f_]+"/)) {
      return 'string';
    }
    if (stream.match(/^(?:0[xX][0-9A-Fa-f_]+|0[bB][01_]+|[0-9A-Fa-f_]+)/)) {
      return 'number';
    }
    stream.next();
    return null;
  },
});

const VHDL_KWS = new Set([
  'library', 'use', 'all', 'entity', 'is', 'port', 'in', 'out', 'std_logic_vector',
  'std_logic', 'architecture', 'of', 'begin', 'end', 'process', 'signal', 'constant',
  'type', 'array', 'downto', 'to', 'others', 'natural', 'integer', 'range', 'if',
  'else', 'elsif', 'then', 'not', 'and', 'or', 'when', 'is_x', 'unsigned', 'to_integer',
]);

const vhdlLanguage = StreamLanguage.define({
  token(stream) {
    if (stream.eatSpace()) return null;
    if (stream.match(/^--[^\n]*/)) {
      return 'comment';
    }
    if (stream.match(/^x"[0-9A-Fa-f_]+"/) || stream.match(/^"[01_]+"/) || stream.match(/^16#[0-9A-Fa-f_]+#/)) {
      return 'string';
    }
    if (stream.match(/^\d+/)) {
      return 'number';
    }
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) {
      const w = stream.current().toLowerCase();
      if (VHDL_KWS.has(w)) return 'keyword';
      return 'variableName';
    }
    stream.next();
    return null;
  },
});

export const edaHighlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--scope-syn-kw)', fontWeight: '600' },
  { tag: tags.comment, color: 'var(--scope-syn-com)', fontStyle: 'italic' },
  { tag: tags.number, color: 'var(--scope-syn-num)' },
  { tag: tags.string, color: 'var(--scope-syn-str)' },
  { tag: tags.labelName, color: 'var(--scope-syn-lbl)', fontWeight: '700' },
  { tag: tags.meta, color: 'var(--scope-signal-flush)' },
  { tag: tags.variableName, color: 'var(--scope-text)' },
  { tag: tags.special(tags.variableName), color: 'var(--scope-syn-reg)', fontWeight: '500' },
  { tag: tags.typeName, color: 'var(--scope-syn-ins)' },
]);

export function getLanguageExtension(lang: EditorLang): Extension[] {
  switch (lang) {
    case 'c':
      return [cpp(), syntaxHighlighting(edaHighlightStyle)];
    case 'asm':
      return [asmLanguage, syntaxHighlighting(edaHighlightStyle)];
    case 'bin':
      return [binLanguage, syntaxHighlighting(edaHighlightStyle)];
    case 'vhdl':
      return [vhdlLanguage, syntaxHighlighting(edaHighlightStyle)];
  }
}
