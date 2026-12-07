"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

export function AddressForm() {
  const router = useRouter();
  const errorId = useId();
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="instrument"
      onSubmit={(event) => {
        event.preventDefault();
        const next = address.trim();
        if (!next) {
          setError("Paste a Solana address to open its treasury.");
          return;
        }
        setError(null);
        router.push(`/t/${encodeURIComponent(next)}`);
      }}
    >
      <div className="field-block" style={{ width: "100%" }}>
        <label className="lbl" htmlFor="treasury-address">
          Solana address
        </label>
        <input
          id="treasury-address"
          name="address"
          type="text"
          value={address}
          onChange={(event) => {
            setAddress(event.target.value);
            if (error) {
              setError(null);
            }
          }}
          placeholder="Paste a wallet or vault address"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="field mono"
        />
        {error ? (
          <p id={errorId} className="help help-error">
            {error}
          </p>
        ) : (
          <p className="help">A wallet address or a Squads vault address.</p>
        )}
      </div>
      <button type="submit" className="btn">
        Show treasury
      </button>
    </form>
  );
}
