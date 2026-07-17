import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { authenticate } from '@google-cloud/local-auth';
import { google } from 'googleapis';
import { formatPhoneNumber } from './number.js';
import { sendReminderEmail } from './mailer.js';

// Added gmail.send so we can send mail via the Gmail API.
const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/gmail.send',
];

const CREDENTIALS_PATH = path.join(process.cwd(), 'auth_secret.json');
const TOKEN_PATH = path.join(process.cwd(), 'token.json');

const SPREADSHEET_ID = '1a_GA71MqIvLs8ckIKoFtZNBGTHGG8ACm4RRvsAoUmZ8';

const TARGET_DATE = '2027-01-02'; // change this to whatever expiry date you want

const STATIC_TO_EMAIL = 'virajtlr2006@gmail.com';

async function loadSavedCredentialsIfExist() {
  try {
    const content = await fs.readFile(TOKEN_PATH);
    const credentials = JSON.parse(content);
    return google.auth.fromJSON(credentials);
  } catch (err) {
    return null;
  }
}

async function saveCredentials(client) {
  const content = await fs.readFile(CREDENTIALS_PATH);
  const keys = JSON.parse(content);
  const key = keys.installed || keys.web;
  const payload = JSON.stringify({
    type: 'authorized_user',
    client_id: key.client_id,
    client_secret: key.client_secret,
    refresh_token: client.credentials.refresh_token,
  });
  await fs.writeFile(TOKEN_PATH, payload);
}

async function authorize() {
  let client = await loadSavedCredentialsIfExist();
  if (client) {
    return client;
  }
  client = await authenticate({
    scopes: SCOPES,
    keyfilePath: CREDENTIALS_PATH,
  });
  if (client.credentials) {
    await saveCredentials(client);
  }
  return client;
}

function normalizeDate(value) {
  if (!value) return null;
  const str = String(value).trim();

  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) {
    const [y, m, d] = str.split('-');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(str)) {
    const [d, m, y] = str.split('-');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split('/');
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  return null;
}

function extractVehicleNumber(value) {
  if (!value) return 'N/A';
  return String(value).split('-')[0].trim();
}

function buildMessage({ vehicleNumber, expireDate, mobileNumbers }) {
  const phoneLines = mobileNumbers ? mobileNumbers : 'N/A';

  return `🚗 Dear Customer 
आपके वाहन ${vehicleNumber} की Insurance Renewal की Date नज़दीक है।
कृपया अपने वाहन का Insurance समय पर Renew करवा लें।
📅 Expire Date: ${expireDate}

📍 Address 1:
Jala Sai PUC Centre, Near Bharat Petroleum, Saroli, Surat
Location 👉 https://share.google/IXpkMAFMH0NBXqVU8

📍 Address 2:
Bhestan Josh Petroleum, Near Hanuman Ji Mandir, Bhestan, Surat
Location 👉 https://share.google/XIiDq0iT7TlLTFgyQ

📍 Address 3:
Pandesra HP Petrol Pump, Near Surat National Bank, Bamroli Road, Surat
Location 👉 https://share.google/3kKbEogj3jApYJ81P

📞 Contact Number:
${phoneLines}

✅ यहाँ सभी प्रकार का Vehicle Insurance और PUC उपलब्ध है। आपका Insurance समय पर Renew करवा लें।`;
}
async function getRowsByExpiryDate(sheets) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
  const sheetTitle = meta.data.sheets[0].properties.title;

  const result = await sheets.spreadsheets.values.batchGetByDataFilter({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      dataFilters: [{ a1Range: `${sheetTitle}!A2:H` }],
      majorDimension: 'ROWS',
      valueRenderOption: 'UNFORMATTED_VALUE',
      dateTimeRenderOption: 'FORMATTED_STRING',
    },
  });

  const valueRanges = result.data.valueRanges;
  if (!valueRanges || valueRanges.length === 0) {
    console.log('No data found.');
    return [];
  }

  const rows = valueRanges[0].valueRange.values || [];
  const targetNormalized = normalizeDate(TARGET_DATE);

  const matchingRows = rows.filter((row) => {
    const expireCell = row[7]; // Column H = EXPIRE DATE
    return normalizeDate(expireCell) === targetNormalized;
  });

  return matchingRows.map((row) => ({
    name: row[3] || null,
    vehicleNumber: extractVehicleNumber(row[2]),
    mobileNumbers: formatPhoneNumber(row[4]),
    expireDate: normalizeDate(row[7]),
  }));
}

async function main() {
  const auth = await authorize();
  const sheets = google.sheets({ version: 'v4', auth });
  const gmail = google.gmail({ version: 'v1', auth });

  const contacts = await getRowsByExpiryDate(sheets);

  if (contacts.length === 0) {
    console.log(`No contacts expiring on ${TARGET_DATE}.`);
    return;
  }

  console.log(JSON.stringify(contacts, null, 2));

  for (const contact of contacts) {
    const text = buildMessage(contact);

    await sendReminderEmail({
      gmail,
      to: STATIC_TO_EMAIL,
      subject: `PUC/Insurance Reminder — ${contact.name} — ${contact.vehicleNumber}`,
      text,
    });
  }

  console.log(`Sent ${contacts.length} reminder email(s) to ${STATIC_TO_EMAIL}.`);
}

await main();