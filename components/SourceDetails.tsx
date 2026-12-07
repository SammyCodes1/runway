import type { SourceDetail } from "@/lib/holdings";

export function SourceDetails({ sources }: { sources: SourceDetail[] }) {
  return (
    <details className="source">
      <summary>Where does this number come from?</summary>
      <dl>
        {sources.map((source) => (
          <div key={`${source.label}:${source.value}`}>
            <dt>{source.label}</dt>
            <dd className="mono">{source.value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
