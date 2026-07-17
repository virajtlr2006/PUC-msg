import { Inngest } from "inngest";
import { sendDailyPucReminders } from "./puc-reminder.js";

export const inngest = new Inngest({ id: "my-app" });

// Runs every day at 09:00 IST (03:30 UTC). Adjust the cron string for a different time.
const dailyPucReminder = inngest.createFunction(
  {
    id: "daily-puc-reminder",
    triggers: [{ cron: "30 3 * * *" }],
  },
  async ({ step }) => {
    const result = await sendDailyPucReminders(step);
    return result;
  }
);

export const functions = [dailyPucReminder];