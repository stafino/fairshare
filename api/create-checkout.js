const Stripe = require('stripe');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const { name, surname, email, items, pickup } = req.body;

  if (!name || !surname || !email || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const hasPhysical = items.some(i => i.fmt === 'Tlačená');
  if (hasPhysical && !pickup) {
    return res.status(400).json({ error: 'Pickup point required for physical items' });
  }

  const lineItems = items.map(item => ({
    price_data: {
      currency: 'eur',
      product_data: {
        name: `${item.book} — ${item.fmt}`,
        images: [],
      },
      unit_amount: item.price,
    },
    quantity: 1,
  }));

  const origin = req.headers.origin || `https://${req.headers.host}`;

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: lineItems,
    customer_email: email,
    metadata: {
      customer_name: `${name} ${surname}`,
      items_json: JSON.stringify(items.map(i => ({ book: i.book, fmt: i.fmt, price: i.price, cover: i.cover }))),
      pickup_json: pickup ? JSON.stringify(pickup) : '',
    },
    success_url: `${origin}/download.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?cancelled=1`,
  });

  res.json({ url: session.url });
};
