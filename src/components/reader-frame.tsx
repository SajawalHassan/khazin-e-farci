"use client";

import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";

const SIZES = [1.08, 1.2, 1.32, 1.46, 1.6] as const;
const DEFAULT_SIZE = 2;
const STORAGE_KEY = "khazin-reader-size";
const SIZE_EVENT = "khazin-reader-size-change";

let memorySize = DEFAULT_SIZE;

function clampSize(value: number) {
  return Math.min(SIZES.length - 1, Math.max(0, value));
}

function readStoredSize(): number | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 0 && parsed < SIZES.length ? parsed : null;
  } catch {
    return null;
  }
}

function subscribeToSize(onChange: () => void) {
  window.addEventListener(SIZE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SIZE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getSizeSnapshot(): number {
  return readStoredSize() ?? memorySize;
}

function getServerSizeSnapshot(): number {
  return DEFAULT_SIZE;
}

export type ReaderToolbarLabels = {
  readingTools: string;
  textSize: string;
  decreaseText: string;
  increaseText: string;
  translationToggle: string;
  vocabularyToggle: string;
};

type Props = {
  labels: ReaderToolbarLabels;
  hasTranslation: boolean;
  hasVocabulary: boolean;
  children: ReactNode;
  aside: ReactNode;
};

export function ReaderFrame({ labels, hasTranslation, hasVocabulary, children, aside }: Props) {
  const sizeIndex = useSyncExternalStore(subscribeToSize, getSizeSnapshot, getServerSizeSnapshot);
  const [showTranslation, setShowTranslation] = useState(true);
  const [showVocabulary, setShowVocabulary] = useState(true);

  function changeSize(delta: number) {
    const next = clampSize(sizeIndex + delta);
    memorySize = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, String(next));
    } catch {
      // Preference persistence is optional.
    }
    window.dispatchEvent(new Event(SIZE_EVENT));
  }

  const style = { "--reader-size": `${SIZES[sizeIndex]}rem` } as CSSProperties;

  return (
    <div
      className="reader"
      style={style}
      data-translation={showTranslation ? "true" : "false"}
      data-vocabulary={showVocabulary ? "true" : "false"}
    >
      <div className="reader-bar" role="group" aria-label={labels.readingTools}>
        <div className="reader-size" role="group" aria-label={labels.textSize}>
          <span className="reader-bar-label">{labels.textSize}</span>
          <button
            type="button"
            className="reader-step"
            onClick={() => changeSize(-1)}
            disabled={sizeIndex === 0}
            aria-label={labels.decreaseText}
          >
            <span aria-hidden="true">−</span>
          </button>
          <button
            type="button"
            className="reader-step"
            onClick={() => changeSize(1)}
            disabled={sizeIndex === SIZES.length - 1}
            aria-label={labels.increaseText}
          >
            <span aria-hidden="true">+</span>
          </button>
        </div>
        {hasTranslation || hasVocabulary ? (
          <div className="reader-toggles">
            {hasTranslation ? (
              <button
                type="button"
                className="reader-toggle"
                aria-pressed={showTranslation}
                onClick={() => setShowTranslation((v) => !v)}
              >
                <span className="toggle-motif" aria-hidden="true" />
                {labels.translationToggle}
              </button>
            ) : null}
            {hasVocabulary ? (
              <button
                type="button"
                className="reader-toggle"
                aria-pressed={showVocabulary}
                onClick={() => setShowVocabulary((v) => !v)}
              >
                <span className="toggle-motif" aria-hidden="true" />
                {labels.vocabularyToggle}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="reader-grid">
        <div className="reader-main">{children}</div>
        <aside className="reader-aside">{aside}</aside>
      </div>
    </div>
  );
}
