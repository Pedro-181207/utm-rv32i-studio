import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChiptunePlayer } from './audio/chiptuneSynth';
import { Header, WorkspaceView } from './components/layout/Header';
import { GuideModal } from './components/modals/GuideModal';
import { SimulatorPane } from './components/simulator/SimulatorPane';
import { ThemeEffects } from './components/theme/ThemeEffects';
import { TranslatorPane } from './components/translator/TranslatorPane';
import { analyzeHazards, insertAutoNops } from './core/analyzer/hazardAnalyzer';
import {
  compileOrTranslate,
  CompileResult,
  detectInputFormat,
  InputFormat,
  ISA_OPTIONS,
  OutputFormat,
  TargetIsaId,
} from './core/compilerHub';
import { CompilerError } from './core/errors';
import { STUDIO_EXAMPLES } from './core/examples';
import { Program } from './core/ir';
import { RV32I_ISA } from './core/isa/rv32iSpec';
import { emitAsm } from './core/rv32i/asmBackend';
import { BinOutputFormat, emitBin } from './core/rv32i/binBackend';
import { emitVhdl, VhdlProfile } from './core/rv32i/vhdlBackend';
import { ThemeId } from './theme/themes';

function normalizeUiErrorText(message: string): string {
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

export const App: React.FC = () => {
  const defaultExample = STUDIO_EXAMPLES[0]; // Fibonacci 10 términos
  const [isa, setIsa] = useState<TargetIsaId>('rv32i_utm');
  const [selectedExampleId, setSelectedExampleId] = useState<string>(defaultExample.id);
  const [view, setView] = useState<WorkspaceView>('translator');
  const [theme, setTheme] = useState<ThemeId>('dark');
  const [guideOpen, setGuideOpen] = useState(false);

  const [sourceCode, setSourceCode] = useState<string>(defaultExample.code);
  const [fromFormat, setFromFormat] = useState<InputFormat>('auto');
  const [toFormat, setToFormat] = useState<OutputFormat>('vhdl');
  const [binFormat, setBinFormat] = useState<BinOutputFormat>('hex');
  const [vhdlProfile, setVhdlProfile] = useState<VhdlProfile>('instruction_memory');
  const [vhdlDepth, setVhdlDepth] = useState<number>(1024);
  const [withComments, setWithComments] = useState<boolean>(true);
  const [bonito, setBonito] = useState<boolean>(false);
  const [autoNopEnabled, setAutoNopEnabled] = useState<boolean>(false);

  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [errorLine, setErrorLine] = useState<number | null>(null);
  const [activePcs, setActivePcs] = useState<number[]>([]);

  // Audio chiptune para tema Navidad (apagado por defecto)
  const playerRef = useRef<ChiptunePlayer | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTrackIdx, setAudioTrackIdx] = useState(0);
  const [audioVolume, setAudioVolume] = useState(0.15);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme !== 'christmas' && playerRef.current) {
      playerRef.current.stop();
      setAudioPlaying(false);
    }
  }, [theme]);

  const runCompile = useCallback(
    (
      nextCode = sourceCode,
      nextIsa = isa,
      nextFrom = fromFormat,
      nextTo = toFormat,
      nextBinFmt = binFormat,
      nextVhdlProf = vhdlProfile,
      nextDepth = vhdlDepth,
      nextComments = withComments,
      nextBonito = bonito,
      nextAutoNop = autoNopEnabled,
    ) => {
      try {
        const res = compileOrTranslate(nextCode, {
          isa: nextIsa,
          from: nextFrom,
          to: nextTo,
          binFormat: nextBinFmt,
          vhdlProfile: nextVhdlProf,
          vhdlDepth: nextDepth,
          withComments: nextComments,
          bonito: nextBonito,
        });

        if (nextAutoNop && res.program && nextIsa === 'rv32i_utm') {
          const nopProg = insertAutoNops(res.program, RV32I_ISA);
          let output = res.output;
          if (nextTo === 'asm') {
            output = emitAsm(nopProg, RV32I_ISA, { bonito: false, withComments: nextComments });
          } else if (nextTo === 'bin') {
            output = emitBin(nopProg, { format: nextBinFmt });
          } else {
            output = emitVhdl(nopProg, RV32I_ISA, {
              profile: nextVhdlProf,
              depth: nextDepth,
              withComments: nextComments,
            });
          }
          res.program = nopProg;
          res.output = output;
          res.meta.instructions = nopProg.instructions.length;
        }

        setCompileResult(res);
        setErrorText(null);
        setErrorLine(null);
      } catch (err) {
        if (err instanceof CompilerError) {
          setErrorText(normalizeUiErrorText(err.message));
          setErrorLine(err.origin?.line ?? null);
        } else {
          setErrorText(normalizeUiErrorText((err as Error).message || 'Error inesperado'));
          setErrorLine(null);
        }
        setCompileResult(null);
      }
    },
    [
      sourceCode,
      isa,
      fromFormat,
      toFormat,
      binFormat,
      vhdlProfile,
      vhdlDepth,
      withComments,
      bonito,
      autoNopEnabled,
    ],
  );

  // Compilación inicial y reactiva al cambiar opciones de salida
  useEffect(() => {
    runCompile();
  }, [isa, toFormat, binFormat, vhdlProfile, vhdlDepth, withComments, bonito, autoNopEnabled]);

  const handleSelectExample = (exampleId: string) => {
    setSelectedExampleId(exampleId);
    const ex = STUDIO_EXAMPLES.find((e) => e.id === exampleId);
    if (!ex) return;
    setSourceCode(ex.code);
    setFromFormat('auto');
    const nextIsa = ex.recommendedIsa;
    setIsa(nextIsa);
    const nextTo = ISA_OPTIONS.find((o) => o.id === nextIsa)?.supportsBitFormats ? toFormat : 'asm';
    runCompile(ex.code, nextIsa, 'auto', nextTo);
  };

  const handleLoadCExample = () => {
    const targetId = isa === 'rv32i_utm' ? 'collatz_c' : 'multi_isa_c';
    const ex = STUDIO_EXAMPLES.find((e) => e.id === targetId);
    if (!ex) return;
    const meta = ISA_OPTIONS.find((o) => o.id === isa);
    const nextTo: OutputFormat = meta?.supportsBitFormats ? toFormat : 'asm';
    setSelectedExampleId(ex.id);
    setSourceCode(ex.code);
    setFromFormat('c');
    if (!meta?.supportsBitFormats) {
      setToFormat('asm');
    }
    runCompile(ex.code, isa, 'c', nextTo);
  };

  const handleIsaChange = (nextIsa: TargetIsaId) => {
    setIsa(nextIsa);
    const meta = ISA_OPTIONS.find((o) => o.id === nextIsa)!;
    const nextTo = meta.supportsBitFormats ? toFormat : 'asm';
    if (!meta.supportsBitFormats) {
      setToFormat('asm');
    }
    runCompile(sourceCode, nextIsa, fromFormat, nextTo);
  };

  const handleSwap = () => {
    if (!compileResult || !compileResult.output.trim()) return;
    const prevFrom = fromFormat === 'auto' ? detectInputFormat(sourceCode) : fromFormat;
    const prevTo = compileResult.actualTo;
    if (prevFrom === 'c') return;

    const newSource = compileResult.output;
    const newFrom: InputFormat = prevTo;
    const newTo: OutputFormat = prevFrom;
    setSourceCode(newSource);
    setFromFormat(newFrom);
    setToFormat(newTo);
    runCompile(newSource, isa, newFrom, newTo);
  };

  const handleClear = () => {
    setSelectedExampleId('');
    setSourceCode('');
    setCompileResult(null);
    setErrorText(null);
    setErrorLine(null);
  };

  const activeProgram: Program | null = compileResult?.program ?? null;

  const activeSourceLines = useMemo(() => {
    if (!activeProgram || activePcs.length === 0) return [];
    const pcSet = new Set(activePcs);
    const lines: number[] = [];
    for (const ins of activeProgram.instructions) {
      if (pcSet.has(ins.address) && ins.sourceLine !== undefined) {
        lines.push(ins.sourceLine);
      }
    }
    return lines;
  }, [activeProgram, activePcs]);

  const hazardSummary = useMemo(() => {
    if (!activeProgram) return null;
    return analyzeHazards(activeProgram);
  }, [activeProgram]);

  // Control Chiptune
  const getPlayer = () => {
    if (!playerRef.current) {
      playerRef.current = new ChiptunePlayer();
      playerRef.current.setVolume(audioVolume);
    }
    return playerRef.current;
  };

  const handleToggleAudio = () => {
    const p = getPlayer();
    if (audioPlaying) {
      p.stop();
      setAudioPlaying(false);
    } else {
      p.start();
      setAudioPlaying(true);
    }
  };

  const handleNextTrack = () => {
    const nextIdx = (audioTrackIdx + 1) % 3;
    setAudioTrackIdx(nextIdx);
    getPlayer().setTrack(nextIdx);
  };

  const handleVolumeChange = (v: number) => {
    setAudioVolume(v);
    getPlayer().setVolume(v);
  };

  return (
    <div
      className="flex h-screen w-screen min-w-0 flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <ThemeEffects theme={theme} />

      <Header
        isa={isa}
        onIsaChange={handleIsaChange}
        selectedExampleId={selectedExampleId}
        onSelectExample={handleSelectExample}
        view={view}
        onViewChange={setView}
        theme={theme}
        onThemeChange={setTheme}
        onOpenGuide={() => setGuideOpen(true)}
        audioPlaying={audioPlaying}
        onToggleAudio={handleToggleAudio}
        audioTrackIdx={audioTrackIdx}
        onNextTrack={handleNextTrack}
        audioVolume={audioVolume}
        onAudioVolumeChange={handleVolumeChange}
      />

      <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {view === 'translator' && (
          <div className="h-full min-h-0 w-full min-w-0 overflow-hidden">
            <TranslatorPane
              isa={isa}
              sourceCode={sourceCode}
              onSourceChange={setSourceCode}
              fromFormat={fromFormat}
              onFromFormatChange={setFromFormat}
              toFormat={toFormat}
              onToFormatChange={setToFormat}
              binFormat={binFormat}
              onBinFormatChange={setBinFormat}
              vhdlProfile={vhdlProfile}
              onVhdlProfileChange={setVhdlProfile}
              vhdlDepth={vhdlDepth}
              onVhdlDepthChange={setVhdlDepth}
              withComments={withComments}
              onWithCommentsChange={setWithComments}
              bonito={bonito}
              onBonitoChange={setBonito}
              autoNopEnabled={autoNopEnabled}
              onToggleAutoNop={setAutoNopEnabled}
              result={compileResult}
              errorText={errorText}
              errorLine={errorLine}
              hazardSummary={hazardSummary}
              onCompile={() => runCompile()}
              onSwap={handleSwap}
              onClear={handleClear}
              onLoadCExample={handleLoadCExample}
              onOpenInSimulator={() => setView('simulator')}
            />
          </div>
        )}

        {view === 'simulator' && (
          <div className="h-full min-h-0 w-full min-w-0 overflow-hidden">
            <SimulatorPane program={activeProgram} />
          </div>
        )}

        {view === 'split' && (
          <div className="grid h-full min-h-0 w-full min-w-0 grid-cols-1 overflow-hidden xl:grid-cols-[minmax(380px,40%)_minmax(0,60%)]">
            <div
              className="min-h-0 min-w-0 overflow-hidden border-b xl:border-b-0 xl:border-r"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <TranslatorPane
                isa={isa}
                sourceCode={sourceCode}
                onSourceChange={setSourceCode}
                fromFormat={fromFormat}
                onFromFormatChange={setFromFormat}
                toFormat={toFormat}
                onToFormatChange={setToFormat}
                binFormat={binFormat}
                onBinFormatChange={setBinFormat}
                vhdlProfile={vhdlProfile}
                onVhdlProfileChange={setVhdlProfile}
                vhdlDepth={vhdlDepth}
                onVhdlDepthChange={setVhdlDepth}
                withComments={withComments}
                onWithCommentsChange={setWithComments}
                bonito={bonito}
                onBonitoChange={setBonito}
                autoNopEnabled={autoNopEnabled}
                onToggleAutoNop={setAutoNopEnabled}
                result={compileResult}
                errorText={errorText}
                errorLine={errorLine}
                activeLines={activeSourceLines}
                hazardSummary={hazardSummary}
                onCompile={() => runCompile()}
                onSwap={handleSwap}
                onClear={handleClear}
                onLoadCExample={handleLoadCExample}
              />
            </div>
            <div className="min-h-0 min-w-0 overflow-hidden">
              <SimulatorPane program={activeProgram} onActivePcChange={setActivePcs} compact />
            </div>
          </div>
        )}
      </main>

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
};

export default App;
