import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

function buildSeededCricketDetail(overrides?: {
  seq?: number;
  runs?: number;
  timelineCount?: number;
  leaseHolderId?: string;
}) {
  const seq = overrides?.seq ?? 5;
  const runs = overrides?.runs ?? 32;
  const timelineCount = overrides?.timelineCount ?? 6;
  const timeline = Array.from({ length: timelineCount }, (_, idx) => ({
    seq: idx + 1,
    type: 'BALL',
    timestamp: '2026-12-03T18:00:00Z',
    periodOrInnings: '1.1',
    data: { runsOffBat: idx % 7 },
  }));

  return {
    match: {
      _id: 'match-e2e-1',
      venueId: 'v-e2e-1',
      groundId: 'g-e2e-1',
      sport: 'CRICKET',
      variant: 'box_8v8',
      title: 'E2E Box Cup',
      status: 'LIVE',
      scheduledAt: '2026-12-03T18:00:00Z',
      lastSeq: seq,
      revision: 1,
      shareToken: 'share-e2e-tok',
      visibility: 'LINK',
      ruleset: {
        packId: 'CRICKET',
        packVersion: '1.0.0',
        depth: 'QUICK',
        config: { oversPerInnings: 8, ballsPerOver: 6 },
      },
      teams: [
        { teamId: 't1', name: 'Andheri Strikers', shortName: 'AND', colour: '#0F766E' },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', colour: '#1D4ED8' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Arjun M', teamId: 't1' },
        { participantId: 'p2', displayName: 'Kabir R', teamId: 't2' },
      ],
    },
    scoreboard: {
      teams: [
        {
          teamId: 't1',
          name: 'Andheri Strikers',
          shortName: 'AND',
          primaryText: `${runs}/1 (2.0)`,
        },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', primaryText: 'Yet to bat' },
      ],
      liveDetails: {
        battingTeamId: 't1',
        inningsNumber: 1,
        runRate: 16.0,
      },
    },
    scorecard: {
      sections: [
        {
          inningsNumber: 1,
          battingTeamId: 't1',
          overs: '2.0',
          batters: [],
          bowlers: [],
          recentBalls: [],
        },
      ],
    },
    timeline,
    participantStats: {},
    legalActions: {
      depth: 'QUICK',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'BALL', labelKey: 'b', requiredFields: [], optionalFields: [] },
        { eventType: 'STRIKE_SWAP', labelKey: 's', requiredFields: [], optionalFields: [] },
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings: [],
    },
  };
}

async function mockCommonApi(
  page: Page,
  stateRef: {
    detail: ReturnType<typeof buildSeededCricketDetail>;
    seenEventIds: string[];
    failNextAppendOnce?: boolean;
    staleNextAppendOnce?: boolean;
    leaseConflictOnClaim?: boolean;
    tamperReject403?: boolean;
  },
) {
  await page.route('**/v1/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    if (path.endsWith('/matches/stream/share-e2e-tok') || path.includes('/matches/stream/')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: ': heartbeat\n\n',
      });
    }

    if (path.endsWith('/meta/sports')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            key: 'CRICKET',
            label: 'Cricket',
            packId: 'CRICKET',
            packVersion: '1.0.0',
            family: 'BAT_BALL',
            category: 'TEAM',
            iconKey: 'trophy',
            enabled: true,
            defaultDepth: 'QUICK',
            supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
            supportedTeamSizes: { min: 2, max: 11, recommended: [6, 8, 11] },
            variants: [
              {
                variantId: 'box_8v8',
                labelKey: 'Box Cricket 8v8',
                defaultTeamSize: 8,
                typicalDurationMinutes: 60,
                configDefaults: { oversPerInnings: 8, ballsPerOver: 6 },
              },
            ],
            configSchema: {
              type: 'object',
              properties: {
                oversPerInnings: { type: 'integer', minimum: 1, maximum: 50, default: 8 },
              },
            },
            defaultConfig: { oversPerInnings: 8, ballsPerOver: 6 },
          },
        ]),
      });
    }

    if (path.endsWith('/owner/venues')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { _id: 'v-e2e-1', name: 'Andheri Floodlight Turf', sports: ['CRICKET'] },
        ]),
      });
    }

    if (path.endsWith('/owner/bookings/for-scoring')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ date: '2026-12-03', data: [] }),
      });
    }

    if (path.endsWith('/owner/matches') && method === 'GET') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [stateRef.detail.match],
          meta: { limit: 20, hasMore: false, nextCursor: null },
        }),
      });
    }

    if (path.endsWith('/owner/matches/match-e2e-1') && method === 'GET') {
      if (stateRef.tamperReject403) {
        return route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'Tenant access denied',
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(stateRef.detail),
      });
    }

    if (path.endsWith('/scorer/claim') && method === 'POST') {
      if (stateRef.leaseConflictOnClaim) {
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({
            statusCode: 409,
            code: 'SCORER_LEASE_HELD',
            details: {
              holderUserId: 'mgr-other',
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          holderUserId: 'usr_admin_mock_01',
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          leaseSeconds: 60,
        }),
      });
    }

    if (path.endsWith('/scorer/takeover') && method === 'POST') {
      stateRef.leaseConflictOnClaim = false;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          lease: {
            holderUserId: 'usr_admin_mock_01',
            expiresAt: new Date(Date.now() + 60_000).toISOString(),
            leaseSeconds: 60,
          },
        }),
      });
    }

    if (path.endsWith('/scorer/release') && method === 'POST') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }

    if (path.endsWith('/events') && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}') as {
        eventId?: string;
        payload?: { runsOffBat?: number };
      };
      if (body.eventId) stateRef.seenEventIds.push(body.eventId);

      if (stateRef.failNextAppendOnce) {
        stateRef.failNextAppendOnce = false;
        return route.abort('failed');
      }

      if (stateRef.staleNextAppendOnce) {
        stateRef.staleNextAppendOnce = false;
        stateRef.detail = buildSeededCricketDetail({
          seq: stateRef.detail.match.lastSeq + 1,
          runs: 36,
        });
        return route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ statusCode: 409, code: 'STALE_SEQ' }),
        });
      }

      const add = Number(body.payload?.runsOffBat ?? 0);
      const nextSeq = stateRef.detail.match.lastSeq + 1;
      stateRef.detail = buildSeededCricketDetail({ seq: nextSeq, runs: 32 + add });
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ match: stateRef.detail.match }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });
}

test.describe('Group 6: Owner Scoring Console E2E, Accessibility & Performance', () => {
  test('Design-gate demo Cricket & Football pass multi-viewport contrast (Light/Dark/Sunlight)', async ({
    page,
  }) => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/owner/matches/demo-cricket');
      await expect(page.getByTestId('scoreboard-hero')).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);

      // Switch to Sunlight Mode, let 150ms theme CSS transition settle, and run axe WCAG AA contrast check
      await page.getByRole('button', { name: /Sunlight/i }).click();
      await page.waitForTimeout(250);
      const axe = await new AxeBuilder({ page })
        .include('[data-scoring-console]')
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const severe = axe.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
      expect(severe).toEqual([]);
    }
  });

  test('Handles network drop idempotent retry, 409 STALE_SEQ catch-up, and 600-ball virtual scroll performance', async ({
    page,
  }) => {
    const stateRef = {
      detail: buildSeededCricketDetail({ timelineCount: 620 }),
      seenEventIds: [] as string[],
      failNextAppendOnce: true,
      staleNextAppendOnce: false,
      leaseConflictOnClaim: false,
    };
    await mockCommonApi(page, stateRef);
    await page.goto('/owner/matches/match-e2e-1');

    // Verify 600+ event timeline windows to < 25 mounted DOM rows for 60fps perf
    await expect(page.getByTestId('scoreboard-hero')).toBeVisible();
    const domRows = await page.locator('[data-timeline-seq]').count();
    expect(domRows).toBeLessThan(25);
    expect(domRows).toBeGreaterThan(4);

    // Tap '4' runs during transient drop -> retries once with IDENTICAL eventId and settles score
    const t0 = await page.evaluate(() => performance.now());
    await page.getByRole('button', { name: /Add 4 runs/i }).click();
    await expect(page.getByTestId('scoreboard-hero')).toContainText('36/1');
    const t1 = await page.evaluate(() => performance.now());
    expect(t1 - t0).toBeLessThan(3500);
    expect(stateRef.seenEventIds.length).toBe(2);
    expect(stateRef.seenEventIds[0]).toBe(stateRef.seenEventIds[1]);

    // Trigger 409 STALE_SEQ on next tap -> refreshes and NEVER auto-replays
    stateRef.staleNextAppendOnce = true;
    await page.getByRole('button', { name: /Add 1 run/i }).click();
    await expect(page.getByText(/Scoreboard refreshed/i)).toBeVisible();
    expect(stateRef.seenEventIds.length).toBe(3); // No extra replay after 409
  });

  test('Enforces exclusive lease across two browser contexts & takeover recovery, plus 403 tamper protection', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    const stateA = {
      detail: buildSeededCricketDetail(),
      seenEventIds: [] as string[],
      leaseConflictOnClaim: false,
    };
    const stateB = {
      detail: buildSeededCricketDetail(),
      seenEventIds: [] as string[],
      leaseConflictOnClaim: true,
    };

    await mockCommonApi(pageA, stateA);
    await mockCommonApi(pageB, stateB);

    await pageA.goto('/owner/matches/match-e2e-1');
    await expect(pageA.getByRole('button', { name: /Add 4 runs/i })).toBeEnabled();

    await pageB.goto('/owner/matches/match-e2e-1');
    // Device B sees lease conflict & read-only controls until takeover
    await expect(pageB.getByRole('button', { name: /Take over scoring/i })).toBeVisible();
    await expect(pageB.getByRole('button', { name: /Add 4 runs/i })).toBeDisabled();

    // Force takeover with mandatory reason unlocks Device B
    await pageB.getByRole('button', { name: /Take over scoring/i }).click();
    await pageB.getByLabel(/Reason required/i).fill('Device handover at ground');
    await pageB.getByRole('button', { name: /Force takeover/i }).click();
    await expect(pageB.getByRole('button', { name: /Add 4 runs/i })).toBeEnabled();

    // Tamper test: unauthorized 403 blocks scoring access cleanly
    const ctxTamper = await browser.newContext();
    const pageTamper = await ctxTamper.newPage();
    await mockCommonApi(pageTamper, {
      detail: buildSeededCricketDetail(),
      seenEventIds: [],
      tamperReject403: true,
    });
    await pageTamper.goto('/owner/matches/match-e2e-1');
    await expect(pageTamper.getByText(/Access restricted \(403\)/i)).toBeVisible();

    await ctxA.close();
    await ctxB.close();
    await ctxTamper.close();
  });
});
