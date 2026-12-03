export type TipIcon = "pin" | "info" | "shield" | "bolt" | "mail" | "bell" | "chat" | "check";

/** Cookie con la que el usuario pliega los consejos; se lee en el servidor para no parpadear al cargar. */
export const TIPS_COOKIE = "mk_tips";

export type Tip = {
  id: string;
  topic: string;
  title: string;
  body: string;
  icon: TipIcon;
  action?: { href: string; label: string };
  /** Texto que el usuario querrá copiar (la dirección del remitente). */
  copy?: string;
};

type Audience = "goalkeeper" | "team";

/** Consejos del Home por rol. Si el perfil está incompleto, el consejo de perfil va primero. */
export function tipsFor(audience: Audience, { sender, profileIncomplete }: { sender: string; profileIncomplete: boolean }): Tip[] {
  const emails: Tip = {
    id: "emails",
    topic: "Emails",
    title: "Keep our emails out of spam",
    body: "Add this address to your contacts. If one of our emails lands in Spam or Promotions, mark it as not spam or move it to Primary.",
    icon: "mail",
    copy: sender,
  };

  const tips: Tip[] =
    audience === "goalkeeper"
      ? [
          {
            id: "profile",
            topic: "Profile",
            title: "Teams book a face, not a name",
            body: "A clear photo, a short bio and your experience are what teams read before they pick a keeper.",
            icon: "shield",
            action: { href: "/profile", label: "Edit profile" },
          },
          {
            id: "apply",
            topic: "Applying",
            title: "Apply early, price fairly",
            body: "Teams often decide from the first few applications. A rate close to their budget gets a quicker yes.",
            icon: "bolt",
            action: { href: "/map", label: "Find matches" },
          },
          {
            id: "hello",
            topic: "Messages",
            title: "Say hello once you're booked",
            body: "A short message to confirm the pitch and kick-off time reassures the team and avoids mix-ups on the day.",
            icon: "chat",
            action: { href: "/messages", label: "Open messages" },
          },
          {
            id: "checkin",
            topic: "Match day",
            title: "Turn up and check in",
            body: "Tap “I have arrived” on the match page when you reach the pitch. Late cancellations count against your standing.",
            icon: "check",
          },
          {
            id: "alerts",
            topic: "Notifications",
            title: "Bookings arrive by email",
            body: "We email you when a team books you, the day before the game and when check-in opens. Turn on notifications for your mail app so you see them in time.",
            icon: "bell",
          },
          emails,
        ]
      : [
          {
            id: "post",
            topic: "Your post",
            title: "Write a post keepers say yes to",
            body: "Use the exact pitch name and postcode, the real kick-off time and an honest level. Keepers apply faster when nothing needs guessing.",
            icon: "pin",
            action: { href: "/matches/new", label: "Post a match" },
          },
          {
            id: "notes",
            topic: "Your post",
            title: "Tell them how to find you",
            body: "Add the gate, the pitch number and your kit colour in the notes. It saves a phone call ten minutes before kick-off.",
            icon: "info",
          },
          {
            id: "profile",
            topic: "Profile",
            title: "A complete profile earns trust",
            body: "Add a photo, your level and a few words about the group. Keepers prefer teams they can picture.",
            icon: "shield",
            action: { href: "/profile", label: "Edit profile" },
          },
          {
            id: "reply",
            topic: "Applications",
            title: "Reply while they're free",
            body: "Keepers apply to more than one match. Review new applications the same day, before someone else books them.",
            icon: "bolt",
            action: { href: "/matches", label: "My matches" },
          },
          {
            id: "alerts",
            topic: "Notifications",
            title: "Bookings arrive by email",
            body: "We email you when a keeper is booked, when they arrive and if a booking changes. Turn on notifications for your mail app so you see them in time.",
            icon: "bell",
          },
          emails,
        ];

  if (!profileIncomplete) return tips;
  const i = tips.findIndex((t) => t.id === "profile");
  return [tips[i], ...tips.slice(0, i), ...tips.slice(i + 1)];
}

/** "MatchKeeper <noreply@send.matchkeeperuk.com>" -> "noreply@send.matchkeeperuk.com". */
export function senderEmail(from: string) {
  return from.match(/<([^>]+)>/)?.[1]?.trim() ?? from.trim();
}
