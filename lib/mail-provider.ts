const WEBMAIL: Record<string, { label: string; href: string }> = {
  "gmail.com": { label: "Gmail", href: "https://mail.google.com/" },
  "googlemail.com": { label: "Gmail", href: "https://mail.google.com/" },
  "outlook.com": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "outlook.co.uk": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "hotmail.com": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "hotmail.co.uk": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "live.com": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "live.co.uk": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "msn.com": { label: "Outlook", href: "https://outlook.live.com/mail/" },
  "yahoo.com": { label: "Yahoo Mail", href: "https://mail.yahoo.com/" },
  "yahoo.co.uk": { label: "Yahoo Mail", href: "https://mail.yahoo.com/" },
  "ymail.com": { label: "Yahoo Mail", href: "https://mail.yahoo.com/" },
  "icloud.com": { label: "iCloud Mail", href: "https://www.icloud.com/mail/" },
  "me.com": { label: "iCloud Mail", href: "https://www.icloud.com/mail/" },
  "mac.com": { label: "iCloud Mail", href: "https://www.icloud.com/mail/" },
};

/** Enlace al buzón web del proveedor del correo, o null si no es uno conocido. */
export function webmailFor(email: string): { label: string; href: string } | null {
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return WEBMAIL[domain] ?? null;
}
