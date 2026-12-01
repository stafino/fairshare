const Stripe = require('stripe');
const { list } = require('@vercel/blob');

const VALID_BOOKS = new Set([
  'Vzťahy', 'Interakcie', 'Vďačnosť', 'Výchova',
  'Hry a aktivity 1', 'Hry a aktivity 1 — alt. vydanie',
  'Hry a aktivity 3', 'Hry a aktivity 4',
]);

const handler = async (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const { session_id, book } = req.query;
  if (!session_id || !book) {
    return res.status(400).json({ error: 'Missing session_id or book' });
  }

  // Reject unknown book names before hitting Stripe — prevents enumeration probing
  if (!VALID_BOOKS.has(book)) {
    return res.status(400).json({ error: 'Unknown book' });
  }

  // Validate session_id format (Stripe IDs start with cs_)
  if (!session_id.startsWith('cs_') || session_id.length > 200) {
    return res.status(400).json({ error: 'Invalid session' });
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

  // Map book name to blob filename — normalize Slovak diacritics before slugifying
  const DIACRITICS = { á:'a',ä:'a',č:'c',ď:'d',é:'e',í:'i',ĺ:'l',ľ:'l',ň:'n',ó:'o',ô:'o',ŕ:'r',š:'s',ť:'t',ú:'u',ů:'u',ý:'y',ž:'z' };
  const slug = book.toLowerCase()
    .split('').map(c => DIACRITICS[c] || c).join('')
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

module.exports = handler;
