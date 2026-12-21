"use client";

import { Icon } from "@/components/icon";
import { Label } from "@radix-ui/react-label";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useState } from "react";
import { useCartEdits } from "@/features/commerce/cart";
import { joinCart } from "@/features/commerce/request";
import { sessionChanges } from "./session";
import { z } from "zod";
import {
  credentials,
  registration,
  profile,
  passwordChange,
} from "@/contracts/identity";

async function submitAuth(action: string, body: unknown) {
  const changesOwner = ["sign-out", "sign-in/email", "sign-up/email"].includes(
    action,
  );
  try {
    const response = await fetch("/api/auth/" + action, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok && changesOwner) sessionChanges?.postMessage("changed");
    return response.ok;
  } catch {
    if (changesOwner) {
      window.location.reload();
      return;
    }
    return false;
  }
}

export function SignOut() {
  const edits = useCartEdits();
  const [failed, setFailed] = useState(false);
  return (
    <button
      className="icon-link"
      disabled={edits.changingOwner}
      title={failed ? "Retry sign out" : "Sign out"}
      aria-label={failed ? "Retry sign out" : "Sign out"}
      onClick={async () => {
        if (!edits.beginIdentityChange("sign-out")) return;
        const result = await submitAuth("sign-out", {});
        if (result) window.location.replace("/");
        else if (result === false) {
          edits.identityUnchanged();
          setFailed(true);
        }
      }}
    >
      {failed ? <span role="alert">Retry sign out</span> : <Icon name="exit" />}
    </button>
  );
}

export function AccessForm({
  join = false,
  next,
}: {
  join?: boolean;
  next?: string;
}) {
  const edits = useCartEdits();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting, isReady },
  } = useForm({
    resolver: zodResolver(
      credentials.extend({
        name: join ? registration.shape.name : z.undefined().optional(),
      }),
    ),
  });
  const [failed, setFailed] = useState(false);
  return (
    <form
      noValidate
      method="post"
      onSubmit={handleSubmit(async (body) => {
        if (!edits.beginIdentityChange("sign-in")) return;
        setFailed(false);
        const result = await submitAuth(
          join ? "sign-up/email" : "sign-in/email",
          body,
        );
        if (result) {
          await joinCart(
            edits.reviewRequired && next === "/checkout" ? "/cart" : next,
          );
        } else if (result === false) {
          edits.identityUnchanged();
          setFailed(true);
        }
      })}
    >
      {join && (
        <div>
          <Label htmlFor="name">Name</Label>
          <input
            id="name"
            autoComplete="name"
            required
            {...register("name")}
            aria-invalid={"name" in errors}
            aria-describedby={"name" in errors ? "name-error" : undefined}
          />
          {"name" in errors && (
            <p role="alert" id="name-error">
              Enter your name using 1–100 characters.
            </p>
          )}
        </div>
      )}
      <div>
        <Label htmlFor="email">Email address</Label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          {...register("email")}
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
        {errors.email && (
          <p role="alert" id="email-error">
            {errors.email.message}
          </p>
        )}
      </div>
      <div>
        <Label htmlFor="password">Password</Label>
        <input
          id="password"
          type="password"
          autoComplete={join ? "new-password" : "current-password"}
          required
          {...register("password")}
          aria-invalid={!!errors.password}
          aria-describedby={
            errors.password || join ? "password-help" : undefined
          }
        />
        {errors.password ? (
          <p role="alert" id="password-help">
            {errors.password.message}
          </p>
        ) : (
          join && (
            <p id="password-help" className="mt-2 text-sm text-silver">
              Use 15–128 characters.
            </p>
          )
        )}
      </div>
      {failed && (
        <p role="alert">
          Unable to {join ? "register" : "sign in"}. Check your details and try
          again.
        </p>
      )}
      <button
        className="primary"
        disabled={
          !isReady ||
          isSubmitting ||
          edits.changingOwner ||
          edits.pending.length > 0
        }
      >
        {isSubmitting ? "Please wait…" : join ? "Create account" : "Sign in"}
      </button>
    </form>
  );
}

export function Settings({ name }: { name: string }) {
  const edit = useForm({
    resolver: zodResolver(profile),
    defaultValues: { name },
  });
  const change = useForm<z.input<typeof passwordChange>>({
    resolver: zodResolver(passwordChange),
    defaultValues: {
      revokeOtherSessions: true,
      currentPassword: "",
      newPassword: "",
    },
  });
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  return (
    <>
      <form
        method="post"
        onSubmit={edit.handleSubmit(async (body) => {
          setMessage(
            (await submitAuth("update-user", body))
              ? "Name saved."
              : "Unable to save. Try again.",
          );
        })}
      >
        <div>
          <Label htmlFor="display">Display name</Label>
          <input
            id="display"
            defaultValue={name}
            readOnly={!edit.formState.isReady}
            required
            maxLength={100}
            autoComplete="name"
            {...edit.register("name")}
            aria-invalid={!!edit.formState.errors.name}
            aria-describedby={
              edit.formState.errors.name ? "display-error" : undefined
            }
          />
          {edit.formState.errors.name && (
            <p role="alert" id="display-error">
              Enter a name.
            </p>
          )}
        </div>
        <button
          className="primary"
          disabled={!edit.formState.isReady || edit.formState.isSubmitting}
        >
          Save name
        </button>
        <p role="status">{message}</p>
      </form>
      <details>
        <summary className="cursor-pointer underline underline-offset-4">
          Change password
        </summary>
        <form
          method="post"
          onSubmit={change.handleSubmit(async (body) => {
            if (await submitAuth("change-password", body)) {
              change.reset();
              setNotice(
                "Password changed. Other sessions have been signed out.",
              );
            } else
              setNotice("Password change failed. Check your current password.");
          })}
        >
          <div>
            <Label htmlFor="current">Current password</Label>
            <input
              id="current"
              type="password"
              autoComplete="current-password"
              required
              maxLength={128}
              {...change.register("currentPassword")}
            />
          </div>
          <div>
            <Label htmlFor="new">New password (15–128 characters)</Label>
            <input
              id="new"
              type="password"
              autoComplete="new-password"
              required
              minLength={15}
              maxLength={128}
              {...change.register("newPassword")}
              aria-invalid={!!change.formState.errors.newPassword}
              aria-describedby={
                change.formState.errors.newPassword ? "new-error" : undefined
              }
            />
            {change.formState.errors.newPassword && (
              <p role="alert" id="new-error">
                {change.formState.errors.newPassword.message}
              </p>
            )}
          </div>
          <button
            className="primary"
            disabled={
              !change.formState.isReady || change.formState.isSubmitting
            }
          >
            Update password
          </button>
          <p role="status">{notice}</p>
        </form>
      </details>
    </>
  );
}
