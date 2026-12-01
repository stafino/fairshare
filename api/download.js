const Stripe = require('stripe');
const { list } = require('@vercel/blob');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const { session_id, book } = req.query;
  if (!session_id || !book) {
    return res.status(400).json({ error: 'Missing session_id or book' });
  }

  const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(session_id);
  } catch {
    return res.status(404).json({ error: 'Session not found' });
  }

  if (session.payment_status !== 'paid') {
    return res.status(403).json({ error: 'Payment not completed' });
  }

  const items = JSON.parse(session.metadata.items_json || '[]');
  const hasBook = items.some(i => i.book === book && i.fmt === 'Digitálna');
  if (!hasBook) {
    return res.status(403).json({ error: 'Book not in this order' });
  }

  // Map book name to blob filename (slugify)
  const slug = book.toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-');

  const { blobs } = await list({ prefix: `books/${slug}` });
  if (!blobs.length) {
    return res.status(404).json({ error: 'Book file not found' });
  }

  // Redirect to blob URL (Vercel Blob private URLs are pre-signed)
  res.redirect(302, blobs[0].url);
};
