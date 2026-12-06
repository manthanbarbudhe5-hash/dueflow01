// WhatsApp Cloud API adapter.
// Production sending requires a Meta business account, phone number ID,
// access token, and an approved message template. Never put credentials in browser code.
async function sendPaymentReminder({ phone, customerName, businessName, amount, dueDate, invoiceNo }) {
  const { WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_TEMPLATE_NAME,
    WHATSAPP_TEMPLATE_LANGUAGE = "en", WHATSAPP_API_VERSION = "v23.0" } = process.env;

  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !WHATSAPP_TEMPLATE_NAME) {
    return { skipped: true, reason: "WhatsApp credentials/template are not configured" };
  }

  const digits = String(phone).replace(/\D/g, "");
  if (digits.length < 10) throw new Error("Customer phone number is invalid");

  const response = await fetch(
    `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: digits,
        type: "template",
        template: {
          name: WHATSAPP_TEMPLATE_NAME,
          language: { code: WHATSAPP_TEMPLATE_LANGUAGE },
          components: [{
            type: "body",
            parameters: [
              { type: "text", text: customerName },
              { type: "text", text: businessName },
              { type: "text", text: amount },
              { type: "text", text: dueDate },
              { type: "text", text: invoiceNo }
            ]
          }]
        }
      })
    }
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "WhatsApp API request failed");
  return { skipped: false, providerId: data.messages?.[0]?.id || null };
}
module.exports = { sendPaymentReminder };
