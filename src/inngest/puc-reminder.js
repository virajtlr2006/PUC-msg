import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { google } from "googleapis";
import { formatPhoneNumber } from "../../number.js";
import { sendReminderEmail } from "../../mailer.js";

const TOKEN_PATH = path.join(process.cwd(), "token.json");
const SPREADSHEET_ID = "1a_GA71MqIvLs8ckIKoFtZNBGTHGG8ACm4RRvsAoUmZ8";
const STATIC_TO_EMAIL = "virajtlr2006@gmail.com";

async function getAuthorizedClient() {
  // In a server/cron context we never want to open a browser —
  // token.json must already exist from a one-time manual auth run.
  const content = await fs.readFile(TOKEN_PATH);
  const credentials = JSON.parse(content);
  return google.auth.fromJSON(credentials);
}

function normalizeDate(value) {
  if (!value) return null;
  const str = String(value).trim();

  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(str)) {
    const [d, m, y] = str.split("-");
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(str)) {
    const [d, m, y] = str.split("/");
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return null;
}

function extractVehicleNumber(value) {
  if (!value) return "N/A";
  return String(value).split("-")[0].trim();
}

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildMessage({ vehicleNumber, expireDate, mobileNumbers }) {
  const phoneLines = mobileNumbers ? mobileNumbers : "N/A";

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

export async function sendDailyPucReminders(step) {
  const targetDate = todayISO();

  const contacts = await step.run("fetch-expiring-contacts", async () => {
    const auth = await getAuthorizedClient();
    const sheets = google.sheets({ version: "v4", auth });

    const meta = await sheets.spreadsheets.get({ spreadsheetId: SPREADSHEET_ID });
    const sheetTitle = meta.data.sheets[0].properties.title;

    const result = await sheets.spreadsheets.values.batchGetByDataFilter({
      spreadsheetId: SPREADSHEET_ID,
      requestBody: {
        dataFilters: [{ a1Range: `${sheetTitle}!A2:H` }],
        majorDimension: "ROWS",
        valueRenderOption: "UNFORMATTED_VALUE",
        dateTimeRenderOption: "FORMATTED_STRING",
      },
    });

    const valueRanges = result.data.valueRanges;
    const rows = valueRanges?.[0]?.valueRange?.values || [];

    const matchingRows = rows.filter((row) => normalizeDate(row[7]) === targetDate);

    return matchingRows.map((row) => ({
      name: row[3] || null,
      vehicleNumber: extractVehicleNumber(row[2]),
      mobileNumbers: formatPhoneNumber(row[4]),
      expireDate: normalizeDate(row[7]),
    }));
  });

  if (contacts.length === 0) {
    return { sent: 0, targetDate, message: "No expiries today." };
  }

  // One step per email so a single failed send retries independently
  // instead of resending everything already delivered.
  for (const contact of contacts) {
    await step.run(`send-email-${contact.vehicleNumber}-${contact.mobileNumbers}`, async () => {
      const auth = await getAuthorizedClient();
      const gmail = google.gmail({ version: "v1", auth });

      const text = buildMessage(contact);

      await sendReminderEmail({
        gmail,
        to: STATIC_TO_EMAIL,
        subject: `PUC/Insurance Reminder — ${contact.name} — ${contact.vehicleNumber}`,
        text,
      });
    });
  }

  return { sent: contacts.length, targetDate };
}