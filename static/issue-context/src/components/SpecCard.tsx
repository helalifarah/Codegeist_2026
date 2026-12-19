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
      {(spec.editorName || spec.editorAccountId || spec.modifiedAt || spec.versionMessage) && (
        <div className="spec-note">
          <strong>Latest page update</strong>
          <p>
            {spec.editorName
              ? `Edited by ${spec.editorName}`
              : spec.editorAccountId
                ? 'Editor name unavailable'
                : 'Editor unavailable'}
            {spec.modifiedAt ? ` · ${formatDateTime(spec.modifiedAt)}` : ''}
          </p>
          {spec.versionMessage && <p>{spec.versionMessage}</p>}
        </div>
      )}
      {spec.state === 'unavailable' && spec.latestSeenVersion !== null && (
        <p className="spec-note">
          Latest observed v{spec.latestSeenVersion}; the current version could not be verified.
        </p>
      )}
      {spec.state === 'stale' && <p className="spec-gap">{behind}</p>}
      {spec.unavailableReason && <p className="spec-note">{spec.unavailableReason}</p>}
      {spec.acknowledged && spec.acknowledgedAt && (
        <p className="spec-note">
          You acknowledged v{spec.acknowledgedVersion}. The original starting version remains v{spec.pinnedVersion}.
        </p>
      )}
      {(spec.comparisonUrl || spec.state === 'stale') && (
          <div
              className="spec-actions"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                width: '100%',
              }}
          >
            {spec.comparisonUrl && (
                <a className="text-action" href={spec.comparisonUrl} target="_blank" rel="noopener noreferrer">
                  Compare versions
                </a>
            )}
            {spec.state === 'stale' && (
                <button
                    type="button"
                    disabled={pending}
                    onClick={() => onAcknowledge(spec.pageId)}
                    style={{
                      maxWidth: '100%',
                      whiteSpace: 'normal',
                      lineHeight: 1.3,
                    }}
                >
                  {pending ? 'Saving review…' : "I've reviewed latest"}
                </button>
            )}
          </div>
      )}
    </article>
  );
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
