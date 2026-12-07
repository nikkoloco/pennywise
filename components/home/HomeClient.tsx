"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import {
  createQuickTap,
  createUpcoming,
  deleteExpense,
  deleteUpcoming,
  logExpense,
  settleExpense,
  updateExpense,
  updateQuickTap,
  updateUpcoming,
} from "@/app/actions";
import {
  NewTileSheet,
  type TileDraft,
  type TileInput,
} from "@/components/home/NewTileSheet";
import {
  UpcomingSheet,
  type UpcomingInput,
  type UpcomingItem,
} from "@/components/home/UpcomingSheet";
import { OwedList, type OwedItem } from "@/components/home/OwedList";
import { TodayList } from "@/components/home/TodayList";
import {
  LogSheet,
  type CategoryOption,
  type EventOption,
  type ExpenseDraft,
  type Owed,
} from "@/components/keypad/LogSheet";
import { Amount } from "@/components/ui/Amount";
import { Card, SectionLabel } from "@/components/ui/Card";
import { TapTile } from "@/components/ui/TapTile";
import { Outbox } from "@/components/pwa/Outbox";
import { countdownLabel } from "@/lib/events";
import { usePaySchedule } from "@/components/PayScheduleProvider";
import { cutoffCount, cutoffLabel, ordinal } from "@/lib/payPeriod";
import { daysBetween, monthLabel } from "@/lib/time";
import { formatMinor } from "@/lib/money";
import { queueExpense } from "@/lib/outbox";

export type Entry = {
  id: string;
  amountMinor: number;
  note: string | null;
  spentAt: Date;
  /** Carried so an entry can be reopened for correction. */
  categoryId: string;
  eventId: string | null;
  /** Set while it is still to be paid back, so it has not left yet. */
  owed: Owed | null;
  categoryName: string;
  categoryEmoji: string;
};

type Tile = {
  id: string;
  label: string;
  emoji: string;
  amountMinor: number | null;
  categoryId: string;
};

export type Plan = {
  id: string;
  emoji: string;
  name: string;
  monthsAway: number;
  cutoff: number;
  /** The month it falls in, as "YYYY-MM". */
  occursOn: string;
  budgetMinor: number;
  spentMinor: number;
};

export type Cutoff = {
  cutoff: number;
  /** The two dates that bound the pay packet, e.g. "26 Aug – 10 Sep". */
  label: string;
  total: number;
  /** The packet being spent from right now. */
  current: boolean;
};

type Props = {
  tiles: Tile[];
  categories: CategoryOption[];
  events: EventOption[];
  today: Entry[];
  monthTotal: number;
  /** Every cutoff of the pay month, spent or not, so none of them is a mystery. */
  cutoffs: Cutoff[];
  /** What this month's plans still expect to cost, on top of what is spent. */
  planned: number;
  plans: Plan[];
  upcoming: UpcomingItem[];
  /** Purchases on a card or borrowed money, not yet paid back. */
  owed: OwedItem[];
  todayKey: string;
};

/** How far ahead a pay-back date is close enough to flag at the top. */
const DUE_SOON_DAYS = 7;

function dueWhen(days: number) {
  if (days < 0) return `overdue by ${-days} ${-days === 1 ? "day" : "days"}`;
  if (days === 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `due in ${days} days`;
}

type Optimistic =
  | { kind: "add"; entry: Entry }
  | { kind: "remove"; id: string };

export function HomeClient({
  tiles,
  categories,
  events,
  today,
  monthTotal,
  cutoffs,
  planned,
  plans,
  upcoming,
  owed,
  todayKey,
}: Props) {
  const schedule = usePaySchedule();
  const [, startTransition] = useTransition();
  const [keypadFor, setKeypadFor] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] = useState<ExpenseDraft | null>(null);
  const [addingTile, setAddingTile] = useState(false);
  const [editingTile, setEditingTile] = useState<TileDraft | null>(null);
  /** A tile logs on tap, so correcting one needs a mode rather than a gesture. */
  const [arrangingTiles, setArrangingTiles] = useState(false);
  const [addingUpcoming, setAddingUpcoming] = useState(false);
  const [editingUpcoming, setEditingUpcoming] = useState<UpcomingItem | null>(null);

  const [entries, applyOptimistic] = useOptimistic(
    today,
    (state: Entry[], action: Optimistic) =>
      action.kind === "add"
        ? [action.entry, ...state]
        : state.filter((e) => e.id !== action.id),
  );

  const dayTotal = entries.reduce((n, e) => n + e.amountMinor, 0);
  // Today sits inside the month and the current cutoff, so an optimistic
  // entry has to move both.
  // Only money that left moves them; an entry still owed waits for its payback.
  const paidOut = (list: Entry[]) =>
    list.reduce((n, e) => n + (e.owed ? 0 : e.amountMinor), 0);
  const pending = paidOut(entries) - paidOut(today);
  const monthWithPending = monthTotal + pending;
  // The reverse: a pay-later entry not yet written still adds to what is owed.
  const unpaid = (list: Entry[]) =>
    list.reduce((n, e) => n + (e.owed ? e.amountMinor : 0), 0);
  const owedNow =
    owed.reduce((n, o) => n + o.amountMinor, 0) + unpaid(entries) - unpaid(today);
  // Only what needs paying within the week, or already should have been.
  // Further out it is in the list below; up here it would just be noise.
  const dueSoon = owed
    .filter((item) => item.dueOn !== null)
    .map((item) => ({ item, days: daysBetween(todayKey, item.dueOn!) }))
    .filter(({ days }) => days <= DUE_SOON_DAYS);

  /** Covers subgroups too, since a logged category may be one level down. */
  function categoryFor(id: string) {
    for (const group of categories) {
      if (group.id === id) return { name: group.name, emoji: group.emoji };
      const child = group.children.find((c) => c.id === id);
      if (child) return { name: child.name, emoji: group.emoji };
    }
    return { name: "", emoji: "" };
  }

  function log(
    amountMinor: number,
    categoryId: string,
    note: string,
    eventId: string | null = null,
    owed: Owed | null = null,
  ) {
    const category = categoryFor(categoryId);
    startTransition(async () => {
      applyOptimistic({
        kind: "add",
        entry: {
          id: `pending-${Date.now()}`,
          amountMinor,
          note: note || null,
          spentAt: new Date(),
          categoryId,
          eventId,
          owed,
          categoryName: category.name,
          categoryEmoji: category.emoji,
        },
      });
      try {
        await logExpense({ categoryId, amountMinor, note: note || undefined, eventId, ...owed });
      } catch {
        // No signal, or the write failed. Hold it rather than lose the tap.
        queueExpense({
          categoryId,
          amountMinor,
          note: note || undefined,
          eventId,
          ...owed,
          categoryName: category.name,
          categoryEmoji: category.emoji,
          queuedAt: Date.now(),
        });
      }
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      applyOptimistic({ kind: "remove", id });
      await deleteExpense(id);
    });
  }

  function tapped(tile: Tile) {
    if (arrangingTiles) return setEditingTile({ ...tile });
    if (tile.amountMinor === null) return setKeypadFor(tile.categoryId);
    log(tile.amountMinor, tile.categoryId, "");
  }

  function submitEntry(
    amountMinor: number,
    categoryId: string,
    note: string,
    eventId: string | null,
    owed: Owed | null,
  ) {
    if (!editingEntry) return log(amountMinor, categoryId, note, eventId, owed);
    const id = editingEntry.id;
    setEditingEntry(null);
    startTransition(() => updateExpense({ id, categoryId, amountMinor, note, eventId, ...owed }));
  }

  function submitTile(tile: TileInput) {
    const target = editingTile;
    startTransition(() =>
      target ? updateQuickTap({ ...tile, id: target.id }) : createQuickTap(tile),
    );
  }

  function submitUpcoming(item: UpcomingInput) {
    const target = editingUpcoming;
    startTransition(() =>
      target ? updateUpcoming({ ...item, id: target.id }) : createUpcoming(item),
    );
  }

  return (
    <>
      <section className="relative px-6">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-10 -left-4 h-40 w-64 opacity-25 blur-3xl"
          style={{
            background: "radial-gradient(closest-side, var(--color-sky-400), transparent)",
          }}
        />
        <div className="relative">
          <Amount minor={dayTotal} size="hero" tone={dayTotal > 0 ? "gold" : "muted"} />
          <p className="mt-1 text-sm text-sky-200">
            {entries.length === 0
              ? "nothing logged yet"
              : `${entries.length} ${entries.length === 1 ? "entry" : "entries"} today`}
          </p>
        </div>

        {/* One row per cutoff, the current one lit and the rest dimmed, so a
            month's packets can be weighed against each other at a glance. */}
        <ul className="relative mt-5 flex flex-col gap-3">
          {cutoffs.map((c) => (
            <li key={c.cutoff} className="flex items-baseline justify-between">
              <div>
                <SectionLabel>
                  {cutoffLabel(c.cutoff, schedule)}
                  {c.current && " · now"}
                </SectionLabel>
                <p className="mt-0.5 text-[11px] text-sky-400">{c.label}</p>
              </div>
              <span
                className={`text-sm font-bold ${c.current ? "text-sky-100" : "text-sky-300"}`}
              >
                {formatMinor(c.current ? c.total + pending : c.total)}
              </span>
            </li>
          ))}
        </ul>

        <div className="relative mt-3 flex items-baseline justify-between">
          <SectionLabel>This month</SectionLabel>
          <span className="text-sm font-bold text-sky-100">
            {formatMinor(monthWithPending + planned)}
          </span>
        </div>
        {planned > 0 && (
          /* Umber marks the planned half, so one figure never hides the fact
             that part of it has not actually left yet. */
          <p className="relative mt-1 text-right text-xs text-umber-300">
            {formatMinor(monthWithPending)} spent · {formatMinor(planned)} still planned
          </p>
        )}
        {owedNow > 0 && (
          /* Gold, apart from the totals: this has been bought but has not
             left yet, so it is in none of the figures above. */
          <div className="relative mt-3 flex items-baseline justify-between">
            <SectionLabel>Still owed</SectionLabel>
            <span className="text-sm font-bold text-gold-300">{formatMinor(owedNow)}</span>
          </div>
        )}
        {dueSoon.length > 0 && (
          <ul className="relative mt-1 flex flex-col gap-0.5 text-right text-xs">
            {dueSoon.map(({ item, days }) => (
              <li key={item.id} className={days < 0 ? "text-gold-500" : "text-gold-300"}>
                {item.owedTo} {formatMinor(item.amountMinor)} {dueWhen(days)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Outbox />

      <OwedList
        items={owed}
        todayKey={todayKey}
        onSettle={(id) => startTransition(() => settleExpense(id))}
        onDelete={(id) => startTransition(() => deleteExpense(id))}
      />

      {plans.length > 0 && (
        <section>
          {/* One card wide, snapping as you swipe, so a dozen plans take no more
              room than one and none of them is hidden behind a "nearest" rule. */}
          <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-6 pb-1">
            {plans.map((plan) => (
              <Link
                key={plan.id}
                href="/events"
                className="w-[85%] shrink-0 snap-start"
              >
                <Card variant="event" className="flex items-center gap-3">
                  <span className="text-2xl">{plan.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-gold-300">
                      {plan.name}
                    </p>
                    <p className="text-xs text-umber-300">
                      {monthLabel(plan.occursOn)}
                      {cutoffCount(schedule) > 1 && ` · ${cutoffLabel(plan.cutoff, schedule)}`}
                    </p>
                    <p className="text-xs text-umber-300">
                      {countdownLabel(plan.monthsAway)} ·{" "}
                      {formatMinor(plan.spentMinor)} of{" "}
                      {formatMinor(plan.budgetMinor)}
                    </p>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="px-6">
        {/* Umber throughout: these are future money, and a guess at that, so
            they must never read as something already spent. */}
        <SectionLabel>Coming up</SectionLabel>
        <div className="-mx-6 mt-2 flex gap-2 overflow-x-auto px-6 pb-1">
          {upcoming.map((item) => (
            <span
              key={item.id}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-umber-700 py-2 pr-2 pl-3 text-sm text-gold-300"
            >
              {/* The chip opens it for correction; the cross still removes it. */}
              <button
                type="button"
                onClick={() => setEditingUpcoming(item)}
                className="flex items-center gap-1.5"
              >
                <span>{item.emoji}</span>
                {item.name}
                <span className="text-xs text-umber-300">
                  ~{formatMinor(item.approxMinor)}
                  {cutoffCount(schedule) > 1 && ` · ${ordinal(item.cutoff)}`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => startTransition(() => deleteUpcoming(item.id))}
                aria-label={`Remove ${item.name}`}
                className="flex size-5 items-center justify-center rounded-full text-umber-300"
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => setAddingUpcoming(true)}
            className="shrink-0 rounded-full border border-dashed border-umber-500 px-3 py-2 text-sm text-umber-300"
          >
            + Add
          </button>
        </div>
      </section>

      <section className="px-6">
        <div className="grid grid-cols-4 gap-2">
          {tiles.map((tile) => (
            <TapTile
              key={tile.id}
              emoji={tile.emoji}
              label={tile.label}
              amountMinor={tile.amountMinor}
              onPress={() => tapped(tile)}
            />
          ))}
          <TapTile emoji="+" label="New" onPress={() => setAddingTile(true)} addTile />
        </div>
        <button
          type="button"
          onClick={() => setArrangingTiles(!arrangingTiles)}
          className="mt-3 min-h-11 text-xs font-semibold text-sky-300"
        >
          {arrangingTiles ? "Done editing" : "Edit tiles"}
        </button>
      </section>

      <section className="px-6">
        {entries.length === 0 ? (
          <Card>
            <p className="text-sm text-sky-200">
              Tap a tile to log your first spend. Tiles without an amount open the
              keypad; tiles with one log instantly.
            </p>
          </Card>
        ) : (
          <TodayList
            entries={entries}
            onDelete={remove}
            onEdit={(entry) =>
              setEditingEntry({
                id: entry.id,
                amountMinor: entry.amountMinor,
                categoryId: entry.categoryId,
                note: entry.note ?? "",
                eventId: entry.eventId,
                owed: entry.owed,
              })
            }
          />
        )}
      </section>

      <LogSheet
        open={keypadFor !== null || editingEntry !== null}
        onClose={() => {
          setKeypadFor(null);
          setEditingEntry(null);
        }}
        categories={categories}
        events={events}
        initialCategoryId={keypadFor}
        initial={editingEntry}
        onSubmit={submitEntry}
      />

      <UpcomingSheet
        open={addingUpcoming || editingUpcoming !== null}
        onClose={() => {
          setAddingUpcoming(false);
          setEditingUpcoming(null);
        }}
        initial={editingUpcoming}
        onSubmit={submitUpcoming}
      />

      <NewTileSheet
        open={addingTile || editingTile !== null}
        onClose={() => {
          setAddingTile(false);
          setEditingTile(null);
        }}
        categories={categories}
        initial={editingTile}
        onSubmit={submitTile}
      />
    </>
  );
}
