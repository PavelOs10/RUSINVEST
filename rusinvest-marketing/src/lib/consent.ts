export const POLICY_VERSION = "2026-09-14";

export const CONSENT_EVENT = "rsnvs-consent";

const STORAGE_KEY = "rsnvs.consent.v2";
const LEGACY_KEY = "rsnvs.analytics-consent";

/**
 * Согласие на аналитику (cookie-баннер) и согласие на обработку персональных
 * данных в формах — разные основания и хранятся отдельно. Отказ от аналитики
 * не мешает отправить форму, а согласие в форме не включает Метрику.
 */
export type ConsentType = "analytics_cookies" | "pd_processing";

export type ConsentState = {
  necessary: true;
  analytics: boolean;
  policyVersion: string;
  decidedAt: string;
};

export function readConsent(): ConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConsentState>;
      if (typeof parsed.analytics !== "boolean") return null;
      if (parsed.policyVersion !== POLICY_VERSION) return null;
      return {
        necessary: true,
        analytics: parsed.analytics,
        policyVersion: POLICY_VERSION,
        decidedAt: parsed.decidedAt || new Date().toISOString(),
      };
    }

    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy === "granted" || legacy === "denied") {
      const migrated: ConsentState = {
        necessary: true,
        analytics: legacy === "granted",
        policyVersion: POLICY_VERSION,
        decidedAt: new Date().toISOString(),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      window.localStorage.removeItem(LEGACY_KEY);
      return migrated;
    }
  } catch {
    return null;
  }
  return null;
}

export function writeConsent(analytics: boolean): ConsentState {
  const state: ConsentState = {
    necessary: true,
    analytics,
    policyVersion: POLICY_VERSION,
    decidedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    // приватный режим — решение действует только в текущей вкладке
  }
  window.dispatchEvent(new CustomEvent<ConsentState>(CONSENT_EVENT, { detail: state }));
  return state;
}

export function hasAnalyticsConsent(): boolean {
  return readConsent()?.analytics === true;
}

export function subscribeConsent(listener: (state: ConsentState | null) => void): () => void {
  const handler = () => listener(readConsent());
  window.addEventListener(CONSENT_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CONSENT_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
