export interface AppConfig {
  API_BASE_URL: string;
  KEYCLOAK_URL: string;
  KEYCLOAK_REALM: string;
  KEYCLOAK_CLIENT_ID: string;
}

type ConfigSource = Partial<Record<keyof AppConfig, string | undefined>>;

declare global {
  interface Window {
    __APP_CONFIG__?: ConfigSource;
  }
}

const requiredKeys: Array<keyof AppConfig> = [
  'API_BASE_URL', 'KEYCLOAK_URL', 'KEYCLOAK_REALM', 'KEYCLOAK_CLIENT_ID',
];

export function resolveAppConfig(runtime: ConfigSource | undefined, buildTime: ConfigSource): AppConfig {
  const missing: string[] = [];
  const resolved = {} as AppConfig;
  for (const key of requiredKeys) {
    const value = runtime?.[key]?.trim() || buildTime[key]?.trim();
    if (!value) missing.push(key);
    else resolved[key] = value;
  }
  if (missing.length) {
    throw new Error(`Missing application configuration: ${missing.join(', ')}. Set these values in /config.js or the matching VITE_* variables.`);
  }
  return resolved;
}

export const appConfig = resolveAppConfig(window.__APP_CONFIG__, {
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
  KEYCLOAK_URL: import.meta.env.VITE_KEYCLOAK_URL,
  KEYCLOAK_REALM: import.meta.env.VITE_KEYCLOAK_REALM,
  KEYCLOAK_CLIENT_ID: import.meta.env.VITE_KEYCLOAK_CLIENT_ID,
});
