import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import { view } from '@forge/bridge';
import { useEffect } from 'react';
import type { SpecContextResponse } from '@shared/contract';
import { describeVerdict } from '@shared/verdict';
import { SpecCard } from './SpecCard';

interface SpecContextPanelProps {
    context: SpecContextResponse;
    pendingPageId: string | null;
    actionError: string | null;
    onAcknowledge: (pageId: string) => void;
    onPinBaseline: (pageId: string) => void;
}

const VERDICT_META: Record<
    SpecContextResponse['verdict'],
    { label: string; appearance: 'default' | 'success' | 'moved' | 'removed' | 'inprogress' }
> = {
    empty: { label: 'No linked spec', appearance: 'default' },
    current: { label: 'Context current', appearance: 'success' },
    stale: { label: 'Review required', appearance: 'moved' },
    unavailable: { label: 'Cannot verify', appearance: 'removed' },
    not_started: { label: 'Baseline pending', appearance: 'inprogress' },
};

export function SpecContextPanel({
                                     context,
                                     pendingPageId,
                                     actionError,
                                     onAcknowledge,
                                     onPinBaseline,
                                 }: SpecContextPanelProps) {
    useEffect(() => {
        void view.theme.enable();
    }, []);

    const verdict = VERDICT_META[context.verdict];

    return (
        <section
            className="panel"
            style={{
                background: 'transparent',
                color: 'var(--ds-text, inherit)',
                padding: '4px 0',
            }}
        >
            <header
                className="panel-header"
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '8px',
                    marginBottom: '10px',
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <Lozenge appearance={verdict.appearance} isBold>
                        {verdict.label}
                    </Lozenge>
                    {context.linkedPageCount > 0 && (
                        <span style={{ fontSize: '12px', color: 'var(--ds-text-subtle, #626F86)' }}>
              {context.linkedPageCount === 1
                  ? '1 linked specification'
                  : `${context.linkedPageCount} linked specifications`}
            </span>
                    )}
                </div>
            </header>

            {(context.specs.length !== 1 || context.truncated) && (
                <p style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--ds-text-subtle, #626F86)' }}>
                    {describeVerdict(context)}
                </p>
            )}

            {context.truncated && (
                <p style={{ margin: '0 0 10px', fontSize: '12px', color: 'var(--ds-text-subtlest, #8590A2)' }}>
                    Showing {context.specs.length} of {context.linkedPageCount} linked pages.
                </p>
            )}

            {actionError && (
                <div style={{ marginBottom: '10px' }}>
                    <SectionMessage appearance="error">
                        <p>{actionError}</p>
                    </SectionMessage>
                </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {context.specs.map((spec) => (
                    <SpecCard
                        key={spec.pageId}
                        spec={spec}
                        pending={pendingPageId === spec.pageId}
                        onAcknowledge={onAcknowledge}
                        onPinBaseline={onPinBaseline}
                    />
                ))}
            </div>
        </section>
    );
}
