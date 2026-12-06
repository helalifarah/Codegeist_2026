import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProjectPage } from './project/ProjectPage';
import './styles.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('SpecPin could not find the project page root.');
}

createRoot(root).render(
  <StrictMode>
    <ProjectPage />
  </StrictMode>,
);
