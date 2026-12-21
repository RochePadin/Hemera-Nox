"use client";

export default function CatalogError({ reset }: { reset: () => void }) {
  return (
    <div className="catalog">
      <h1>Page unavailable</h1>
      <p className="mb-4" role="alert">
        We couldn’t load this page. Please try again.
      </p>
      <button className="primary" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
