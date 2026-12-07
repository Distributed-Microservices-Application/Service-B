import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createApp } from '../src/app.js';

function fakeRepository() {
  let total = 0n;

  return {
    async addToTotal(amount) {
      total += BigInt(amount);
      return total.toString();
    },
    async getTotal() {
      return total.toString();
    },
    async ping() {},
  };
}

function listen(repository) {
  const app = createApp(repository);
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function baseUrl(server) {
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

let server;
let url;

before(async () => {
  server = await listen(fakeRepository());
  url = baseUrl(server);
});

after(() => new Promise((resolve) => server.close(resolve)));

test('POST /add starts from zero and accumulates values', async () => {
  let response = await fetch(`${url}/add`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ number: 5 }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { total: 5 });

  response = await fetch(`${url}/add`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ number: -2 }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { total: 3 });
});

test('GET /sum returns the current total', async () => {
  const response = await fetch(`${url}/sum`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { total: 3 });
});

test('POST /add accepts a 64-bit integer sent as a string', async () => {
  const response = await fetch(`${url}/add`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ number: '9007199254740992' }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { total: '9007199254740995' });
});

test('POST /add rejects missing, invalid and out-of-range numbers', async () => {
  const invalidBodies = [
    {},
    { number: 'abc' },
    { number: 1.5 },
    { number: null },
    { number: true },
    { number: 9223372036854775808 },
    { value: 5 },
  ];

  for (const body of invalidBodies) {
    const response = await fetch(`${url}/add`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 400, JSON.stringify(body));
  }
});

test('POST /add rejects malformed JSON', async () => {
  const response = await fetch(`${url}/add`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"number":',
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: 'request body is not valid JSON',
  });
});

test('unknown routes return 404', async () => {
  const response = await fetch(`${url}/nope`);
  assert.equal(response.status, 404);
});

test('GET /health reports database failures as 503', async () => {
  const unhealthy = await listen({
    async addToTotal() {},
    async getTotal() {
      return '0';
    },
    async ping() {
      throw new Error('database is down');
    },
  });
  const unhealthyUrl = baseUrl(unhealthy);

  try {
    const response = await fetch(`${unhealthyUrl}/health`);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: 'unavailable' });
  } finally {
    await new Promise((resolve) => unhealthy.close(resolve));
  }
});
