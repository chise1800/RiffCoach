import { invoke, isTauri } from '@tauri-apps/api/core';
import type { CoachContext } from './CoachSession';
import { localAdvice } from './advice';

export const providers = { offline: 'Локальный разбор', openai: 'OpenAI', ollama: 'Ollama' };
export type Provider = keyof typeof providers;
export interface CoachSettings { provider: Provider; model: string }
export interface Turn { question: string; answer: string }
export const desktop = isTauri();
export const sessionKey = (value?: string) => invoke<boolean>('coach_key', { value: value ?? null });

let requestId = 0;
export function askCoach(settings: CoachSettings, context: CoachContext, history: Turn[], question: string) {
  const id = ++requestId;
  const online = settings.provider !== 'offline';
  const reply = online
    ? invoke<string>('coach_ask', { ...settings, id, context, history: history.slice(-4), question })
    : Promise.resolve(localAdvice(question, context));
  return {
    reply,
    cancel() {
      if (online) void invoke('coach_cancel', { id }).catch(() => {});
    },
  };
}
