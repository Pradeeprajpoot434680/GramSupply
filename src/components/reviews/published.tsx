import type { PurchaseReviewKind } from "@prisma/client";
import { publishedReviews } from "@/modules/reviews/service";
import { ReviewForm } from "./form";
export async function PublishedReviews({
  kind,
  subjectId,
}: {
  kind: PurchaseReviewKind;
  subjectId: string;
}) {
  const summary = await publishedReviews(kind, subjectId);
  if (!summary.count) return null;
  return (
    <section className="panel space-y-3">
      <h2 className="text-xl font-semibold">Verified purchase reviews</h2>
      <p>
        {summary.average?.toFixed(1)} out of 5 · {summary.count} published
        reviews
      </p>
      {summary.rows.map((review) => (
        <article key={review.id} className="rounded border p-3">
          <p>{review.rating} out of 5</p>
          <p className="whitespace-pre-wrap break-words">{review.comment}</p>
          <details>
            <summary>Report review</summary>
            <ReviewForm action="report" id={review.id} label="Send report">
              <label className="grid gap-1">
                Reason
                <input
                  name="reason"
                  className="rounded border p-2"
                  required
                  minLength={5}
                  maxLength={500}
                />
              </label>
            </ReviewForm>
          </details>
        </article>
      ))}
    </section>
  );
}
