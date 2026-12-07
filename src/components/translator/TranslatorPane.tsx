import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  Play,
  AlertCircle,
  CheckCircle2,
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
import { CodeEditor, HighlightLineSpec } from '../editor/CodeEditor';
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
}) => {
  const [copied, setCopied] = useState(false);
  const [selectedInsIdx, setSelectedInsIdx] = useState(0);
  const [selectedHazard, setSelectedHazard] = useState<StaticHazard | null>(null);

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
    // ASM: intentar emparejar la línea sin etiquetas ni comentarios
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

  return (
    <div className="flex min-h-full flex-col gap-2.5 p-2.5">
      {/* Editores lado a lado */}
      <div className="grid shrink-0 grid-cols-1 gap-2.5 md:grid-cols-2">
        {/* Panel Entrada */}
        <section
          className="flex h-[300px] flex-col overflow-hidden rounded border lg:h-[360px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Entrada
              </span>
              {fromFormat === 'auto' && sourceCode.trim() && (
                <span
                  className="font-mono-tech rounded border px-1.5 py-0.5 text-[10px]"
                  style={{
                    borderColor: 'var(--signal-ok)',
                    color: 'var(--signal-ok)',
                  }}
                >
                  detectado: {detectedLang.toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Formato de entrada"
                value={fromFormat}
                onChange={(e) => onFromFormatChange(e.target.value as InputFormat)}
                className="rounded border px-2 py-0.5 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="auto">Detectar automáticamente</option>
                <option value="c">C / Mini-C</option>
                <option value="asm">Ensamblador</option>
                <option value="bin">Binario (Hex / 32b / Bytes)</option>
                <option value="vhdl">VHDL (ROM)</option>
              </select>
              <button
                type="button"
                onClick={onClear}
                title="Limpiar editor"
                className="rounded border p-1 hover:opacity-80"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1">
            <CodeEditor
              value={sourceCode}
              onChange={onSourceChange}
              language={detectedLang}
              highlights={inputHighlights}
              onCtrlEnter={onCompile}
            />
          </div>
        </section>

        {/* Panel Salida */}
        <section
          className="flex h-[300px] flex-col overflow-hidden rounded border lg:h-[360px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>
                Salida · {isaMeta.shortBadge}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isaMeta.supportsBitFormats && (
                <select
                  aria-label="Formato de salida"
                  value={toFormat}
                  onChange={(e) => onToFormatChange(e.target.value as OutputFormat)}
                  className="rounded border px-2 py-0.5 text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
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
                className="flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {copied ? <Check className="h-3.5 w-3.5" style={{ color: 'var(--signal-ok)' }} /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownload}
                disabled={!outputText}
                className="flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium disabled:opacity-40"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  Descargar{' '}
                  {!isaMeta.supportsBitFormats
                    ? isaMeta.extension
                    : toFormat === 'vhdl'
                      ? '.vhd'
                      : toFormat === 'bin'
                        ? '.hex'
                        : '.s'}
                </span>
              </button>
            </div>
          </div>

          <div className="min-h-0 flex-1">
            <CodeEditor
              value={outputText}
              language={outputLang}
              readOnly
              onLineClick={handleOutputLineClick}
            />
          </div>
        </section>
      </div>

      {/* Barra de controles y opciones técnicas */}
      <div
        className="flex flex-wrap items-center gap-2 rounded border px-3 py-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={onCompile}
          className="flex items-center gap-1.5 rounded px-3 py-1 text-xs font-bold transition-opacity hover:opacity-90"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
          }}
        >
          <Play className="h-3.5 w-3.5" />
          <span>Compilar / Traducir (Ctrl+Enter)</span>
        </button>

        {isaMeta.supportsBitFormats && (
          <button
            type="button"
            onClick={onSwap}
            disabled={!canSwap}
            title="Intercambiar salida a entrada (ASM ↔ BIN ↔ VHDL)"
            className="flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Intercambiar</span>
          </button>
        )}

        {onOpenInSimulator && isa === 'rv32i_utm' && result?.program && (
          <button
            type="button"
            onClick={onOpenInSimulator}
            className="flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-medium"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--signal-ok)',
              color: 'var(--signal-ok)',
            }}
          >
            <span>Simular en Datapath</span>
          </button>
        )}

        <div className="flex-1" />

        {/* Opciones de salida RV32I */}
        {isaMeta.supportsBitFormats && (
          <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
            {toFormat === 'bin' && (
              <label className="flex items-center gap-1.5">
                <span>Formato BIN</span>
                <select
                  value={binFormat}
                  onChange={(e) => onBinFormatChange(e.target.value as BinOutputFormat)}
                  className="rounded border px-1.5 py-0.5 text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="hex">Hexadecimal (32b)</option>
                  <option value="bin">Binario puro (32b)</option>
                  <option value="bytes">Bytes (little-endian)</option>
                </select>
              </label>
            )}

            {toFormat === 'vhdl' && (
              <>
                <label className="flex items-center gap-1.5">
                  <span>Perfil VHDL</span>
                  <select
                    value={vhdlProfile}
                    onChange={(e) => onVhdlProfileChange(e.target.value as VhdlProfile)}
                    className="rounded border px-1.5 py-0.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="instruction_memory">Instruction_Memory (a, do)</option>
                    <option value="memoria_instrucciones">MemoriaInstrucciones (ad, instr)</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5">
                  <span>DEPTH</span>
                  <select
                    value={vhdlDepth}
                    onChange={(e) => onVhdlDepthChange(Number(e.target.value))}
                    className="rounded border px-1.5 py-0.5 text-xs outline-none"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value={256}>256</option>
                    <option value={1024}>1024</option>
                  </select>
                </label>
              </>
            )}

            {toFormat === 'asm' && isa === 'rv32i_std' && (
              <label className="flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={bonito}
                  onChange={(e) => onBonitoChange(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Pseudo-instrucciones</span>
              </label>
            )}

            <label className="flex cursor-pointer items-center gap-1">
              <input
                type="checkbox"
                checked={withComments}
                onChange={(e) => onWithCommentsChange(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Comentarios</span>
            </label>
          </div>
        )}
      </div>

      {/* Barra de estado / errores */}
      {errorText ? (
        <div
          className="font-mono-tech flex items-center gap-2 rounded border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            borderColor: 'var(--signal-flush)',
            color: 'var(--signal-flush)',
          }}
          role="alert"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorText}</span>
        </div>
      ) : result ? (
        <div
          className="font-mono-tech flex flex-wrap items-center gap-x-4 gap-y-1 rounded border px-3 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="flex items-center gap-1" style={{ color: 'var(--signal-ok)' }}>
            <CheckCircle2 className="h-3.5 w-3.5" />
            OK
          </span>
          <span>
            {result.detectedFrom.toUpperCase()} → {result.actualTo.toUpperCase()}
          </span>
          <span>{result.meta.instructions} instrucciones</span>
          {result.meta.bytes > 0 && <span>{result.meta.bytes} B ({result.meta.words} palabras)</span>}
          {result.meta.functionCount !== undefined && (
            <span>{result.meta.functionCount} función(es)</span>
          )}
          <span>{result.meta.ms} ms</span>
        </div>
      ) : null}

      {/* Inspector de Bits + Analizador de Riesgos (RV32I) */}
      {isaMeta.supportsBitFormats && (
        <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
          <BitFieldInspector
            instruction={activeInstruction}
            instructions={instructions}
            selectedIndex={clampedInsIdx}
            onSelectIndex={setSelectedInsIdx}
          />
          <HazardPanel
            summary={hazardSummary}
            selectedHazardId={selectedHazard?.id ?? null}
            onSelectHazard={(h) => {
              setSelectedHazard(h);
              if (h.producerIndex >= 0 && h.producerIndex < instructions.length) {
                setSelectedInsIdx(h.producerIndex);
              }
            }}
            autoNopEnabled={autoNopEnabled}
            onToggleAutoNop={onToggleAutoNop}
          />
        </div>
      )}
    </div>
  );
};
