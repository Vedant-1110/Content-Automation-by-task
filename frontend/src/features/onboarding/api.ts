import { apiFetch } from '../../lib/api';
import type { PreferencesFormValues, TopicsFormValues } from './schemas';

interface StepResponse<T> {
  data: T | null;
  updatedAt: string | null;
}

export async function fetchPreferences(): Promise<Partial<PreferencesFormValues> | undefined> {
  const res = await apiFetch<StepResponse<PreferencesFormValues>>('/onboarding/preferences');
  return res.data ?? undefined;
}

export async function savePreferences(values: PreferencesFormValues): Promise<PreferencesFormValues> {
  const res = await apiFetch<StepResponse<PreferencesFormValues>>('/onboarding/preferences', {
    method: 'PUT',
    body: JSON.stringify(values),
  });
  return res.data ?? values;
}

export async function fetchTopics(): Promise<Partial<TopicsFormValues> | undefined> {
  const res = await apiFetch<StepResponse<TopicsFormValues>>('/onboarding/topics');
  return res.data ?? undefined;
}

export async function saveTopics(values: TopicsFormValues): Promise<TopicsFormValues> {
  const res = await apiFetch<StepResponse<TopicsFormValues>>('/onboarding/topics', {
    method: 'PUT',
    body: JSON.stringify(values),
  });
  return res.data ?? values;
}
