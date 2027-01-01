"use client";

import { useState, type FormEvent } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { ApiError } from "@/services/api";
import { employerForgotPassword } from "@/services/auth";
import PasswordCard, { BUTTON, ERROR, INPUT, LABEL } from "./PasswordCard";

export default function EmployerForgotPassword() {
  const { language } = useLanguage();
  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await employerForgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : L(
              "Could not connect. Try again.",
              "कनेक्ट नहीं हो सका। फिर कोशिश करें।",
              "कनेक्ट होऊ शकले नाही. पुन्हा प्रयत्न करा.",
            ),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <PasswordCard
      title={L("Forgot password", "पासवर्ड भूल गए", "पासवर्ड विसरलात")}
      back={L("Back to login", "लॉगिन पर वापस", "लॉगिनवर परत")}
    >
      {sent ? (
        <p role="status" className="text-[15px] text-[#16295a]">
          {L(
            "If that email is registered, we have sent a reset link. It expires in 30 minutes. Check your spam folder too.",
            "अगर यह ईमेल पंजीकृत है, तो हमने रीसेट लिंक भेज दिया है। यह 30 मिनट तक चलेगा। स्पैम फ़ोल्डर भी देखें।",
            "हा ईमेल नोंदणीकृत असल्यास आम्ही रीसेट लिंक पाठवली आहे. ती 30 मिनिटे चालेल. स्पॅम फोल्डरही तपासा.",
          )}
        </p>
      ) : (
        <form onSubmit={submit}>
          <label className={LABEL} htmlFor="email">
            {L("Email", "ईमेल", "ईमेल")}
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            className={INPUT}
          />
          {error && (
            <p role="alert" className={ERROR}>
              {error}
            </p>
          )}
          <button type="submit" disabled={loading} className={BUTTON}>
            {loading
              ? L("Sending…", "भेज रहे हैं…", "पाठवत आहे…")
              : L("Send reset link", "रीसेट लिंक भेजें", "रीसेट लिंक पाठवा")}
          </button>
        </form>
      )}
    </PasswordCard>
  );
}
