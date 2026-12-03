/**
 * WhatsApp Meta Message Rates & Mooncliq Orbit Pricing Engine (Strategy B)
 * Rates are in INR (₹) per delivered message.
 */

// Meta Official Base Rates (India +91)
export const META_BASE_RATES = {
  UTILITY: 0.1150,
  AUTHENTICATION: 0.1150,
  MARKETING: 0.8631,
  SERVICE: 0.0000,
};

// Mooncliq Orbit Customer Rates (Inclusive of platform margin)
export const WHATSAPP_CUSTOMER_RATES = {
  UTILITY: 0.20,         // ₹0.20 per utility message (Reminders, Status updates)
  AUTHENTICATION: 0.20,  // ₹0.20 per auth OTP
  MARKETING: 0.95,       // ₹0.95 per marketing broadcast
  SERVICE: 0.00,         // Free for incoming customer support replies (within 24h)
};

// 'tech_provider' = Plug & Play (clients pay Meta directly via Card/UPI; ₹0 Orbit wallet deduction)
// 'bsp_credit_line' = Full Orbit Wallet billing via Mooncliq BSP Credit Line
export const WHATSAPP_BILLING_MODE = process.env.WHATSAPP_BILLING_MODE || 'tech_provider';

/**
 * Returns the cost to charge customer based on message or template category.
 * @param {string} category - 'UTILITY' | 'MARKETING' | 'AUTHENTICATION' | 'SERVICE'
 * @returns {number} Cost in INR
 */
export function getMessageCost(category = 'UTILITY') {
  if (WHATSAPP_BILLING_MODE !== 'bsp_credit_line') {
    return 0;
  }
  const normalizedCategory = (category || 'UTILITY').toUpperCase().trim();
  return WHATSAPP_CUSTOMER_RATES[normalizedCategory] ?? WHATSAPP_CUSTOMER_RATES.UTILITY;
}
