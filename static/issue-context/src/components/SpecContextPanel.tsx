import type { SpecContextResponse } from '@shared/contract';
import { describeVerdict } from '@shared/verdict';
import { SpecCard } from './SpecCard';

interface SpecContextPanelProps {
  context: SpecContextResponse;
  pendingPageId: string | null;
  actionError: string | null;
  onAcknowledge: (pageId: string) => void;
}

const VERDICT_LABEL: Record<SpecContextResponse['verdict'], string> = {
  empty: 'No spec',
  current: 'Context current',
  stale: 'Review required',
  unavailable: 'Cannot verify',
  not_started: 'Baseline missing',
};

export function SpecContextPanel({
  context,
  pendingPageId,
  actionError,
  onAcknowledge,
}: SpecContextPanelProps) {
  return (
    <section className="panel">
      <header className="panel-header">
        <h2>{VERDICT_LABEL[context.verdict]}</h2>
      </header>
      {(context.specs.length !== 1 || context.truncated) && (
        <p className="summary">{describeVerdict(context)}</p>
      )}
      {context.truncated && (
        <p className="spec-note">
          Showing {context.specs.length} of {context.linkedPageCount} linked pages.
        </p>
      )}
      {actionError && <p className="error">{actionError}</p>}
      {context.specs.map((spec) => (
        <SpecCard
          key={spec.pageId}
          spec={spec}
          pending={pendingPageId === spec.pageId}
          onAcknowledge={onAcknowledge}
        />
      ))}
    </section>
  );
}
