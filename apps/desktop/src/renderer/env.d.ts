import type { DesktopApi } from '../contracts/desktop-api.js';

declare global {
  interface Window {
    writersBlock: DesktopApi;
  }
}

export {};
