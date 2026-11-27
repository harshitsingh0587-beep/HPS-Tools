import { requestApiJson } from '../auth/authService';

export interface FeedbackItem {
  id: string;
  userName: string;
  userEmail: string;
  rating: number; // 1 to 5
  category: 'General' | 'Calculators' | 'Document Converters' | 'Passport & Photo' | 'Feature Request';
  comment: string;
  timestamp: string;
  status: 'new' | 'reviewed';
}

const FEEDBACK_STORAGE_KEY = 'hps_user_feedback_list';

export function getFeedbackList(): FeedbackItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(FEEDBACK_STORAGE_KEY);
    if (raw) {
      const list: FeedbackItem[] = JSON.parse(raw);
      if (Array.isArray(list)) return list;
    }
  } catch (e) {
    console.error('Failed to load feedback', e);
  }
  return [];
}

export async function submitFeedback(
  feedback: Omit<FeedbackItem, 'id' | 'timestamp' | 'status'>
): Promise<{ success: boolean; item?: FeedbackItem; error?: string }> {
  let res = await requestApiJson<{ success: boolean; feedback: FeedbackItem }>('/api/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(feedback),
  });

  if (res.isHtml || res.status === 404) {
    res = await requestApiJson<{ success: boolean; feedback: FeedbackItem }>('/.netlify/functions/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(feedback),
    });
  }

  if (res.ok && res.data?.feedback) {
    const item = res.data.feedback;
    try {
      const current = getFeedbackList();
      localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify([item, ...current]));
    } catch {
      // Ignore storage quota errors
    }
    return { success: true, item };
  }

  return {
    success: false,
    error: res.error || 'Could not submit feedback to the server. Please try again.',
  };
}

export function updateFeedbackStatus(id: string, status: 'new' | 'reviewed'): void {
  const current = getFeedbackList();
  const updated = current.map((item) => (item.id === id ? { ...item, status } : item));
  localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
}

export function deleteFeedback(id: string): void {
  const current = getFeedbackList();
  const updated = current.filter((item) => item.id !== id);
  localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
}
