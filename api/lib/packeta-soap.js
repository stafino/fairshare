const https = require('https');

const SOAP_ENDPOINT = 'https://soap.api.packeta.com/api/soap-php-bugfix.wsdl';

// Minimal SOAP envelope for createPacket
function buildEnvelope(apiPassword, attrs) {
  const fields = Object.entries(attrs)
    .map(([k, v]) => `<${k}>${escapeXml(String(v))}</${k}>`)
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:pack="http://www.zasilkovna.cz/api/soap.wsdl2">
  <soapenv:Body>
    <pack:createPacket>
      <apiPassword>${escapeXml(apiPassword)}</apiPassword>
      <packetAttributes>${fields}</packetAttributes>
    </pack:createPacket>
  </soapenv:Body>
</soapenv:Envelope>`;
}

function escapeXml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function soapRequest(envelope) {
  return new Promise((resolve, reject) => {
    const url = new URL('https://soap.api.packeta.com/api/soap-php-bugfix.wsdl');
    const options = {
      hostname: url.hostname,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        'SOAPAction': 'createPacket',
        'Content-Length': Buffer.byteLength(envelope),
      },
    };
    const req = https.request(options, res => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => resolve(data));
    });
    req.on('error', reject);
    req.write(envelope);
    req.end();
  });
}

async function createPacketaShipment({ customerName, email, physicalItems, pickup, orderId }) {
  const apiPassword = process.env.PACKETA_API_PASSWORD;
  if (!apiPassword) {
    console.warn('PACKETA_API_PASSWORD not set — skipping shipment creation');
    return;
  }

  const [firstName, ...rest] = customerName.split(' ');
  const surname = rest.join(' ') || firstName;

  for (let i = 0; i < physicalItems.length; i++) {
    const item = physicalItems[i];
    const attrs = {
      number:    `${orderId}-${i + 1}`,
      name:      firstName,
      surname:   surname,
      email:     email,
      addressId: pickup.id,
      value:     (item.price / 100).toFixed(2),
      weight:    '0.3',
      eshop:     'Fairshare',
      currency:  'EUR',
    };

    const envelope = buildEnvelope(apiPassword, attrs);
    const response = await soapRequest(envelope);

    if (response.includes('fault') || response.includes('Fault')) {
      console.error('Packeta SOAP fault for item', item.book, response);
    } else {
      console.log('Packeta shipment created for', item.book);
    }
  }
}

module.exports = { createPacketaShipment };
