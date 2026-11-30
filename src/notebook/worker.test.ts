import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import worker, { type Env } from '../../workers/measurements/src/index';
const owner = '11111111-1111-4111-8111-111111111111',
  customer = '22222222-2222-4222-8222-222222222222',
  id = '33333333-3333-4333-8333-333333333333';
let rows: any[],
  objects: Map<string, Uint8Array>,
  env: Env,
  put: ReturnType<typeof vi.fn>,
  fetchMock: ReturnType<typeof vi.fn>;
const jpeg = new Uint8Array([255, 216, 255, 224, 12, 13, 14, 255, 217]);
function request(
  method = 'PUT',
  data: BodyInit = jpeg as unknown as BodyInit,
  extra: Record<string, string> = {},
) {
  return new Request(`https://worker.test/measurements/${id}`, {
    method,
    headers: {
      Origin: 'https://shop.test',
      Authorization: 'Bearer valid',
      'Content-Type': 'image/jpeg',
      'X-Photo-Metadata': encodeURIComponent(
        JSON.stringify({
          customer_id: customer,
          measurement_date: '2026-11-28',
          notes: 'Notebook page',
        }),
      ),
      ...extra,
    },
    ...(method === 'GET' ? {} : { body: data }),
  });
}
beforeEach(() => {
  rows = [];
  objects = new Map();
  put = vi.fn(async (key: string, bytes: Uint8Array) => {
    objects.set(key, bytes);
  });
  env = {
    SUPABASE_URL: 'https://db.test',
    SUPABASE_SERVICE_ROLE_KEY: 'server-only-secret',
    ALLOWED_ORIGINS: 'https://shop.test',
    MEASUREMENTS: {
      put,
      get: vi.fn(async (key: string) => (objects.has(key) ? { body: objects.get(key) } : null)),
    } as any,
  };
  fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user')
      return new Response(JSON.stringify({ id: owner }), {
        status: (init?.headers as any)?.Authorization === 'Bearer valid' ? 200 : 401,
      });
    if (
      url.pathname.endsWith('/rpc/notebook_media_access') ||
      url.pathname.endsWith('/rpc/notebook_design_access')
    ) {
      const photo = JSON.parse(init?.body as string).p_photo;
      if (!photo) return Response.json({ owner_id: owner });
      const row = rows.find(
        (r) =>
          r.id === photo &&
          r.owner_id === owner &&
          r.upload_state === 'ready' &&
          (!url.pathname.endsWith('notebook_design_access') || r.order_id),
      );
      return Response.json(
        row
          ? { owner_id: row.owner_id, image_key: row.image_key, content_type: row.content_type }
          : null,
      );
    }
    if (url.pathname.endsWith('/customers'))
      return Response.json(
        url.searchParams.get('id') === `eq.${customer}` ? [{ id: customer }] : [],
      );
    if (url.pathname.endsWith('/measurements') || url.pathname.endsWith('/order_designs')) {
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body as string);
        if (
          rows.some(
            (r) =>
              r.id === body.id ||
              (url.pathname.endsWith('/measurements') && r.content_hash === body.content_hash),
          )
        )
          return new Response('', { status: 409 });
        rows.push(body);
        return Response.json([body]);
      }
      let selected = rows.filter((r) =>
        ['id', 'owner_id', 'customer_id', 'content_hash', 'upload_state'].every(
          (k) => !url.searchParams.has(k) || url.searchParams.get(k) === `eq.${r[k]}`,
        ),
      );
      if (init?.method === 'PATCH')
        selected.forEach((r) => Object.assign(r, JSON.parse(init.body as string)));
      return Response.json(selected);
    }
    return new Response('', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());
describe('authenticated private R2 worker', () => {
  it('rejects invalid sessions, unknown customers and disallowed origins', async () => {
    expect(
      (await worker.fetch(request('PUT', jpeg as any, { Authorization: 'Bearer bad' }), env))
        .status,
    ).toBe(401);
    expect(
      (await worker.fetch(request('PUT', jpeg as any, { Origin: 'https://evil.test' }), env))
        .status,
    ).toBe(403);
    expect(
      (
        await worker.fetch(
          request('PUT', jpeg as any, {
            'X-Photo-Metadata': encodeURIComponent(
              JSON.stringify({
                customer_id: crypto.randomUUID(),
                measurement_date: '2026-11-28',
                notes: '',
              }),
            ),
          }),
          env,
        )
      ).status,
    ).toBe(404);
    expect(put).not.toHaveBeenCalled();
  });
  it('denies paused media before touching R2 and uses the user token for the check', async () => {
    const original = fetchMock.getMockImplementation()! as (
      input: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.includes('/rpc/notebook_media_access')) {
        expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer valid');
        return Response.json({ message: 'Shop access is paused' }, { status: 400 });
      }
      return original(input, init);
    });
    for (const method of ['GET', 'PUT']) {
      const result = await worker.fetch(request(method), env);
      expect(result.status).toBe(403);
    }
    expect(put).not.toHaveBeenCalled();
    expect(env.MEASUREMENTS.get).not.toHaveBeenCalled();
  });
  it('allows only RPC-authorised admin photo reads, not arbitrary owner prefixes', async () => {
    const otherOwner = crypto.randomUUID();
    const key = `${otherOwner}/${customer}/2026-11-28/${id}.jpg`;
    objects.set(key, jpeg);
    const original = fetchMock.getMockImplementation()! as (
      input: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.includes('/rpc/notebook_media_access'))
        return Response.json({ owner_id: otherOwner, image_key: key });
      return original(input, init);
    });
    expect((await worker.fetch(request('GET'), env)).status).toBe(200);
    expect((await worker.fetch(request(), env)).status).toBe(403);
    expect(put).not.toHaveBeenCalled();
  });
  it('fails closed when the access RPC is missing or unavailable', async () => {
    const original = fetchMock.getMockImplementation()! as (
      input: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetchMock.mockImplementation(async (input: string, init?: RequestInit) =>
      input.includes('/rpc/notebook_media_access')
        ? Response.json({}, { status: 404 })
        : original(input, init),
    );
    expect((await worker.fetch(request(), env)).status).toBe(503);
    expect(put).not.toHaveBeenCalled();
  });
  it('fails closed with a useful error when dashboard bindings or secrets are missing', async () => {
    for (const key of [
      'ALLOWED_ORIGINS',
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'MEASUREMENTS',
    ] as const) {
      const response = await worker.fetch(request(), {
        ...env,
        [key]: undefined,
      } as unknown as Env);
      expect(response.status).toBe(503);
      expect(await response.text()).toContain('setup is incomplete');
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });
  it('never lets extra metadata override service-role ownership, IDs or object state', async () => {
    const response = await worker.fetch(
      request('PUT', jpeg as any, {
        'X-Photo-Metadata': encodeURIComponent(
          JSON.stringify({
            customer_id: customer,
            measurement_date: '2026-11-28',
            notes: 'Notebook page',
            owner_id: crypto.randomUUID(),
            id: crypto.randomUUID(),
            created_at: '2000-01-01T00:00:00Z',
            upload_state: 'ready',
            image_key: 'someone-else/photo.jpg',
            design: 'must-not-persist',
          }),
        ),
      }),
      env,
    );
    expect(response.status).toBe(200);
    expect(rows[0]).toMatchObject({
      owner_id: owner,
      id,
      image_key: `${owner}/${customer}/2026-11-28/${id}.jpg`,
    });
    expect(rows[0]).not.toHaveProperty('created_at');
    expect(rows[0]).not.toHaveProperty('design');
    expect(put).toHaveBeenCalledOnce();
  });
  it('rejects null and non-object metadata instead of returning an internal error', async () => {
    for (const input of [null, [], 12, 'text']) {
      const response = await worker.fetch(
        request('PUT', jpeg as any, {
          'X-Photo-Metadata': encodeURIComponent(JSON.stringify(input)),
        }),
        env,
      );
      expect(response.status).toBe(400);
    }
    expect(put).not.toHaveBeenCalled();
  });
  it('reserves metadata then writes private bytes and marks ready, never leaking secrets', async () => {
    const response = await worker.fetch(request(), env);
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).not.toContain('server-only-secret');
    expect(rows[0].upload_state).toBe('ready');
    expect(put).toHaveBeenCalledOnce();
    expect(put.mock.calls[0][0]).toBe(`${owner}/${customer}/2026-11-28/${id}.jpg`);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
  });
  it('makes retries and duplicate photographs idempotent', async () => {
    await worker.fetch(request(), env);
    await worker.fetch(request(), env);
    expect(rows).toHaveLength(1);
    expect(put).toHaveBeenCalledOnce();
    const next = new Request(request().url.replace(id, crypto.randomUUID()), request());
    expect((await worker.fetch(next, env)).status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(put).toHaveBeenCalledOnce();
  });
  it('keeps failed upload reservations retryable without changing older photos', async () => {
    put.mockRejectedValueOnce(new Error('R2 offline'));
    expect((await worker.fetch(request(), env)).status).toBe(503);
    expect(rows[0].upload_state).toBe('pending');
    expect((await worker.fetch(request(), env)).status).toBe(200);
    expect(rows).toHaveLength(1);
    expect(rows[0].upload_state).toBe('ready');
  });
  it('rejects request-id reuse with different notes or bytes', async () => {
    await worker.fetch(request(), env);
    expect(
      (
        await worker.fetch(
          request('PUT', new Uint8Array([255, 216, 255, 10, 255, 217]) as any),
          env,
        )
      ).status,
    ).toBe(409);
    expect(put).toHaveBeenCalledOnce();
  });
  it('rejects non-JPEG content, malformed dates and oversized bodies', async () => {
    expect(
      (await worker.fetch(request('PUT', '<svg/>', { 'Content-Type': 'image/svg+xml' }), env))
        .status,
    ).toBe(415);
    expect((await worker.fetch(request('PUT', 'bad'), env)).status).toBe(415);
    expect(
      (
        await worker.fetch(
          request('PUT', jpeg as any, { 'content-length': String(9 * 1024 * 1024) }),
          env,
        )
      ).status,
    ).toBe(413);
    expect(
      (
        await worker.fetch(
          request('PUT', jpeg as any, {
            'X-Photo-Metadata': encodeURIComponent(
              JSON.stringify({ customer_id: customer, measurement_date: '2026-02-31', notes: '' }),
            ),
          }),
          env,
        )
      ).status,
    ).toBe(400);
  });
  it('requires authentication/ownership to deliver private bytes', async () => {
    await worker.fetch(request(), env);
    expect((await worker.fetch(request('GET'), env)).status).toBe(200);
    rows[0].owner_id = crypto.randomUUID();
    expect((await worker.fetch(request('GET'), env)).status).toBe(404);
    expect(
      (await worker.fetch(new Request(`https://worker.test/measurements/${id}`), env)).status,
    ).toBe(401);
  });
  it('denies anonymous design uploads', async () => {
    expect(
      (
        await worker.fetch(
          new Request('https://worker.test/designs/' + id, { method: 'PUT', body: jpeg as any }),
          env,
        )
      ).status,
    ).toBe(401);
    expect(put).not.toHaveBeenCalled();
  });
});

function designRequest(
  method = 'PUT',
  data: BodyInit = jpeg as any,
  extra: Record<string, string> = {},
) {
  const base = request(method, data, extra);
  return new Request(base.url.replace('/measurements/', '/designs/'), base);
}
describe('persistent design uploads', () => {
  it('stores private JPEG designs, reuses retry IDs and only reads linked images', async () => {
    expect((await worker.fetch(designRequest(), env)).status).toBe(200);
    expect(rows[0].image_key).toBe(`${owner}/${customer}/designs/${id}.jpg`);
    expect((await worker.fetch(designRequest(), env)).status).toBe(200);
    expect(put).toHaveBeenCalledOnce();
    expect((await worker.fetch(designRequest('GET'), env)).status).toBe(404);
    rows[0].order_id = crypto.randomUUID();
    const response = await worker.fetch(designRequest('GET'), env);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toContain('no-store');
    expect(response.headers.get('Content-Type')).toBe('image/jpeg');
    expect(
      (
        await worker.fetch(
          designRequest('PUT', new Uint8Array([255, 216, 255, 11, 255, 217]) as any),
          env,
        )
      ).status,
    ).toBe(409);
  });
  it('supports PNG drawings without allowing SVG or corrupt PNG data', async () => {
    const png = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    expect(
      (await worker.fetch(designRequest('PUT', png as any, { 'Content-Type': 'image/png' }), env))
        .status,
    ).toBe(200);
    rows[0].order_id = crypto.randomUUID();
    const response = await worker.fetch(designRequest('GET'), env);
    expect(response.headers.get('Content-Type')).toBe('image/png');
    expect(
      (await worker.fetch(designRequest('PUT', '<svg/>', { 'Content-Type': 'image/svg+xml' }), env))
        .status,
    ).toBe(415);
    expect(
      (await worker.fetch(designRequest('PUT', 'bad', { 'Content-Type': 'image/png' }), env))
        .status,
    ).toBe(415);
  });
  it('checks pause/read-only authorization using the owner token before any R2 operation', async () => {
    const original = fetchMock.getMockImplementation()! as (
      input: string,
      init?: RequestInit,
    ) => Promise<Response>;
    fetchMock.mockImplementation(async (input: string, init?: RequestInit) => {
      if (input.includes('/rpc/notebook_design_access')) {
        expect((init?.headers as any).Authorization).toBe('Bearer valid');
        return Response.json({ message: 'paused' }, { status: 400 });
      }
      return original(input, init);
    });
    for (const method of ['GET', 'PUT'])
      expect((await worker.fetch(designRequest(method), env)).status).toBe(403);
    expect(put).not.toHaveBeenCalled();
    expect(env.MEASUREMENTS.get).not.toHaveBeenCalled();
  });
  it('advertises design storage without changing the existing control protocol', async () => {
    const response = await worker.fetch(new Request('https://worker.test/control-version'), env);
    expect(await response.json()).toEqual({
      protocol: 'notebook-control-v1',
      features: ['order-designs-v1'],
    });
  });
});
