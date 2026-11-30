import prisma from './prisma';

/**
 * Deducts balance from an organization atomically with strict balance checks.
 * Prevents race conditions and negative balances using Prisma conditional update.
 * @param {string} organizationId 
 * @param {number} amount 
 * @param {string} description 
 * @param {string|null} referenceId 
 * @returns {Promise<boolean>} - true if deducted, false if insufficient balance or failure
 */
export async function deductBalance(organizationId, amount, description, referenceId = null) {
  try {
    const deductAmount = parseFloat(amount);
    if (isNaN(deductAmount) || deductAmount <= 0) {
      throw new Error("Invalid deduction amount");
    }

    // Atomic transaction with Row-Level Conditional Guard
    const result = await prisma.$transaction(async (tx) => {
      // 1. Check if referenceId was already deducted (Idempotency)
      if (referenceId) {
        const alreadyDeducted = await tx.walletTransaction.findFirst({
          where: { organizationId, referenceId, type: 'DEBIT' }
        });
        if (alreadyDeducted) {
          console.warn(`[deductBalance] Duplicate debit attempt for ref: ${referenceId}`);
          return true; // Already processed safely
        }
      }

      // 2. Fetch Organization with current balance
      const org = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { walletBalance: true }
      });

      if (!org || org.walletBalance < deductAmount) {
        throw new Error("Insufficient wallet balance.");
      }

      // 3. Atomic Decrement with strict conditional check
      // Update only if balance is still greater than or equal to amount (Prevents Race Condition)
      const updatedOrg = await tx.organization.updateMany({
        where: {
          id: organizationId,
          walletBalance: { gte: deductAmount }
        },
        data: {
          walletBalance: { decrement: deductAmount }
        }
      });

      if (updatedOrg.count === 0) {
        throw new Error("Concurrent transaction conflict or balance depleted.");
      }

      // 4. Create Audit Wallet Transaction Entry with calculated closing balance
      const newBalance = Number(org.walletBalance) - deductAmount;

      await tx.walletTransaction.create({
        data: {
          organizationId,
          amount: deductAmount,
          type: 'DEBIT',
          description,
          referenceId: referenceId || null,
          closingBalance: newBalance
        }
      });

      return true;
    });

    return !!result;
  } catch (error) {
    console.error("Deduct balance error:", error.message || error);
    return false;
  }
}

/**
 * Adds funds to an organization wallet with duplicate payment protection.
 * @param {string} organizationId 
 * @param {number} amount 
 * @param {string} description 
 * @param {string|null} referenceId 
 * @returns {Promise<boolean>}
 */
export async function addFundsToWallet(organizationId, amount, description, referenceId = null) {
  try {
    const addAmount = parseFloat(amount);
    if (isNaN(addAmount) || addAmount <= 0) {
      throw new Error("Invalid fund addition amount");
    }

    await prisma.$transaction(async (tx) => {
      // 1. Idempotency Check: Don't credit if referenceId already exists
      if (referenceId) {
        const existingTx = await tx.walletTransaction.findFirst({
          where: { referenceId, type: 'CREDIT' }
        });
        if (existingTx) {
          console.warn(`[addFundsToWallet] Payment ${referenceId} already credited. Skipping.`);
          return;
        }
      }

      // 2. Increment Balance and get updated organization
      const updatedOrg = await tx.organization.update({
        where: { id: organizationId },
        data: { walletBalance: { increment: addAmount } },
        select: { walletBalance: true }
      });

      // 3. Create Passbook Entry with accurate closingBalance
      await tx.walletTransaction.create({
        data: {
          organizationId,
          amount: addAmount,
          type: 'CREDIT',
          description,
          referenceId: referenceId || null,
          closingBalance: updatedOrg.walletBalance
        }
      });
    });

    return true;
  } catch (error) {
    console.error("Add funds error:", error.message || error);
    return false;
  }
}