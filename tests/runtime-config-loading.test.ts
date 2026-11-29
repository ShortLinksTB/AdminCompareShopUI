import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const indexHtml = readFileSync(`${process.cwd()}/index.html`, 'utf8');

describe('runtime config loading', () => {
  it('loads /config.js before the application module', () => {
    const configScript = indexHtml.indexOf('<script src="/config.js"');
    const appScript = indexHtml.indexOf('<script type="module" src="/src/main.tsx"');
    expect(configScript).toBeGreaterThanOrEqual(0);
    expect(appScript).toBeGreaterThan(configScript);
  });
});
