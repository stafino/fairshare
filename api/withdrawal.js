const { Resend } = require('resend');

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).end();
  }

  const { name, surname, email, order, books, reason } = req.body || {};

  if (!name || !surname || !email || !books) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // Basic email format check
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email' });
  }

  // Length guards
  if (
    String(name).length > 100 || String(surname).length > 100 ||
    String(email).length > 254 || String(books).length > 500 ||
    String(order || '').length > 300 || String(reason || '').length > 2000
  ) {
    return res.status(400).json({ error: 'Input too long' });
  }

  const resend = new Resend(process.env.RESEND_API_KEY);

  // Notify Beáta
  await resend.emails.send({
    from: 'Fairshare <objednavky@fairshare.sk>',
    to: 'dyballa.beata@gmail.com',
    subject: `Odstúpenie od zmluvy — ${name} ${surname}`,
    html: `
      <p><strong>Nová žiadosť o odstúpenie od zmluvy.</strong></p>
      <table style="border-collapse:collapse;width:100%;margin:12px 0;font-size:14px">
        <tr><td style="padding:6px 10px;border:1px solid #e0e0f0;background:#f0f1fa;width:160px"><strong>Meno</strong></td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(name)} ${esc(surname)}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e0e0f0;background:#f0f1fa"><strong>E-mail</strong></td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(email)}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e0e0f0;background:#f0f1fa"><strong>Objednávka</strong></td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(order || '—')}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e0e0f0;background:#f0f1fa"><strong>Knihy</strong></td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(books)}</td></tr>
        <tr><td style="padding:6px 10px;border:1px solid #e0e0f0;background:#f0f1fa"><strong>Dôvod</strong></td><td style="padding:6px 10px;border:1px solid #e0e0f0">${esc(reason || '—')}</td></tr>
      </table>
      <p style="color:#888;font-size:12px">Zákazník musí dostať potvrdenie a vrátenie platby do 14 dní.</p>
    `,
  });

  // Auto-confirm to customer
  await resend.emails.send({
    from: 'Fairshare <objednavky@fairshare.sk>',
    to: email,
    subject: 'Potvrdenie prijatia žiadosti o odstúpenie — Fairshare',
    html: `
      <p>Dobrý deň, ${esc(name)},</p>
      <p>vaša žiadosť o odstúpenie od zmluvy bola prijatá. Budeme vás kontaktovať do 2 pracovných dní.</p>
      <p>V prípade otázok nás kontaktujte na <a href="mailto:kontakt@fairshare.sk">kontakt@fairshare.sk</a>.</p>
      <p>S pozdravom,<br>Beáta Dyballa — Fairshare</p>
    `,
  });

  res.status(200).json({ ok: true });
};
