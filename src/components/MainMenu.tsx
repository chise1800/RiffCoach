import { useRef, useState } from 'react';
import { useNavigationKeys } from './navigation';

export type MenuAction = 'songs' | 'quick' | 'import' | 'tuner' | 'sound' | 'progress';
const items: readonly [MenuAction, string][] = [
  ['songs', 'Учить трек'],
  ['quick', 'Быстрая игра'],
  ['import', 'Свой трек'],
  ['tuner', 'Тюнер / Вход'],
  ['sound', 'Настройки звука'],
  ['progress', 'Прогресс'],
];

interface MainMenuProps {
  onAction: (action: MenuAction) => void;
  canPlay: boolean;
}

export function MainMenu({ onAction, canPlay }: MainMenuProps) {
  const [active, setActive] = useState(0);
  const menu = useRef<HTMLElement>(null);

  function move(by: number) {
    let next = (active + by + items.length) % items.length;
    if (!canPlay && items[next][0] === 'quick') next += by;
    setActive(next);
    menu.current?.querySelectorAll('button')[next]?.focus();
  }

  useNavigationKeys((key, event) => {
    if (key === 'ArrowDown' || key === 'ArrowUp') move(key === 'ArrowDown' ? 1 : -1);
    else if (key === 'Enter' && !(event.target instanceof Element && event.target.closest('footer'))) {
      onAction(items[active][0]);
    } else return false;
    return true;
  });

  return (
    <>
      <nav ref={menu} className="menu-list" aria-label="Главное меню">
        {items.map(([action, label], i) => (
          <button key={action} className={action === 'quick' ? 'menu-item quick-play' : 'menu-item'}
            aria-current={active === i ? 'true' : undefined} disabled={!canPlay && action === 'quick'}
            onPointerMove={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => onAction(action)}>
            {label}
          </button>
        ))}
      </nav>
      <h2 className="screen-title">Главное меню</h2>
      <footer className="key-bar">
        <button onClick={() => onAction('tuner')}><kbd>Space</kbd>Тюнер / Вход</button>
        <span className="arrow-hint"><kbd>↑</kbd><kbd>↓</kbd>Выбор</span>
        <button onClick={() => onAction(items[active][0])}><kbd>Enter</kbd>Открыть</button>
      </footer>
    </>
  );
}
