/**
 * Encodes an email as base64url, as required by the Gmail API.
 */
function encodeMessage(message) {
  return Buffer.from(message)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Builds a raw RFC 2822 email and sends it via Gmail API.
 * @param {object} auth - authorized OAuth2 client
 * @param {object} params
 * @param {import('googleapis').gmail_v1.Gmail} params.gmail - gmail client instance
 * @param {string} params.to
 * @param {string} params.subject
 * @param {string} params.text
 */
export async function sendReminderEmail({ gmail, to, subject, text }) {
  const messageParts = [
    `To: ${to}`,
    'Content-Type: text/plain; charset=utf-8',
    'MIME-Version: 1.0',
    `Subject: =?utf-8?B?${Buffer.from(subject).toString('base64')}?=`, // encode subject for non-ASCII (Hindi text elsewhere is fine in body)
    '',
    text,
  ];
  const rawMessage = messageParts.join('\n');
  const encodedMessage = encodeMessage(rawMessage);

  const res = await gmail.users.messages.send({
    userId: 'me',
    requestBody: {
      raw: encodedMessage,
    },
  });

  console.log('Email sent:', res.data.id, '->', to);
}