import { mount } from '@sorta/ui';
import mammoth from 'mammoth';
import { openDatabase } from './db';
import { androidDevice } from './device';
import { createMobileApi } from './library';
import { connect } from './native';

const port = window.SortaNative;
if (!port) throw new Error('This page only runs inside the Android app.');
const native = connect(port);

window.sorta = createMobileApi({
  device: androidDevice(native),
  database: openDatabase,
  origin: location.origin,
  docxText: async (arrayBuffer) => (await mammoth.extractRawText({ arrayBuffer })).value,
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
