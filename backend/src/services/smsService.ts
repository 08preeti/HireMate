import { env } from "../config/env.js";
import { loggable, maskPhone } from "../utils/privacy.js";
import { getCircuitBreaker } from "../utils/circuitBreaker.js";

const twilioBreaker = getCircuitBreaker("twilio", { failureThreshold: 5, resetTimeoutMs: 60_000 });

export async function sendOtpSms(phone, otp) {
  const { accountSid, authToken, phoneNumber } = env.twilio;
  if (!accountSid || !authToken || !phoneNumber) return false;

  try {
    const cleanPhone = "+91" + phone.replace(/^(\+91|91|0)/, "").slice(-10);
    const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
    const body = new URLSearchParams({
      To: cleanPhone,
      From: phoneNumber,
      Body: `Your HireMate OTP is ${otp}. Valid for 15 minutes. Do not share with anyone. -HireMate`,
    });

    const smsRes = await twilioBreaker.exec(() =>
      fetch(url, {
        method: "POST",
        headers: {
          Authorization:
            "Basic " +
            Buffer.from(`${accountSid}:${authToken}`).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: body.toString(),
        signal: AbortSignal.timeout(10_000),
      }),
    );
    const smsData: any = await smsRes.json();

    if (smsData.sid) {
      console.log(`✅ SMS sent to ${maskPhone(cleanPhone)} via Twilio`);
      return true;
    }
    console.log(
      "Twilio error:",
      loggable(smsData.message || smsData.code || "unknown error"),
    );
  } catch (err) {
    console.log("Twilio failed:", loggable(err.message));
  }
  return false;
}
