"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import {
  FiAlertCircle,
  FiCheckCircle,
  FiClock,
  FiEye,
  FiFileText,
  FiSend,
  FiTrash2,
  FiUpload,
  FiX,
} from "react-icons/fi";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { toast } from "@/components/ui/Toast";
import { useL } from "@/hooks/useL";
import { ApiError } from "@/services/api";
import {
  deleteWorkerVerificationDoc,
  fetchUserVerificationDocBlobUrl,
  getWorkerVerification,
  submitWorkerVerification,
  uploadWorkerVerificationDoc,
} from "@/services/workers";
import {
  deleteEmployerVerificationDoc,
  getEmployerVerification,
  submitEmployerVerification,
  uploadEmployerVerificationDoc,
} from "@/services/employer";
import type { ProfileVerificationSummary, VerificationDocMeta } from "@/types";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

const WORKER_SLOTS = [
  {
    key: "aadhaar",
    en: "Aadhaar Card (Gov ID)",
    hi: "आधार कार्ड (सरकारी पहचान)",
    mr: "आधार कार्ड (शासकीय ओळखपत्र)",
  },
  {
    key: "pan",
    en: "PAN Card (Gov ID)",
    hi: "पैन कार्ड (सरकारी पहचान)",
    mr: "पॅन कार्ड (शासकीय ओळखपत्र)",
  },
  {
    key: "driving_license",
    en: "Driving License (Gov ID)",
    hi: "ड्राइविंग लाइसेंस",
    mr: "ड्रायव्हिंग लायसन्स",
  },
  {
    key: "voter_id",
    en: "Voter ID Card (Gov ID)",
    hi: "मतदाता पहचान पत्र",
    mr: "मतदार ओळखपत्र",
  },
  { key: "passport", en: "Passport (Gov ID)", hi: "पासपोर्ट", mr: "पासपोर्ट" },
  {
    key: "address_proof",
    en: "Address Proof",
    hi: "पता प्रमाण",
    mr: "पत्त्याचा पुरावा",
  },
  {
    key: "other",
    en: "Other Document",
    hi: "अन्य दस्तावेज़",
    mr: "इतर कागदपत्र",
  },
];

const EMPLOYER_SLOTS = [
  {
    key: "owner_id",
    en: "Owner Government ID Proof",
    hi: "मालिक का सरकारी पहचान पत्र",
    mr: "मालकाचा शासकीय ओळखपत्र पुरावा",
  },
  {
    key: "aadhaar",
    en: "Owner Aadhaar Card",
    hi: "मालिक आधार कार्ड",
    mr: "मालकाचे आधार कार्ड",
  },
  {
    key: "pan",
    en: "Owner / Business PAN Card",
    hi: "पैन कार्ड",
    mr: "पॅन कार्ड",
  },
  {
    key: "business_registration",
    en: "Business Registration / Shop Act",
    hi: "व्यवसाय पंजीकरण / शॉप एक्ट",
    mr: "व्यवसाय नोंदणी / शॉप अ‍ॅक्ट",
  },
  {
    key: "gst_certificate",
    en: "GST Certificate",
    hi: "GST प्रमाणपत्र",
    mr: "GST प्रमाणपत्र",
  },
  {
    key: "address_proof",
    en: "Business Address Proof",
    hi: "व्यवसाय पता प्रमाण",
    mr: "व्यवसाय पत्त्याचा पुरावा",
  },
  {
    key: "other",
    en: "Other Document",
    hi: "अन्य दस्तावेज़",
    mr: "इतर कागदपत्र",
  },
];

function fileToDataUrl(file: File): Promise<string> {
  if (
    !ALLOWED_TYPES.has(file.type.toLowerCase()) &&
    !/\.(jpe?g|png|webp|pdf)$/i.test(file.name)
  ) {
    throw new Error("Please select a JPG, PNG, WebP image or PDF file.");
  }
  if (file.size <= 0) throw new Error("Selected file is empty.");
  if (file.size > MAX_BYTES) throw new Error("File must be 5 MB or smaller.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read file."));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export default function ProfileVerificationSection({
  role,
  refreshTrigger,
  onStatusChanged,
}: {
  role: "worker" | "employer";
  refreshTrigger?: unknown;
  onStatusChanged?: (summary: ProfileVerificationSummary) => void;
}) {
  const { L, language } = useL();
  const slots = role === "employer" ? EMPLOYER_SLOTS : WORKER_SLOTS;

  const [summary, setSummary] = useState<ProfileVerificationSummary | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [docType, setDocType] = useState(slots[0].key);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    contentType: string;
    blobUrl: string;
  } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const data =
        role === "employer"
          ? await getEmployerVerification()
          : await getWorkerVerification();
      setSummary(data);
      onStatusChanged?.(data);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : L(
              "Could not load verification status.",
              "सत्यापन स्थिति लोड नहीं हो सकी।",
              "पडताळणी स्थिती लोड करता आली नाही.",
            ),
      );
    } finally {
      setLoading(false);
    }
  }, [role, L, onStatusChanged]);

  useEffect(() => {
    void load();
  }, [load, refreshTrigger]);

  useEffect(() => {
    return () => {
      if (previewDoc?.blobUrl) URL.revokeObjectURL(previewDoc.blobUrl);
    };
  }, [previewDoc]);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const fileDataUrl = await fileToDataUrl(file);
      const chosen = slots.find((s) => s.key === docType) || slots[0];
      const body = {
        docType,
        title: chosen.en,
        fileDataUrl,
        filename: file.name,
      };
      if (role === "employer") await uploadEmployerVerificationDoc(body);
      else await uploadWorkerVerificationDoc(body);
      toast(
        L(
          "Verification document uploaded.",
          "दस्तावेज़ अपलोड हो गया।",
          "कागदपत्र अपलोड झाले.",
        ),
        "success",
      );
      await load();
    } catch (caught) {
      const msg =
        caught instanceof ApiError
          ? caught.message
          : caught instanceof Error
            ? caught.message
            : "Upload failed";
      toast(msg, "error");
    } finally {
      setUploading(false);
    }
  };

  const confirmRemove = async () => {
    if (!removingId) return;
    try {
      if (role === "employer") await deleteEmployerVerificationDoc(removingId);
      else await deleteWorkerVerificationDoc(removingId);
      toast(
        L("Document removed.", "दस्तावेज़ हटाया गया।", "कागदपत्र काढले."),
        "success",
      );
      setRemovingId(null);
      await load();
    } catch (caught) {
      toast(
        caught instanceof ApiError
          ? caught.message
          : "Could not remove document",
        "error",
      );
    }
  };

  const openPreview = async (doc: VerificationDocMeta) => {
    try {
      const blobUrl = await fetchUserVerificationDocBlobUrl(doc.url);
      setPreviewDoc((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return {
          title: doc.title || doc.filename,
          contentType: doc.contentType,
          blobUrl,
        };
      });
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not open document",
        "error",
      );
    }
  };

  const submitForReview = async () => {
    setSubmitting(true);
    try {
      const updated =
        role === "employer"
          ? await submitEmployerVerification()
          : await submitWorkerVerification();
      setSummary(updated);
      onStatusChanged?.(updated);
      toast(
        L(
          "Profile submitted for verification review.",
          "प्रोफ़ाइल सत्यापन समीक्षा के लिए सबमिट की गई।",
          "प्रोफाइल पडताळणीसाठी पाठवली आहे.",
        ),
        "success",
      );
    } catch (caught) {
      toast(
        caught instanceof ApiError
          ? caught.message
          : "Could not submit verification",
        "error",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const statusMeta = (status: ProfileVerificationSummary["status"]) => {
    if (status === "approved")
      return {
        tone: "border-emerald-200 bg-emerald-50 text-emerald-900",
        badge: "bg-emerald-600 text-white",
        icon: <FiCheckCircle size={18} className="shrink-0 text-emerald-600" />,
        label: L(
          "Verified & Approved",
          "सत्यापित और स्वीकृत",
          "सत्यापित आणि मंजूर",
        ),
        desc: L(
          "Your profile is verified. You have full access to all platform features.",
          "आपकी प्रोफ़ाइल सत्यापित है। अब आपके पास सभी सुविधाओं की पूरी पहुँच है।",
          "तुमची प्रोफाइल सत्यापित आहे. तुम्हाला सर्व सुविधांचा पूर्ण वापर करता येईल.",
        ),
      };
    if (status === "more_info_requested")
      return {
        tone: "border-orange-200 bg-orange-50 text-orange-950",
        badge: "bg-orange-600 text-white",
        icon: <FiAlertCircle size={18} className="shrink-0 text-orange-600" />,
        label: L(
          "More Information Required",
          "अतिरिक्त जानकारी चाहिए",
          "अधिक माहिती आवश्यक",
        ),
        desc: L(
          "Admin requested updates or document re-upload before verifying your account.",
          "सत्यापन से पहले एडमिन ने जानकारी अपडेट या दस्तावेज़ फिर से अपलोड करने को कहा है।",
          "पडताळणीपूर्वी प्रशासनाने माहिती किंवा कागदपत्रे पुन्हा अपलोड करण्यास सांगितले आहे.",
        ),
      };
    if (status === "rejected")
      return {
        tone: "border-rose-200 bg-rose-50 text-rose-950",
        badge: "bg-rose-600 text-white",
        icon: <FiAlertCircle size={18} className="shrink-0 text-rose-600" />,
        label: L(
          "Verification Not Approved",
          "सत्यापन अस्वीकृत",
          "पडताळणी नाकारली",
        ),
        desc: L(
          "Correct the issues noted below and resubmit your profile for verification.",
          "नीचे दिए कारणों को सुधारें और सत्यापन के लिए फिर से सबमिट करें।",
          "खाली दिलेली कारणे दुरुस्त करा आणि पडताळणीसाठी पुन्हा पाठवा.",
        ),
      };
    const isSubmittedUnderReview =
      status === "pending" &&
      Boolean(summary?.submitted || summary?.submittedAt) &&
      (summary?.documents?.length ?? 0) > 0;
    return {
      tone: "border-amber-200 bg-amber-50 text-amber-950",
      badge: "bg-amber-600 text-white",
      icon: <FiClock size={18} className="shrink-0 text-amber-600" />,
      label: isSubmittedUnderReview
        ? L("Under Verification", "सत्यापन के अधीन", "पडताळणी प्रक्रियेत")
        : L("Pending Review", "समीक्षा लंबित", "पडताळणी प्रलंबित"),
      desc: isSubmittedUnderReview
        ? L(
            "Your profile is currently under verification. Please wait while our Admin team reviews your details and documents.",
            "आपकी प्रोफ़ाइल अभी सत्यापन के अधीन है। कृपया प्रतीक्षा करें जब तक हमारी एडमिन टीम आपके विवरण और दस्तावेज़ों की समीक्षा कर रही है।",
            "तुमची प्रोफाइल सध्या पडताळणीखाली आहे. कृपया आमची अ‍ॅडमिन टीम तुमचा तपशील आणि कागदपत्रे तपासत असताना प्रतीक्षा करा.",
          )
        : L(
            "Complete all required profile details, residential/business address, government ID proof, upload a document, and submit for admin verification.",
            "सभी आवश्यक प्रोफ़ाइल विवरण, पूरा पता, सरकारी पहचान पत्र भरें, दस्तावेज़ अपलोड करें और सत्यापन के लिए सबमिट करें।",
            "सर्व आवश्यक प्रोफाइल तपशील, संपूर्ण पत्ता, शासकीय ओळखपत्र भरा, कागदपत्र अपलोड करा आणि पडताळणीसाठी पाठवा.",
          ),
    };
  };

  if (loading && !summary) {
    return (
      <section
        id="verification"
        className="rounded-2xl border border-[#e6ecf5] bg-white p-5 sm:p-6"
      >
        <p className="m-0 text-[14px] text-[#5b6a88]">
          {L(
            "Loading verification details…",
            "सत्यापन विवरण लोड हो रहा है…",
            "पडताळणी तपशील लोड होत आहे…",
          )}
        </p>
      </section>
    );
  }

  if (error && !summary) {
    return (
      <section
        id="verification"
        className="rounded-2xl border border-rose-200 bg-rose-50 p-5 sm:p-6"
      >
        <p className="m-0 text-[14px] font-medium text-rose-800">{error}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 cursor-pointer rounded-lg bg-rose-600 px-3.5 py-1.5 text-[13px] font-semibold text-white"
        >
          {L("Retry", "फिर कोशिश करें", "पुन्हा प्रयत्न करा")}
        </button>
      </section>
    );
  }

  if (!summary) return null;
  const meta = statusMeta(summary.status);
  const pct = summary.completeness.percent;

  return (
    <section
      id="verification"
      className="rounded-2xl border border-[#e6ecf5] bg-white p-5 shadow-[0_6px_24px_rgba(20,50,110,0.05)] sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 text-[18px] font-bold text-[#0b1b3d]">
            {L(
              "Account Verification & Documents",
              "खाता सत्यापन और दस्तावेज़",
              "खाते पडताळणी आणि कागदपत्रे",
            )}
          </h2>
          <p className="mb-0 mt-1 text-[13px] text-[#5b6a88]">
            {L(
              "Documents are stored securely and are only visible to you and HireMate verification reviewers.",
              "दस्तावेज़ सुरक्षित रूप से सहेजे जाते हैं और केवल आपको और समीक्षा टीम को दिखते हैं।",
              "कागदपत्रे सुरक्षित जतन केली जातात आणि फक्त तुम्हाला व पडताळणी टीमला दिसतात.",
            )}
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-3 py-1 text-[12px] font-bold ${meta.badge}`}
        >
          {meta.label}
        </span>
      </div>

      {/* Status banner */}
      <div
        className={`mt-4 flex items-start gap-3 rounded-xl border p-4 ${meta.tone}`}
      >
        {meta.icon}
        <div className="min-w-0 flex-1 text-[13.5px]">
          <p className="m-0 font-semibold">{meta.label}</p>
          <p className="mb-0 mt-1">{meta.desc}</p>
          {summary.rejectionReason && (
            <p className="mb-0 mt-2 rounded-lg bg-white/75 px-3 py-2 text-[13px] font-medium">
              {L("Rejection reason:", "अस्वीकृति कारण:", "नाकारण्याचे कारण:")}{" "}
              {summary.rejectionReason}
            </p>
          )}
          {summary.notes && summary.status !== "approved" && (
            <p className="mb-0 mt-2 rounded-lg bg-white/75 px-3 py-2 text-[13px] font-medium">
              {L("Reviewer feedback:", "समीक्षक टिप्पणी:", "पडताळणी अभिप्राय:")}{" "}
              {summary.notes}
            </p>
          )}
          {summary.missingFields?.length > 0 &&
            summary.status !== "approved" && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {summary.missingFields.map((field) => (
                  <span
                    key={field}
                    className="rounded-md bg-white/80 px-2 py-0.5 text-[12px] font-semibold"
                  >
                    {field}
                  </span>
                ))}
              </div>
            )}
        </div>
      </div>

      {/* Completeness & required checklist */}
      <div className="mt-5 rounded-xl border border-[#e6ecf5] bg-[#f8fafd] p-4">
        <div className="flex items-center justify-between text-[13px] font-semibold text-[#0b1b3d]">
          <span>
            {L("Verification readiness", "सत्यापन तैयारी", "पडताळणी तयारी")}
          </span>
          <span>{pct}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#e3eaf5]">
          <div
            className={`h-full rounded-full transition-all ${pct === 100 ? "bg-emerald-500" : "bg-[#1f6bff]"}`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
          {summary.completeness.checks.map((item) => (
            <div
              key={item.key}
              className="flex items-center gap-2 text-[12.5px]"
            >
              {item.done ? (
                <FiCheckCircle
                  className="shrink-0 text-emerald-600"
                  size={14}
                />
              ) : (
                <span
                  className={`h-3.5 w-3.5 shrink-0 rounded-full border ${item.required ? "border-amber-500 bg-amber-100" : "border-slate-300 bg-white"}`}
                />
              )}
              <span
                className={
                  item.done
                    ? "text-[#33415f]"
                    : item.required
                      ? "font-semibold text-amber-800"
                      : "text-[#6b7a95]"
                }
              >
                {item.label}
                {item.required && !item.done
                  ? ` (${L("Required", "आवश्यक", "आवश्यक")})`
                  : ""}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Document upload */}
      <div className="mt-5">
        <h3 className="m-0 text-[14.5px] font-bold text-[#0b1b3d]">
          {L(
            "Verification Documents",
            "सत्यापन दस्तावेज़",
            "पडताळणी कागदपत्रे",
          )}
        </h3>
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="rounded-lg border border-[#dbe4f0] bg-white px-3 py-2 text-[13px] font-medium text-[#0b1b3d] outline-none focus:border-[#1f6bff]"
          >
            {slots.map((s) => (
              <option key={s.key} value={s.key}>
                {language === "hi" ? s.hi : language === "mr" ? s.mr : s.en}
              </option>
            ))}
          </select>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"
            className="hidden"
            onChange={(e) => void handleFile(e)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#eaf2ff] px-3.5 py-2 text-[13px] font-semibold text-[#1a4fb0] hover:bg-[#d9e8ff] disabled:opacity-50"
          >
            <FiUpload size={14} />
            {uploading
              ? L("Uploading…", "अपलोड हो रहा है…", "अपलोड होत आहे…")
              : L(
                  "Upload document (JPG, PNG, WebP, PDF · max 5 MB)",
                  "दस्तावेज़ अपलोड करें (max 5 MB)",
                  "कागदपत्र अपलोड करा (max 5 MB)",
                )}
          </button>
        </div>

        {summary.documents.length === 0 ? (
          <p className="mb-0 mt-3 text-[13px] text-[#8a96ae]">
            {L(
              "No verification documents uploaded yet.",
              "अभी कोई सत्यापन दस्तावेज़ अपलोड नहीं हुआ है।",
              "अजून कोणतेही पडताळणी कागदपत्र अपलोड केलेले नाही.",
            )}
          </p>
        ) : (
          <ul className="m-0 mt-3 list-none space-y-2 p-0">
            {summary.documents.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6ecf5] bg-[#fafcff] px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FiFileText className="shrink-0 text-[#1a4fb0]" size={16} />
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-semibold text-[#0b1b3d]">
                      {doc.title}{" "}
                      <span className="font-normal text-[#6b7a95]">
                        ({doc.filename})
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11.5px] text-[#6b7a95]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          doc.status === "approved"
                            ? "bg-emerald-100 text-emerald-700"
                            : doc.status === "reupload_requested"
                              ? "bg-orange-100 text-orange-700"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {doc.status === "approved"
                          ? L("Approved", "स्वीकृत", "मंजूर")
                          : doc.status === "reupload_requested"
                            ? L(
                                "Re-upload requested",
                                "पुनः अपलोड आवश्यक",
                                "पुन्हा अपलोड आवश्यक",
                              )
                            : L("Submitted", "सबमिट किया गया", "सबमिट")}
                      </span>
                      {doc.reviewNote && (
                        <span className="text-orange-700">
                          · {doc.reviewNote}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void openPreview(doc)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#dbe4f0] bg-white px-2.5 py-1.5 text-[12px] font-semibold text-[#1a4fb0] hover:bg-[#f2f7ff]"
                  >
                    <FiEye size={13} /> {L("View", "देखें", "पहा")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemovingId(doc.id)}
                    aria-label={L(
                      "Remove document",
                      "दस्तावेज़ हटाएँ",
                      "कागदपत्र काढा",
                    )}
                    className="cursor-pointer rounded-lg p-1.5 text-[#8a96ae] hover:bg-[#fff1f3] hover:text-[#d6203a]"
                  >
                    <FiTrash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Submit / Resubmit CTA */}
      {summary.status !== "approved" && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#edf2f8] pt-4">
          <div className="text-[12.5px] text-[#5b6a88]">
            {summary.completeness.readyForVerification
              ? L(
                  "All required information is ready. Submit for admin verification.",
                  "सभी आवश्यक जानकारी पूरी है। सत्यापन के लिए सबमिट करें।",
                  "सर्व आवश्यक माहिती पूर्ण आहे. पडताळणीसाठी पाठवा.",
                )
              : L(
                  `Missing required items: ${summary.completeness.missingRequired.map((m) => m.label).join(", ")}`,
                  `अभी बाकी आवश्यक जानकारी: ${summary.completeness.missingRequired.map((m) => m.label).join(", ")}`,
                  `बाकी असलेली आवश्यक माहिती: ${summary.completeness.missingRequired.map((m) => m.label).join(", ")}`,
                )}
          </div>
          <button
            type="button"
            disabled={submitting || !summary.completeness.readyForVerification}
            onClick={() => void submitForReview()}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#0b2a5c] px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-[#09214a] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FiSend size={14} />
            {submitting
              ? L("Submitting…", "भेजा जा रहा है…", "पाठवत आहे…")
              : summary.status === "rejected" ||
                  summary.status === "more_info_requested"
                ? L(
                    "Resubmit for verification",
                    "पुनः सत्यापन के लिए भेजें",
                    "पुन्हा पडताळणीसाठी पाठवा",
                  )
                : L(
                    "Submit for verification",
                    "सत्यापन के लिए भेजें",
                    "पडताळणीसाठी पाठवा",
                  )}
          </button>
        </div>
      )}

      {/* History timeline */}
      {summary.history.length > 0 && (
        <div className="mt-5 border-t border-[#edf2f8] pt-4">
          <h3 className="m-0 mb-2.5 text-[13px] font-bold uppercase tracking-wide text-[#5b6a88]">
            {L("Verification History", "सत्यापन इतिहास", "पडताळणी इतिहास")}
          </h3>
          <ul className="m-0 list-none space-y-2 p-0">
            {[...summary.history]
              .reverse()
              .slice(0, 8)
              .map((entry, idx) => (
                <li
                  key={`${entry.at}-${idx}`}
                  className="flex flex-wrap items-baseline justify-between gap-2 text-[12.5px]"
                >
                  <span className="font-medium text-[#0b1b3d]">
                    {entry.event.replace(/_/g, " ")}
                    {entry.note ? ` — ${entry.note}` : ""}
                  </span>
                  <span className="text-[11.5px] text-[#8a96ae]">
                    {entry.at ? new Date(entry.at).toLocaleString() : ""}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={removingId !== null}
        danger
        title={L("Remove document?", "दस्तावेज़ हटाएँ?", "कागदपत्र काढायचे?")}
        message={L(
          "This document will be deleted from your verification profile.",
          "यह दस्तावेज़ आपकी सत्यापन प्रोफ़ाइल से हटा दिया जाएगा।",
          "हे कागदपत्र तुमच्या पडताळणी प्रोफाइलमधून काढले जाईल.",
        )}
        confirmLabel={L("Remove", "हटाएँ", "काढा")}
        cancelLabel={L("Cancel", "रद्द करें", "रद्द करा")}
        onCancel={() => setRemovingId(null)}
        onConfirm={() => void confirmRemove()}
      />

      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewDoc(null)}
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] w-full max-w-[760px] overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="truncate text-[14px] font-semibold text-slate-900">
                {previewDoc.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close"
              >
                <FiX size={18} />
              </button>
            </div>
            <div className="max-h-[78vh] overflow-auto bg-slate-100 p-4 text-center">
              {previewDoc.contentType === "application/pdf" ? (
                <iframe
                  src={previewDoc.blobUrl}
                  title={previewDoc.title}
                  className="h-[72vh] w-full border-0 bg-white"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  loading="lazy"
                  decoding="async"
                  src={previewDoc.blobUrl}
                  alt={previewDoc.title}
                  className="mx-auto max-h-[72vh] rounded object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
