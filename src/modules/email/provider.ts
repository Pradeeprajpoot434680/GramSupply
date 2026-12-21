import nodemailer from "nodemailer";
import {
  providerConfiguration,
  type EnvironmentInput,
} from "@/config/environment";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  idempotencyKey?: string;
};
export interface EmailProvider {
  send(mail: Mail): Promise<void>;
}

export class EmailDeliveryError extends Error {
  constructor(
    status: number,
    public readonly permanent: boolean,
    public readonly retryAfter = 0,
  ) {
    super(`Email provider rejected the request (${status}).`);
  }
}

function retryAfterSeconds(header: string | null) {
  if (!header) return 0;
  const value = /^\d+$/.test(header)
    ? Number(header)
    : (Date.parse(header) - Date.now()) / 1000;
  return Number.isFinite(value) ? Math.max(0, Math.ceil(value)) : 0;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );

export function emailTemplate(mail: Mail) {
  return `<!doctype html><html lang="en"><body style="margin:0;background:#f5f7ee;padding:24px;font-family:Arial,sans-serif;color:#182b23"><main style="max-width:580px;margin:auto;background:white;border-radius:12px;padding:24px"><p style="color:#18543d;font-weight:bold">GramSupply</p><h1 style="font-size:22px">${escape(mail.subject)}</h1><p style="line-height:1.6;overflow-wrap:anywhere">${escape(mail.text).replaceAll("\n", "<br>")}</p></main></body></html>`;
}

export function emailProvider(
  source: EnvironmentInput = process.env,
  request = fetch,
): EmailProvider {
  const config = providerConfiguration(source);
  const from = source.EMAIL_FROM || source.SMTP_FROM;
  if (!from) throw new Error("Set EMAIL_FROM.");
  if (config.EMAIL_PROVIDER === "resend") {
    const key = source.RESEND_API_KEY;
    if (!key) throw new Error("Set RESEND_API_KEY.");
    return {
      async send(mail) {
        const response = await request("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            ...(mail.idempotencyKey
              ? { "Idempotency-Key": mail.idempotencyKey }
              : {}),
          },
          body: JSON.stringify({
            from,
            to: [mail.to],
            subject: mail.subject,
            text: mail.text,
            html: emailTemplate(mail),
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok)
          throw new EmailDeliveryError(
            response.status,
            response.status >= 400 &&
              response.status < 500 &&
              ![408, 409, 425, 429].includes(response.status),
            retryAfterSeconds(response.headers.get("retry-after")),
          );
      },
    };
  }
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASSWORD: pass } = source;
  if (!host || Boolean(user) !== Boolean(pass))
    throw new Error("Incomplete SMTP configuration.");
  const secure = source.SMTP_SECURE === "true";
  const loopback =
    config.APP_ENV === "development" &&
    !user &&
    ["localhost", "127.0.0.1", "::1"].includes(host);
  const transport = nodemailer.createTransport({
    host,
    port: Number(source.SMTP_PORT || (secure ? 465 : 587)),
    secure,
    requireTLS: !secure && !loopback,
    auth: user ? { user, pass } : undefined,
    connectionTimeout: 8_000,
    greetingTimeout: 8_000,
    socketTimeout: 15_000,
  });
  return {
    async send(mail) {
      const result = await transport.sendMail({
        from,
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: emailTemplate(mail),
        ...(mail.idempotencyKey
          ? { messageId: `<${mail.idempotencyKey}@gramsupply.invalid>` }
          : {}),
      });
      if (!result.accepted.length)
        throw new Error("SMTP did not accept the message.");
    },
  };
}
