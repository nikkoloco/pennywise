"use client";

import { useState } from "react";
import type { MissedPayment } from "@/lib/recurring";
import { editableFrom } from "@/lib/time";

type Props = {
  miss: MissedPayment;
  onLog: (day: string) => void;
};

/**
 * One past cutoff a payment was missed in, with the day it was actually paid.
 * The picker stays inside the cutoff, so whichever day is chosen the payment
 * still settles this cutoff, and no earlier than the logging window allows.
 */
export function MissedRow({ miss, onLog }: Props) {
  const earliest = editableFrom();
  const min = miss.from > earliest ? miss.from : earliest;
  const [day, setDay] = useState(miss.day < min ? min : miss.day);

  return (
    <li className="flex flex-col gap-2 py-2">
      <p className="text-xs text-gold-500">
        {miss.count > 1 ? `${miss.count} missed` : "Missed"} · {miss.label}
      </p>
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={day}
          min={min}
          max={miss.to}
          onChange={(e) => setDay(e.target.value)}
          aria-label={`Day it was paid, ${miss.label}`}
          className="min-h-11 min-w-0 flex-1 rounded-2xl bg-ink-700 px-3 text-sm text-sky-100 focus:outline-none"
        />
        <button
          type="button"
          onClick={() => onLog(day)}
          disabled={day < min || day > miss.to}
          className="min-h-11 shrink-0 rounded-full bg-ink-700 px-4 text-xs font-semibold text-sky-200 disabled:opacity-40"
        >
          Log
        </button>
      </div>
    </li>
  );
}
