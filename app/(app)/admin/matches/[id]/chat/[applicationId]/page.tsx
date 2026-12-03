import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminConversation } from "@/components/app/admin-parts";
import { ApplicantStatus } from "@/components/app/applicant-list";
import { PageHeader } from "@/components/app/page-header";
import { ArrowLeftIcon } from "@/components/platform/icons";
import { loadAdminConversation } from "@/lib/data/admin";
import { longDate, money, splitAddress } from "@/lib/format";

export const metadata: Metadata = { title: "Conversation", robots: { index: false } };

export default async function AdminChatPage({ params }: { params: Promise<{ id: string; applicationId: string }> }) {
  const { id, applicationId } = await params;
  const data = await loadAdminConversation(applicationId);
  if (!data || data.application.match_id !== id) notFound();
  const { application: a, messages, names } = data;
  const keeper = names.get(a.goalkeeper_id)?.name ?? "Goalkeeper";
  const teamId = a.matches?.created_by;
  const team = teamId ? (names.get(teamId)?.name ?? "Team") : "Team";

  return (
    <>
      <Link href={`/admin/matches/${id}`} className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted transition-colors duration-200 hover:text-fg">
        <ArrowLeftIcon className="h-4 w-4" />
        Match
      </Link>

      <PageHeader
        eyebrow="Read only"
        title={`${keeper} and ${team}`}
        description={a.matches ? `${splitAddress(a.matches.address).name} · ${longDate(a.matches.starts_at)}` : undefined}
      />

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        <ApplicantStatus status={a.status} />
        <span>Asking {money(a.rate) ?? "-"}</span>
        <span>
          <Link href={`/admin/users/${a.goalkeeper_id}`} className="font-medium text-accent-strong underline underline-offset-4">
            {keeper}
          </Link>
          {teamId && (
            <>
              {" · "}
              <Link href={`/admin/users/${teamId}`} className="font-medium text-accent-strong underline underline-offset-4">
                {team}
              </Link>
            </>
          )}
        </span>
      </div>

      <AdminConversation messages={messages} names={names} rightId={teamId} />
      <p className="mt-4 text-[13px] text-muted">Admins can read this chat but cannot write in it.</p>
    </>
  );
}
