import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getAuthUser } from '@/lib/auth';
import { getMessageCost } from '@/lib/pricingConfig';
import { resolveTargetAudience } from '@/lib/campaignAudience';

/**
 * POST /api/campaigns/preview
 * Computes live matched audience count, deduplicated valid phones, and estimated wallet cost.
 */
export async function POST(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { targetModule = 'Lead', customFilters = [], category = 'MARKETING' } = await request.json();

    const [audience, org] = await Promise.all([
      resolveTargetAudience(session.organizationId, targetModule, customFilters),
      prisma.organization.findUnique({
        where: { id: session.organizationId },
        select: { walletBalance: true },
      }),
    ]);

    const ratePerMessage = getMessageCost(category || 'MARKETING');
    const estimatedCost = Math.round(audience.validCount * ratePerMessage * 100) / 100;
    const walletBalance = Number(org?.walletBalance || 0);

    return NextResponse.json({
      totalRecords: audience.totalRecords,
      validCount: audience.validCount,
      invalidSkipped: audience.invalidSkipped,
      duplicatesRemoved: audience.duplicatesRemoved,
      ratePerMessage,
      estimatedCost,
      walletBalance,
      hasSufficientBalance: walletBalance >= estimatedCost,
      sampleRecipients: audience.validRecipients.slice(0, 5),
    });
  } catch (error) {
    console.error('Campaign Preview Error:', error);
    return NextResponse.json({ error: 'Failed to calculate campaign preview' }, { status: 500 });
  }
}
