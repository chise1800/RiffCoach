import { useEffect, useEffectEvent } from 'react';

// Only a standalone modifier is a shortcut. Shift + "=" must still add a favorite.
export function useNavigationKeys(handle: (key: string, event: KeyboardEvent) => boolean) {
  const onKey = useEffectEvent(handle);
  useEffect(() => {
    let modifier = '';
    const reset = () => { modifier = ''; };
    function shortcut(event: KeyboardEvent) {
      const { key, target } = event;
      const released = event.type === 'keyup';
      const solo = key === modifier;
      reset();
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey ||
          document.querySelector('dialog[open]')) return;
      if (key !== 'Escape' && target instanceof HTMLElement && (target.isContentEditable ||
          target.closest('input, textarea, select, [role="textbox"]'))) return;
      if (released && !solo) return;
      if (!released && (key === 'Shift' || key === 'Alt')) {
        if (!event.repeat && !(event.altKey && event.shiftKey)) modifier = key;
        return;
      }
      if (!released && event.altKey) return;
      if (event.repeat && !key.startsWith('Arrow')) return;
      if (onKey(key, event)) event.preventDefault();
    }
    window.addEventListener('keydown', shortcut);
    window.addEventListener('keyup', shortcut);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('keydown', shortcut);
      window.removeEventListener('keyup', shortcut);
      window.removeEventListener('blur', reset);
    };
  }, []);
}
