import { describe, expect, it } from "vitest";
import { captchaToken, mailProblem, returnOrigin } from "../src/lib/auth/security";

const form = (value?: string) => { const data = new FormData(); if (value !== undefined) data.set("cf-turnstile-response", value); return data; };

describe("sign-in security", () => {
  it("passes on only a plausible anti-bot token", () => {
    expect([form(), form(""), form("x".repeat(2049)), form("token")].map(captchaToken)).toEqual([undefined, undefined, undefined, "token"]);
  });
  it("returns from Google only to an address of this app", () => {
    const site = "https://azlazm.my.id";
    expect(returnOrigin("https://azla.vercel.app", site)).toBe("https://azla.vercel.app");
    for (const other of [null, "https://evil.example", "https://azlazm.my.id.evil.example"]) expect(returnOrigin(other, site)).toBe(site);
  });
  it("tells e-mail trouble apart from other errors", () => {
    expect(mailProblem({ code: "over_email_send_rate_limit" })).toBe("auth.emailLimit");
    expect(mailProblem({ status: 500, message: "Error sending confirmation email" })).toBe("auth.emailFailed");
    expect(mailProblem({ status: 500, message: "Database error saving new user" })).toBeNull();
  });
});
