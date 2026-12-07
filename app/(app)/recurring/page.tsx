import { RecurringClient } from "@/components/recurring/RecurringClient";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCategories, getPaySchedule, getRecurring, getRecurringPaid } from "@/db/queries";
import {
  type PaySchedule,
  cutoffLabel,
  cutoffNumber,
  payPeriodLabel,
  payPeriodMonth,
  payPeriodRange,
} from "@/lib/payPeriod";
import { buildRecurringCards, missedPayments } from "@/lib/recurring";
import { editableFrom, noonOf } from "@/lib/time";
import { currentUserId } from "@/lib/user";

export const dynamic = "force-dynamic";

/**
 * The pay periods before this one that are still open for logging late, most
 * recent first: every one that ends inside the window a past day can be filled in.
 */
function pastPeriods(schedule: PaySchedule) {
  const since = noonOf(editableFrom());
  const ranges = [];
  for (let offset = -1; ; offset--) {
    const range = payPeriodRange(schedule, undefined, offset);
    if (range.end < since) return ranges;
    ranges.push(range);
  }
}

export default async function RecurringPage() {
  const userId = await currentUserId();
  const schedule = await getPaySchedule(userId);
  const pay = payPeriodRange(schedule);

  const pastRanges = pastPeriods(schedule);

  const [entries, paid, categories, pastPaid] = await Promise.all([
    getRecurring(userId),
    getRecurringPaid(userId, pay),
    getCategories(userId),
    Promise.all(pastRanges.map((range) => getRecurringPaid(userId, range))),
  ]);

  const cutoff = cutoffNumber(pay, schedule);
  const past = pastRanges.map((range, i) => ({ range, paid: pastPaid[i] }));
  const cards = buildRecurringCards(entries, paid, payPeriodMonth(pay), cutoff, schedule).map(
    (card) => ({ ...card, missed: missedPayments(card, past, schedule) }),
  );

  return (
    <main className="flex flex-1 flex-col gap-4 pb-6">
      <PageHeader
        title="Recurring"
        subtitle={`${cutoffLabel(cutoff, schedule)} · ${payPeriodLabel(pay)}`}
      />
      <RecurringClient
        cards={cards}
        cutoff={cutoff}
        startMonth={payPeriodMonth(pay)}
        categories={categories
          .filter((c) => c.parentId === null)
          .map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }))}
      />
    </main>
  );
}
