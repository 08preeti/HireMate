"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FiAlertCircle, FiClock, FiShield, FiX } from "react-icons/fi";
import { useAuth } from "@/context/AuthContext";
import { useL } from "@/hooks/useL";
import { subscribeVerificationGate, type VerificationGateNotice } from "@/lib/verificationGate";
import { getEmployerVerification } from "@/services/employer";
import { getWorkerVerification } from "@/services/workers";

export default function VerificationPopupModal() {
  const router = useRouter();
  const { role: authRole, refresh } = useAuth();
  const { L } = useL();
  const [notice, setNotice] = useState<VerificationGateNotice | null>(null);

  useEffect(() => {
    return subscribeVerificationGate((incoming) => {
      setNotice(incoming);
      const role = incoming.role || authRole;
      if (!role) return;
      const fetcher = role === "employer" ? getEmployerVerification : getWorkerVerification;
      fetcher()
        .then((summary) => {
          if (summary.verified && summary.status === "approved") {
            refresh();
            setNotice(null);
            return;
          }
          setNotice({
            role,
            status: summary.status,
            submitted: Boolean(summary.submitted || summary.submittedAt || summary.documents.length > 0),
            hasDocuments: summary.documents.length > 0,
            rejectionReason: summary.rejectionReason || "",
            notes: summary.notes || "",
            missingFields: summary.missingFields || [],
          });
        })
        .catch(() => {});
    });
  }, [authRole, refresh]);

  useEffect(() => {
    if (!notice) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNotice(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notice]);

  if (!notice) return null;

  const targetHref =
    notice.role === "employer" ? "/employer-profile#verification" : "/worker-profile#verification";

  const isRejectedOrMoreInfo =
    notice.status === "rejected" || notice.status === "more_info_requested";
  const isDocsSubmitted =
    !isRejectedOrMoreInfo && (notice.hasDocuments || notice.submitted);

  let icon = <FiShield className="text-amber-600" size={24} />;
  let iconBg = "bg-amber-50 border-amber-200";
  let title = L(
    "Profile Verification Required",
    "प्रोफ़ाइल सत्यापन आवश्यक है",
    "प्रोफाइल पडताळणी आवश्यक आहे",
  );
  let body = L(
    "Please complete your profile verification to access this feature.",
    "इस सुविधा का उपयोग करने के लिए कृपया अपनी प्रोफ़ाइल सत्यापन पूरा करें।",
    "ही सुविधा वापरण्यासाठी कृपया तुमची प्रोफाइल पडताळणी पूर्ण करा.",
  );
  let ctaLabel = L(
    "Complete Verification",
    "सत्यापन पूरा करें",
    "पडताळणी पूर्ण करा",
  );

  if (isDocsSubmitted) {
    icon = <FiClock className="text-blue-600" size={24} />;
    iconBg = "bg-blue-50 border-blue-200";
    title = L(
      "Verification Under Review",
      "सत्यापन समीक्षाधीन है",
      "पडताळणी प्रक्रियेत आहे",
    );
    body = L(
      "Your profile is currently under verification. Please wait while our Admin team reviews your details and documents.",
      "आपकी प्रोफ़ाइल अभी सत्यापन के अधीन है। कृपया प्रतीक्षा करें जब तक हमारी एडमिन टीम आपके विवरण और दस्तावेज़ों की समीक्षा कर रही है।",
      "तुमची प्रोफाइल सध्या पडताळणीखाली आहे. कृपया आमची अ‍ॅडमिन टीम तुमचा तपशील आणि कागदपत्रे तपासत असताना प्रतीक्षा करा.",
    );
    ctaLabel = L(
      "View Verification Status",
      "सत्यापन स्थिति देखें",
      "पडताळणी स्थिती पहा",
    );
  } else if (isRejectedOrMoreInfo) {
    icon = <FiAlertCircle className="text-rose-600" size={24} />;
    iconBg = "bg-rose-50 border-rose-200";
    title =
      notice.status === "rejected"
        ? L(
            "Verification Rejected",
            "सत्यापन अस्वीकृत",
            "पडताळणी नाकारली",
          )
        : L(
            "More Information Required",
            "अतिरिक्त जानकारी आवश्यक है",
            "अधिक माहिती आवश्यक आहे",
          );
    body =
      notice.status === "rejected"
        ? L(
            "Your profile verification was rejected. Please review the reason below, update your details or documents, and resubmit.",
            "आपका प्रोफ़ाइल सत्यापन अस्वीकार कर दिया गया है। नीचे दिया गया कारण देखें, विवरण या दस्तावेज़ अपडेट करें और फिर से सबमिट करें।",
            "तुमची प्रोफाइल पडताळणी नाकारली गेली आहे. खालील कारण पहा, तपशील किंवा कागदपत्रे दुरुस्त करा आणि पुन्हा पाठवा.",
          )
        : L(
            "Admin requested corrections or additional documents before approving your profile.",
            "प्रोफ़ाइल स्वीकृत करने से पहले एडमिन ने सुधार या अतिरिक्त दस्तावेज़ माँगे हैं।",
            "प्रोफाइल मंजूर करण्यापूर्वी अ‍ॅडमिनने दुरुस्ती किंवा अतिरिक्त कागदपत्रे मागवली आहेत.",
          );
    ctaLabel = L(
      "Fix & Resubmit Verification",
      "सुधारें और पुनः सबमिट करें",
      "दुरुस्त करा आणि पुन्हा पाठवा",
    );
  }

  const reasonText = (notice.rejectionReason || notice.notes || "").trim();

  const goVerify = () => {
    setNotice(null);
    router.push(targetHref);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verification-popup-title"
      onClick={() => setNotice(null)}
      className="fixed inset-0 z-[140] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${iconBg}`}>
              {icon}
            </span>
            <h2 id="verification-popup-title" className="m-0 text-[18px] font-bold text-slate-900">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label={L("Close", "बंद करें", "बंद करा")}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <FiX size={18} />
          </button>
        </div>

        <p className="mb-0 mt-4 text-[14px] leading-relaxed text-slate-700">{body}</p>

        {isRejectedOrMoreInfo && (reasonText || (notice.missingFields && notice.missingFields.length > 0)) && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[13px] text-rose-900">
            {reasonText && (
              <p className="m-0 font-medium">
                {notice.status === "rejected"
                  ? L("Admin reason:", "एडमिन का कारण:", "अ‍ॅडमिनचे कारण:")
                  : L("Admin message:", "एडमिन संदेश:", "अ‍ॅडमिनचा संदेश:")}{" "}
                <span className="font-normal">{reasonText}</span>
              </p>
            )}
            {notice.missingFields && notice.missingFields.length > 0 && (
              <p className="mb-0 mt-1.5 text-[12px] font-medium">
                {L("Missing / flagged:", "बाकी / चिह्नित:", "राहिलेले / तपासलेले:")}{" "}
                {notice.missingFields.join(", ")}
              </p>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-[13.5px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            {L("Close", "बंद करें", "बंद करा")}
          </button>
          <button
            type="button"
            onClick={goVerify}
            className="cursor-pointer rounded-xl bg-[#0b2a5c] px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[#09214a]"
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
