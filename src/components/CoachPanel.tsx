import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { TrackItem } from '../types/library';
import type { PracticeStore } from '../services/PracticeStore';
import type { CoachSession } from '../services/coach/CoachSession';
import { practicePlan } from '../services/coach/advice';
import { askCoach, providers, type CoachSettings, type Turn } from '../services/coach/chat';
import { CoachSettingsForm } from './CoachSettingsForm';

interface CoachProps {
  track: TrackItem;
  practice: PracticeStore;
  session: CoachSession;
  open: boolean;
  narrow: boolean;
  close: () => void;
  settings: CoachSettings;
  onSettings: (settings: CoachSettings) => void;
}

const questions = ['Разбери ошибки', 'Что я сыграл?', 'План тренировки', 'Мой прогресс'];

export function CoachPanel({ track, practice, session, open, narrow, close, settings, onSettings }: CoachProps) {
  const [config, setConfig] = useState(false);
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const request = useRef<ReturnType<typeof askCoach> | null>(null);
  const revision = useSyncExternalStore(session.subscribe, session.snapshot);
  const context = useMemo(() => session.context(track, practice), [track, session, practice, revision]);
  const run = context.current ?? context.previous;
  const plan = practicePlan(context);

  useEffect(() => {
    const element = dialog.current;
    if (open && element && narrow) {
      element.showModal();
      return () => element.close();
    }
    if (!open) setConfig(false);
  }, [open, narrow]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, pending, error, open, config]);

  useEffect(() => () => {
    request.current?.cancel();
    request.current = null;
  }, []);

  function cancel() {
    request.current?.cancel();
    request.current = null;
    setDraft(pending);
    setPending('');
  }

  function clear() {
    cancel();
    setTurns([]);
    setDraft('');
    setError('');
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || request.current) return;
    setError('');
    setPending(question);
    setDraft('');
    const task = askCoach(settings, session.context(track, practice), turns, question);
    request.current = task;
    try {
      const answer = await task.reply;
      if (request.current === task) setTurns(old => [...old.slice(-19), { question, answer }]);
    } catch (reason) {
      if (request.current !== task) return;
      setError(typeof reason === 'string' ? reason : 'Наставник недоступен. Проверьте настройки.');
      setDraft(question);
    } finally {
      if (request.current === task) {
        request.current = null;
        setPending('');
        if (document.activeElement?.closest('#coach-panel')) input.current?.focus({ preventScroll: true });
      }
    }
  }

  const panel = (
    <aside className="coach" id="coach-panel" hidden={!open} aria-labelledby="coach-title"
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        if (config) setConfig(false);
        else close();
      }}>
      <header className="coach-header">
        <h2 id="coach-title">ИИ-наставник</h2>
        <button aria-label="Очистить чат" title="Очистить чат" onClick={clear}
          disabled={config || (!turns.length && !pending && !draft)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>
        </button>
        <button aria-label="Свернуть наставника" title="Свернуть" onClick={close}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M5 19L19 5"/></svg>
        </button>
      </header>
      {config ? (
        <CoachSettingsForm settings={settings} close={() => setConfig(false)} save={value => {
          if (value.provider !== settings.provider || value.model !== settings.model) clear();
          onSettings(value);
          setConfig(false);
        }} />
      ) : (
        <>
          <button className="coach-mode" disabled={!!pending} aria-label="Настройки ИИ-наставника"
            onClick={() => setConfig(true)} data-provider={settings.provider}>
            <span>{providers[settings.provider]}</span>
            {settings.provider === 'offline' ? 'Подключить ИИ' : 'Настроить'}
          </button>
          <div className="coach-context">
            <strong title={track.title}>{track.title}</strong>
            <div>
              {context.measures > 0 && <span>Такт {context.measure}/{context.measures}</span>}
              {context.bpm && <span>{context.bpm} BPM</span>}
              <span>{context.speed}%</span>
              {context.loop && <span>Петля {context.loop.startMeasure}–{context.loop.endMeasure}</span>}
            </div>
            {run && <div className="coach-stats">
              <span>{context.current ? 'Сейчас' : run.status === 'loop' ? 'Прошлый круг' : 'Итог'} · {run.stats.accuracy}%</span>
              <span>Мимо {run.stats.misses}</span><span>Макс. ×{run.stats.maxCombo}</span>
            </div>}
          </div>
          <div className="coach-log" ref={log} role="log" aria-label="История диалога" aria-live="polite" tabIndex={0}>
            {!turns.length && !pending && (
              <div className="coach-hello">
                <b>С чего начать</b>
                <p>{track.coachTip ?? 'Разбери партию по одному такту. Выбери удобный темп и включи метроном.'}</p>
                {!run && <p>Включи «Оценку» и сыграй фрагмент, чтобы разобрать попадания и ошибки.</p>}
              </div>
            )}
            {turns.map(({ question, answer }, i) => (
              <div className="coach-turn" key={i}>
                <p className="coach-question">{question}</p>
                <p className="coach-answer">{answer}</p>
              </div>
            ))}
            {pending && <><p className="coach-question">{pending}</p><p role="status">Разбираю игру…</p></>}
            {error && <p role="alert">{error} Повторите отправку или выберите локальный разбор.</p>}
          </div>
          <div className="coach-prompts">
            {run?.difficult.length && session.drill ? (
              <button className="coach-drill" title="Применить петлю и скорость без запуска"
                onClick={() => { session.drill?.(plan.bar, plan.speed); if (narrow) close(); }}>
                В петлю · такт {plan.bar} · {plan.speed}%
              </button>
            ) : null}
            {questions.map(question => <button key={question} disabled={!!pending}
              onClick={() => void send(question)}>{question}</button>)}
          </div>
          <form className="coach-compose" onSubmit={event => { event.preventDefault(); void send(draft); }}>
            <textarea ref={input} rows={2} aria-label="Вопрос наставнику" value={draft} maxLength={1200}
              placeholder={settings.provider === 'offline' ? 'Спроси про игру…' : 'Задай вопрос…'}
              readOnly={!!pending} onChange={event => setDraft(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }} />
            {pending ? (
              <button type="button" key="cancel" aria-label="Отменить запрос" onClick={cancel}>■</button>
            ) : (
              <button type="submit" key="send" aria-label="Отправить вопрос" title="Отправить (Enter)" disabled={!draft.trim()}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 4 18 8-18 8 3-8ZM6 12h15"/></svg>
              </button>
            )}
          </form>
        </>
      )}
    </aside>
  );
  return narrow
    ? <dialog className="coach-drawer" ref={dialog} aria-labelledby="coach-title" onCancel={close}>{panel}</dialog>
    : panel;
}
