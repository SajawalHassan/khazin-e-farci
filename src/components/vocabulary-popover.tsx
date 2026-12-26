"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { VocabularyWordView } from "@/lib/vocab/schema";

type Labels = {
  inThisPoem: string;
  machineNote: string;
};

type ActiveWord = {
  key: string;
  trigger: HTMLElement;
};

const POPOVER_ID = "vocab-popover";
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 10;

/**
 * Listens for clicks on server-rendered `.vocab-word` buttons and shows the
 * generated vocabulary meaning in a fixed popup above the clicked word.
 */
export function VocabularyPopover({
  vocabulary,
  labels,
}: {
  vocabulary: VocabularyWordView[];
  labels: Labels;
}) {
  const wordsByKey = useMemo(
    () => new Map(vocabulary.map((word) => [word.wordKey, word])),
    [vocabulary],
  );
  const [active, setActive] = useState<ActiveWord | null>(null);
  const activeRef = useRef<ActiveWord | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const openWord = useCallback((word: ActiveWord) => {
    activeRef.current = word;
    setActive(word);
  }, []);

  const close = useCallback((restoreFocus = false) => {
    const current = activeRef.current;
    activeRef.current = null;
    setActive(null);
    if (restoreFocus && current) current.trigger.focus();
  }, []);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const trigger = target.closest<HTMLElement>("[data-vocab-key]");
      if (!trigger) {
        if (popoverRef.current?.contains(target)) return;
        close();
        return;
      }
      const key = trigger.dataset.vocabKey;
      if (!key || !wordsByKey.has(key)) return;
      if (activeRef.current?.trigger === trigger) {
        close();
      } else {
        openWord({ key, trigger });
      }
    }

    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [close, openWord, wordsByKey]);

  useEffect(() => {
    if (!active) return;
    const trigger = active.trigger;
    trigger.setAttribute("aria-expanded", "true");
    trigger.setAttribute("aria-controls", POPOVER_ID);

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close(true);
    }

    function handleFocusIn(event: FocusEvent) {
      if (event.target === trigger) return;
      const next = event.target;
      if (next instanceof Node && popoverRef.current?.contains(next)) return;
      close();
    }

    function handleViewportChange() {
      const triggerRect = trigger.getBoundingClientRect();
      if (triggerRect.bottom < 0 || triggerRect.top > window.innerHeight) close();
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [active, close]);

  useEffect(() => {
    if (!active) return;
    const popover = popoverRef.current;
    if (!popover) return;

    const place = () => {
      const triggerRect = active.trigger.getBoundingClientRect();
      const popoverRect = popover.getBoundingClientRect();
      const centeredLeft =
        triggerRect.left + triggerRect.width / 2 - popoverRect.width / 2;
      const left = Math.min(
        window.innerWidth - VIEWPORT_MARGIN - popoverRect.width,
        Math.max(VIEWPORT_MARGIN, centeredLeft),
      );
      const above = triggerRect.top - TRIGGER_GAP - popoverRect.height;
      const below = triggerRect.bottom + TRIGGER_GAP;
      const top =
        above >= VIEWPORT_MARGIN
          ? above
          : Math.min(
              window.innerHeight - VIEWPORT_MARGIN - popoverRect.height,
              Math.max(VIEWPORT_MARGIN, below),
            );
      popover.style.top = `${top}px`;
      popover.style.left = `${left}px`;
      popover.style.visibility = "visible";
    };

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [active]);

  if (!active) return null;
  const word = wordsByKey.get(active.key);
  if (!word) return null;

  return createPortal(
    <div
      ref={popoverRef}
      id={POPOVER_ID}
      className="vocab-popover"
      role="dialog"
      aria-label={`${word.surface} — ${word.enEquivalent}`}
      dir="ltr"
      lang="en"
      style={{ top: 0, left: 0, visibility: "hidden" }}
    >
      <div className="vocab-popover-head">
        <span className="vocab-popover-surface" dir="rtl" lang="fa">
          {word.surface}
        </span>
        <span className="vocab-popover-en">{word.enEquivalent}</span>
      </div>
      <span className="vocab-popover-pos">
        {word.pos.map((part) => part.replace("_", " ")).join(" · ")}
      </span>
      <p className="vocab-popover-definition">{word.definition}</p>
      {word.isPoemSpecific && word.contextualMeaning ? (
        <p className="vocab-popover-context">
          <span className="vocab-label">{labels.inThisPoem}:</span>{" "}
          {word.contextualMeaning}
        </p>
      ) : null}
      <p className="vocab-popover-note">{labels.machineNote}</p>
    </div>,
    document.body,
  );
}
