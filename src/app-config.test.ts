import { describe, expect, it } from 'vitest';
import { resolveAppConfig } from './app-config';

const buildConfig = {
  API_BASE_URL: 'https://build-api.example',
  KEYCLOAK_URL: 'https://build-auth.example',
  KEYCLOAK_REALM: 'build-realm',
  KEYCLOAK_CLIENT_ID: 'build-client',
};

describe('resolveAppConfig', () => {
  it('prefers runtime values and falls back per key to build-time values', () => {
    expect(resolveAppConfig({ API_BASE_URL: 'https://runtime-api.example', KEYCLOAK_REALM: 'runtime-realm' }, buildConfig)).toEqual({
      ...buildConfig,
      API_BASE_URL: 'https://runtime-api.example',
      KEYCLOAK_REALM: 'runtime-realm',
    });
  });

  it('reports every required value missing from both sources', () => {
    expect(() => resolveAppConfig(undefined, {})).toThrow('Missing application configuration: API_BASE_URL, KEYCLOAK_URL, KEYCLOAK_REALM, KEYCLOAK_CLIENT_ID');
  });

  it('treats blank values as missing and reports only unresolved keys', () => {
    expect(() => resolveAppConfig({ API_BASE_URL: '  ' }, { ...buildConfig, KEYCLOAK_URL: '' })).toThrow('KEYCLOAK_URL');
  });
});
