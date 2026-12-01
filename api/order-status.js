const Stripe = require('stripe');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const { session_id } = req.query;
  if (!session_id || !session_id.startsWith('cs_') || session_id.length > 200) {
    return res.status(400).json({ error: 'Invalid session_id' });
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(session_id);
  } catch {
    return res.status(404).json({ error: 'Objednávka nenájdená.' });
  }

  if (session.payment_status !== 'paid') {
    return res.status(402).json({ error: 'Platba ešte nebola dokončená.' });
  }

  const items = JSON.parse(session.metadata.items_json || '[]');
  const pickup = session.metadata.pickup_json ? JSON.parse(session.metadata.pickup_json) : null;

  // Do not return email — it's PII and the download page doesn't need it
  res.json({
    customerName: session.metadata.customer_name,
    items,
    pickup,
  });
};
