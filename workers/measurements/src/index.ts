import type { R2Bucket } from '@cloudflare/workers-types';
export interface Env {
  MEASUREMENTS: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  ALLOWED_ORIGINS: string;
}
class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX = 8 * 1024 * 1024;
export async function limitedBody(request: Request) {
  if (Number(request.headers.get('content-length')) > MAX)
    throw new Problem(413, 'Choose a photograph smaller than 8 MB.');
  const reader = request.body?.getReader();
  if (!reader) throw new Problem(400, 'No photograph attached.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) {
      await reader.cancel();
      throw new Problem(413, 'Choose a photograph smaller than 8 MB.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  return bytes;
}
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (
      !env.ALLOWED_ORIGINS?.trim() ||
      !env.SUPABASE_URL?.trim() ||
      !env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      !env.MEASUREMENTS
    ) {
      return new Response(
        JSON.stringify({
          error:
            'Private photo storage setup is incomplete. Ask the administrator to check the bucket binding and Worker settings.',
        }),
        {
          status: 503,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        },
      );
    }
    const origin = request.headers.get('Origin'),
      allowed = env.ALLOWED_ORIGINS.split(',').map((s) => s.trim());
    const headers: Record<string, string> = {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    };
    if (origin && allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
    const json = (value: unknown, status = 200) =>
      new Response(JSON.stringify(value), {
        status,
        headers: { ...headers, 'Content-Type': 'application/json' },
      });
    if (origin && !allowed.includes(origin))
      return json({ error: 'This app address is not allowed.' }, 403);
    if (request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Photo-Metadata',
          'Access-Control-Max-Age': '600',
        },
      });
    if (request.method === 'GET' && new URL(request.url).pathname === '/control-version')
      return json({ protocol: 'notebook-control-v1', features: ['order-designs-v1'] });
    try {
      const match = new URL(request.url).pathname.match(
        /^\/(measurements|designs)\/([a-f0-9-]+)$/i,
      );
      if (!match || !uuid.test(match[2])) throw new Problem(404, 'Photograph not found.');
      const design = match[1] === 'designs';
      const table = design ? 'order_designs' : 'measurements';
      const token = request.headers.get('Authorization');
      if (!token?.startsWith('Bearer ')) throw new Problem(401, 'Please sign in.');
      const auth = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
        headers: { Authorization: token, apikey: env.SUPABASE_SERVICE_ROLE_KEY },
      });
      if (!auth.ok) throw new Problem(401, 'Your session expired. Please sign in again.');
      const user = (await auth.json()) as { id: string };
      if (!uuid.test(user.id)) throw new Problem(401, 'Please sign in.');
      if (!['GET', 'PUT'].includes(request.method)) throw new Problem(405, 'Method not allowed.');
      // Use the END USER token for this security-definer RPC. A service-role JWT
      // here would bypass the intended identity checks. Never cache this decision.
      const permission = await fetch(
        `${env.SUPABASE_URL}/rest/v1/rpc/${design ? 'notebook_design_access' : 'notebook_media_access'}`,
        {
          method: 'POST',
          headers: {
            apikey: env.SUPABASE_SERVICE_ROLE_KEY,
            Authorization: token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_photo: request.method === 'GET' ? match[2] : null }),
        },
      );
      if (!permission.ok) {
        if (permission.status === 400 || permission.status === 403)
          throw new Problem(
            403,
            'Photo access is paused or not permitted. Contact the administrator.',
          );
        throw new Error('Photo access check unavailable');
      }
      const access = (await permission.json()) as {
        owner_id: string;
        image_key?: string;
        content_type?: string;
      } | null;
      if (!access) throw new Problem(404, 'Photograph not found.');
      if (!uuid.test(access.owner_id)) throw new Error('Invalid access result');
      if (request.method === 'PUT' && access.owner_id !== user.id)
        throw new Problem(403, 'Access denied.');
      async function rest(
        table: string,
        query: Record<string, string>,
        method = 'GET',
        body?: unknown,
      ) {
        const r = await fetch(
          `${env.SUPABASE_URL}/rest/v1/${table}?${new URLSearchParams(query)}`,
          {
            method,
            headers: {
              apikey: env.SUPABASE_SERVICE_ROLE_KEY,
              Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
              'Content-Type': 'application/json',
              Prefer: 'return=representation',
            },
            body: body === undefined ? undefined : JSON.stringify(body),
          },
        );
        return r;
      }
      const id = match[2];
      if (request.method === 'GET') {
        if (!access.image_key?.startsWith(access.owner_id + '/'))
          throw new Problem(403, 'Access denied.');
        const object = await env.MEASUREMENTS.get(access.image_key);
        if (!object)
          throw new Problem(
            404,
            'Photograph unavailable. Contact the owner; the reference has not been deleted.',
          );
        return new Response(object.body as unknown as BodyInit, {
          headers: {
            ...headers,
            'Content-Type':
              design && access.content_type === 'image/png' ? 'image/png' : 'image/jpeg',
            'Content-Disposition': design
              ? 'inline; filename="design-image"'
              : 'inline; filename="measurement.jpg"',
          },
        });
      }
      if (request.method !== 'PUT') throw new Problem(405, 'Method not allowed.');
      const contentType = request.headers.get('Content-Type');
      if (contentType !== 'image/jpeg' && !(design && contentType === 'image/png'))
        throw new Problem(415, 'Only prepared photographs can be uploaded.');
      const raw = request.headers.get('X-Photo-Metadata');
      if (!raw || raw.length > 16000) throw new Problem(400, 'Invalid photograph details.');
      let metadata: {
        customer_id: string;
        measurement_date?: string;
        notes?: string;
        content_type?: string;
      };
      try {
        const input = JSON.parse(decodeURIComponent(raw));
        if (!input || typeof input !== 'object' || Array.isArray(input))
          throw new Error('Invalid metadata');
        // Copy only accepted fields. Untrusted JSON must never override id/owner_id,
        // upload state or object keys in a service-role database insert.
        metadata = design
          ? { customer_id: input.customer_id, content_type: contentType! }
          : {
              customer_id: input.customer_id,
              measurement_date: input.measurement_date,
              notes: input.notes,
            };
      } catch {
        throw new Problem(400, 'Invalid photograph details.');
      }
      if (
        !uuid.test(metadata.customer_id) ||
        (!design &&
          (typeof metadata.notes !== 'string' ||
            metadata.notes.length > 2000 ||
            typeof metadata.measurement_date !== 'string' ||
            !/^\d{4}-\d{2}-\d{2}$/.test(metadata.measurement_date) ||
            !Number.isFinite(Date.parse(metadata.measurement_date)) ||
            new Date(metadata.measurement_date).toISOString().slice(0, 10) !==
              metadata.measurement_date ||
            metadata.measurement_date < '1900-01-01' ||
            metadata.measurement_date > '2100-12-31'))
      )
        throw new Problem(400, 'Check the customer, date and notes.');
      const customer = await rest('customers', {
        id: `eq.${metadata.customer_id}`,
        owner_id: `eq.${user.id}`,
        deleted_at: 'is.null',
        select: 'id',
      });
      if (!customer.ok) throw new Error('Database unavailable');
      if (!((await customer.json()) as unknown[]).length)
        throw new Problem(404, 'Customer not available.');
      const bytes = await limitedBody(request);
      const validJPEG =
        bytes.length >= 4 &&
        bytes[0] === 255 &&
        bytes[1] === 216 &&
        bytes[2] === 255 &&
        bytes.at(-2) === 255 &&
        bytes.at(-1) === 217;
      const validPNG =
        bytes.length >= 20 &&
        [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v) &&
        [73, 69, 78, 68, 174, 66, 96, 130].every((v, i) => bytes[bytes.length - 8 + i] === v);
      if (contentType === 'image/png' ? !validPNG : !validJPEG)
        throw new Problem(415, 'This is not a valid prepared photograph.');
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join(
        '',
      );
      const byId = await rest(table, {
        id: `eq.${id}`,
        owner_id: `eq.${user.id}`,
        select: '*',
      });
      if (!byId.ok) throw new Error('Database unavailable');
      const existing = ((await byId.json()) as any[])[0];
      if (
        existing &&
        (existing.customer_id !== metadata.customer_id ||
          existing.content_hash !== hash ||
          (design && existing.content_type !== contentType) ||
          existing.measurement_date !== metadata.measurement_date ||
          existing.notes !== metadata.notes)
      )
        throw new Problem(
          409,
          'This upload was already used for different details. Choose the photograph again to start a new entry.',
        );
      let row = existing;
      if (!row) {
        const created = await rest(table, {}, 'POST', {
          id,
          owner_id: user.id,
          ...metadata,
          content_hash: hash,
          upload_state: 'pending',
          image_key: design
            ? `${user.id}/${metadata.customer_id}/designs/${id}.${contentType === 'image/png' ? 'png' : 'jpg'}`
            : `${user.id}/${metadata.customer_id}/${metadata.measurement_date}/${id}.jpg`,
        });
        if (created.ok) row = ((await created.json()) as any[])[0];
        else if (created.status === 409) {
          const duplicate = await rest(table, {
            owner_id: `eq.${user.id}`,
            customer_id: `eq.${metadata.customer_id}`,
            ...(design ? { id: `eq.${id}` } : { content_hash: `eq.${hash}` }),
            select: '*',
          });
          if (!duplicate.ok) throw new Error('Database unavailable');
          row = ((await duplicate.json()) as any[])[0];
        } else throw new Error('Database unavailable');
      }
      if (!row) throw new Problem(409, 'Upload conflict. Please retry.');
      if (
        design &&
        (row.content_hash !== hash ||
          row.customer_id !== metadata.customer_id ||
          row.content_type !== contentType)
      )
        throw new Problem(409, 'This upload was already used for different design details.');
      if (row.upload_state === 'ready') return json(row);
      if (!row.image_key.startsWith(user.id + '/' + metadata.customer_id + '/'))
        throw new Problem(403, 'Access denied.');
      await env.MEASUREMENTS.put(row.image_key, bytes, {
        httpMetadata: { contentType: contentType!, cacheControl: 'private, no-store' },
        customMetadata: { sha256: hash },
      });
      const done = await rest(table, { id: `eq.${row.id}`, owner_id: `eq.${user.id}` }, 'PATCH', {
        upload_state: 'ready',
      });
      if (!done.ok) throw new Error('Photo stored; metadata confirmation pending');
      const result = ((await done.json()) as any[])[0];
      if (!result) throw new Error('Confirmation pending');
      return json(result);
    } catch (e) {
      return json(
        {
          error:
            e instanceof Problem
              ? e.message
              : 'Photo service unavailable. Keep this screen open and retry. Existing photographs have not been changed.',
        },
        e instanceof Problem ? e.status : 503,
      );
    }
  },
};
