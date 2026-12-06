import type { SpecView } from '@shared/contract';
import { versionLabel } from '@shared/verdict';

interface SpecCardProps {
  spec: SpecView;
  pending: boolean;
  onAcknowledge: (pageId: string) => void;
}

export function SpecCard({ spec, pending, onAcknowledge }: SpecCardProps) {
  const bothVersions = spec.pinnedVersion !== null && spec.currentVersion !== null;
  const behind = spec.versionsBehind === 1 ? '1 version behind' : `${spec.versionsBehind} versions behind`;

  return (
    <article className={`spec spec-${spec.state}`}>
      <a className="spec-title" href={spec.url} target="_blank" rel="noopener noreferrer">
        {spec.title}
      </a>
      {bothVersions ? (
        <div className="spec-versions" aria-label={`Started at version ${spec.pinnedVersion}, now version ${spec.currentVersion}`}>
          <span className="spec-version">Started v{spec.pinnedVersion}</span>
          <span className="spec-arrow" aria-hidden="true">→</span>
          <span className={`spec-version ${spec.state === 'stale' ? 'spec-version-now' : 'spec-version-match'}`}>
            Now v{spec.currentVersion}
          </span>
        </div>
      ) : (
        <p className="spec-meta">{versionLabel(spec)}</p>
      )}
      {spec.state === 'stale' && <p className="spec-gap">{behind}</p>}
      {spec.unavailableReason && <p className="spec-note">{spec.unavailableReason}</p>}
      {spec.acknowledgedAt && spec.state === 'current' && (
        <p className="spec-note">Latest version acknowledged.</p>
      )}
      {(spec.comparisonUrl || spec.state === 'stale') && (
        <div className="spec-actions">
          {spec.comparisonUrl && (
            <a className="text-action" href={spec.comparisonUrl} target="_blank" rel="noopener noreferrer">
              Compare versions
            </a>
          )}
          {spec.state === 'stale' && (
            <button type="button" disabled={pending} onClick={() => onAcknowledge(spec.pageId)}>
              {pending ? 'Acknowledging…' : 'Acknowledge latest'}
            </button>
          )}
        </div>
      )}
    </article>
  );
}
