import { NextResponse } from 'next/server';
import { processCampaignBatch } from '@/lib/campaignWorker';

export async function POST(req) {
  try {
    const { campaignId } = await req.json();

    if (!campaignId) {
      return NextResponse.json({ error: "campaignId is required" }, { status: 400 });
    }

    // Process the queue batch
    const result = await processCampaignBatch(campaignId);

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error("Campaign process error:", error);
    return NextResponse.json({ 
      error: error.message || "Failed to process campaign batch" 
    }, { status: 500 });
  }
}
