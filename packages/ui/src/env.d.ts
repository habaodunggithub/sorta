/// <reference types="vite/client" />
import type { SortaApi } from './api';

declare global {
  interface Window {
    sorta: SortaApi;
  }
}
