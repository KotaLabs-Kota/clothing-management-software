import { describe, expect, it } from 'vitest';
import { deploymentConfigErrors, validateHostedBuild } from './deployment-config';
const jwt = (role: string) =>
  `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
const complete = {
  VITE_SUPABASE_URL: 'https://project.supabase.co',
  VITE_SUPABASE_ANON_KEY: jwt('anon'),
  VITE_MEASUREMENTS_API_URL: 'https://private-images.workers.dev',
};
describe('hosted deployment configuration', () => {
  it('accepts a fully configured public client build', () => {
    expect(deploymentConfigErrors(complete)).toEqual([]);
    expect(() =>
      validateHostedBuild('build', { ...complete, VERCEL_ENV: 'production' }),
    ).not.toThrow();
  });
  it('fails production builds that would otherwise show the setup-only dashboard', () => {
    expect(() => validateHostedBuild('build', { VERCEL_ENV: 'production' })).toThrow(
      'Branch-preview settings do not apply to Production',
    );
    expect(deploymentConfigErrors({})).toHaveLength(3);
  });
  it('also protects hosted previews without changing local setup mode', () => {
    expect(() => validateHostedBuild('build', { VERCEL: '1' })).toThrow(
      'Deployment configuration incomplete',
    );
    expect(() => validateHostedBuild('build', { VERCEL_ENV: 'preview' })).toThrow(
      'Deployment configuration incomplete',
    );
    expect(() => validateHostedBuild('serve', {})).not.toThrow();
    expect(() => validateHostedBuild('build', {})).not.toThrow();
  });
  it('requires every variable, including private media storage', () => {
    for (const name of Object.keys(complete))
      expect(deploymentConfigErrors({ ...complete, [name]: '  ' })).toEqual([
        `${name} is missing.`,
      ]);
  });
  it('rejects insecure or malformed endpoint origins', () => {
    for (const url of [
      'http://photos.test',
      'https://user:password@photos.test',
      'https://photos.test/images',
      'https://photos.test?key=private',
      'https://photos.test/#fragment',
      'not a url',
    ]) {
      expect(deploymentConfigErrors({ ...complete, VITE_MEASUREMENTS_API_URL: url })).toHaveLength(
        1,
      );
    }
  });
  it('never accepts a privileged key or prints its value in build errors', () => {
    for (const key of [jwt('service_role'), 'sb_secret_do-not-log', 'malformed-do-not-log']) {
      expect(() =>
        validateHostedBuild('build', { ...complete, VERCEL: '1', VITE_SUPABASE_ANON_KEY: key }),
      ).toThrow('public anon JWT');
      expect(
        deploymentConfigErrors({ ...complete, VITE_SUPABASE_ANON_KEY: key }).join(),
      ).not.toContain(key);
    }
  });
});
