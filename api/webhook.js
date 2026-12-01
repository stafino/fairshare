const Stripe = require('stripe');
const { Resend } = require('resend');
const soap = require('./lib/packeta-soap');

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Collect raw body chunks (bodyParser is disabled so Stripe can verify signature)
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const handler = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).end();
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const sig = req.headers['stripe-signature'];
  const rawBody = await getRawBody(req);

  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ error: `Webhook error: ${err.message}` });
  }

  if (event.type !== 'checkout.session.completed') {
    return res.status(200).json({ received: true });
  }

  const session = event.data.object;
  const customerName = session.metadata.customer_name;
  const email = session.customer_email;
  const items = JSON.parse(session.metadata.items_json || '[]');
  const pickup = session.metadata.pickup_json ? JSON.parse(session.metadata.pickup_json) : null;

  const digitalItems = items.filter(i => i.fmt === 'Digitálna');
  const physicalItems = items.filter(i => i.fmt === 'Tlačená');

  // Send email with download links for digital items
  if (digitalItems.length > 0) {
    await sendDigitalEmail({ email, customerName, digitalItems, session });
  }

  // Send physical order confirmation + create Packeta shipment
  if (physicalItems.length > 0 && pickup) {
    await sendPhysicalConfirmation({ email, customerName, physicalItems, pickup, session });
    await soap.createPacketaShipment({ customerName, email, physicalItems, pickup, orderId: session.id });
  }

  // Notify Beáta of every order
  await notifyOwner({ email, customerName, items, pickup, session });

  res.status(200).json({ received: true });
};

handler.config = { api: { bodyParser: false } };
module.exports = handler;

async function sendDigitalEmail({ email, customerName, digitalItems, session }) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  const siteUrl = (process.env.SITE_URL || 'https://fairshare.sk').replace(/\/$/, '');
  const downloadLinks = digitalItems.map(item => {
    const url = `${siteUrl}/download.html?session_id=${encodeURIComponent(session.id)}&book=${encodeURIComponent(item.book)}`;
    return `<li><a href="${url}">${esc(item.book)}</a></li>`;
  }).join('');

  await resend.emails.send({
    from: 'Fairshare <objednavky@fairshare.sk>',
    to: email,
    subject: 'Vaša objednávka z Fairshare — stiahnutie kníh',
    html: `
      <p>Dobrý deň, ${esc(customerName)},</p>
      <p>ďakujeme za vašu objednávku! Tu sú odkazy na stiahnutie vašich kníh:</p>
      <ul>${downloadLinks}</ul>
      <p>Odkazy sú platné 7 dní.</p>
      <p>S pozdravom,<br>Beáta Dyballa — Fairshare</p>
    `,
  });
}

async function notifyOwner({ email, customerName, items, pickup, session }) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const total = items.reduce((s, i) => s + i.price, 0);
  const itemRows = items.map(i =>
    `<tr><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(i.book)}</td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(i.fmt)}</td><td style="padding:6px 10px;border:1px solid #e0e0f0">${(i.price / 100).toFixed(2)} €</td></tr>`
  ).join('');

  const pickupHtml = pickup
    ? `<p><strong>Výdajné miesto:</strong> ${esc(pickup.name)}, ${esc(pickup.street)}, ${esc(pickup.city)}</p>`
    : '';

  await resend.emails.send({
    from: 'Fairshare <objednavky@fairshare.sk>',
    to: 'dyballa.beata@gmail.com',
    subject: `Nová objednávka — ${customerName} (${(total / 100).toFixed(2)} €)`,
    html: `
      <p>Nová objednávka bola zaplatená.</p>
      <p><strong>Zákazník:</strong> ${esc(customerName)} &lt;${esc(email)}&gt;</p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0">
        <tr style="background:#f0f1fa">
          <th style="padding:6px 10px;border:1px solid #e0e0f0;text-align:left">Kniha</th>
          <th style="padding:6px 10px;border:1px solid #e0e0f0;text-align:left">Formát</th>
          <th style="padding:6px 10px;border:1px solid #e0e0f0;text-align:left">Cena</th>
        </tr>
        ${itemRows}
      </table>
      <p><strong>Spolu:</strong> ${(total / 100).toFixed(2)} €</p>
      ${pickupHtml}
      <p style="color:#888;font-size:12px">Session ID: ${session.id}</p>
    `,
  });
}

async function sendPhysicalConfirmation({ email, customerName, physicalItems, pickup, session }) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const bookList = physicalItems.map(i => `<li>${esc(i.book)}</li>`).join('');

  await resend.emails.send({
    from: 'Fairshare <objednavky@fairshare.sk>',
    to: email,
    subject: 'Potvrdenie objednávky — Fairshare',
    html: `
      <p>Dobrý deň, ${esc(customerName)},</p>
      <p>vaša objednávka bola prijatá. Tlačené knihy vám doručíme na výdajné miesto:</p>
      <p><strong>${esc(pickup.name)}</strong><br>${esc(pickup.street)}, ${esc(pickup.city)}</p>
      <p>Objednané knihy:</p>
      <ul>${bookList}</ul>
      <p>Doručenie do 5 pracovných dní.</p>
      <p>S pozdravom,<br>Beáta Dyballa — Fairshare</p>
    `,
  });
}
