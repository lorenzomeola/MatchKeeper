import assert from "node:assert/strict";
import test from "node:test";
import { webmailFor } from "./mail-provider.ts";

test("webmail: known providers, ignoring case, spaces and plus-addresses", () => {
  assert.equal(webmailFor(" Someone+mk@Gmail.com ")?.label, "Gmail");
  assert.equal(webmailFor("a@hotmail.co.uk")?.href, "https://outlook.live.com/mail/");
  assert.equal(webmailFor("a@icloud.com")?.label, "iCloud Mail");
});

test("webmail: unknown domains and malformed addresses give no link", () => {
  assert.equal(webmailFor("a@mycompany.co.uk"), null);
  assert.equal(webmailFor("gmail.com.evil.io"), null);
  assert.equal(webmailFor(""), null);
});
