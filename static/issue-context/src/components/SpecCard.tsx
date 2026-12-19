import Lozenge from '@atlaskit/lozenge';
import { router } from '@forge/bridge';
import type { SpecView } from '@shared/contract';
import { versionLabel } from '@shared/verdict';

interface SpecCardProps {
    spec: SpecView;
    pending: boolean;
    onAcknowledge: (pageId: string) => void;
    onPinBaseline: (pageId: string) => void;
}

export function SpecCard({ spec, pending, onAcknowledge, onPinBaseline }: SpecCardProps) {
  const bothVersions = spec.pinnedVersion !== null && spec.currentVersion !== null;
  const behind = spec.versionsBehind === 1 ? '1 version behind' : `${spec.versionsBehind} versions behind`;

  const accentBorder =
      spec.state === 'stale'
          ? 'var(--ds-border-warning, #E56910)'
          : spec.state === 'current'
              ? 'var(--ds-border-success, #22A06B)'
              : spec.state === 'unavailable'
                  ? 'var(--ds-border-danger, #C9372C)'
                  : 'var(--ds-border, #8590A2)';

  const cardSurface =
      spec.state === 'stale'
          ? 'var(--ds-background-warning, rgba(229, 105, 16, 0.08))'
          : spec.state === 'current'
              ? 'var(--ds-background-success, rgba(34, 160, 107, 0.07))'
              : 'var(--ds-surface-raised, rgba(133, 144, 162, 0.08))';

  return (
      <article
          className={`spec spec-${spec.state}`}
          style={{
            background: cardSurface,
            border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.25))',
            borderLeft: `4px solid ${accentBorder}`,
            borderRadius: '8px',
            padding: '12px 14px',
            color: 'var(--ds-text, inherit)',
          }}
      >
        {/* Top row: Page title + drift badge */}
        <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
        >
          <a
              className="spec-title"
              href={spec.url}
              onClick={(e) => {
                e.preventDefault();
                void router.open(spec.url);
              }}
              style={{
                fontWeight: 600,
                fontSize: '14px',
                color: 'var(--ds-link, #579DFF)',
                textDecoration: 'none',
                lineHeight: 1.35,
              }}
          >
            {spec.title}
          </a>

          {spec.state === 'stale' && (
              <Lozenge appearance="moved" isBold>
                {behind}
              </Lozenge>
          )}
          {spec.state === 'current' && spec.acknowledged && (
              <Lozenge appearance="success" isBold>
                ✓ Reviewed v{spec.acknowledgedVersion}
              </Lozenge>
          )}
          {spec.state === 'not_started' && (
              <Lozenge appearance="default">Pins when started</Lozenge>
          )}
        </div>

        {/* Version comparison pills */}
        {bothVersions ? (
            <div
                className="spec-versions"
                aria-label={`Started at version ${spec.pinnedVersion}, now version ${spec.currentVersion}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '8px',
                  flexWrap: 'wrap',
                }}
            >
          <span
              style={{
                padding: '2px 8px',
                borderRadius: '4px',
                fontSize: '12px',
                fontWeight: 500,
                background: 'var(--ds-background-neutral, rgba(133, 144, 162, 0.16))',
                color: 'var(--ds-text, inherit)',
              }}
          >
            Started v{spec.pinnedVersion}
          </span>
              <span aria-hidden="true" style={{ color: 'var(--ds-text-subtlest, #8590A2)', fontSize: '12px' }}>
            →
          </span>
              <span
                  style={
                    spec.state === 'stale'
                        ? {
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          fontWeight: 600,
                          background: 'var(--ds-background-warning, rgba(229, 105, 16, 0.18))',
                          color: 'var(--ds-text-warning, #FEA362)',
                          border: '1px solid var(--ds-border-warning, rgba(229, 105, 16, 0.45))',
                        }
                        : {
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          fontWeight: 600,
                          background: 'var(--ds-background-success, rgba(34, 160, 107, 0.18))',
                          color: 'var(--ds-text-success, #4BCE97)',
                          border: '1px solid var(--ds-border-success, rgba(34, 160, 107, 0.45))',
                        }
                  }
              >
            Now v{spec.currentVersion}
          </span>
            </div>
        ) : (
            <p style={{ margin: '6px 0 0', fontSize: '12px', color: 'var(--ds-text-subtle, #626F86)' }}>
              {versionLabel(spec)}
            </p>
        )}

        {/* Latest update metadata box */}
        {(spec.editorName || spec.editorAccountId || spec.modifiedAt || spec.versionMessage) && (
            <div
                style={{
                  marginTop: '10px',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  background: 'var(--ds-background-neutral-subtle, rgba(133, 144, 162, 0.08))',
                  border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.18))',
                  fontSize: '12px',
                }}
            >
              <div style={{ fontWeight: 600, color: 'var(--ds-text, inherit)', marginBottom: '2px' }}>
                Latest page update
              </div>
              <div style={{ color: 'var(--ds-text-subtle, #626F86)' }}>
                {spec.editorName
                    ? `Edited by ${spec.editorName}`
                    : spec.editorAccountId
                        ? 'Editor name unavailable'
                        : 'Editor unavailable'}
                {spec.modifiedAt ? ` · ${formatDateTime(spec.modifiedAt)}` : ''}
              </div>
              {spec.versionMessage && (
                  <div style={{ marginTop: '3px', fontStyle: 'italic', color: 'var(--ds-text-subtle, #626F86)' }}>
                    “{spec.versionMessage}”
                  </div>
              )}
            </div>
        )}

        {spec.state === 'unavailable' && spec.latestSeenVersion !== null && (
            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--ds-text-subtle, #626F86)' }}>
              Latest observed v{spec.latestSeenVersion}; the current version could not be verified.
            </p>
        )}

        {spec.unavailableReason && (
            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--ds-text-danger, #F87168)' }}>
              {spec.unavailableReason}
            </p>
        )}

        {spec.acknowledged && spec.acknowledgedAt && (
            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--ds-text-success, #4BCE97)' }}>
              You acknowledged v{spec.acknowledgedVersion}. Baseline remains v{spec.pinnedVersion}.
            </p>
        )}

          {/* Action buttons */}
          {(spec.comparisonUrl || spec.state === 'stale' || (spec.state === 'not_started' && spec.currentVersion !== null)) && (
              <div
                  style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      marginTop: '14px',
                      paddingTop: '10px',
                      borderTop: '1px solid var(--ds-border, rgba(133, 144, 162, 0.2))',
                      width: '100%',
                  }}
              >
                  {spec.comparisonUrl ? (
                      <a
                          href={spec.comparisonUrl}
                          onClick={(e) => {
                              e.preventDefault();
                              void router.open(spec.comparisonUrl!);
                          }}
                          style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              fontSize: '13px',
                              fontWeight: 500,
                              color: 'var(--ds-link, #579DFF)',
                              textDecoration: 'none',
                              padding: '4px 2px',
                          }}
                      >
                          <span>Compare versions</span>
                          <span aria-hidden="true" style={{ fontSize: '12px' }}>↗</span>
                      </a>
                  ) : (
                      <span />
                  )}

                  {spec.state === 'not_started' && spec.currentVersion !== null && (
                      <button
                          type="button"
                          disabled={pending}
                          onClick={() => onPinBaseline(spec.pageId)}
                          style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '6px 12px',
                              borderRadius: '6px',
                              border: 'none',
                              background: 'var(--ds-background-brand-bold, #0C66E4)',
                              color: 'var(--ds-text-inverse, #FFFFFF)',
                              fontSize: '13px',
                              fontWeight: 600,
                              lineHeight: 1.3,
                              cursor: pending ? 'default' : 'pointer',
                              opacity: pending ? 0.75 : 1,
                          }}
                      >
                          <span>{pending ? 'Pinning baseline…' : `Pin baseline v${spec.currentVersion}`}</span>
                      </button>
                  )}

                  {spec.state === 'stale' && (
                      <button
                          type="button"
                          disabled={pending}
                          onClick={() => onAcknowledge(spec.pageId)}
                          style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '6px 12px',
                              borderRadius: '6px',
                              border: '1px solid var(--ds-border-warning, #E56910)',
                              background: 'var(--ds-background-warning-hovered, rgba(229, 105, 16, 0.16))',
                              color: 'var(--ds-text-warning, #974F0C)',
                              fontSize: '13px',
                              fontWeight: 600,
                              lineHeight: 1.3,
                              cursor: pending ? 'default' : 'pointer',
                              opacity: pending ? 0.75 : 1,
                          }}
                      >
                          <span aria-hidden="true">✓</span>
                          <span>{pending ? 'Saving review…' : "I've reviewed latest"}</span>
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
