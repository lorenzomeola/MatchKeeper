import type { Metadata } from "next";
import Link from "next/link";
import { CoverageMap, type BoroughCollection } from "@/components/app/coverage-map";
import { PageHeader } from "@/components/app/page-header";
import { loadCoverage } from "@/lib/data/admin";
import boroughs from "@/lib/geo/london-boroughs.json";

export const metadata: Metadata = { title: "Coverage", robots: { index: false } };

const CATEGORIES = ["all", "men", "women"] as const;
const STATUSES = ["approved", "all"] as const;
type Category = (typeof CATEGORIES)[number];
type Status = (typeof STATUSES)[number];
const CATEGORY_LABEL: Record<Category, string> = { all: "Men and women", men: "Men", women: "Women" };
const STATUS_LABEL: Record<Status, string> = { approved: "Approved", all: "Include in review" };

export default async function AdminCoveragePage({ searchParams }: { searchParams: Promise<{ category?: string; status?: string }> }) {
  const { category: rawCategory, status: rawStatus } = await searchParams;
  const category: Category = CATEGORIES.includes(rawCategory as Category) ? (rawCategory as Category) : "all";
  const status: Status = STATUSES.includes(rawStatus as Status) ? (rawStatus as Status) : "approved";
  const { keepers, approvedKeepers, approvedWithArea } = await loadCoverage(category, status);
  const href = (c: Category, s: Status) => `/admin/coverage?category=${c}&status=${s}`;

  return (
    <>
      <PageHeader
        eyebrow="Admin"
        title="Coverage"
        description="Where keepers prefer to play. Each circle is one keeper's area, so the darker the orange, the more keepers cover it."
      />

      <p className="mb-5 text-sm text-fg-2">
        <span className="pl-tnum font-semibold text-fg">{approvedWithArea}</span> of{" "}
        <span className="pl-tnum font-semibold text-fg">{approvedKeepers}</span> approved keepers have set an area.{" "}
        {approvedWithArea < approvedKeepers && (
          <Link href="/admin/goalkeepers?tab=approved" className="font-semibold text-accent-strong underline underline-offset-4">
            See who is missing
          </Link>
        )}
      </p>

      <nav aria-label="Filter" className="-mx-5 mb-6 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <ul className="flex w-max gap-2 sm:w-auto sm:flex-wrap">
          {CATEGORIES.map((c) => (
            <FilterChip key={c} href={href(c, status)} on={c === category} label={CATEGORY_LABEL[c]} />
          ))}
          <li aria-hidden className="mx-1 w-px self-stretch bg-line" />
          {STATUSES.map((s) => (
            <FilterChip key={s} href={href(category, s)} on={s === status} label={STATUS_LABEL[s]} />
          ))}
        </ul>
      </nav>

      <CoverageMap keepers={keepers} boroughs={boroughs as BoroughCollection} />

      <p className="mt-8 text-xs leading-relaxed text-muted">
        Borough boundaries: Office for National Statistics, licensed under the Open Government Licence v3.0. Contains OS data © Crown
        copyright and database right 2023.
      </p>
    </>
  );
}

function FilterChip({ href, on, label }: { href: string; on: boolean; label: string }) {
  return (
    <li>
      <Link
        href={href}
        replace
        scroll={false}
        aria-current={on ? "page" : undefined}
        className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors duration-200 ${
          on ? "border-accent bg-accent-soft text-accent-strong" : "border-line-strong bg-surface text-fg-2 hover:border-accent/50 hover:text-fg"
        }`}
      >
        {label}
      </Link>
    </li>
  );
}
