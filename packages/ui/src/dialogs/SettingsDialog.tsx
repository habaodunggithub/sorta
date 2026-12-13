import { Secondary } from '../components/Buttons';
import { Modal } from '../components/Modal';
import brandmark from '../design/assets/brandmark.png';

interface Props {
  dark: boolean;
  onDark: (dark: boolean) => void;
  onManageSources: () => void;
  onResetSession: () => void;
  onClearCache: () => void;
  onClose: () => void;
}

export function SettingsDialog({ dark, onDark, ...actions }: Props) {
  return (
    <Modal heading="Settings" className="wide-modal" onClose={actions.onClose}>
      <div className="setting-row">
        <div>
          <b>Appearance</b>
          <small>Keep the Meadow landscape with darker glass surfaces.</small>
        </div>
        <label>
          <input
            type="checkbox"
            role="switch"
            aria-label="Dark mode"
            checked={dark}
            onChange={(e) => onDark(e.target.checked)}
          />{' '}
          Dark
        </label>
      </div>
      <div className="setting-row">
        <div>
          <b>Data sources</b>
          <small>Manage folder access and subfolder options.</small>
        </div>
        <Secondary onClick={actions.onManageSources}>Manage</Secondary>
      </div>
      <div className="setting-row">
        <div>
          <b>History &amp; cache</b>
          <small>Clear decisions and reset the current session.</small>
        </div>
        <Secondary onClick={actions.onResetSession}>Reset session</Secondary>
        <Secondary onClick={actions.onClearCache}>Clear cache</Secondary>
      </div>
      {!window.sorta.device && (
        <div className="setting-row">
          <div>
            <b>Keyboard shortcuts</b>
            <small>← Remove · → Keep · Space Skip · Ctrl/⌘ Z Undo · Esc Close</small>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 15, alignItems: 'center', marginTop: 20 }}>
        <img src={brandmark} alt="Sorta" width="60" />
        <div>
          <b>Sorta · Meadow Liquid Glass</b>
          <p style={{ margin: '4px 0' }}>Local-first. Your files never leave this device.</p>
        </div>
      </div>
    </Modal>
  );
}
