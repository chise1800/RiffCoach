import { useEffect, useRef, useState, type FormEvent } from 'react';
import { desktop, providers, sessionKey, type CoachSettings, type Provider } from '../services/coach/chat';

interface SettingsProps {
  settings: CoachSettings;
  save: (settings: CoachSettings) => void;
  close: () => void;
}

export function CoachSettingsForm({ settings, save, close }: SettingsProps) {
  const [provider, setProvider] = useState(settings.provider);
  const [model, setModel] = useState(settings.model);
  const keyInput = useRef<HTMLInputElement>(null);
  const [hasKey, setHasKey] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (desktop) void sessionKey().then(setHasKey).catch(() => setError('Не удалось проверить настройки.'));
  }, []);

  async function apply(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      if (provider === 'openai') {
        const key = keyInput.current?.value.trim();
        if (!await sessionKey(key || undefined)) {
          setError('Укажите API-ключ для этой сессии.');
          return;
        }
      }
      save({ provider, model: model.trim() });
    } catch {
      setError('Проверьте формат ключа и попробуйте снова.');
    } finally { setSaving(false); }
  }

  return (
    <form className="coach-settings" onSubmit={apply}>
      <label>Режим наставника
        <select autoFocus value={provider} onChange={event => {
          setProvider(event.currentTarget.value as Provider);
          setError('');
        }}>
          {Object.entries(providers).map(([id, name]) =>
            <option key={id} value={id} disabled={!desktop && id !== 'offline'}>{name}</option>)}
        </select>
      </label>
      {provider === 'offline' && <p>Подсказки по правилам на этом устройстве. Для диалога с ИИ выберите OpenAI или Ollama в приложении для Windows.</p>}
      {provider === 'openai' && (
        <>
          <label>API-ключ OpenAI
            <input type="password" ref={keyInput} autoComplete="off" maxLength={512}
              placeholder={hasKey ? 'Ключ уже доступен' : 'sk-…'} />
          </label>
          <p>Ключ из этого поля действует до выхода из приложения. Запросы к GPT-4.1 mini оплачиваются через ваш аккаунт API.</p>
          {hasKey && <button type="button" onClick={async () => {
            try {
              const available = await sessionKey('');
              setHasKey(available);
              if (keyInput.current) keyInput.current.value = '';
              if (available) setError('Остаётся доступен ключ из переменной окружения.');
              else save({ provider: 'offline', model });
            } catch { setError('Не удалось удалить ключ.'); }
          }}>Забыть ключ сеанса</button>}
        </>
      )}
      {provider === 'ollama' && (
        <>
          <label>Модель Ollama
            <input value={model} onChange={event => setModel(event.target.value)} required maxLength={128}
              placeholder="Имя из ollama list" />
          </label>
          <p>Запустите Ollama на этом компьютере и укажите имя установленной модели. Адрес подключения — 127.0.0.1:11434.</p>
        </>
      )}
      {provider !== 'offline' && <p>По кнопке отправки модель получит вопрос, до четырёх пар реплик, название трека, такт, петлю, недавние ноты, ошибки и статистику. Аудио и файл трека остаются у вас.</p>}
      <p>При смене модели или режима переписка очищается.</p>
      {error && <p role="alert">{error}</p>}
      <div><button type="button" onClick={close}>Назад</button><button className="primary" disabled={saving}>Применить</button></div>
    </form>
  );
}
