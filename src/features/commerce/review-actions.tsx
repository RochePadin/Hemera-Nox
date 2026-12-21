"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Attachments } from "./attachments";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Icon } from "@/components/icon";
import {
  managedReview,
  ownReview,
  reviewInput,
  helpfulResult,
  type ReviewedSize,
  type Decision,
  type OwnReview,
  type ReviewInput,
} from "@/contracts/reviews";
import { request, message, StoreError } from "./request";

const draft = reviewInput.extend({
  rating: z.coerce.number().pipe(reviewInput.shape.rating),
});

function ReviewError({ error }: { error: Error }) {
  const router = useRouter();
  return (
    <p role="alert">
      {error instanceof StoreError
        ? message(error)
        : "Save unconfirmed. Check the latest review status."}{" "}
      <button
        type="button"
        className="underline"
        onClick={() => router.refresh()}
      >
        Refresh
      </button>
    </p>
  );
}

export function ReviewForm({
  slug,
  sizes,
}: {
  slug: string;
  sizes: ReviewedSize[];
}) {
  const [mediaIds, setMediaIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const {
    register,
    handleSubmit,
    formState: { errors, isReady },
  } = useForm({ resolver: zodResolver(draft) });
  const post = useMutation({
    mutationFn: (input: ReviewInput) =>
      request("fragrances/" + slug + "/reviews", ownReview, "POST", input),
    onSuccess: () => router.refresh(),
  });
  return (
    <form
      className="paper review-form"
      method="post"
      noValidate
      onSubmit={handleSubmit((input) => {
        if (!busy) post.mutate({ ...input, mediaIds });
      })}
    >
      <fieldset aria-describedby={errors.rating ? "rating-error" : undefined}>
        <legend>Rate this fragrance</legend>
        <div className="rating-pick">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} title={n === 1 ? "1 star" : n + " stars"}>
              <input
                type="radio"
                value={n}
                {...register("rating")}
                aria-label={n === 1 ? "1 star" : n + " stars"}
              />
              <Icon name="rating" size={26} />
            </label>
          ))}
        </div>
        {errors.rating && (
          <p id="rating-error" role="alert">
            Choose a star rating.
          </p>
        )}
      </fieldset>
      {sizes.length > 1 ? (
        <label>
          Purchased size
          <select {...register("variantId")} aria-invalid={!!errors.variantId}>
            <option value="">Select your bottle</option>
            {sizes.map((size) => (
              <option key={size.variantId} value={size.variantId}>
                {size.sizeMl} ml · {size.concentration}
              </option>
            ))}
          </select>
          {errors.variantId && (
            <span role="alert">Select a delivered size.</span>
          )}
        </label>
      ) : (
        <small>
          {sizes[0].sizeMl} ml · {sizes[0].concentration}
        </small>
      )}
      <label>
        Your review (optional)
        <textarea
          {...register("body")}
          rows={4}
          maxLength={2000}
          placeholder="How did the scent change as you wore it?"
          aria-describedby="review-help"
          aria-invalid={!!errors.body}
        />
      </label>
      <small id="review-help" className="text-silver">
        Public after approval. Leave out personal details.
      </small>
      {errors.body && <p role="alert">Use up to 2,000 characters.</p>}
      <details>
        <summary className="cursor-pointer py-2 underline">
          Rate individual qualities (optional)
        </summary>
        {(
          [
            ["longevity", "Longevity"],
            ["projection", "Projection"],
            ["scentAccuracy", "Scent accuracy"],
          ] as const
        ).map(([field, label]) => (
          <label key={field}>
            {label}
            <select
              {...register(field, {
                setValueAs: (value) => (value ? Number(value) : undefined),
              })}
            >
              <option value="">Unrated</option>
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} / 5
                </option>
              ))}
            </select>
          </label>
        ))}
      </details>
      <fieldset disabled={post.isPending || post.isSuccess}>
        <Attachments purpose="REVIEW" onChange={setMediaIds} onBusy={setBusy} />
      </fieldset>
      <button
        className="primary"
        disabled={busy || !isReady || post.isPending || post.isSuccess}
      >
        {post.isPending ? "Sending…" : "Submit review"}
      </button>
      {post.error && <ReviewError error={post.error} />}
    </form>
  );
}

export function Moderate({ id, status }: Pick<OwnReview, "id" | "status">) {
  const [reason, setReason] = useState("");
  const router = useRouter();
  const change = useMutation({
    mutationFn: (status: Decision) =>
      request("admin/reviews/" + id, managedReview, "PATCH", {
        status,
        reason: status === "REJECTED" ? reason : undefined,
      }),
    onSuccess: () => router.refresh(),
  });
  const disabled = change.isPending || change.isSuccess;
  return (
    <div className="actions">
      {status !== "APPROVED" && (
        <button
          className="primary"
          disabled={disabled}
          onClick={() => change.mutate("APPROVED")}
        >
          Approve
        </button>
      )}
      {status !== "REJECTED" && (
        <>
          <label>
            Rejection reason
            <input
              value={reason}
              maxLength={240}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <button
            disabled={disabled || !reason.trim()}
            onClick={() => change.mutate("REJECTED")}
          >
            Reject
          </button>
        </>
      )}
      {change.error && <ReviewError error={change.error} />}
    </div>
  );
}

export function Helpful({
  id,
  voted,
  count,
}: {
  id: string;
  voted: boolean;
  count: number;
}) {
  const router = useRouter();
  const change = useMutation({
    mutationFn: () =>
      request(
        "me/reviews/" + id + "/helpful",
        helpfulResult,
        voted ? "DELETE" : "PUT",
      ),
    onSuccess: () => router.refresh(),
  });
  return (
    <div className="actions">
      <button
        aria-pressed={voted}
        disabled={change.isPending || change.isSuccess}
        onClick={() => change.mutate()}
      >
        {voted ? "Remove helpful vote" : "Helpful"} · {count}
      </button>
      {change.error && <ReviewError error={change.error} />}
    </div>
  );
}
