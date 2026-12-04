"use client";

import { useState } from "react";
import { Sheet } from "@/components/app/sheet";
import { InfoIcon } from "@/components/platform/icons";
import { MIN_PAY } from "@/lib/pricing";

/** Botón "i" que explica por qué hay un mínimo de pago. */
export function MinPayInfo({ audience }: { audience: "team" | "keeper" }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Why is there a £${MIN_PAY} minimum?`}
        className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-xs font-medium text-muted transition-colors duration-200 hover:text-fg"
      >
        <InfoIcon className="h-4 w-4" />
        Why £{MIN_PAY} minimum?
      </button>
      <Sheet open={open} title={`Why a £${MIN_PAY} minimum?`} onClose={() => setOpen(false)}>
        <div className="grid gap-3">
          <p className="pl-prose text-[15px]">
            MatchKeeper is a paid service for goalkeepers. A keeper gives up their time, travels to the pitch and covers the match, so every match has to pay them fairly.
          </p>
          <p className="pl-prose text-[15px]">
            {audience === "team"
              ? `The budget is what you expect to pay. It starts at £${MIN_PAY}, and keepers apply with their own rate, never below £${MIN_PAY}.`
              : `Your rate can't be below £${MIN_PAY}, and teams can't post a match with a budget under £${MIN_PAY}.`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-[var(--r-md)] border border-line-strong px-5 text-[15px] font-semibold text-fg transition-colors duration-200 hover:border-accent"
        >
          Got it
        </button>
      </Sheet>
    </>
  );
}
