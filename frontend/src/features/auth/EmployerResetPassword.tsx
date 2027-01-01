"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useLanguage } from "@/context/LanguageContext";
import { ApiError } from "@/services/api";
import { employerResetPassword } from "@/services/auth";
import PasswordCard, { BUTTON, ERROR, INPUT, LABEL } from "./PasswordCard";

export default function EmployerResetPassword() {
  const { language } = useLanguage();
  const L = (en: string, hi: string, mr: string) =>
    language === "hi" ? hi : language === "mr" ? mr : en;
  // null until the address bar has been read (it is not available on the server).
  const [token, setToken] = useState<string | null>(null);
  const capturedTokenRef = useRef<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [showNewLink, setShowNewLink] = useState(false);

  useEffect(() => {
    const readToken = (isHashChange: boolean) => {
      const fromHash =
        new URLSearchParams(window.location.hash.slice(1)).get("token") || "";
      if (fromHash) {
        capturedTokenRef.current = fromHash;
        setToken(fromHash);
        setError("");
        setShowNewLink(false);
        setDone(false);
        // Remove the raw reset token from the address bar and browser history.
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`,
        );
        return;
      }
      // Guard against React StrictMode's second mount seeing the already-cleared hash.
      if (!isHashChange && capturedTokenRef.current) return;
      if (!isHashChange) setToken("");
    };

    readToken(false);
    const onHashChange = () => readToken(true);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (password !== confirm) {
      setShowNewLink(false);
      setError(
        L(
          "Passwords do not match",
          "पासवर्ड मेल नहीं खाते",
          "पासवर्ड जुळत नाहीत",
        ),
      );
      return;
    }
    setError("");
    setShowNewLink(false);
    setLoading(true);
    try {
      await employerResetPassword(token || "", password);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setShowNewLink(
          err.status === 400 && /link|token|expired|invalid/i.test(err.message),
        );
      } else {
        setError(
          L(
            "Could not connect. Try again.",
            "कनेक्ट नहीं हो सका। फिर कोशिश करें।",
            "कनेक्ट होऊ शकले नाही. पुन्हा प्रयत्न करा.",
          ),
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const newLink = (
    <Link
      href="/employer-forgot-password"
      className="font-semibold text-[#1a6cf0]"
    >
      {L("Request a new link", "नया लिंक मँगाएँ", "नवीन लिंक मागवा")}
    </Link>
  );

  return (
    <PasswordCard
      title={L(
        "Set a new password",
        "नया पासवर्ड बनाएं",
        "नवीन पासवर्ड तयार करा",
      )}
      back={L("Back to login", "लॉगिन पर वापस", "लॉगिनवर परत")}
    >
      {done ? (
        <p role="status" className="text-[15px] text-[#16295a]">
          {L(
            "Password updated. Log in with your new password.",
            "पासवर्ड बदल गया। नए पासवर्ड से लॉगिन करें।",
            "पासवर्ड बदलला. नवीन पासवर्डने लॉगिन करा.",
          )}
        </p>
      ) : token === "" ? (
        <p className="text-[15px] text-[#16295a]">
          {L(
            "This link is incomplete.",
            "यह लिंक अधूरा है।",
            "ही लिंक अपूर्ण आहे.",
          )}{" "}
          {newLink}
        </p>
      ) : (
        <form onSubmit={submit}>
          <label className={LABEL} htmlFor="password">
            {L(
              "New password (at least 8 characters)",
              "नया पासवर्ड (कम से कम 8 अक्षर)",
              "नवीन पासवर्ड (किमान 8 अक्षरे)",
            )}
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            maxLength={72}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={INPUT}
          />
          <label className={LABEL} htmlFor="confirm">
            {L(
              "Confirm new password",
              "नया पासवर्ड दोबारा लिखें",
              "नवीन पासवर्ड पुन्हा लिहा",
            )}
          </label>
          <input
            id="confirm"
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className={INPUT}
          />
          {error && (
            <p role="alert" className={ERROR}>
              {error}
              {showNewLink && (
                <>
                  {/[.!?।]$/.test(error.trim()) ? " " : ". "}
                  {newLink}
                </>
              )}
            </p>
          )}
          <button
            type="submit"
            disabled={loading || token === null}
            className={BUTTON}
          >
            {loading
              ? L("Saving…", "सेव हो रहा है…", "सेव्ह होत आहे…")
              : L("Save password", "पासवर्ड सेव करें", "पासवर्ड सेव्ह करा")}
          </button>
        </form>
      )}
    </PasswordCard>
  );
}
