import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter/wght.css';
import './design/meadow.css';
import './styles/app.css';
import './styles/owner.css';
import './styles/mobile.css';
import meadow from './design/assets/meadow-hd.webp';
import { App } from './App';

/** Renders the interface into #root. `window.sorta` must be in place already. */
export function mount(): void {
  // The design sets its background through a custom property.
  document.documentElement.style.setProperty('--meadow-hd', `url("${meadow}")`);

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
