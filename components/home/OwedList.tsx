"use client";

import { Amount } from "@/components/ui/Amount";
import { SectionLabel } from "@/components/ui/Card";
import { dayLabel } from "@/lib/time";

export type OwedItem = {
  id: string;
  amountMinor: number;
  note: string | null;
  owedTo: string;
  dueOn: string | null;
  categoryName: string;
  categoryEmoji: string;
};

type Props = {
  items: OwedItem[];
  todayKey: string;
  onSettle: (id: string) => void;
  /** For an entry that should never have been logged at all. */
  onDelete: (id: string) => void;
};

/**
 * Purchases made on a card or with borrowed money. They are logged, but the
 * money has not left yet, so they wait here until they are paid back.
 */
export function OwedList({ items, todayKey, onSettle, onDelete }: Props) {
  if (items.length === 0) return null;

  // No total here: the summary above carries it as "Still owed".
  return (
    <section className="px-6">
      <SectionLabel>Still to pay back</SectionLabel>
      <ul className="mt-2 divide-y divide-ink-700">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 py-3">
            <span className="text-lg">{item.categoryEmoji}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-sky-100">
                {item.owedTo} · {item.note || item.categoryName}
              </p>
              {item.dueOn && (
                <p
                  className={`truncate text-xs ${
                    item.dueOn < todayKey ? "text-gold-500" : "text-sky-300"
                  }`}
                >
                  {item.dueOn < todayKey ? "Overdue since" : "Due"} {dayLabel(item.dueOn)}
                </p>
              )}
            </div>
            <Amount minor={item.amountMinor} size="sm" tone="paper" />
            <button
              type="button"
              onClick={() => onSettle(item.id)}
              className="min-h-11 shrink-0 rounded-full bg-ink-700 px-3 text-xs font-semibold text-sky-200"
            >
              Paid
            </button>
            {/* Sits beside "Paid", so it asks first: a mis-tap would lose the entry. */}
            <button
              type="button"
              onClick={() =>
                confirm(`Delete ${item.note || item.categoryName}?`) && onDelete(item.id)
              }
              aria-label={`Delete ${item.note || item.categoryName}`}
              className="flex size-11 shrink-0 items-center justify-center text-sky-400"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
