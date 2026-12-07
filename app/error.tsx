"use client";

import Link from "next/link";

export default function Error({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section>
      <h1 className="display display-sm">
        This page stopped
        <em>before a figure loaded.</em>
      </h1>
      <p className="lede">No price or balance from this failed render is shown.</p>
      <div className="actions">
        <button type="button" className="btn" onClick={() => reset()}>
          Try again
        </button>
        <Link className="btn btn-quiet" href="/">
          Back to the address form
        </Link>
      </div>
    </section>
  );
}
