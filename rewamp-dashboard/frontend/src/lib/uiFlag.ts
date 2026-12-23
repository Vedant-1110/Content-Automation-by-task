import { useEffect, useState } from 'react';

const UI_MODE_KEY = 'rewamp_ui_mode';
const EVENT_NAME = 'rewamp-ui-mode-change';

export type UiMode = 'quiet-studio' | 'classic';

export function getUiMode(): UiMode {
  try {
    const val = localStorage.getItem(UI_MODE_KEY);
    return val === 'classic' ? 'classic' : 'quiet-studio';
  } catch {
    return 'quiet-studio';
  }
}

export function setUiMode(mode: UiMode) {
  try {
    localStorage.setItem(UI_MODE_KEY, mode);
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: mode }));
  } catch {
    // ignore storage errors
  }
}

export function useQuietStudioUi(): [boolean, (enabled: boolean) => void] {
  const [mode, setModeState] = useState<UiMode>(() => getUiMode());

  useEffect(() => {
    const onChange = () => setModeState(getUiMode());
    window.addEventListener(EVENT_NAME, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      window.removeEventListener(EVENT_NAME, onChange);
      window.removeEventListener('storage', onChange);
    };
  }, []);

  return [mode === 'quiet-studio', (enabled: boolean) => setUiMode(enabled ? 'quiet-studio' : 'classic')];
}
