import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app.js';
import { RendererErrorBoundary } from './recovery-boundary.js';
import './shell/shell.css';

const root = document.querySelector('#root');

if (root === null) throw new Error('Renderer root element is missing');

createRoot(root).render(
  <StrictMode>
    <RendererErrorBoundary onRecover={() => window.location.reload()}>
      <App api={window.writersBlock} />
    </RendererErrorBoundary>
  </StrictMode>,
);
