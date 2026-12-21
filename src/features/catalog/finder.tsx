"use client";

import { useState, useRef, useEffect } from "react";
import { Icon } from "@/components/icon";
import Link from "next/link";
import { m, LazyMotion, domAnimation } from "motion/react";
import { useExperience } from "@/scene/experience";
import { useForm } from "react-hook-form";
import { useMutation } from "@tanstack/react-query";
import {
  centavos,
  pesos,
  occasions,
  moods,
  families,
  intensities,
  finderMatches,
  finderInput,
  type FinderInput,
} from "@/contracts/catalog";
import { message, request } from "@/features/commerce/request";
import { Flacon } from "./flacon";
import { CompareButton } from "./compare-button";

const steps = [
  { field: "occasion", title: "When will you wear it?", options: occasions },
  { field: "mood", title: "How do you want to feel?", options: moods },
  { field: "family", title: "Which scents draw you in?", options: families },
  {
    field: "intensity",
    title: "How noticeable should it be?",
    options: intensities,
  },
] as const;
const names = {
  EVERYDAY: "Every day",
  WORK: "At work",
  EVENING: "In the evening",
  SPECIAL: "On a special occasion",
  BRIGHT: "Bright",
  CALM: "Calm",
  CONFIDENT: "Confident",
  MYSTERIOUS: "Mysterious",
  FRESH: "Fresh · citrus and sea air",
  FLORAL: "Floral · rose and sampaguita",
  WOODY: "Woody · cedar and sandalwood",
  AMBER: "Amber · resins and spice",
  GOURMAND: "Gourmand · vanilla and cacao",
  LIGHT: "Light and close to the skin",
  MODERATE: "Moderate, with a soft trail",
  BOLD: "Bold and lingering",
};
type Draft = Record<(typeof steps)[number]["field"] | "budget", string>;
const defaults: Draft = {
  occasion: "",
  mood: "",
  family: "",
  intensity: "",
  budget: "",
};

export function Finder() {
  const [index, setIndex] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const reduce = useExperience() === "reduced";
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isReady },
    clearErrors,
  } = useForm<Draft>({ defaultValues: defaults });
  const {
    data,
    mutate,
    isPending,
    error,
    reset: clear,
  } = useMutation({
    mutationFn: (answers: FinderInput) =>
      request("finder", finderMatches, "POST", answers),
  });
  const step = steps[index];
  const submit = handleSubmit(({ budget, ...options }) => {
    if (step) {
      setIndex(index + 1);
      return;
    }
    const values = Object.fromEntries(
      Object.entries(options).filter(([, v]) => v),
    );
    const answers = finderInput.safeParse({
      ...values,
      ...(budget.trim() ? { maxPrice: centavos(budget.trim()) } : {}),
    });
    if (!answers.success) {
      setError(
        "budget",
        {
          message:
            "Enter ₱0 to ₱1,000,000 with up to two decimal places, without commas.",
        },
        { shouldFocus: true },
      );
      return;
    }
    mutate(answers.data);
  });
  const hasResults = !!data;
  const focusNeeded = useRef(false);
  useEffect(() => {
    if (focusNeeded.current) title.current?.focus();
    focusNeeded.current = true;
  }, [index, hasResults]);
  return (
    <LazyMotion features={domAnimation}>
      {data ? (
        <section className="matches">
          <h2 ref={title} tabIndex={-1}>
            {data.length ? "Your matches" : "No bottles within this budget"}
          </h2>
          {!data.length && (
            <p className="lead">
              Try a higher limit or leave the budget blank to see all available
              sizes.
            </p>
          )}
          <div className="actions">
            <button onClick={() => clear()}>Edit answers</button>
            <button
              onClick={() => {
                reset();
                setIndex(0);
                clear();
              }}
            >
              Start over
            </button>
          </div>
          <div className="shelf">
            {data.map(({ fragrance, variant, reasons }) => (
              <div key={fragrance.id} className="compare-card">
                <Link
                  href={{
                    pathname: "/fragrances/" + fragrance.slug,
                    query: { sku: variant.sku },
                  }}
                >
                  <Flacon item={fragrance} />
                  <h2>{fragrance.name}</h2>
                  <p className="maker">{fragrance.brand.name}</p>
                  <p className="reason">{reasons.join(" · ")}</p>
                  <p className="flex items-center gap-2">
                    {variant.sizeMl} ml · {variant.concentration} ·{" "}
                    {pesos(variant.unitPrice)} <Icon name="next" size={17} />
                  </p>
                </Link>
                <CompareButton item={fragrance} sku={variant.sku} />
              </div>
            ))}
          </div>
        </section>
      ) : (
        <form method="post" onSubmit={submit} noValidate>
          <div className="finder-track">
            <span>Question {index + 1} of 5</span>
            <progress value={index + 1} max={5} aria-label="Finder progress" />
          </div>
          <m.div
            key={index}
            initial={index === 0 || reduce ? false : { opacity: 0.5, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
          >
            <h2 ref={title} tabIndex={-1} id="question">
              {step?.title ?? "What’s your budget per bottle?"}
            </h2>
            {step ? (
              <fieldset aria-labelledby="question">
                {[...step.options, "" as const].map((value) => (
                  <label key={value}>
                    <input
                      type="radio"
                      {...register(step.field)}
                      value={value}
                    />
                    {value ? names[value] : "No preference"}
                  </label>
                ))}
              </fieldset>
            ) : (
              <>
                <p className="lead">
                  Leave this blank for any price. Delivery is separate.
                </p>
                <label>
                  Maximum price in pesos (₱)
                  <input
                    inputMode="decimal"
                    placeholder="3500"
                    {...register("budget")}
                    disabled={isPending}
                    aria-invalid={!!errors.budget}
                    aria-describedby={
                      errors.budget ? "budget-error" : undefined
                    }
                  />
                </label>
                {errors.budget && (
                  <p id="budget-error" role="alert">
                    {errors.budget.message}
                  </p>
                )}
              </>
            )}
          </m.div>
          {error && <p role="alert">{message(error)}</p>}
          <div className="actions">
            {index > 0 && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  clearErrors();
                  clear();
                  setIndex(index - 1);
                }}
              >
                Back
              </button>
            )}
            <button
              key="submit"
              className="primary"
              disabled={!isReady || isPending}
            >
              {step
                ? "Next"
                : isPending
                  ? "Finding matches…"
                  : error
                    ? "Try again"
                    : "Find my fragrances"}
            </button>
          </div>
        </form>
      )}
    </LazyMotion>
  );
}
