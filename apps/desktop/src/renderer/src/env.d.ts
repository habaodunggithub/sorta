/// <reference types="vite/client" />
import type { SortaApi } from '../../shared/api';

declare global {
  interface Window {
    sorta: SortaApi;
  }
}
