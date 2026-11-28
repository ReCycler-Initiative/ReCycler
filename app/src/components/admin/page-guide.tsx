"use client";

import { Button } from "@/components/ui/button";
import { useMessages } from "@/i18n/locale-provider";
import { cn } from "@/lib/utils";
import { ChevronDown } from "lucide-react";
import { useEffect, useId, useState } from "react";

type PageGuideProps = {
  /** Identifies the guide so its hidden state is remembered per page. */
  id: string;
  title: string;
  description: string;
  steps: { title: string; description: string }[];
  className?: string;
};

const storageKey = (id: string) => `recycler-admin-guide-hidden:${id}`;

export function PageGuide({ id, title, description, steps, className }: PageGuideProps) {
  const messages = useMessages();
  const panelId = useId();
  // null until browser storage has been read, so the server render and the first
  // client render match and a hidden guide never flashes open
  const [open, setOpenState] = useState<boolean | null>(null);
  const expanded = open ?? true;

  useEffect(() => {
    try {
      setOpenState(window.localStorage.getItem(storageKey(id)) !== "true");
    } catch {
      // Show the guide when browser storage is unavailable.
      setOpenState(true);
    }
  }, [id]);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    try {
      window.localStorage.setItem(storageKey(id), String(!next));
    } catch {
      // Ignore storage failures so the toggle still works for this visit.
    }
  };

  return (
    <div className={className}>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="page-guide-toggle text-slate-600"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setOpen(!expanded)}
        >
          {expanded ? messages.common.hideGuide : messages.common.showGuide}
          <ChevronDown
            className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")}
          />
        </Button>
      </div>
      {open && (
        <section
          id={panelId}
          className="admin-home-panel mt-2 rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-sm md:p-6"
        >
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
          <ol className="mt-5 grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="admin-home-step flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-semibold text-white">
                  {index + 1}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{step.title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
