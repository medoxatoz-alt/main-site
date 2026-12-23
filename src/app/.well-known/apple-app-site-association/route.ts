import { NextResponse } from 'next/server';

const BUNDLE_ID = 'com.medox.atoz';

/**
 * Serves Apple App Site Association (Universal Links) only when APPLE_TEAM_ID
 * is explicitly configured in the environment. Never publishes an invented
 * placeholder Team ID, and restricts paths so /checkout/pay and Cashfree
 * checkout flows are never intercepted.
 */
export async function GET() {
  const teamId = (process.env.APPLE_TEAM_ID || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(teamId)) {
    return NextResponse.json({ error: 'Not configured' }, { status: 404 });
  }

  return NextResponse.json(
    {
      applinks: {
        apps: [],
        details: [
          {
            appID: `${teamId}.${BUNDLE_ID}`,
            paths: ['/checkout/status', '/account/orders', '/product/*'],
          },
        ],
      },
    },
    {
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'public, max-age=3600',
      },
    },
  );
}
