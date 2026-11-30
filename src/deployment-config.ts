// Build-time only: imported by vite.config.ts, never by the browser application.
// Report setting names, never values (including malformed keys).
export function deploymentConfigErrors(env: Record<string, string | undefined>): string[] {
  const errors: string[] = [];
  for (const name of ['VITE_SUPABASE_URL', 'VITE_MEASUREMENTS_API_URL']) {
    const value = env[name]?.trim();
    if (!value) {
      errors.push(`${name} is missing.`);
      continue;
    }
    try {
      const url = new URL(value);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.search ||
        url.hash ||
        (url.pathname !== '/' && url.pathname !== '')
      )
        throw new Error('Invalid origin');
    } catch {
      errors.push(`${name} must be an HTTPS origin without credentials, query, or path.`);
    }
  }
  const name = 'VITE_SUPABASE_ANON_KEY',
    value = env[name]?.trim();
  if (!value) errors.push(`${name} is missing.`);
  else {
    try {
      const parts = value.split('.');
      if (
        parts.length !== 3 ||
        JSON.parse(Buffer.from(parts[1], 'base64url').toString()).role !== 'anon'
      )
        throw new Error('Not public anon');
    } catch {
      errors.push(`${name} must be the public anon JWT key, never a service-role or secret key.`);
    }
  }
  return errors;
}

export function validateHostedBuild(command: string, env: Record<string, string | undefined>) {
  if (
    command !== 'build' ||
    (env.VERCEL !== '1' && !['production', 'preview'].includes(env.VERCEL_ENV || ''))
  )
    return;
  const errors = deploymentConfigErrors(env);
  if (errors.length)
    throw new Error(
      `Deployment configuration incomplete:\n${errors.join('\n')}\nSet these variables in Vercel for the target environment (Production and/or Preview), then redeploy. Branch-preview settings do not apply to Production.`,
    );
}
