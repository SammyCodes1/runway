import Link from "next/link";

export default function NotFound() {
  return (
    <section>
      <h1 className="display display-sm">
        This page
        <em>is not available.</em>
      </h1>
      <p className="lede">No treasury was loaded, and no figure is shown.</p>
      <p className="notes">
        <Link className="link" href="/">
          Back to the address form
        </Link>
      </p>
    </section>
  );
}
