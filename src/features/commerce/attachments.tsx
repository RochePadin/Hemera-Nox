"use client";
import { useEffect, useRef, useState } from "react";
import {
  photoTypes,
  videoTypes,
  type Attachment,
  type Purpose,
} from "@/contracts/media";
import { sessionChanges } from "@/features/auth/session";
import { uploadMedia, message } from "./request";

export function MediaGallery({ media }: { media: Attachment[] }) {
  if (!media.length) return null;
  return (
    <div className="my-3 flex flex-wrap items-start gap-3">
      {media.map(({ id, mime }, index) => {
        const url = "/api/v1/media/" + id;
        return mime === "video/webm" ? (
          <video
            key={id}
            aria-label="Buyer video"
            className="w-72 max-w-full"
            controls
            preload="none"
            src={url}
          />
        ) : (
          <a key={id} href={url} target="_blank" rel="noopener noreferrer">
            <picture>
              <img
                src={url}
                className="size-24 rounded-sm object-cover"
                width={96}
                height={96}
                alt={"Buyer photo " + (index + 1) + " · Open full size"}
                loading="lazy"
              />
            </picture>
          </a>
        );
      })}
    </div>
  );
}

export function Attachments({
  purpose,
  onChange,
  onBusy,
}: {
  purpose: Purpose;
  onChange: (ids: string[]) => void;
  onBusy: (busy: boolean) => void;
}) {
  const [media, setMedia] = useState<Attachment[]>([]);
  const [pending, setPending] = useState<File>();
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const review = purpose === "REVIEW";
  const photos = media.filter((item) => item.mime === "image/jpeg").length;
  const hasVideo = photos < media.length;
  useEffect(() => {
    const reset = () => {
      active.current?.abort();
      setMedia([]);
      setError("");
      setPending(undefined);
      onChange([]);
      onBusy(false);
    };
    sessionChanges?.addEventListener("message", reset);
    window.addEventListener("pagehide", reset);
    return () => {
      active.current?.abort();
      sessionChanges?.removeEventListener("message", reset);
      window.removeEventListener("pagehide", reset);
    };
  }, [onBusy, onChange]);
  function update(next: Attachment[]) {
    setMedia(next);
    onChange(next.map((item) => item.id));
  }
  async function upload(file: File) {
    setError("");
    setPending(file);
    onBusy(true);
    const video = videoTypes.includes(file.type);
    if (
      video
        ? !review || hasVideo
        : !photoTypes.includes(file.type) || photos >= 5
    ) {
      setError("Choose an allowed file within the attachment limits.");
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    try {
      const id = await uploadMedia(file, purpose, controller.signal);
      if (!controller.signal.aborted) {
        update([...media, { id, mime: video ? "video/webm" : "image/jpeg" }]);
        setPending(undefined);
        onBusy(false);
      }
    } catch (error) {
      if (!controller.signal.aborted) setError(message(error));
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  function removePending() {
    active.current?.abort();
    active.current = null;
    setPending(undefined);
    setError("");
    onBusy(false);
  }
  return (
    <div className="grid min-w-0 gap-2">
      <label>
        {review ? "Add a photo or video" : "Add a private photo"}
        <input
          type="file"
          disabled={!!pending || (photos === 5 && (!review || hasVideo))}
          accept={[...photoTypes, ...(review ? videoTypes : [])].join(",")}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void upload(file);
          }}
        />
      </label>
      <small>
        Up to five JPEG, PNG or WebP photos, 5 MiB each.
        {review ? " One MP4 or WebM video, up to 15 seconds and 25 MiB." : ""}
      </small>
      {error && <p role="alert">{error}</p>}
      {pending && (
        <div className="actions">
          {error ? (
            <button type="button" onClick={() => void upload(pending)}>
              Retry upload
            </button>
          ) : (
            <span role="status">
              Uploading… <progress aria-label="Uploading attachment" />
            </span>
          )}
          <button type="button" onClick={removePending}>
            {error ? "Dismiss" : "Cancel upload"}
          </button>
        </div>
      )}
      <MediaGallery media={media} />
      {media.map((item, index) => (
        <button
          key={item.id}
          type="button"
          disabled={!!pending}
          onClick={() => update(media.filter((m) => m.id !== item.id))}
        >
          Remove {item.mime === "video/webm" ? "video" : "photo " + (index + 1)}
        </button>
      ))}
    </div>
  );
}
