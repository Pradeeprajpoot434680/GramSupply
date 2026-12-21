"use server";

import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { invalid } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { updateAvailability } from "@/modules/users/service";
import {
  configureCapacity,
  offerDelivery,
  previewPayoutPolicy,
  respondToOffer,
  savePayoutPolicy,
} from "./dispatch";
import {
  issueCode,
  measurePackages,
  operateDelivery,
  recordLocation,
  verifyCode,
} from "./lifecycle";
import {
  configureVehicle,
  requestVerification,
  reviewPartner,
  submitDocument,
} from "./partners";
import {
  createSettlement,
  simulateSettlement,
} from "@/modules/finance/settlements";
import { remitCash } from "@/modules/finance/reporting";

import { uploadDeliveryProof } from "./proofs";
import {
  recordDeliveryExpense,
  reverseDeliveryExpense,
} from "@/modules/finance/adjustments";

import { executeJob } from "@/modules/operations/jobs";

export async function deliveryAction(
  operation: string,
  id: string,
  data: FormData,
) {
  try {
    const actor = await requireAuth();
    const values = Object.fromEntries(data);
    const optional = (key: string) => String(data.get(key) ?? "") || undefined;
    switch (operation) {
      case "availability":
        await updateAvailability(actor, data.get("status"));
        break;
      case "offer":
        await offerDelivery(id, actor, optional("partnerId"));
        break;
      case "respond":
        await respondToOffer(actor, id, data.get("decision"));
        break;
      case "advance":
        await operateDelivery(actor, id, {
          action: "advance",
          expected: data.get("expected"),
          reason: optional("reason"),
        });
        break;
      case "report":
        await operateDelivery(actor, id, {
          action: "report",
          issueType: data.get("issueType"),
          description: data.get("description"),
        });
        break;
      case "return":
      case "reassign":
        await operateDelivery(actor, id, {
          action: operation,
          reason: data.get("reason"),
        });
        break;
      case "resolve":
        await operateDelivery(actor, id, {
          action: "resolve",
          issueId: data.get("issueId"),
          resolution: data.get("resolution"),
        });
        break;
      case "measure":
        await measurePackages(actor, id, values);
        break;
      case "issue-code": {
        const items = [
          ...new Set(
            Array.from(data.keys())
              .filter((key) => key.startsWith("sellable:"))
              .map((key) => key.slice(9)),
          ),
        ];
        const inspection = items.map((itemId) => ({
          itemId,
          sellable: Number(data.get(`sellable:${itemId}`)),
          damaged: Number(data.get(`damaged:${itemId}`)),
          missing: Number(data.get(`missing:${itemId}`)),
        }));
        const code = await issueCode(actor, id, data.get("type"), inspection);
        return {
          ok: true as const,
          message: code.code
            ? `Development code ${code.code}. Valid for five minutes.`
            : "Verification code sent to your email.",
        };
      }
      case "verify-code":
        await verifyCode(actor, id, {
          type: data.get("type"),
          code: data.get("code"),
          cashConfirmed: data.get("cashConfirmed") === "on",
        });
        break;
      case "location":
        await recordLocation(
          actor,
          {
            latitude: optional("latitude") ? Number(data.get("latitude")) : NaN,
            longitude: optional("longitude")
              ? Number(data.get("longitude"))
              : NaN,
            accuracyMeters: optional("accuracyMeters")
              ? Number(data.get("accuracyMeters"))
              : undefined,
          },
          id || undefined,
        );
        break;
      case "vehicle":
        await configureVehicle(actor, {
          vehicleType: data.get("vehicleType"),
          vehicleNumber: optional("vehicleNumber"),
          serviceRadiusKm: data.get("serviceRadiusKm"),
          partnerId: id || undefined,
          maximumLoadKg: optional("maximumLoadKg"),
          maximumLoadVolumeCm3: optional("maximumLoadVolumeCm3"),
        });
        break;
      case "review":
        await reviewPartner(actor, {
          partnerId: id,
          decision: data.get("decision"),
          reason: optional("reason"),
        });
        break;
      case "document": {
        const file = data.get("file");
        if (!(file instanceof File)) invalid("Select a verification image.");
        await submitDocument(actor, data.get("type"), file);
        break;
      }
      case "proof": {
        const file = data.get("file");
        if (!(file instanceof File)) invalid("Select a proof image.");
        await uploadDeliveryProof(
          actor,
          id,
          data.get("type"),
          file,
          data.get("notes"),
        );
        break;
      }
      case "expense":
        await recordDeliveryExpense(actor, id, values);
        break;
      case "reverse-expense":
        await reverseDeliveryExpense(actor, id, data.get("description"));
        break;
      case "request-verification":
        await requestVerification(actor);
        break;
      case "capacity":
        await configureCapacity(actor, {
          ...values,
          active: data.get("active") === "on",
        });
        break;
      case "payout-policy": {
        assertRole(actor.role, ["ADMIN"]);
        const policy = {
          ...Object.fromEntries(
            [
              "name",
              "basePayout",
              "pickupDistanceRate",
              "deliveryDistanceRate",
              "weightRate",
              "minimumPayout",
              "maximumPayout",
            ].map((key) => [key, data.get(key)]),
          ),
          vehicleType: optional("vehicleType") ?? null,
          active: data.get("active") === "on",
        };
        if (data.get("intent") === "preview") {
          const estimate = previewPayoutPolicy({
            policy,
            pickupKm: data.get("pickupKm"),
            deliveryKm: data.get("deliveryKm"),
            weightKg: data.get("weightKg"),
          });
          return {
            ok: true as const,
            message: `Estimated partner payout ₹${estimate.toFixed(2)}.`,
          };
        }
        await savePayoutPolicy(actor, policy);
        break;
      }
      case "dispatch": {
        assertRole(actor.role, ["ADMIN"]);
        const job = await executeJob("delivery");
        if (job.status === "SKIPPED")
          return {
            ok: true as const,
            message: "A delivery job is already running.",
          };
        const result = job.data as { offered: number; expiredOffers: number };
        return {
          ok: true as const,
          message: `${result.offered} offers created. ${result.expiredOffers} expired offers checked.`,
        };
      }
      case "settlement-create":
        await createSettlement(actor, {
          recipientId: data.get("recipientId"),
          idempotencyKey: data.get("idempotencyKey"),
        });
        break;
      case "settlement-simulate":
        await simulateSettlement(actor, id, data.get("result"));
        break;
      case "reconcile": {
        assertRole(actor.role, ["ADMIN"]);
        const job = await executeJob("reconciliation");
        if (job.status === "SKIPPED")
          return {
            ok: true as const,
            message: "Reconciliation is already running.",
          };
        const result = job.data as { discrepancies: number };
        return {
          ok: true as const,
          message: `${result.discrepancies} ledger discrepancies found.`,
        };
      }
      case "remit":
        await remitCash(actor, id);
        break;
      default:
        invalid("Unknown operation.");
    }
    return { ok: true as const, message: "Updated." };
  } catch (error) {
    return { ok: false as const, message: safeError(error).message };
  }
}
