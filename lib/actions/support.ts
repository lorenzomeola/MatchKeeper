"use server";

import { revalidatePath } from "next/cache";
import { defer } from "@/lib/email/booking-emails";
import { cancelSupportNotice, notifySupportMessage } from "@/lib/email/support-emails";
import { loadEmails, queueReminders } from "@/lib/email/reminder-emails";
import type { SupportMessage } from "@/lib/data/support";
import { firstName } from "@/lib/format";
import { appUrl } from "@/lib/payments/app-url";
import { createClient } from "@/lib/supabase/server";
import { fillTemplate } from "@/lib/support-templates";

export type SupportSendState = { error: string | null; message?: SupportMessage };

/** Las reglas (quién puede escribir, límites) viven en send_support_message(); aquí solo se programa el aviso. */
export async function sendSupportMessageAction(keeperId: string, body: string): Promise<SupportSendState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const { data, error } = await supabase.rpc("send_support_message", { p_keeper_id: keeperId, p_body: body });
  if (error) return { error: error.message };

  const message = data as SupportMessage;
  defer(async () => {
    await cancelSupportNotice(keeperId, message.from_admin ? "admin" : "keeper");
    await notifySupportMessage(keeperId, message.id);
  });
  return { error: null, message };
}

export async function markSupportReadAction(keeperId: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const { error } = await supabase.rpc("mark_support_read", { p_keeper_id: keeperId });
  if (error) return { error: error.message };

  defer(() => cancelSupportNotice(keeperId, user.id === keeperId ? "keeper" : "admin"));
  return { error: null };
}

/** El mismo mensaje a todos los porteros aprobados, o a todos los jugadores, cada uno en su hilo; {name}, {profileLink} y {browseLink} se rellenan aquí. */
export async function broadcastSupportMessageAction(
  body: string,
  audience: "keeper" | "player",
): Promise<{ error: string | null; sent?: number; failed?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };
  const { data: me } = await supabase.from("profiles").select("is_admin").eq("id", user.id).maybeSingle();
  if (!me?.is_admin) return { error: "Not authorized." };

  const text = body.trim();
  if (text.length < 10) return { error: "Write the message first (at least 10 characters)." };

  const base = supabase.from("profiles").select("id, display_name").neq("id", user.id);
  const { data: keepers, error } =
    audience === "keeper"
      ? await base.eq("role", "goalkeeper").eq("approved", true)
      : await base.eq("role", "player").eq("is_admin", false);
  if (error) return { error: "We couldn't load the recipients. Try again." };
  if (!keepers?.length) return { error: audience === "keeper" ? "There are no approved keepers yet." : "There are no players yet." };

  const links = { profileLink: `${appUrl()}/profile`, browseLink: `${appUrl()}/map` };
  const drafts = keepers.map((k) => ({ id: k.id, body: fillTemplate(text, { name: firstName(k.display_name), ...links }) }));
  if (drafts.some((d) => d.body.length > 1000)) return { error: "The message is too long once names are added. Keep it under 1000 characters." };

  const sent: { keeperId: string; messageId: string }[] = [];
  for (const d of drafts) {
    const { data, error: sendError } = await supabase.rpc("send_support_message", { p_keeper_id: d.id, p_body: d.body });
    if (sendError || !data) {
      console.error(`broadcast to ${d.id} failed`, sendError);
      continue;
    }
    sent.push({ keeperId: d.id, messageId: (data as SupportMessage).id });
  }

  defer(async () => {
    for (const s of sent) await notifySupportMessage(s.keeperId, s.messageId);
  });
  revalidatePath("/admin/inbox");
  return { error: null, sent: sent.length, failed: drafts.length - sent.length };
}

export async function setMatchDigestAction(enabled: boolean): Promise<{ error: string | null }> {
  return setEmailPref("match_digest", enabled);
}

export async function setReminderEmailsAction(enabled: boolean): Promise<{ error: string | null }> {
  return setEmailPref("reminder_emails", enabled);
}

async function setEmailPref(column: "match_digest" | "reminder_emails", enabled: boolean): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };

  const { error } = await supabase.from("profiles").update({ [column]: enabled === true }).eq("id", user.id);
  if (error) {
    console.error(`setEmailPref ${column} failed`, error);
    return { error: "We couldn't save that. Try again." };
  }
  revalidatePath("/profile");
  return { error: null };
}

/**
 * Recordatorio por email a todos los porteros aprobados o a todos los jugadores que no lo han desactivado, sin pasar
 * por el chat. Con `test` solo se lo manda al admin que lo escribe. {name} se rellena para cada destinatario.
 */
export async function emailReminderAction(input: {
  subject: string;
  body: string;
  audience: "keeper" | "player";
  test: boolean;
}): Promise<{ error: string | null; queued?: number; skipped?: number }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "You need to be logged in." };
  const { data: me } = await supabase.from("profiles").select("is_admin, display_name").eq("id", user.id).maybeSingle();
  if (!me?.is_admin) return { error: "Not authorized." };

  const audience = input.audience === "keeper" ? "keeper" : "player";
  const subject = String(input.subject ?? "").trim();
  const body = String(input.body ?? "").trim();
  if (subject.length < 3 || subject.length > 120) return { error: "Write a subject (3 to 120 characters)." };
  if (body.length < 10 || body.length > 2000) return { error: "Write the message (10 to 2000 characters)." };

  let people: { id: string; display_name: string | null }[];
  if (input.test) {
    people = [{ id: user.id, display_name: me.display_name }];
  } else {
    const base = supabase.from("profiles").select("id, display_name").neq("id", user.id).eq("reminder_emails", true);
    const { data, error } =
      audience === "keeper" ? await base.eq("role", "goalkeeper").eq("approved", true) : await base.eq("role", "player").eq("is_admin", false);
    if (error) {
      console.error("emailReminderAction recipients failed", error);
      return { error: "We couldn't load the recipients. Try again." };
    }
    people = data ?? [];
  }
  if (people.length === 0) return { error: "Nobody to email." };

  try {
    const emails = input.test ? new Map<string, string>(user.email ? [[user.id, user.email]] : []) : await loadEmails();
    const recipients = people.flatMap((p) => {
      const email = emails.get(p.id);
      if (!email) return [];
      const vars = { name: firstName(p.display_name) };
      return [{ id: p.id, email, subject: fillTemplate(subject, vars), body: fillTemplate(body, vars) }];
    });
    if (recipients.length === 0) return { error: "None of them have an email address." };
    const queued = await queueReminders(recipients, audience, input.test);
    return { error: null, queued, skipped: people.length - recipients.length };
  } catch (e) {
    console.error("emailReminderAction failed", e);
    return { error: "We couldn't queue the emails. Try again." };
  }
}
