import { mount } from '@sorta/ui';
import mammoth from 'mammoth';
import { openDatabase } from './db';
import { nativeDevice } from './device';
import { createMobileApi } from './library';
import { connect } from './native';

const port = window.SortaNative;
if (!port) throw new Error('This page only runs inside the Sorta app.');
const native = connect(port);

/** crypto.randomUUID needs a secure context, which an app's own scheme may not be. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

window.sorta = createMobileApi({
  device: nativeDevice(native),
  database: openDatabase,
  origin: location.origin,
  docxText: async (arrayBuffer) => (await mammoth.extractRawText({ arrayBuffer })).value,
  newId,
  system: port.system ?? 'android',
});

// The system bars cover parts of the window; the styles keep clear of them.
type Insets = Record<'top' | 'bottom' | 'left' | 'right', number>;
function applyInsets(insets: Partial<Insets>): void {
  for (const [side, px] of Object.entries(insets)) {
    document.documentElement.style.setProperty(`--inset-${side}`, `${px}px`);
  }
}
native.on('insets', applyInsets);
void native.call<Partial<Insets>>('insets').then(applyInsets);

mount();
