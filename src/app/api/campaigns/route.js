import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import prisma from '@/lib/prisma';
import { deductBalance } from '@/lib/billingUtils';
import { pushToSQS } from '@/lib/sqsUtils';
import { getMessageCost } from '@/lib/pricingConfig';
import { resolveTargetAudience } from '@/lib/campaignAudience';

export async function POST(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { name, targetModule, customFilters, templateBody, category = 'MARKETING' } = await request.json();

    if (!name || !templateBody || !targetModule) {
      return NextResponse.json({ error: 'Missing campaign details' }, { status: 400 });
    }

    // 1. Resolve, normalize, and deduplicate target audience (Lead, Account, Deal, or CustomModule)
    const audience = await resolveTargetAudience(session.organizationId, targetModule, customFilters);
    const validLeads = audience.validRecipients;
    const totalLeads = audience.validCount;

    if (totalLeads === 0) {
      return NextResponse.json({ error: 'No valid phone numbers found in the target audience' }, { status: 400 });
    }

    // 2. Calculate Cost dynamically via Strategy B (Marketing: ₹0.95, Utility: ₹0.20)
    const ratePerMessage = getMessageCost(category || 'MARKETING');
    const estimatedCost = Math.round((totalLeads * ratePerMessage) * 100) / 100;

    // 3. Deduct Wallet Balance Upfront (skipped when estimatedCost is 0 in tech_provider mode)
    if (estimatedCost > 0) {
      const deductionSuccess = await deductBalance(session.organizationId, estimatedCost, `Campaign: ${name} (${totalLeads} msgs @ ₹${ratePerMessage})`);
      if (!deductionSuccess) {
        return NextResponse.json({ error: 'Insufficient wallet balance.' }, { status: 402 }); // Payment Required
      }
    }

    // 4. Create Campaign Record
    const campaign = await prisma.campaign.create({
      data: {
        organizationId: session.organizationId,
        name,
        templateBody,
        targetStageId: String(targetModule),
        estimatedCost,
        totalLeads,
        status: 'PROCESSING'
      }
    });

    // 5. Push deduplicated messages to SQS
    const messages = validLeads.map(recipient => ({
      campaignId: campaign.id,
      organizationId: session.organizationId,
      leadId: recipient.id,
      toPhone: recipient.phone,
      templateBody,
      variables: { name: recipient.name }
    }));

    // Async push so we don't block the request if there are thousands
    // But since it batches 10 at a time, for very large lists we might need a separate job
    // For MVP, we await it here (Serverless execution is fast, up to 10-15s for a few thousand)
    const sqsResult = await pushToSQS(messages);

    return NextResponse.json({ 
      success: true, 
      campaignId: campaign.id,
      totalQueued: sqsResult.successful,
      costDeducted: estimatedCost
    });

  } catch (error) {
    console.error('Campaign API Error:', error);
    return NextResponse.json({ error: 'Failed to launch campaign' }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const session = await getAuthUser(request);
    if (!session?.organizationId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const campaigns = await prisma.campaign.findMany({
      where: { organizationId: session.organizationId },
      orderBy: { createdAt: 'desc' }
    });

    return NextResponse.json(campaigns);
  } catch (error) {
    console.error('Fetch Campaigns Error:', error);
    return NextResponse.json({ error: 'Failed to fetch campaigns' }, { status: 500 });
  }
}
