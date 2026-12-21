import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { canAccessAccount } from "@/modules/users/policy";
import { accountTokenIdentity } from "@/modules/auth/token-identity";
import {
  claimJobs,
  failJob,
  finishMail,
  mailClaimIsCurrent,
} from "@/modules/operations/queue";
import { openEmail, sealedPrefix } from "./sealed";
import { EmailDeliveryError, emailProvider } from "./provider";

export function queueEmail(
  tx: Prisma.TransactionClient,
  userId: string,
  subject: string,
  body: string,
  options?: { id?: string; accountTokenId?: string },
) {
  return tx.emailOutbox.create({ data: { userId, subject, body, ...options } });
}

export async function processEmailOutbox(onlyId?: string) {
  const claimed = await claimJobs("mail", onlyId);
  let processed = 0,
    failed = 0,
    discarded = 0;
  await Promise.all(
    claimed.map(async (claim) => {
      try {
        const mail = await db.emailOutbox.findUnique({
          where: { id: claim.key },
          include: {
            user: {
              select: {
                email: true,
                emailVerifiedAt: true,
                role: true,
                status: true,
              },
            },
          },
        });
        if (!mail || mail.attempts !== claim.attempts) return;
        const { user } = mail;
        const sealed = mail.body.startsWith(sealedPrefix);
        let token = mail.accountTokenId;
        const text = openEmail(mail.body);
        // Legacy account-link jobs contain the token only in the sealed message.
        if (sealed && !token) {
          const raw = text.match(
            /\/(?:reset-password|verify-email)#([\w-]{43})(?=\s|$)/,
          )?.[1];
          if (raw) token = accountTokenIdentity(raw);
        }
        const liveToken =
          token &&
          (await db.accountToken.findFirst({
            where: {
              id: token,
              userId: mail.userId,
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
          }));
        const notification = await db.notification.findUnique({
          where: { id: claim.key },
          select: { type: true, resourceId: true, createdAt: true },
        });
        const obsoleteOffer =
          notification?.type === "DELIVERY_OFFER" &&
          !(await db.deliveryAssignment.findFirst({
            where: {
              deliveryId: notification.resourceId,
              deliveryPartnerId: mail.userId,
              status: "OFFERED",
              expiresAt: { gt: new Date() },
              createdAt: { lte: notification.createdAt },
            },
            select: { id: true },
          }));
        if (
          !canAccessAccount(user.status, user.role) ||
          (sealed ? !liveToken : !user.emailVerifiedAt) ||
          obsoleteOffer
        ) {
          discarded += await finishMail(claim, "discardedAt");
          return;
        }
        if (!(await mailClaimIsCurrent(claim))[0]?.current) return;
        await emailProvider().send({
          to: user.email,
          subject: mail.subject,
          text,
          idempotencyKey: claim.key,
        });
        processed += await finishMail(claim, "sentAt");
      } catch (error) {
        const rejected = error instanceof EmailDeliveryError;
        failed += await failJob(
          "mail",
          claim,
          rejected && error.permanent
            ? "PROVIDER_REJECTED"
            : "DELIVERY_UNCONFIRMED",
          rejected && error.permanent,
          rejected ? error.retryAfter : 0,
        );
      }
    }),
  );
  return { processed, failed, discarded };
}
