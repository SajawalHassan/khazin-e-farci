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
  openedBy: "hover" | "click" | "focus";
};

const POPOVER_ID = "vocab-popover";
const VIEWPORT_MARGIN = 12;
const TRIGGER_GAP = 10;
const CLOSE_DELAY_MS = 120;

/**
 * Shows the generated vocabulary meaning in a fixed popup when a
 * server-rendered `.vocab-word` button is hovered or focused.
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
  const closeTimerRef = useRef<number | null>(null);
  const suppressFocusOpenRef = useRef(false);

  const cancelScheduledClose = useCallback(() => {
    if (closeTimerRef.current === null) return;
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);

  const openWord = useCallback(
    (word: ActiveWord) => {
      cancelScheduledClose();
      const current = activeRef.current;
      if (current?.key === word.key && current.trigger === word.trigger) {
        if (current.openedBy === word.openedBy) return;
        activeRef.current = word;
        setActive(word);
        return;
      }
      activeRef.current = word;
      setActive(word);
    },
    [cancelScheduledClose],
  );

  const close = useCallback(
    (restoreFocus = false) => {
      cancelScheduledClose();
      const current = activeRef.current;
      activeRef.current = null;
      setActive(null);
      if (restoreFocus && current) {
        suppressFocusOpenRef.current = true;
        current.trigger.focus();
        suppressFocusOpenRef.current = false;
      }
    },
    [cancelScheduledClose],
  );

  const scheduleClose = useCallback(() => {
    cancelScheduledClose();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      close();
    }, CLOSE_DELAY_MS);
  }, [cancelScheduledClose, close]);

  useEffect(() => {
    let pointerDownInsidePopover = false;

    function triggerFrom(target: EventTarget | null): HTMLElement | null {
      if (!(target instanceof Element)) return null;
      const unit = target.closest<HTMLElement>("[data-vocab-unit]");
      const trigger =
        unit?.querySelector<HTMLElement>("[data-vocab-key]") ??
        target.closest<HTMLElement>("[data-vocab-key]");
      const key = trigger?.dataset.vocabKey;
      return trigger && key && wordsByKey.has(key) ? trigger : null;
    }

    function openTrigger(
      trigger: HTMLElement,
      openedBy: ActiveWord["openedBy"],
    ) {
      const key = trigger.dataset.vocabKey;
      if (key) openWord({ key, trigger, openedBy });
    }

    function handlePointerOver(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const target = event.target;
      if (target instanceof Node && popoverRef.current?.contains(target)) {
        cancelScheduledClose();
        return;
      }
      if (activeRef.current?.openedBy === "click") {
        cancelScheduledClose();
        return;
      }
      const trigger = triggerFrom(target);
      if (!trigger) return;
      openTrigger(trigger, "hover");
    }

    function handlePointerOut(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      const target = event.target;
      const leavingTrigger =
        target instanceof Element &&
        (target.closest("[data-vocab-key]") !== null ||
          target.closest("[data-vocab-unit]") !== null);
      const leavingPopover = target instanceof Node && popoverRef.current?.contains(target);
      if (!leavingTrigger && !leavingPopover) return;
      if (activeRef.current?.openedBy === "click") return;
      const next = event.relatedTarget;
      if (next instanceof Node) {
        if (popoverRef.current?.contains(next)) return;
        if (triggerFrom(next)) return;
      }
      scheduleClose();
    }

    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      pointerDownInsidePopover =
        target instanceof Node && popoverRef.current?.contains(target) === true;
      if (!pointerDownInsidePopover) return;
      const current = activeRef.current;
      if (!current) return;
      if (current.openedBy !== "click") {
        openWord({ ...current, openedBy: "click" });
      } else {
        cancelScheduledClose();
      }
    }

    function handlePointerCancel() {
      pointerDownInsidePopover = false;
    }

    function handleClick(event: MouseEvent) {
      const startedInsidePopover = pointerDownInsidePopover;
      pointerDownInsidePopover = false;
      if (startedInsidePopover) {
        const current = activeRef.current;
        if (current && current.openedBy !== "click") {
          openWord({ ...current, openedBy: "click" });
        } else {
          cancelScheduledClose();
        }
        return;
      }
      const target = event.target;
      if (target instanceof Node && popoverRef.current?.contains(target)) {
        const current = activeRef.current;
        if (current && current.openedBy !== "click") {
          openWord({ ...current, openedBy: "click" });
        }
        return;
      }
      if (!(target instanceof Element)) return;
      const trigger = triggerFrom(target);
      if (!trigger) {
        close();
        return;
      }
      const current = activeRef.current;
      if (current?.trigger === trigger) {
        if (current.openedBy === "hover") {
          openTrigger(trigger, "click");
        } else {
          close();
        }
        return;
      }
      openTrigger(trigger, "click");
    }

    function handleFocusIn(event: FocusEvent) {
      if (suppressFocusOpenRef.current) return;
      const target = event.target;
      const trigger = triggerFrom(target);
      if (trigger) {
        if (trigger.matches(":focus-visible")) openTrigger(trigger, "focus");
        return;
      }
      if (target instanceof Node && popoverRef.current?.contains(target)) return;
      close();
    }

    function handleFocusOut(event: FocusEvent) {
      const next = event.relatedTarget;
      if (next instanceof Node && (triggerFrom(next) || popoverRef.current?.contains(next))) return;
      if (activeRef.current?.openedBy === "click") return;
      if (activeRef.current) close();
    }

    document.addEventListener("pointerover", handlePointerOver);
    document.addEventListener("pointerout", handlePointerOut);
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("pointercancel", handlePointerCancel);
    document.addEventListener("click", handleClick);
    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);
    return () => {
      document.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("pointerout", handlePointerOut);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("pointercancel", handlePointerCancel);
      document.removeEventListener("click", handleClick);
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
      cancelScheduledClose();
    };
  }, [cancelScheduledClose, close, openWord, scheduleClose, wordsByKey]);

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

    function handleViewportChange() {
      const triggerRect = trigger.getBoundingClientRect();
      if (triggerRect.bottom < 0 || triggerRect.top > window.innerHeight) close();
    }

    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    return () => {
      trigger.setAttribute("aria-expanded", "false");
      trigger.removeAttribute("aria-controls");
      document.removeEventListener("keydown", handleKeyDown);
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
      tabIndex={-1}
      aria-label={`${word.surface} (${word.romanUrdu}) — ${word.enEquivalent}`}
      dir="ltr"
      lang="en"
      style={{ top: 0, left: 0, visibility: "hidden" }}
    >
      <div className="vocab-popover-head">
        <span className="vocab-popover-surface" dir="rtl" lang="fa">
          {word.surface}
        </span>
        <span className="vocab-popover-roman" lang="ur-Latn">{word.romanUrdu}</span>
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
