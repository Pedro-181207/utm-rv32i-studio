import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  Play,
  Trash2,
} from 'lucide-react';
import {
  CompileResult,
  detectInputFormat,
  InputFormat,
  ISA_OPTIONS,
  OutputFormat,
  TargetIsaId,
} from '../../core/compilerHub';
import { HazardSummary, StaticHazard } from '../../core/analyzer/hazardAnalyzer';
import { BinOutputFormat } from '../../core/rv32i/binBackend';
import { VhdlProfile } from '../../core/rv32i/vhdlBackend';
import { CodeEditor, HighlightLineSpec, ScrollTargetSpec } from '../editor/CodeEditor';
import { EditorLang } from '../editor/languages';
import { BitFieldInspector } from './BitFieldInspector';
import { HazardPanel } from './HazardPanel';

interface Props {
  isa: TargetIsaId;
  sourceCode: string;
  onSourceChange: (val: string) => void;
  fromFormat: InputFormat;
  onFromFormatChange: (fmt: InputFormat) => void;
  toFormat: OutputFormat;
  onToFormatChange: (fmt: OutputFormat) => void;
  binFormat: BinOutputFormat;
  onBinFormatChange: (fmt: BinOutputFormat) => void;
  vhdlProfile: VhdlProfile;
  onVhdlProfileChange: (p: VhdlProfile) => void;
  vhdlDepth: number;
  onVhdlDepthChange: (d: number) => void;
  withComments: boolean;
  onWithCommentsChange: (v: boolean) => void;
  bonito: boolean;
  onBonitoChange: (v: boolean) => void;
  autoNopEnabled: boolean;
  onToggleAutoNop: (v: boolean) => void;
  result: CompileResult | null;
  errorText: string | null;
  errorLine: number | null;
  activeLines?: number[];
  hazardSummary: HazardSummary | null;
  onCompile: () => void;
  onSwap: () => void;
  onClear: () => void;
  onOpenInSimulator?: () => void;
  onLoadCExample?: () => void;
}

function normalizeUiSpanish(message: string): string {
  return message
    .replace(/(?<![\p{L}\p{N}_])Seleccioná(?![\p{L}\p{N}_])/gu, 'Selecciona')
    .replace(/(?<![\p{L}\p{N}_])seleccioná(?![\p{L}\p{N}_])/gu, 'selecciona')
    .replace(/(?<![\p{L}\p{N}_])Cambiá(?![\p{L}\p{N}_])/gu, 'Cambia')
    .replace(/(?<![\p{L}\p{N}_])cambiá(?![\p{L}\p{N}_])/gu, 'cambia')
    .replace(/(?<![\p{L}\p{N}_])Usá(?![\p{L}\p{N}_])/gu, 'Usa')
    .replace(/(?<![\p{L}\p{N}_])usá(?![\p{L}\p{N}_])/gu, 'usa')
    .replace(/(?<![\p{L}\p{N}_])Necesitás(?![\p{L}\p{N}_])/gu, 'Necesitas')
    .replace(/(?<![\p{L}\p{N}_])necesitás(?![\p{L}\p{N}_])/gu, 'necesitas');
}

export const TranslatorPane: React.FC<Props> = ({
  isa,
  sourceCode,
  onSourceChange,
  fromFormat,
  onFromFormatChange,
  toFormat,
  onToFormatChange,
  binFormat,
  onBinFormatChange,
  vhdlProfile,
  onVhdlProfileChange,
  vhdlDepth,
  onVhdlDepthChange,
  withComments,
  onWithCommentsChange,
  bonito,
  onBonitoChange,
  autoNopEnabled,
  onToggleAutoNop,
  result,
  errorText,
  errorLine,
  activeLines = [],
  hazardSummary,
  onCompile,
  onSwap,
  onClear,
  onOpenInSimulator,
  onLoadCExample,
}) => {
  const [copied, setCopied] = useState(false);
  const [selectedInsIdx, setSelectedInsIdx] = useState(0);
  const [selectedHazard, setSelectedHazard] = useState<StaticHazard | null>(null);
  const [jumpTarget, setJumpTarget] = useState<ScrollTargetSpec | null>(null);

  const isaMeta = ISA_OPTIONS.find((o) => o.id === isa)!;
  const detectedLang: EditorLang = useMemo(() => {
    if (fromFormat !== 'auto') return fromFormat;
    return detectInputFormat(sourceCode);
  }, [fromFormat, sourceCode]);

  const outputLang: EditorLang = isaMeta.supportsBitFormats ? toFormat : 'asm';
  const outputText = result?.output ?? '';
  const instructions = result?.program?.instructions ?? [];
  const clampedInsIdx =
    instructions.length > 0 ? Math.min(selectedInsIdx, instructions.length - 1) : 0;
  const activeInstruction = instructions[clampedInsIdx] ?? null;

  const inputHighlights: HighlightLineSpec[] = useMemo(() => {
    const list: HighlightLineSpec[] = [];
    if (errorLine !== null) {
      list.push({ line: errorLine, kind: 'error' });
    }
    if (detectedLang === 'asm') {
      for (const ln of activeLines) {
        list.push({ line: ln, kind: 'active' });
      }
    }
    if (selectedHazard && detectedLang === 'asm') {
      if (selectedHazard.producerLine) {
        list.push({ line: selectedHazard.producerLine, kind: 'hazard-prod' });
      }
      if (selectedHazard.consumerLine && selectedHazard.consumerLine !== selectedHazard.producerLine) {
        list.push({ line: selectedHazard.consumerLine, kind: 'hazard-cons' });
      }
    }
    return list;
  }, [errorLine, activeLines, selectedHazard, detectedLang]);

  const handleCopy = async () => {
    if (!outputText) return;
    try {
      await navigator.clipboard.writeText(outputText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // fallback ignorado en entornos sin clipboard
    }
  };

  const handleDownload = () => {
    if (!outputText) return;
    let filename = 'programa.s';
    if (!isaMeta.supportsBitFormats) {
      filename = isa === 'x86_32' ? 'programa.asm' : 'programa.s';
    } else if (toFormat === 'vhdl') {
      filename = vhdlProfile === 'instruction_memory' ? 'Instruction_Memory.vhd' : 'MemoriaInstrucciones.vhd';
    } else if (toFormat === 'bin') {
      filename = 'programa.hex';
    } else {
      filename = 'programa.s';
    }
    const blob = new Blob([outputText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInputLineClick = (lineNumber: number) => {
    if (instructions.length === 0) return;
    const idx = instructions.findIndex((ins) => ins.sourceLine === lineNumber);
    if (idx >= 0) {
      setSelectedInsIdx(idx);
    }
  };

  const handleOutputLineClick = (lineNumber: number) => {
    if (instructions.length === 0) return;
    if (toFormat === 'bin') {
      const idx = Math.max(0, Math.min(instructions.length - 1, lineNumber - 1));
      setSelectedInsIdx(idx);
      return;
    }
    if (toFormat === 'vhdl') {
      const lines = outputText.split('\n');
      const clicked = lines[lineNumber - 1] ?? '';
      const m = /^\s*(\d+)\s*=>/.exec(clicked);
      if (m) {
        const idx = parseInt(m[1], 10);
        if (idx >= 0 && idx < instructions.length) {
          setSelectedInsIdx(idx);
        }
      }
      return;
    }
    const lines = outputText.split('\n');
    let insCounter = 0;
    for (let i = 0; i < Math.min(lineNumber, lines.length); i++) {
      const stripped = lines[i].split('#')[0].split('//')[0].trim();
      if (!stripped || stripped.endsWith(':') || stripped.startsWith('.')) continue;
      if (i === lineNumber - 1 && insCounter < instructions.length) {
        setSelectedInsIdx(insCounter);
        return;
      }
      insCounter++;
    }
  };

  const canSwap = isaMeta.supportsBitFormats && result !== null && detectedLang !== 'c';
  const isMultiCIsa =
    isa === 'arm32' || isa === 'mips32' || isa === 'x86_32' || isa === 'rv32i_std';
  const showLoadCExample = isMultiCIsa && detectedLang === 'asm' && Boolean(onLoadCExample);
  const displayErrorText = errorText ? normalizeUiSpanish(errorText) : null;

  return (
    <div className="@container flex h-full min-h-0 w-full min-w-0 flex-col gap-2 overflow-y-auto p-2 @[840px]:overflow-hidden">
      {/* Editores lado a lado con puente central dedicado para intercambio bidireccional */}
      <div
        className={`grid min-h-[240px] flex-1 grid-cols-1 gap-2 md:min-h-0 ${
          isaMeta.supportsBitFormats
            ? 'md:grid-cols-[minmax(0,1fr)_44px_minmax(0,1fr)] md:gap-1.5'
            : 'md:grid-cols-2 md:gap-2.5'
        }`}
      >
        {/* Panel Entrada */}
        <section className="eda-panel flex min-h-[210px] min-w-0 flex-col overflow-hidden md:min-h-0">
          <div
            className="eda-rail flex min-w-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="font-mono-tech crt-glow-text text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                Entrada
              </span>
              {fromFormat === 'auto' && sourceCode.trim() && (
                <span
                  className="font-mono-tech inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-xs font-semibold leading-tight"
                  style={{
                    backgroundColor: 'var(--stage-mem-bg)',
                    borderColor: 'var(--stage-mem-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="eda-led h-1.5 w-1.5 shrink-0"
                    style={{ backgroundColor: 'var(--stage-mem)', color: 'var(--stage-mem)' }}
                  />
                  AUTO · {detectedLang.toUpperCase()}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Formato de entrada"
                value={fromFormat}
                onChange={(e) => onFromFormatChange(e.target.value as InputFormat)}
                className="eda-select h-7 px-2 text-xs"
              >
                <option value="auto">Auto-detectar</option>
                <option value="c">C / Mini-C</option>
                <option value="asm">Ensamblador</option>
                <option value="bin">Binario (Hex / 32b)</option>
                <option value="vhdl">VHDL (ROM)</option>
              </select>

              <button
                type="button"
                onClick={onCompile}
                className="eda-btn-cta flex h-7 items-center gap-1.5 px-2.5 text-xs font-semibold"
                title="Compilar o traducir (Ctrl+Enter)"
              >
                <Play className="h-3.5 w-3.5 shrink-0" />
                <span>Compilar</span>
              </button>

              {isaMeta.supportsBitFormats && (
                <button
                  type="button"
                  onClick={onSwap}
                  disabled={!canSwap}
                  aria-label="Intercambiar salida a entrada"
                  title="Intercambiar salida a entrada (ASM ↔ BIN ↔ VHDL)"
                  className="eda-btn flex h-7 items-center gap-1 px-2 text-xs disabled:opacity-45 md:hidden"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}

              <button
                type="button"
                onClick={onClear}
                aria-label="Limpiar editor"
                title="Limpiar editor"
                className="eda-btn flex h-7 w-7 items-center justify-center p-0"
              >
                <Trash2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
              </button>
            </div>
          </div>

          <div className="eda-oled-screen min-h-0 flex-1 overflow-hidden">
            <CodeEditor
              value={sourceCode}
              onChange={onSourceChange}
              language={detectedLang}
              highlights={inputHighlights}
              scrollToLine={jumpTarget}
              onCtrlEnter={onCompile}
              onLineClick={handleInputLineClick}
            />
          </div>
        </section>

        {/* Puente central dedicado ⇄ para intercambio bidireccional ASM ↔ BIN ↔ VHDL (sin oclusión) */}
        {isaMeta.supportsBitFormats && (
          <div className="hidden items-center justify-center md:flex">
            <div
              className="rounded-full border p-1"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-well)',
              }}
            >
              <button
                type="button"
                onClick={onSwap}
                disabled={!canSwap}
                title="Intercambiar bidireccionalmente (ASM ↔ BIN ↔ VHDL)"
                aria-label="Intercambiar entrada y salida"
                className="flex h-8 w-8 items-center justify-center rounded-full border transition-[transform,border-color,box-shadow,background-color] duration-[160ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:[transform:translateY(-2px)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--bg-hover)] active:[transform:scale(0.94)] disabled:pointer-events-none disabled:opacity-45 motion-reduce:transition-none motion-reduce:transform-none"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: canSwap ? 'var(--border-active)' : 'var(--border-strong)',
                  color: canSwap ? 'var(--accent)' : 'var(--text-muted)',
                  boxShadow: 'var(--shadow-key)',
                }}
              >
                <ArrowLeftRight className="h-4 w-4 shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* Panel Salida */}
        <section className="eda-panel flex min-h-[210px] min-w-0 flex-col overflow-hidden md:min-h-0">
          <div
            className="eda-rail flex min-w-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="font-mono-tech crt-glow-text truncate text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-primary)' }}
              >
                Salida · {isaMeta.shortBadge}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isaMeta.supportsBitFormats && (
                <select
                  aria-label="Formato de salida"
                  value={toFormat}
                  onChange={(e) => onToFormatChange(e.target.value as OutputFormat)}
                  className="eda-select h-7 px-2 text-xs"
                >
                  <option value="asm">Ensamblador RV32I</option>
                  <option value="bin">Binario (Hex / 32b / Bytes)</option>
                  <option value="vhdl">VHDL (ROM Active-HDL)</option>
                </select>
              )}

              <button
                type="button"
                onClick={handleCopy}
                disabled={!outputText}
                className="eda-btn flex h-7 min-w-[92px] items-center justify-center gap-1.5 px-2.5 text-xs font-medium disabled:opacity-45"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-ok)' }} />
                ) : (
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={!outputText}
                className="eda-btn flex h-7 items-center gap-1.5 px-2.5 text-xs font-medium disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {!isaMeta.supportsBitFormats
                    ? isaMeta.extension
                    : toFormat === 'vhdl'
                      ? '.vhd'
                      : toFormat === 'bin'
                        ? '.hex'
                        : '.s'}
                </span>
              </button>

              {onOpenInSimulator && isa === 'rv32i_utm' && result?.program && (
                <button
                  type="button"
                  onClick={onOpenInSimulator}
                  className="eda-btn flex h-7 items-center gap-1.5 px-2.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--stage-mem-bg)',
                    borderColor: 'var(--stage-mem-border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Cpu className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--stage-mem)' }} />
                  <span>Simular</span>
                </button>
              )}
            </div>
          </div>

          {/* Sub-barra integrada con opciones de exportación */}
          {isaMeta.supportsBitFormats && (
            <div
              className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b px-3 py-1.5 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {toFormat === 'bin' && (
                <label className="flex items-center gap-2">
                  <span className="font-mono-tech text-xs uppercase" style={{ color: 'var(--text-muted)' }}>
                    Formato
                  </span>
                  <select
                    value={binFormat}
                    onChange={(e) => onBinFormatChange(e.target.value as BinOutputFormat)}
                    className="eda-select h-7 px-2 text-xs"
                  >
                    <option value="hex">Hexadecimal (32b)</option>
                    <option value="bin">Binario puro (32b)</option>
                    <option value="bytes">Bytes (little-endian)</option>
                  </select>
                </label>
              )}

              {toFormat === 'vhdl' && (
                <>
                  <label className="flex items-center gap-2">
                    <span className="font-mono-tech text-xs uppercase" style={{ color: 'var(--text-muted)' }}>
                      Entidad
                    </span>
                    <select
                      value={vhdlProfile}
                      onChange={(e) => onVhdlProfileChange(e.target.value as VhdlProfile)}
                      className="eda-select h-7 px-2 text-xs"
                    >
                      <option value="instruction_memory">Instruction_Memory (a, do)</option>
                      <option value="memoria_instrucciones">MemoriaInstrucciones (ad, instr)</option>
                    </select>
                  </label>

                  <label className="flex items-center gap-2">
                    <span className="font-mono-tech text-xs uppercase" style={{ color: 'var(--text-muted)' }}>
                      DEPTH
                    </span>
                    <select
                      value={vhdlDepth}
                      onChange={(e) => onVhdlDepthChange(Number(e.target.value))}
                      className="eda-select font-mono-tech h-7 px-2 text-xs"
                    >
                      <option value={1024}>1024</option>
                      <option value={256}>256</option>
                    </select>
                  </label>
                </>
              )}

              {toFormat === 'asm' && isa === 'rv32i_std' && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={bonito}
                    onChange={(e) => onBonitoChange(e.target.checked)}
                    className="h-3.5 w-3.5"
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  <span>Pseudo-instrucciones</span>
                </label>
              )}

              <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={withComments}
                  onChange={(e) => onWithCommentsChange(e.target.checked)}
                  className="h-3.5 w-3.5"
                  style={{ accentColor: 'var(--accent)' }}
                />
                <span>Comentarios</span>
              </label>
            </div>
          )}

          <div className="eda-oled-screen min-h-0 flex-1 overflow-hidden">
            <CodeEditor
              value={outputText}
              language={outputLang}
              readOnly
              onLineClick={handleOutputLineClick}
            />
          </div>
        </section>
      </div>

      {/* Barra compacta de estado / errores */}
      {displayErrorText ? (
        <div
          className="font-mono-tech flex shrink-0 flex-wrap items-center gap-2.5 rounded-md border px-3 py-1.5 text-xs"
          style={{
            backgroundColor: 'var(--signal-flush-bg)',
            borderColor: 'var(--signal-flush-border)',
            color: 'var(--text-primary)',
          }}
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" style={{ color: 'var(--signal-flush)' }} />
          <span className="min-w-0 flex-1 break-words leading-snug">{displayErrorText}</span>
          {showLoadCExample && (
            <button
              type="button"
              onClick={onLoadCExample}
              className="eda-btn-cta ml-auto flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-xs font-semibold"
            >
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
              <span>Cargar ejemplo en C</span>
            </button>
          )}
        </div>
      ) : result ? (
        <div
          className="eda-panel font-mono-tech flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 text-xs"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--signal-ok)' }} />
            OK
          </span>
          <span>
            {result.detectedFrom.toUpperCase()} → {result.actualTo.toUpperCase()}
          </span>
          <span>{result.meta.instructions} instrucciones</span>
          {result.meta.bytes > 0 && (
            <span>
              {result.meta.bytes} B ({result.meta.words} palabras)
            </span>
          )}
          {result.meta.functionCount !== undefined && (
            <span>{result.meta.functionCount} función(es)</span>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2.5">
            {showLoadCExample && (
              <button
                type="button"
                onClick={onLoadCExample}
                className="eda-btn flex h-7 shrink-0 items-center gap-1.5 px-2.5 text-xs font-semibold"
                style={{ borderColor: 'var(--border-active)' }}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>Cargar ejemplo en C</span>
              </button>
            )}
            <span style={{ color: 'var(--text-muted)' }}>
              {result.meta.ms} ms · Ctrl+Enter para compilar
            </span>
          </div>
        </div>
      ) : null}

      {/* Panel inferior: Inspector de Bits (32-bit) + Analizador de Riesgos */}
      {isaMeta.supportsBitFormats && (
        <div className="grid shrink-0 grid-cols-1 gap-2.5 @[840px]:h-[234px] @[840px]:grid-cols-2 @[1440px]:h-[252px]">
          <div className="min-h-[196px] min-w-0 @[840px]:h-full">
            <BitFieldInspector
              instruction={activeInstruction}
              instructions={instructions}
              selectedIndex={clampedInsIdx}
              onSelectIndex={setSelectedInsIdx}
            />
          </div>
          <div className="h-[196px] min-w-0 @[840px]:h-full">
            <HazardPanel
              summary={hazardSummary}
              selectedHazardId={selectedHazard?.id ?? null}
              onSelectHazard={(h) => {
                setSelectedHazard(h);
                if (h.producerIndex >= 0 && h.producerIndex < instructions.length) {
                  setSelectedInsIdx(h.producerIndex);
                }
                const targetLine = h.consumerLine ?? h.producerLine;
                if (targetLine !== undefined) {
                  setJumpTarget({ line: targetLine, nonce: Date.now() });
                }
              }}
              autoNopEnabled={autoNopEnabled}
              onToggleAutoNop={onToggleAutoNop}
            />
          </div>
        </div>
      )}
    </div>
  );
};
