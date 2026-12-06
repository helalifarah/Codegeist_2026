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
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
      setModuleKey('specpin-issue-context');
      return;
    }
    view.getContext()
      .then((context) => setModuleKey(context.moduleKey))
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return <p className="error">SpecPin could not read this screen.</p>;
  }
  if (!moduleKey) {
    return <p className="summary">Loading…</p>;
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
