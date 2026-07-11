import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.querySelector('#root');

if (root === null) throw new Error('Renderer root element is missing');

createRoot(root).render(
  <StrictMode>
    <main aria-busy="true" aria-live="polite">
      <p>Loading WritersBlock…</p>
    </main>
  </StrictMode>,
);
