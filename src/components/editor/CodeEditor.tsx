import React, { useEffect, useMemo, useRef } from 'react';
import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorLang, getLanguageExtension } from './languages';

export interface HighlightLineSpec {
  line: number; // 1-based
  kind: 'active' | 'error' | 'hazard-prod' | 'hazard-cons';
}

export interface ScrollTargetSpec {
  line: number; // 1-based
  nonce: number;
}

interface Props {
  value: string;
  onChange?: (val: string) => void;
  language: EditorLang;
  readOnly?: boolean;
  highlights?: HighlightLineSpec[];
  scrollToLine?: ScrollTargetSpec | null;
  onCtrlEnter?: () => void;
  onLineClick?: (lineNumber: number, lineText: string) => void;
  placeholder?: string;
}

const setHighlightsEffect = StateEffect.define<HighlightLineSpec[]>();

const lineHighlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setHighlightsEffect)) {
        const builder = new RangeSetBuilder<Decoration>();
        const doc = tr.state.doc;
        const sorted = [...effect.value]
          .filter((h) => h.line >= 1 && h.line <= doc.lines)
          .sort((a, b) => a.line - b.line);
        const seen = new Set<number>();
        for (const h of sorted) {
          if (seen.has(h.line)) continue;
          seen.add(h.line);
          const lineInfo = doc.line(h.line);
          const cls =
            h.kind === 'error'
              ? 'cm-line-error'
              : h.kind === 'active'
                ? 'cm-line-active'
                : h.kind === 'hazard-prod'
                  ? 'cm-line-hazard-prod'
                  : 'cm-line-hazard-cons';
          builder.add(lineInfo.from, lineInfo.from, Decoration.line({ class: cls }));
        }
        return builder.finish();
      }
    }
    return decos.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const CodeEditor: React.FC<Props> = ({
  value,
  onChange,
  language,
  readOnly = false,
  highlights = [],
  scrollToLine = null,
  onCtrlEnter,
  onLineClick,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onCtrlEnterRef = useRef(onCtrlEnter);
  const onLineClickRef = useRef(onLineClick);

  onChangeRef.current = onChange;
  onCtrlEnterRef.current = onCtrlEnter;
  onLineClickRef.current = onLineClick;

  const baseTheme = useMemo(
    () =>
      EditorView.theme({
        '&': {
          height: '100%',
          backgroundColor: 'var(--scope-bg)',
          color: 'var(--scope-text)',
          fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
          fontSize: '12.5px',
          fontVariantNumeric: 'tabular-nums',
        },
        '&.cm-focused': {
          outline: 'none',
        },
        '.cm-scroller': {
          overflow: 'auto',
          fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
          fontSize: '12.5px',
          fontVariantNumeric: 'tabular-nums',
          lineHeight: '1.58',
        },
        '.cm-content': {
          padding: '8px 0',
          caretColor: 'var(--scope-accent)',
        },
        '.cm-gutters': {
          backgroundColor: 'var(--scope-surface)',
          color: 'var(--scope-text-muted)',
          borderRight: '1px solid var(--scope-border)',
          minWidth: '44px',
          fontSize: '12px',
          fontVariantNumeric: 'tabular-nums',
        },
        '.cm-lineNumbers .cm-gutterElement': {
          padding: '0 8px 0 6px',
        },
        '.cm-activeLineGutter': {
          backgroundColor: 'var(--scope-elevated)',
          color: 'var(--scope-text)',
        },
        '.cm-activeLine': {
          backgroundColor: 'rgba(148, 163, 184, 0.08)',
        },
        '.cm-cursor': {
          borderLeftColor: 'var(--scope-accent)',
        },
        '.cm-selectionBackground, ::selection': {
          backgroundColor: 'var(--scope-accent-soft) !important',
        },
        '.cm-line-error': {
          backgroundColor: 'var(--scope-signal-flush-bg) !important',
          boxShadow: 'inset 3px 0 0 var(--scope-signal-flush)',
        },
        '.cm-line-active': {
          backgroundColor: 'rgba(34, 211, 238, 0.16) !important',
          boxShadow: 'inset 3px 0 0 var(--scope-stage-mem)',
        },
        '.cm-line-hazard-prod': {
          backgroundColor: 'var(--scope-signal-fwd-bg) !important',
          boxShadow: 'inset 3px 0 0 var(--scope-signal-fwd)',
        },
        '.cm-line-hazard-cons': {
          backgroundColor: 'var(--scope-signal-stall-bg) !important',
          boxShadow: 'inset 3px 0 0 var(--scope-signal-stall)',
        },
      }),
    [],
  );

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const extensions = [
      lineNumbers(),
      history(),
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            onCtrlEnterRef.current?.();
            return true;
          },
        },
        ...defaultKeymap,
        ...historyKeymap,
      ]),
      baseTheme,
      lineHighlightField,
      ...getLanguageExtension(language),
      EditorState.readOnly.of(readOnly),
      EditorView.editable.of(!readOnly),
      EditorView.updateListener.of((update) => {
        if (update.docChanged && onChangeRef.current) {
          onChangeRef.current(update.state.doc.toString());
        }
      }),
      EditorView.domEventHandlers({
        click(_event, view) {
          const head = view.state.selection.main.head;
          const line = view.state.doc.lineAt(head);
          onLineClickRef.current?.(line.number, line.text);
        },
      }),
    ];

    const state = EditorState.create({
      doc: value,
      extensions,
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    if (highlights.length > 0) {
      view.dispatch({ effects: setHighlightsEffect.of(highlights) });
    }

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [language, readOnly, baseTheme]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setHighlightsEffect.of(highlights) });
  }, [highlights]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !scrollToLine) return;
    const { line } = scrollToLine;
    if (line < 1 || line > view.state.doc.lines) return;
    const lineInfo = view.state.doc.line(line);
    view.dispatch({
      selection: { anchor: lineInfo.from },
      effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
    });
  }, [scrollToLine]);

  return <div ref={containerRef} className="h-full min-h-0 w-full min-w-0 overflow-hidden" />;
};
