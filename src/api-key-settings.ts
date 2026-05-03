const API_KEY_SETTINGS_STORAGE_KEY = 'marketing-dashboard-generator.api-key-settings.v1';

export type ApiKeyProviderId = 'openai' | 'anthropic' | 'google' | 'openrouter';

export type ApiKeyProvider = {
  id: ApiKeyProviderId;
  label: string;
  placeholder: string;
  help: string;
};

export type ApiKeySettings = {
  openai: string;
  anthropic: string;
  google: string;
  openrouter: string;
  baseUrl: string;
  preferredModel: string;
};

export const apiKeyProviders: ApiKeyProvider[] = [
  {
    id: 'openai',
    label: 'OpenAI API key',
    placeholder: 'sk-...',
    help: 'Used when you wire the analyst to OpenAI models.',
  },
  {
    id: 'anthropic',
    label: 'Anthropic API key',
    placeholder: 'sk-ant-...',
    help: 'Optional. Kept for open-source forks that prefer Claude models.',
  },
  {
    id: 'google',
    label: 'Google Gemini API key',
    placeholder: 'AIza...',
    help: 'Optional. Useful for forks that add Gemini-powered summaries.',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter API key',
    placeholder: 'sk-or-...',
    help: 'Optional. Lets contributors route multiple model providers later.',
  },
] as const;

export const emptyApiKeySettings: ApiKeySettings = {
  openai: '',
  anthropic: '',
  google: '',
  openrouter: '',
  baseUrl: '',
  preferredModel: '',
};

export function loadApiKeySettings(): ApiKeySettings {
  if (typeof window === 'undefined') {
    return emptyApiKeySettings;
  }

  try {
    const raw = window.localStorage.getItem(API_KEY_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return emptyApiKeySettings;
    }

    const parsed = JSON.parse(raw) as Partial<ApiKeySettings>;

    return normalizeApiKeySettings(parsed);
  } catch {
    return emptyApiKeySettings;
  }
}

export function persistApiKeySettings(settings: ApiKeySettings) {
  if (typeof window === 'undefined') {
    return;
  }

  const normalized = normalizeApiKeySettings(settings);
  window.localStorage.setItem(API_KEY_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
}

export function clearApiKeySettings() {
  if (typeof window === 'undefined') {
    return;
  }

  window.localStorage.removeItem(API_KEY_SETTINGS_STORAGE_KEY);
}

export function summarizeApiKeySettings(settings: ApiKeySettings) {
  const savedProviders = apiKeyProviders.filter((provider) => settings[provider.id].trim().length > 0);

  if (savedProviders.length === 0) {
    return 'No provider keys saved locally yet.';
  }

  return `${savedProviders.length} provider key${savedProviders.length === 1 ? '' : 's'} saved locally: ${savedProviders
    .map((provider) => provider.label.replace(' API key', '').replace(' API', ''))
    .join(', ')}.`;
}

export function maskSecret(value: string) {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return 'Not set';
  }

  if (trimmed.length <= 8) {
    return `${'*'.repeat(Math.max(trimmed.length - 2, 1))}${trimmed.slice(-2)}`;
  }

  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}

export function resetApiKeySettingsForTests() {
  clearApiKeySettings();
}

function normalizeApiKeySettings(settings: Partial<ApiKeySettings>): ApiKeySettings {
  return {
    openai: settings.openai?.trim() ?? '',
    anthropic: settings.anthropic?.trim() ?? '',
    google: settings.google?.trim() ?? '',
    openrouter: settings.openrouter?.trim() ?? '',
    baseUrl: settings.baseUrl?.trim() ?? '',
    preferredModel: settings.preferredModel?.trim() ?? '',
  };
}
