import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Columns2,
  Cpu,
  FileCode2,
  FolderCode,
  Pause,
  Play,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { TargetIsaId } from '../../core/compilerHub';
import { STUDIO_EXAMPLES } from '../../core/examples';
import { CHRISTMAS_TRACKS } from '../../audio/chiptuneSynth';
import { THEMES, ThemeId } from '../../theme/themes';
import { SegmentedControl, SegmentedOption } from '../ui/SegmentedControl';

export type WorkspaceView = 'translator' | 'simulator' | 'split';

const VIEW_OPTIONS: readonly SegmentedOption<WorkspaceView>[] = [
  {
    id: 'translator',
    label: 'Compilador & Traductor',
    shortLabel: 'Compilador',
    title: 'Compilador & Traductor (C / ASM / BIN / VHDL)',
    icon: <FileCode2 className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'simulator',
    label: 'Simulador Datapath',
    shortLabel: 'Simulador',
    title: 'Simulador Datapath RV32I',
    icon: <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />,
  },
  {
    id: 'split',
    label: 'Vista Dividida',
    shortLabel: 'Dividida',
    title: 'Vista Dividida (Compilador + Simulador)',
    icon: <Columns2 className="h-3.5 w-3.5 shrink-0" />,
  },
];

const GARLAND_COLORS = ['#F5C451', '#E11D48', '#34D399', '#38BDF8'] as const;
const GARLAND_BULBS = Array.from({ length: 20 }, (_, i) => ({
  id: i,
  color: GARLAND_COLORS[i % GARLAND_COLORS.length],
  delay: `${(i % 5) * 0.45}s`,
}));

interface Props {
  isa: TargetIsaId;
  onIsaChange: (isa: TargetIsaId) => void;
  selectedExampleId: string;
  onSelectExample: (exampleId: string) => void;
  view: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
  onOpenGuide: () => void;
  audioPlaying: boolean;
  onToggleAudio: () => void;
  audioTrackIdx: number;
  onNextTrack: () => void;
  audioVolume: number;
  onAudioVolumeChange: (v: number) => void;
}

export const Header: React.FC<Props> = ({
  isa,
  onIsaChange,
  selectedExampleId,
  onSelectExample,
  view,
  onViewChange,
  theme,
  onThemeChange,
  onOpenGuide,
  audioPlaying,
  onToggleAudio,
  audioTrackIdx,
  onNextTrack,
  audioVolume,
  onAudioVolumeChange,
}) => {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);
  const activeThemeMeta = THEMES.find((t) => t.id === theme) ?? THEMES[0];

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [themeMenuOpen]);

  return (
    <header className="eda-rail relative z-30 flex h-12 w-full min-w-0 shrink-0 flex-nowrap items-center gap-1.5 border-b px-2.5">
      {/* Marca técnica de instrumento */}
      <div className="flex shrink-0 items-center gap-2 pr-1">
        <div
          className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--border-active)',
            color: 'var(--accent)',
            boxShadow: 'var(--shadow-well)',
          }}
        >
          <Cpu className="h-4 w-4" />
          <span
            aria-hidden="true"
            className="eda-led absolute -right-0.5 -top-0.5 h-2 w-2"
            style={{
              backgroundColor: 'var(--signal-ok)',
              color: 'var(--signal-ok)',
            }}
          />
        </div>
        <div className="flex items-baseline gap-1.5">
          <span
            className="crt-glow-text whitespace-nowrap text-[13px] font-bold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            UTM · RV32I Studio
          </span>
        </div>
      </div>

      <div className="h-5 w-px shrink-0" style={{ backgroundColor: 'var(--border-subtle)' }} />

      {/* Selector de ISA */}
      <div className="flex shrink-0 items-center gap-1.5">
        <label
          htmlFor="isa-selector"
          className="font-mono-tech text-xs font-semibold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          ISA
        </label>
        <select
          id="isa-selector"
          value={isa}
          onChange={(e) => onIsaChange(e.target.value as TargetIsaId)}
          className="eda-select h-7 w-[142px] truncate px-2 text-xs font-medium 2xl:w-[202px]"
          title="Seleccionar arquitectura objetivo (Mini-C, Multi-C o RV32I Directo)"
        >
          <optgroup label="Mini-C &amp; RV32I Directo (UTM)">
            <option value="rv32i_utm">Mini-C · RV32I Directo</option>
          </optgroup>
          <optgroup label="Multi-C: RV32I / ARM32 / MIPS32 / x86-32">
            <option value="rv32i_std">Multi-C · RV32I Estándar</option>
            <option value="arm32">Multi-C · ARM32 / ARMv7</option>
            <option value="mips32">Multi-C · MIPS32</option>
            <option value="x86_32">Multi-C · x86-32 (NASM)</option>
          </optgroup>
        </select>
      </div>

      <div className="min-w-1 flex-1" />

      {/* Control segmentado de vistas */}
      <SegmentedControl
        options={VIEW_OPTIONS}
        value={view}
        onChange={onViewChange}
        ariaLabel="Modo de vista"
        size="md"
      />

      <div className="min-w-1 flex-1" />

      {/* Selector de Ejemplos */}
      <div className="flex min-w-0 shrink items-center gap-1">
        <FolderCode className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <select
          id="example-selector"
          aria-label="Ejemplos"
          title="Cargar programa de ejemplo"
          value={selectedExampleId}
          onChange={(e) => onSelectExample(e.target.value)}
          className="eda-select h-7 w-[124px] truncate px-2 text-xs font-medium 2xl:w-[208px]"
        >
          <option value="">Ejemplos…</option>
          {STUDIO_EXAMPLES.map((ex) => (
            <option key={ex.id} value={ex.id}>
              {ex.label}
            </option>
          ))}
        </select>
      </div>

      {/* Selector Visual de Tema con muestras de color (swatches) */}
      <div ref={themeMenuRef} className="relative shrink-0">
        <button
          id="theme-selector"
          type="button"
          aria-haspopup="listbox"
          aria-expanded={themeMenuOpen}
          aria-label={`Tema visual: ${activeThemeMeta.label}`}
          title="Cambiar tema visual del instrumento"
          onClick={() => setThemeMenuOpen((o) => !o)}
          className="eda-select flex h-7 cursor-pointer items-center gap-1.5 px-2 text-xs font-medium"
        >
          <span className="flex shrink-0 items-center -space-x-1" aria-hidden="true">
            {activeThemeMeta.swatches.map((hex, i) => (
              <span
                key={i}
                className="h-3 w-3 rounded-full border"
                style={{
                  backgroundColor: hex,
                  borderColor: 'var(--bg-surface)',
                }}
              />
            ))}
          </span>
          <span className="max-w-[92px] truncate 2xl:hidden">{activeThemeMeta.shortLabel}</span>
          <span className="hidden max-w-[148px] truncate 2xl:inline">{activeThemeMeta.label}</span>
          <ChevronDown
            className="h-3.5 w-3.5 shrink-0"
            style={{
              color: 'var(--text-muted)',
              transform: themeMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 160ms var(--ease-out)',
            }}
          />
        </button>

        {themeMenuOpen && (
          <div
            role="listbox"
            aria-label="Temas visuales"
            className="eda-panel eda-modal-enter absolute right-0 top-[calc(100%+6px)] z-50 w-[290px] overflow-hidden p-1.5"
            style={{ borderColor: 'var(--border-strong)' }}
          >
            <div
              className="font-mono-tech flex items-center justify-between px-2 py-1 text-xs font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>Atmósfera de Laboratorio</span>
              <span>4 Temas</span>
            </div>
            <div className="mt-1 space-y-1">
              {THEMES.map((t) => {
                const selected = t.id === theme;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onThemeChange(t.id);
                      setThemeMenuOpen(false);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-[background-color,border-color] duration-[140ms] ease-[cubic-bezier(0.23,1,0.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                      borderColor: selected ? 'var(--border-active)' : 'transparent',
                    }}
                  >
                    {/* Muestra de 3 swatches en pastilla tipo instrumento */}
                    <span
                      aria-hidden="true"
                      className="flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1"
                      style={{
                        backgroundColor: t.swatches[0],
                        borderColor: 'rgba(148, 163, 184, 0.28)',
                      }}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{
                          backgroundColor: t.swatches[1],
                          boxShadow: `0 0 6px ${t.swatches[1]}`,
                        }}
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: t.swatches[2] }}
                      />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {t.label}
                      </div>
                      <div className="truncate text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {t.tagline}
                      </div>
                    </div>

                    {selected && (
                      <span
                        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: 'var(--accent)',
                          color: 'var(--accent-fg)',
                        }}
                      >
                        <Check className="h-3 w-3" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Consola 8-bit Navidad (apagada por defecto, invitadora con mini ecualizador animado) */}
      {theme === 'christmas' && (
        <div
          className="eda-well flex h-7 shrink-0 items-center gap-1.5 px-1.5 text-xs"
          style={{
            borderColor: audioPlaying ? 'var(--accent)' : 'var(--border-strong)',
            boxShadow: audioPlaying
              ? 'var(--shadow-well), 0 0 10px rgba(245, 196, 81, 0.22)'
              : 'var(--shadow-well)',
            color: 'var(--text-primary)',
          }}
          title={`Sintetizador Navideño 8-bit: ${CHRISTMAS_TRACKS[audioTrackIdx].name}`}
        >
          <button
            type="button"
            onClick={onToggleAudio}
            className="eda-btn-cta flex h-5 cursor-pointer items-center gap-1.5 px-2 text-xs font-bold"
            title={audioPlaying ? 'Pausar villancico 8-bit' : 'Reproducir villancico 8-bit'}
            aria-label={audioPlaying ? 'Pausar villancico 8-bit' : 'Reproducir villancico 8-bit'}
          >
            {audioPlaying ? <Pause className="h-3 w-3 shrink-0" /> : <Play className="h-3 w-3 shrink-0" />}
            <span className="font-mono-tech hidden xl:inline">8-BIT</span>
          </button>

          {/* Mini ecualizador animado */}
          <span
            aria-hidden="true"
            className="flex h-3.5 items-end gap-[2px] px-0.5"
            title={audioPlaying ? 'Sintetizador activo' : 'Sintetizador en espera'}
          >
            {[0, 1, 2, 3].map((barIdx) => (
              <span
                key={barIdx}
                className={`xmas-eq-bar w-[2.5px] rounded-full ${
                  audioPlaying ? 'xmas-eq-bar-playing' : ''
                }`}
                style={{
                  height: audioPlaying ? '12px' : `${5 + (barIdx % 2) * 3}px`,
                  backgroundColor: audioPlaying ? 'var(--accent)' : 'var(--text-muted)',
                  opacity: audioPlaying ? 1 : 0.65,
                  animationDelay: `${barIdx * 130}ms`,
                  animationDuration: `${520 + barIdx * 95}ms`,
                }}
              />
            ))}
          </span>

          <button
            type="button"
            onClick={onNextTrack}
            className="eda-keycap flex h-5 w-5 cursor-pointer items-center justify-center p-0"
            title={`Siguiente melodía (${CHRISTMAS_TRACKS[audioTrackIdx].name})`}
            aria-label="Siguiente melodía"
          >
            <SkipForward className="h-3 w-3" />
          </button>

          <span
            className="font-mono-tech hidden max-w-[104px] truncate text-xs 2xl:inline"
            style={{ color: audioPlaying ? 'var(--accent)' : 'var(--text-secondary)' }}
          >
            {CHRISTMAS_TRACKS[audioTrackIdx].name}
          </span>

          {audioVolume === 0 ? (
            <VolumeX className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          ) : (
            <Volume2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          )}
          <input
            type="range"
            min={0}
            max={0.4}
            step={0.02}
            value={audioVolume}
            onChange={(e) => onAudioVolumeChange(parseFloat(e.target.value))}
            className="h-1 w-9 cursor-pointer"
            style={{ accentColor: 'var(--accent)' }}
            aria-label="Volumen chiptune"
          />
        </div>
      )}

      {/* Botón Guía / Emuladores */}
      <button
        type="button"
        onClick={onOpenGuide}
        className="eda-btn flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium"
      >
        {theme === 'christmas' ? (
          <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
        ) : (
          <BookOpen className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
        )}
        <span className="hidden xl:inline">Guía / Emuladores</span>
        <span className="xl:hidden">Guía</span>
      </button>

      {/* Guirnalda fina de luces navideñas en el borde inferior del encabezado */}
      {theme === 'christmas' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -bottom-[4px] z-20 flex items-center justify-around px-6"
        >
          <span
            className="absolute inset-x-0 top-[3px] h-px"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(245, 196, 81, 0.35) 15%, rgba(52, 211, 153, 0.35) 50%, rgba(245, 196, 81, 0.35) 85%, transparent 100%)',
            }}
          />
          {GARLAND_BULBS.map((bulb) => (
            <span
              key={bulb.id}
              className="xmas-bulb relative h-[6px] w-[6px] rounded-full"
              style={{
                backgroundColor: bulb.color,
                boxShadow: `0 0 8px ${bulb.color}, 0 0 2px #FFFFFF`,
                animationDelay: bulb.delay,
              }}
            />
          ))}
        </div>
      )}
    </header>
  );
};
