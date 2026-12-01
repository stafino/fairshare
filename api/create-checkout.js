const Stripe = require('stripe');

// Server-side canonical prices — never trust client-supplied prices
const VALID_BOOKS = new Set([
  'Vzťahy', 'Interakcie', 'Vďačnosť', 'Výchova',
  'Hry a aktivity 1', 'Hry a aktivity 1 — alt. vydanie',
  'Hry a aktivity 3', 'Hry a aktivity 4',
]);
const CANONICAL_PRICES = { 'Digitálna': 990, 'Tlačená': 1990 }; // euro cents

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const MAX_NAME_LEN = 100;

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
  const { name, surname, email, items, pickup } = req.body || {};

  // Input validation
  if (
    typeof name !== 'string' || !name.trim() || name.length > MAX_NAME_LEN ||
    typeof surname !== 'string' || !surname.trim() || surname.length > MAX_NAME_LEN ||
    typeof email !== 'string' || !EMAIL_RE.test(email) ||
    !Array.isArray(items) || items.length === 0 || items.length > 20
  ) {
    return res.status(400).json({ error: 'Missing or invalid fields' });
  }

  // Validate each item and assign server-side price — client price is ignored
  for (const item of items) {
    if (!VALID_BOOKS.has(item.book)) {
      return res.status(400).json({ error: `Unknown book: ${item.book}` });
    }
    if (!CANONICAL_PRICES[item.fmt]) {
      return res.status(400).json({ error: `Unknown format: ${item.fmt}` });
    }
    item.price = CANONICAL_PRICES[item.fmt]; // overwrite whatever client sent
  }

  const hasPhysical = items.some(i => i.fmt === 'Tlačená');
  if (hasPhysical && !pickup) {
    return res.status(400).json({ error: 'Pickup point required for physical items' });
  }

  const lineItems = items.map(item => ({
    price_data: {
      currency: 'eur',
      product_data: { name: `${item.book} — ${item.fmt}`, images: [] },
      unit_amount: item.price,
    },
    quantity: 1,
  }));

  // Use hardcoded site URL — never trust Origin/Host headers for redirects
  const siteUrl = (process.env.SITE_URL || 'https://fairshare.sk').replace(/\/$/, '');

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    line_items: lineItems,
    customer_email: email.toLowerCase().trim(),
    metadata: {
      customer_name: `${name.trim()} ${surname.trim()}`,
      items_json: JSON.stringify(items.map(i => ({ book: i.book, fmt: i.fmt, price: i.price, cover: i.cover }))),
      pickup_json: pickup ? JSON.stringify(pickup) : '',
    },
    success_url: `${siteUrl}/download.html?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${siteUrl}/?cancelled=1`,
  });

  res.json({ url: session.url });
};
