import { test, expect } from '@playwright/test';
import { WORKER_URL, createTestAddress, seedTestMail, deleteAddress } from '../../fixtures/test-helpers';

const ADMIN_HEADERS = { 'x-admin-auth': 'e2e-admin-pass' };

test.describe('Mail Detail', () => {
  for (const endpoint of ['mails', 'parsed_mails']) {
    test(`${endpoint} skips optional counts and paginates by ID`, async ({ request }) => {
      const { jwt, address } = await createTestAddress(request, 'mail-cursor');
      let otherJwt: string | undefined;
      const list = (query: string) => request.get(`${WORKER_URL}/api/${endpoint}?${query}`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });

      try {
        const other = await createTestAddress(request, 'mail-cursor-other');
        otherJwt = other.jwt;
        await seedTestMail(request, address, { subject: 'Older message' });
        await seedTestMail(request, other.address, { subject: 'Another mailbox' });
        await seedTestMail(request, address, { subject: 'Newer message' });

        const firstPage = await list('limit=1&offset=0');
        expect(firstPage.ok()).toBe(true);
        const { results: [newest], count } = await firstPage.json();
        expect(count).toBe(2);

        const poll = await list('limit=1&offset=0&include_count=false');
        expect(poll.ok()).toBe(true);
        expect(await poll.json()).toEqual({ results: [newest], count: 0 });

        await seedTestMail(request, address, { subject: 'Arrived between pages' });
        const nextPage = await list(`limit=1&before_id=${newest.id}`);
        expect(nextPage.ok()).toBe(true);
        const { results: [older], count: cursorCount } = await nextPage.json();
        expect(cursorCount).toBe(0);
        expect(older.id).toBeLessThan(newest.id);
        expect(older.address).toBe(address);

        const end = await list(`limit=1&before_id=${older.id}`);
        expect(end.ok()).toBe(true);
        expect(await end.json()).toEqual({ results: [], count: 0 });

        const partialPage = await list('limit=10&offset=0');
        expect(partialPage.ok()).toBe(true);
        expect((await partialPage.json()).count).toBe(3);
        expect((await list('limit=1&before_id=1.5')).status()).toBe(400);
        expect((await list(`limit=1&offset=1&before_id=${newest.id}`)).status()).toBe(400);
      } finally {
        await deleteAddress(request, jwt);
        if (otherJwt) await deleteAddress(request, otherJwt);
      }
    });
  }

  test('fetch a single mail by ID', async ({ request }) => {
    const { jwt, address } = await createTestAddress(request, 'detail-get');

    try {
      // Seed a mail with known content
      await seedTestMail(request, address, {
        subject: 'Detail Test',
        from: 'alice@test.example.com',
        html: '<p>Hello detail</p>',
        text: 'Hello detail',
      });

      // List mails to get the ID
      const listRes = await request.get(`${WORKER_URL}/api/mails?limit=10&offset=0`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      expect(listRes.ok()).toBe(true);
      const { results } = await listRes.json();
      expect(results).toHaveLength(1);
      const mailId = results[0].id;

      // Fetch single mail by ID
      const detailRes = await request.get(`${WORKER_URL}/api/mail/${mailId}`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      expect(detailRes.ok()).toBe(true);
      const mail = await detailRes.json();
      expect(mail.id).toBe(mailId);
      expect(mail.address).toBe(address);
      expect(mail.source).toBe('alice@test.example.com');
      expect(mail.raw).toContain('Detail Test');
    } finally {
      await deleteAddress(request, jwt);
    }
  });

  test('fetch non-existent mail returns null', async ({ request }) => {
    const { jwt } = await createTestAddress(request, 'detail-404');

    try {
      const res = await request.get(`${WORKER_URL}/api/mail/99999999`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      expect(res.ok()).toBe(true);
      const body = await res.json();
      expect(body).toBeNull();
    } finally {
      await deleteAddress(request, jwt);
    }
  });
});

test.describe('Admin Mail Detail', () => {
  test('fetch a single mail by ID without a mailbox JWT', async ({ request }) => {
    const { jwt, address } = await createTestAddress(request, 'admin-detail-get');

    try {
      await seedTestMail(request, address, {
        subject: 'Admin Detail Test',
        from: 'admin-detail@test.example.com',
        text: 'Hello admin detail',
      });

      const listRes = await request.get(`${WORKER_URL}/api/mails?limit=10&offset=0`, {
        headers: { Authorization: `Bearer ${jwt}` },
      });
      expect(listRes.ok()).toBe(true);
      const { results } = await listRes.json();
      expect(results).toHaveLength(1);
      const mailId = results[0].id;

      const detailRes = await request.get(`${WORKER_URL}/admin/mails/${mailId}`, {
        headers: ADMIN_HEADERS,
      });
      expect(detailRes.ok()).toBe(true);
      const mail = await detailRes.json();
      expect(mail.id).toBe(mailId);
      expect(mail.address).toBe(address);
      expect(mail.source).toBe('admin-detail@test.example.com');
      expect(mail.raw).toContain('Admin Detail Test');
      expect(mail.raw_blob).toBeUndefined();
    } finally {
      await deleteAddress(request, jwt);
    }
  });

  test('fetch non-existent mail returns null', async ({ request }) => {
    const res = await request.get(`${WORKER_URL}/admin/mails/99999999`, {
      headers: ADMIN_HEADERS,
    });
    expect(res.ok()).toBe(true);
    expect(await res.json()).toBeNull();
  });
});
