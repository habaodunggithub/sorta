import { mount } from '@sorta/ui';

// On Windows there is no title bar: the window's buttons lie over the page.
const chrome = navigator as { windowControlsOverlay?: { visible: boolean } };
if (chrome.windowControlsOverlay?.visible) document.documentElement.classList.add('own-titlebar');

// The preload script has already provided window.sorta.
mount();
