"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminProfile, staff, type Staff } from "@/contracts/access";
import { customerStatus } from "@/contracts/commerce";
import { message, request } from "./request";
import { statusLabel } from "./shared";

export function StaffForm({ person, self }: { person: Staff; self: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState<string>(person.status);
  const [profile, setProfile] = useState<string>(person.profile ?? "");
  const change = useMutation({
    mutationFn: (reason: string | undefined) =>
      request("admin/staff/" + encodeURIComponent(person.id), staff, "PATCH", {
        profile,
        status,
        expectedProfile: person.profile,
        expectedStatus: person.status,
        reason,
      }),
    onSuccess: () => {
      if (self) window.location.replace("/sign-in");
      else router.refresh();
    },
  });
  return (
    <form
      method="post"
      aria-label={"Access for " + person.name}
      className="filters"
      onSubmit={(event) => {
        event.preventDefault();
        if (self && !window.confirm("Change your own access and sign out?"))
          return;
        const reason = new FormData(event.currentTarget).get("reason");
        change.mutate(typeof reason === "string" ? reason : undefined);
      }}
    >
      <label>
        Profile
        <select
          required
          value={profile}
          onChange={(event) => setProfile(event.target.value)}
        >
          {!person.profile && <option value="">Assign a profile</option>}
          {adminProfile.options.map((p) => (
            <option key={p} value={p}>
              {statusLabel(p)} Admin
            </option>
          ))}
        </select>
      </label>
      <label>
        Access
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          {customerStatus.options.map((s) => (
            <option key={s} value={s}>
              {statusLabel(s)}
            </option>
          ))}
        </select>
      </label>
      {status === "SUSPENDED" && (
        <label>
          Suspension reason
          <input required name="reason" maxLength={240} />
        </label>
      )}
      <button
        disabled={
          change.isPending ||
          change.isSuccess ||
          (status === person.status && profile === person.profile)
        }
        className="primary"
      >
        Save access
      </button>
      {change.error && (
        <p role="alert">
          {message(change.error)}{" "}
          <button type="button" onClick={() => router.refresh()}>
            Refresh staff
          </button>
        </p>
      )}
    </form>
  );
}
