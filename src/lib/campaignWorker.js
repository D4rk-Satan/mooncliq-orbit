import { 
  SQSClient, 
  ReceiveMessageCommand, 
  DeleteMessageBatchCommand 
} from "@aws-sdk/client-sqs";
import prisma from './prisma';
import { addFundsToWallet } from './billingUtils';
import { getMessageCost } from './pricingConfig';

const sqsClient = new SQSClient({
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  }
});

const QUEUE_URL = process.env.SQS_CAMPAIGN_QUEUE_URL;

/**
 * Processes messages from SQS for a campaign, sends via Meta, and auto-refunds failed messages.
 * @param {string} campaignId 
 * @returns {Promise<object>}
 */
export async function processCampaignBatch(campaignId) {
  if (!QUEUE_URL) {
    throw new Error("SQS_CAMPAIGN_QUEUE_URL is not configured.");
  }

  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { organization: true }
  });

  if (!campaign) {
    throw new Error("Campaign not found");
  }

  const org = campaign.organization;
  const WHATSAPP_TOKEN = org.whatsappAccessToken || process.env.WHATSAPP_TOKEN;
  const PHONE_NUMBER_ID = org.whatsappPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
    throw new Error("WhatsApp credentials missing for organization.");
  }

  let totalProcessed = 0;
  let batchSuccess = 0;
  let batchFailed = 0;
  let hasMoreMessages = true;

  while (hasMoreMessages) {
    // 1. Receive batch of up to 10 messages from SQS
    const receiveCommand = new ReceiveMessageCommand({
      QueueUrl: QUEUE_URL,
      MaxNumberOfMessages: 10,
      WaitTimeSeconds: 2,
      VisibilityTimeout: 30
    });

    const sqsRes = await sqsClient.send(receiveCommand);
    const messages = sqsRes.Messages || [];

    if (messages.length === 0) {
      hasMoreMessages = false;
      break;
    }

    const deleteEntries = [];

    // 2. Process each message concurrently
    await Promise.all(messages.map(async (msg) => {
      let payload;
      try {
        payload = JSON.parse(msg.Body);
      } catch (e) {
        // Corrupt message, delete it
        deleteEntries.push({ Id: msg.MessageId, ReceiptHandle: msg.ReceiptHandle });
        batchFailed++;
        return;
      }

      // Check if message belongs to this campaign
      if (payload.campaignId !== campaignId) {
        return;
      }

      const formattedTo = String(payload.toPhone).replace(/[^0-9]/g, '');

      try {
        // Send via Meta API
        const metaRes = await fetch(`https://graph.facebook.com/v19.0/${PHONE_NUMBER_ID}/messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${WHATSAPP_TOKEN}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: formattedTo,
            type: 'template',
            template: {
              name: campaign.templateBody,
              language: { code: 'en_US' }
            }
          })
        });

        const metaData = await metaRes.json();

        if (metaRes.ok && metaData.messages?.[0]?.id) {
          batchSuccess++;
          // Save in ChatMessage log
          await prisma.chatMessage.create({
            data: {
              id: metaData.messages[0].id,
              organizationId: org.id,
              direction: 'outbound',
              toPhone: formattedTo,
              fromPhone: PHONE_NUMBER_ID,
              body: `[Campaign: ${campaign.name}]`,
              status: 'sent',
              cost: getMessageCost('MARKETING'),
              campaignId: campaign.id
            }
          });
        } else {
          console.error(`[CampaignWorker] Meta send failed for ${formattedTo}:`, metaData);
          batchFailed++;
        }
      } catch (sendErr) {
        console.error(`[CampaignWorker] Network error for ${formattedTo}:`, sendErr.message);
        batchFailed++;
      } finally {
        deleteEntries.push({ Id: msg.MessageId, ReceiptHandle: msg.ReceiptHandle });
        totalProcessed++;
      }
    }));

    // 3. Delete processed messages from SQS
    if (deleteEntries.length > 0) {
      await sqsClient.send(new DeleteMessageBatchCommand({
        QueueUrl: QUEUE_URL,
        Entries: deleteEntries
      }));
    }

    // Update campaign counters in DB
    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        successCount: { increment: batchSuccess },
        failedCount: { increment: batchFailed }
      }
    });

    batchSuccess = 0;
    batchFailed = 0;
  }

  // 4. Point 4: Auto-Refund Settlement Logic
  const updatedCampaign = await prisma.campaign.findUnique({
    where: { id: campaignId }
  });

  const totalFinished = updatedCampaign.successCount + updatedCampaign.failedCount;
  
  if (totalFinished >= updatedCampaign.totalLeads || totalProcessed === 0) {
    // Campaign is fully completed!
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: 'COMPLETED' }
    });

    // Agar koi message fail hua hai, toh uska exact refund customer ke wallet mein credit karein
    if (updatedCampaign.failedCount > 0) {
      const ratePerMessage = getMessageCost('MARKETING');
      const refundAmount = Math.round((updatedCampaign.failedCount * ratePerMessage) * 100) / 100;

      if (refundAmount > 0) {
        await addFundsToWallet(
          org.id,
          refundAmount,
          `Refund: ${updatedCampaign.failedCount} failed messages for Campaign "${campaign.name}"`,
          `refund_cmp_${campaign.id}`
        );

        console.log(`[Auto-Refund] Credited ₹${refundAmount} back to Org ${org.id} for ${updatedCampaign.failedCount} failed messages.`);
      }
    }
  }

  return {
    success: true,
    campaignId,
    totalProcessed,
    status: updatedCampaign.status
  };
}
