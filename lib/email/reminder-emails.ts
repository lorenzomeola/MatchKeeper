import "server-only";
import { randomUUID } from "node:crypto";
import { appUrl } from "@/lib/payments/app-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { defer } from "./booking-emails";
import { dispatchEmail } from "./outbox";

export type ReminderRecipient = { id: string; email: string; subject: string; body: string };

// Resend admite unas pocas peticiones por segundo; lo que no quepa en el tiempo lo manda la tarea de /api/cron/emails.
const GAP_MS = 600;
const BUDGET_MS = 200_000;

const CTA = {
  player: { label: "Post a match", path: "/matches/new" },
  keeper: { label: "See open matches", path: "/map" },
} as const;

/** Emails de todos los usuarios con cuenta, por id. */
export async function loadEmails(): Promise<Map<string, string>> {
  const admin = createAdminClient();
  const emails = new Map<string, string>();
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    for (const u of data.users) if (u.email) emails.set(u.id, u.email);
    if (data.users.length < perPage) return emails;
  }
}

/** Anota un recordatorio por destinatario en email_outbox y los envía poco a poco después de responder. */
export async function queueReminders(recipients: ReminderRecipient[], audience: "keeper" | "player", test: boolean): Promise<number> {
  const campaign = randomUUID();
  const cta = CTA[audience];
  const rows = recipients.map((r) => ({
    dedupe_key: `reminder${test ? "_test" : ""}:${campaign}:${r.id}`,
    template: "reminder",
    to_email: r.email,
    to_user_id: r.id,
    payload: { subject: r.subject, body: r.body, ctaLabel: cta.label, ctaUrl: `${appUrl()}${cta.path}`, profileUrl: `${appUrl()}/profile` },
    send_after: new Date().toISOString(),
  }));

  const admin = createAdminClient();
  const ids: string[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await admin.from("email_outbox").insert(rows.slice(i, i + 500)).select("id");
    if (error) throw error;
    ids.push(...(data ?? []).map((d) => d.id as string));
  }

  defer(async () => {
    const start = Date.now();
    for (const id of ids) {
      if (Date.now() - start > BUDGET_MS) return;
      await dispatchEmail(id);
      await new Promise((r) => setTimeout(r, GAP_MS));
    }
  });
  return ids.length;
}
