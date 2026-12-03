// Plantillas de los emails de reservas y pagos. Los importes y fechas llegan ya formateados.
import type { LayoutInput } from "./templates.ts";

export type BookingTemplateData = {
  booking_confirmed_team: { keeperName: string; pitch: string; when: string; total: string; rate: string; fee: string; matchUrl: string; free?: boolean };
  booking_confirmed_keeper: { teamName: string; pitch: string; when: string; rate: string; matchUrl: string; free?: boolean };
  keeper_checkin_24h: { teamName: string; pitch: string; when: string; matchUrl: string };
  keeper_checkin_30m: { pitch: string; when: string; matchUrl: string };
  keeper_photo_team: { keeperName: string; pitch: string; when: string; matchUrl: string };
  team_played_prompt: { keeperName: string; pitch: string; matchUrl: string; free?: boolean };
  team_played_reminder: { keeperName: string; pitch: string; matchUrl: string; free?: boolean };
  team_autorelease_notice: { keeperName: string; pitch: string; releaseOn: string; matchUrl: string };
  review_request_team: { keeperName: string; pitch: string; matchUrl: string };
  payment_released_keeper: { teamName: string; pitch: string; amount: string; debt: string | null; paymentsUrl: string };
  booking_cancelled_team: {
    by: "team" | "keeper" | "system";
    keeperName: string;
    pitch: string;
    when: string;
    /** Lo que se devuelve al equipo; null si nada. */
    refund: string | null;
    /** Lo que se queda el portero por una cancelación tardía; null si nada. */
    keeperGets: string | null;
    matchUrl: string;
    free?: boolean;
  };
  booking_cancelled_keeper: {
    by: "team" | "keeper" | "system";
    teamName: string;
    pitch: string;
    when: string;
    /** Lo que cobra el portero; null si nada. */
    share: string | null;
    matchUrl: string;
    free?: boolean;
  };
  keeper_strike: { kind: "late_cancel" | "no_show"; level: "good" | "warned" | "review" | "suspended"; pitch: string; matchUrl: string };
  booking_review_team: { keeperName: string; pitch: string; when: string; matchUrl: string; free?: boolean };
  booking_review_keeper: { teamName: string; pitch: string; when: string; matchUrl: string; free?: boolean };
  payout_failed_keeper: { message: string | null; paymentsUrl: string };
  checkout_expired_team: { keeperName: string; pitch: string; matchUrl: string };
};

type Ctx = { siteUrl: string };
type Builder<K extends keyof BookingTemplateData> = (d: BookingTemplateData[K], ctx: Ctx) => LayoutInput;

export const BOOKING_BUILDERS: { [K in keyof BookingTemplateData]: Builder<K> } = {
  booking_confirmed_team: (d) => ({
    title: "Your keeper is booked",
    subject: `Keeper booked for ${d.pitch}`,
    paragraphs: [
      `${d.keeperName} will keep goal for you at ${d.pitch}.`,
      d.when,
      d.free
        ? `${d.keeperName} asked for ${d.rate}. MatchKeeper does not handle payments during the beta, so agree with the keeper how you pay.`
        : `You paid ${d.total} (${d.rate} keeper rate plus ${d.fee} service fee). The keeper transfer is pending until the match rules are met.`,
    ],
    cta: { label: "View the match", url: d.matchUrl },
    note: d.free
      ? "If you need to cancel, do it from the match page so the keeper finds out straight away."
      : "Cancelling more than 24 hours before kick-off is free. After that, part or all of the payment goes to the keeper.",
  }),

  booking_confirmed_keeper: (d) => ({
    title: "You're booked",
    subject: `You're booked: ${d.pitch}`,
    paragraphs: [
      `${d.teamName} booked you for ${d.when} at ${d.pitch}.`,
      d.free
        ? `You asked for ${d.rate}. MatchKeeper does not handle payments during the beta, so agree with the team how and when you get paid.`
        : `Your rate is ${d.rate}. You get paid after the match.`,
      "When you reach the pitch, check in from the match page, from 30 minutes before kick-off. That is how we know you turned up.",
    ],
    cta: { label: "Open the match", url: d.matchUrl },
  }),

  keeper_checkin_24h: (d) => ({
    title: "Your match is tomorrow",
    subject: `Reminder: you keep goal tomorrow at ${d.pitch}`,
    paragraphs: [
      `You are booked for ${d.teamName}: ${d.when} at ${d.pitch}.`,
      "You can check in from 30 minutes before kick-off, when you get to the pitch.",
    ],
    cta: { label: "Open the match", url: d.matchUrl },
  }),

  keeper_checkin_30m: (d) => ({
    title: "Check in now",
    subject: `Check-in is open: ${d.pitch}`,
    paragraphs: [
      `Check-in is open for your match at ${d.pitch} (${d.when}).`,
      "Tap the button when you get to the pitch. We use your location once.",
    ],
    cta: { label: "Check in", url: d.matchUrl },
  }),

  keeper_photo_team: (d) => ({
    title: "Your keeper has arrived",
    subject: `${d.keeperName} has arrived at ${d.pitch}`,
    paragraphs: [
      `${d.keeperName} checked in at ${d.pitch} and added a photo so you can find them.`,
      d.when,
    ],
    cta: { label: "See the photo", url: d.matchUrl },
    note: "Only you and MatchKeeper can see the photo. It is deleted 120 days after the match.",
  }),

  team_played_prompt: (d) => ({
    title: `Did ${d.keeperName} play?`,
    subject: `Did ${d.keeperName} play at ${d.pitch}?`,
    paragraphs: [
      `Your match at ${d.pitch} has finished.`,
      d.free
        ? "Confirm it was played, or tell us if something went wrong."
        : "Confirm it was played so the keeper's transfer can be sent, or tell us if something went wrong.",
      d.free
        ? "If you do nothing, we close the booking automatically three days after the match."
        : "If you do nothing, the keeper's transfer is sent automatically three days after the match if they checked in.",
    ],
    cta: { label: "Answer now", url: d.matchUrl },
  }),

  team_played_reminder: (d) => ({
    title: "We still need your answer",
    subject: `Reminder: confirm your match at ${d.pitch}`,
    paragraphs: [
      `We have not heard from you about the match with ${d.keeperName} at ${d.pitch}.`,
      d.free
        ? "Confirm it was played, or report a problem. Otherwise we close the booking automatically three days after the match."
        : "Confirm it was played, or report a problem. Otherwise the keeper's transfer is sent automatically three days after the match if they checked in.",
    ],
    cta: { label: "Answer now", url: d.matchUrl },
  }),

  team_autorelease_notice: (d) => ({
    title: "The keeper transfer is due soon",
    subject: `Transfer for ${d.pitch} is due on ${d.releaseOn}`,
    paragraphs: [
      `The transfer for ${d.keeperName} at ${d.pitch} is due automatically on ${d.releaseOn}.`,
      "If something went wrong, report it before then.",
    ],
    cta: { label: "Review the match", url: d.matchUrl },
  }),

  review_request_team: (d) => ({
    title: `How was ${d.keeperName}?`,
    subject: `How was ${d.keeperName} at ${d.pitch}?`,
    paragraphs: [
      `Thanks for playing at ${d.pitch}.`,
      `Leave a quick review of ${d.keeperName}. It takes under a minute and helps other teams choose a keeper.`,
    ],
    cta: { label: "Leave a review", url: d.matchUrl },
  }),

  payment_released_keeper: (d) => ({
    title: `You've been paid ${d.amount}`,
    subject: `Payment sent: ${d.amount} for ${d.pitch}`,
    paragraphs: [
      `${d.amount} for the match at ${d.pitch} (${d.teamName}) was sent to your Stripe account.`,
      ...(d.debt ? [`${d.debt} was taken from this payment to repay a disputed payment.`] : []),
      "Stripe pays it to your bank on its normal schedule.",
    ],
    cta: { label: "See your payments", url: d.paymentsUrl },
  }),

  booking_cancelled_team: (d) => {
    const intro =
      d.by === "team"
        ? `You cancelled the booking with ${d.keeperName} for ${d.when} at ${d.pitch}.`
        : d.by === "keeper"
          ? `${d.keeperName} cancelled the booking for ${d.when} at ${d.pitch}.`
          : `MatchKeeper cancelled the booking with ${d.keeperName} for ${d.when} at ${d.pitch} after a report.`;
    return {
      title: "Booking cancelled",
      subject: `Booking cancelled: ${d.pitch}`,
      paragraphs: [
        intro,
        ...(d.free
          ? []
          : [
              d.refund
                ? `You are refunded ${d.refund}. A refund to a card can take several days to show on your statement.`
                : "No refund applies, because it was too close to kick-off.",
            ]),
        ...(d.keeperGets ? [`The keeper receives ${d.keeperGets}.`] : []),
        ...(d.by === "keeper" ? ["If the match is still open, other keepers can apply again."] : []),
      ],
      cta: { label: "View the match", url: d.matchUrl },
    };
  },

  booking_cancelled_keeper: (d) => {
    const intro =
      d.by === "team"
        ? `${d.teamName} cancelled the booking for ${d.when} at ${d.pitch}.`
        : d.by === "keeper"
          ? `You cancelled the booking for ${d.when} at ${d.pitch}.`
          : `MatchKeeper cancelled the booking for ${d.when} at ${d.pitch} after a report.`;
    return {
      title: "Booking cancelled",
      subject: `Booking cancelled: ${d.pitch}`,
      paragraphs: [
        intro,
        ...(d.free ? [] : [d.share ? `You are paid ${d.share} for the late cancellation.` : "No payment is due."]),
      ],
      cta: { label: "View the match", url: d.matchUrl },
    };
  },

  keeper_strike: (d) => {
    const reason =
      d.kind === "no_show"
        ? `A strike was added to your profile for the match at ${d.pitch}, because you did not show up.`
        : `A strike was added to your profile for cancelling the match at ${d.pitch} less than 24 hours before kick-off.`;
    const standing =
      d.level === "suspended"
        ? "Your account is suspended: you cannot apply to new matches. Write to us if you think this is a mistake."
        : d.level === "review"
          ? "Your profile will be reviewed by an admin."
          : "Late cancellations expire after 90 days and no-shows after 12 months. At 3 points your account is suspended.";
    return {
      title: "A strike was added to your profile",
      subject: d.level === "suspended" ? "Your MatchKeeper account is suspended" : "A strike was added to your profile",
      paragraphs: [reason, standing],
      cta: { label: "Open the match", url: d.matchUrl },
    };
  },

  booking_review_team: (d) => ({
    title: "Your booking is under review",
    subject: `Under review: ${d.pitch}`,
    paragraphs: [
      `We are reviewing the match with ${d.keeperName} at ${d.pitch} (${d.when}).`,
      d.free
        ? "We will write to you when it is resolved."
        : "No transfer is made while we review the match. We will write to you when it is resolved.",
    ],
    cta: { label: "View the match", url: d.matchUrl },
  }),

  booking_review_keeper: (d) => ({
    title: "Your booking is under review",
    subject: `Under review: ${d.pitch}`,
    paragraphs: [
      `We are reviewing the match for ${d.teamName} at ${d.pitch} (${d.when}).`,
      d.free
        ? "We will write to you when it is resolved."
        : "No transfer is made while we review the match. We will write to you when it is resolved.",
    ],
    cta: { label: "View the match", url: d.matchUrl },
  }),

  payout_failed_keeper: (d) => ({
    title: "Stripe could not pay out to your bank",
    subject: "Action needed: your payout failed",
    paragraphs: [
      "Stripe tried to send a payout to your bank and it failed.",
      ...(d.message ? [`Stripe says: ${d.message}`] : []),
      "Your money is safe in your Stripe balance. Update your bank details in your Stripe dashboard so payouts can continue.",
    ],
    cta: { label: "Open your payments", url: d.paymentsUrl },
  }),

  checkout_expired_team: (d) => ({
    title: "Your booking was not completed",
    subject: `Booking not completed: ${d.pitch}`,
    paragraphs: [
      `You started booking ${d.keeperName} for the match at ${d.pitch}, but the payment was not completed.`,
      "Nothing was charged. The keeper's application may still be open, so you can book again.",
    ],
    cta: { label: "Back to the match", url: d.matchUrl },
  }),
};
