import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  shortLabel?: string; // shown below 2xl breakpoint when provided
  title?: string;
  icon?: React.ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  size?: 'sm' | 'md';
  className?: string;
}

interface ThumbRect {
  left: number;
  width: number;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className = '',
}: SegmentedControlProps<T>) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [thumb, setThumb] = useState<ThumbRect>({ left: 0, width: 0 });
  const [ready, setReady] = useState(false);

  const optionKey = options.map((o) => `${o.id}:${o.label}:${o.shortLabel ?? ''}`).join('|');

  const measure = useCallback(() => {
    const activeBtn = btnRefs.current.get(value);
    if (!activeBtn) return;
    const nextLeft = activeBtn.offsetLeft;
    const nextWidth = activeBtn.offsetWidth;
    setThumb((prev) =>
      prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth },
    );
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, optionKey, size]);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      measure();
      setReady(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [measure]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const ro = new ResizeObserver(() => {
      measure();
    });
    ro.observe(track);
    for (const btn of btnRefs.current.values()) {
      ro.observe(btn);
    }

    let active = true;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (active) measure();
      });
    }

    return () => {
      active = false;
      ro.disconnect();
    };
  }, [measure, optionKey]);

  const sizeButtonCls = size === 'sm' ? 'h-[20px] px-2 gap-1' : 'h-[22px] px-2.5 gap-1.5';

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={`eda-well relative inline-flex shrink-0 items-center gap-0.5 p-0.5 ${className}`}
    >
      <span
        aria-hidden="true"
        className="eda-seg-thumb pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-[4px]"
        style={{
          width: `${thumb.width}px`,
          transform: `translateX(${thumb.left}px)`,
          opacity: thumb.width > 0 ? 1 : 0,
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border-active)',
          boxShadow: 'var(--shadow-key)',
          transition: ready
            ? 'transform 180ms var(--ease-out), width 180ms var(--ease-out)'
            : 'none',
        }}
      />

      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              if (el) {
                btnRefs.current.set(opt.id, el);
              } else {
                btnRefs.current.delete(opt.id);
              }
            }}
            type="button"
            role="tab"
            aria-selected={active}
            title={opt.title ?? opt.label}
            onClick={() => onChange(opt.id)}
            className={`eda-seg-btn relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap rounded-[4px] text-xs font-medium ${sizeButtonCls}`}
          >
            {opt.icon && (
              <span
                className="flex shrink-0 items-center"
                style={{ color: active ? 'var(--accent)' : 'var(--text-muted)' }}
              >
                {opt.icon}
              </span>
            )}
            {opt.shortLabel ? (
              <>
                <span className="2xl:hidden">{opt.shortLabel}</span>
                <span className="hidden 2xl:inline">{opt.label}</span>
              </>
            ) : (
              <span>{opt.label}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
