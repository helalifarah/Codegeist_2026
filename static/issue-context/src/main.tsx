import Spinner from '@atlaskit/spinner';
import { view } from '@forge/bridge';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { BylineApp } from './byline/BylineApp';
import './styles.css';

const BYLINE_MODULE = 'specpin-byline';

function Root() {
  const [moduleKey, setModuleKey] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void view.theme.enable();
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
      setModuleKey('specpin-issue-context');
      return;
    }
    view.getContext()
        .then((context) => setModuleKey(context.moduleKey))
        .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
        <p style={{ padding: '12px', color: 'var(--ds-text-danger, #ae2e24)', fontSize: '13px' }}>
          SpecPin could not read this screen.
        </p>
    );
  }
  if (!moduleKey) {
    return (
        <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '16px',
              color: 'var(--ds-text-subtle, #626F86)',
              fontSize: '13px',
            }}
        >
          <Spinner size="small" label="Loading SpecPin" />
          <span>Loading SpecPin…</span>
        </div>
    );
  }
  return moduleKey === BYLINE_MODULE ? <BylineApp /> : <App />;
}

const root = document.getElementById('root');
if (!root) {
  throw new Error('SpecPin could not find the panel root.');
}

createRoot(root).render(
    <StrictMode>
      <Root />
    </StrictMode>,
);
