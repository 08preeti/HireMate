"use client";

import { useEffect, useState } from "react";
import {
  FiAlertCircle,
  FiCheck,
  FiEye,
  FiFileText,
  FiHelpCircle,
  FiRefreshCw,
  FiX,
} from "react-icons/fi";
import {
  Badge,
  Button,
  Field,
  Modal,
  SectionCard,
  Textarea,
  formatDateTime,
  titleCase,
} from "@/components/admin/portal/PortalUI";
import { refreshAdminBadges } from "@/hooks/useAdminBadges";
import {
  portalEmployersApi,
  portalWorkersApi,
} from "@/services/adminPortalApi";
import { toast } from "@/components/ui/Toast";
import type {
  PortalVerificationDetail,
  PortalVerificationDoc,
} from "@/types/adminPortal";

function verTone(status: PortalVerificationDetail["status"]) {
  if (status === "approved") return "success";
  if (status === "more_info_requested") return "warning";
  if (status === "rejected") return "danger";
  return "info";
}

export default function VerificationReviewCard({
  entity,
  entityId,
  displayName,
  accountStatus,
  canManage,
  verification,
  onChanged,
}: {
  entity: "worker" | "employer";
  entityId: string;
  displayName: string;
  accountStatus: string;
  canManage: boolean;
  verification: PortalVerificationDetail;
  onChanged: () => Promise<void> | void;
}) {
  const [modal, setModal] = useState<"approve" | "reject" | "info" | null>(
    null,
  );
  const [note, setNote] = useState("");
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [reuploadDocIds, setReuploadDocIds] = useState<string[]>([]);
  const [manualConfirm, setManualConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    contentType: string;
    url: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewDoc?.url) URL.revokeObjectURL(previewDoc.url);
    };
  }, [previewDoc]);

  const api = entity === "employer" ? portalEmployersApi : portalWorkersApi;

  const openModal = (kind: "approve" | "reject" | "info") => {
    setNote("");
    setManualConfirm(false);
    setMissingFields(
      kind === "info"
        ? verification.completeness.missingRequired.map((m) => m.label)
        : [],
    );
    setReuploadDocIds([]);
    setModal(kind);
  };

  const viewDoc = async (doc: PortalVerificationDoc) => {
    try {
      const url = await api.fetchDocumentBlobUrl(entityId, doc.id);
      setPreviewDoc((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return {
          title: `${doc.title} (${doc.filename})`,
          contentType: doc.contentType,
          url,
        };
      });
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Could not load document",
        "error",
      );
    }
  };

  const submitAction = async () => {
    if (!modal) return;
    if (modal === "approve" && !manualConfirm) {
      toast(
        "Confirm that you have manually reviewed all required details and uploaded documents.",
        "error",
      );
      return;
    }
    if (modal === "reject" && note.trim().length < 5) {
      toast("Provide a rejection reason (at least 5 characters).", "error");
      return;
    }
    if (modal === "info" && note.trim().length < 5) {
      toast(
        "Explain what information or document needs to be updated (min 5 characters).",
        "error",
      );
      return;
    }
    setBusy(true);
    try {
      if (modal === "approve") {
        await api.approve(entityId, note.trim() || undefined);
        toast(`${titleCase(entity)} verified and approved.`);
      } else if (modal === "reject") {
        await api.reject(entityId, note.trim());
        toast(`${titleCase(entity)} verification rejected.`);
      } else {
        await api.requestInfo(entityId, {
          message: note.trim(),
          missingFields,
          reuploadDocIds,
        });
        toast(
          isCurrentlyVerified
            ? `Re-verification requested. ${titleCase(entity)} access is paused until re-approved.`
            : `Verification feedback sent to ${entity}.`,
        );
      }
      setModal(null);
      refreshAdminBadges();
      await onChanged();
    } catch (caught) {
      toast(
        caught instanceof Error ? caught.message : "Verification action failed",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  const suspended = accountStatus === "suspended";
  const isCurrentlyVerified =
    verification.verified || verification.status === "approved";
  const canReject =
    verification.status === "pending" ||
    verification.status === "more_info_requested";
  const readyForApproval = verification.completeness.readyForVerification;
  const canApprove = !suspended && !isCurrentlyVerified;

  return (
    <SectionCard
      title="Verification & Documents"
      description="Profile completeness checks, uploaded ID/business documents, and verification audit history"
      actions={
        canManage && !suspended ? (
          <div className="flex flex-wrap gap-2">
            {canApprove && (
              <Button
                size="sm"
                variant="success"
                disabled={!readyForApproval}
                title={
                  readyForApproval
                    ? undefined
                    : "User must complete all required details and upload a government ID document first."
                }
                icon={<FiCheck size={13} />}
                onClick={() => openModal("approve")}
              >
                Approve & verify
              </Button>
            )}
            <Button
              size="sm"
              variant="secondary"
              icon={
                isCurrentlyVerified ? (
                  <FiRefreshCw size={13} />
                ) : (
                  <FiHelpCircle size={13} />
                )
              }
              onClick={() => openModal("info")}
            >
              {isCurrentlyVerified
                ? "Request re-verification"
                : "Request more info"}
            </Button>
            {canReject && (
              <Button
                size="sm"
                variant="danger"
                icon={<FiX size={13} />}
                onClick={() => openModal("reject")}
              >
                Reject
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={verTone(verification.status)}>
          {verification.status === "more_info_requested"
            ? "More info requested"
            : verification.status === "approved"
              ? "Verified & approved"
              : titleCase(verification.status)}
        </Badge>
        <span className="text-xs text-slate-500">
          Completeness:{" "}
          <strong className="text-slate-800">
            {verification.completeness.percent}%
          </strong>
        </span>
        {verification.submittedAt && (
          <span className="text-xs text-slate-500">
            Submitted {formatDateTime(verification.submittedAt)}
          </span>
        )}
        {verification.reviewedAt && (
          <span className="text-xs text-slate-500">
            Reviewed {formatDateTime(verification.reviewedAt)}
          </span>
        )}
      </div>

      {!verification.completeness.readyForVerification &&
        !verification.verified && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Approval locked:</strong> User has not completed all
            mandatory verification items yet (
            {verification.completeness.missingRequired
              .map((m) => m.label)
              .join(", ")}
            ). Request information or wait for submission.
          </div>
        )}

      {verification.rejectionReason && (
        <div className="mt-3 rounded-lg border border-danger-100 bg-danger-50 p-3 text-xs text-danger-800">
          <strong>Rejection reason:</strong> {verification.rejectionReason}
        </div>
      )}

      {verification.notes && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <strong>Reviewer note:</strong> {verification.notes}
          {verification.missingFields.length > 0 && (
            <div className="mt-1">
              Flagged missing fields: {verification.missingFields.join(", ")}
            </div>
          )}
        </div>
      )}

      {/* Checklist */}
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Required & optional profile checks
        </div>
        <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {verification.completeness.checks.map((item) => (
            <div key={item.key} className="flex items-center gap-2 text-xs">
              {item.done ? (
                <FiCheck size={14} className="shrink-0 text-emerald-600" />
              ) : (
                <FiAlertCircle
                  size={14}
                  className={
                    item.required
                      ? "shrink-0 text-amber-600"
                      : "shrink-0 text-slate-400"
                  }
                />
              )}
              <span
                className={
                  item.done
                    ? "text-slate-700"
                    : item.required
                      ? "font-medium text-amber-900"
                      : "text-slate-400"
                }
              >
                {item.label}
                {item.required && !item.done ? " (missing)" : ""}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Documents */}
      <div className="mt-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Uploaded verification documents ({verification.documents.length})
        </div>
        {verification.documents.length === 0 ? (
          <p className="text-xs text-slate-500">
            No verification documents uploaded yet.
          </p>
        ) : (
          <div className="space-y-2">
            {verification.documents.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FiFileText size={15} className="shrink-0 text-brand-600" />
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-900">
                      {doc.title}{" "}
                      <span className="text-slate-400">({doc.filename})</span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {titleCase(doc.status)} ·{" "}
                      {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB ·{" "}
                      {formatDateTime(doc.uploadedAt)}
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<FiEye size={13} />}
                  onClick={() => void viewDoc(doc)}
                >
                  View
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* History */}
      {verification.history.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Verification history
          </div>
          <div className="space-y-1.5">
            {[...verification.history].reverse().map((entry, idx) => (
              <div
                key={`${entry.at}-${idx}`}
                className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
              >
                <span className="text-slate-800">
                  <strong className="font-medium">
                    {titleCase(entry.event.replace(/_/g, " "))}
                  </strong>
                  {entry.actorName ? ` by ${entry.actorName}` : ""}
                  {entry.note ? ` — ${entry.note}` : ""}
                </span>
                <span className="text-[11px] text-slate-400">
                  {formatDateTime(entry.at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Action Modal */}
      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={
          modal === "approve"
            ? `Approve ${displayName}`
            : modal === "reject"
              ? `Reject ${displayName}`
              : isCurrentlyVerified
                ? `Request re-verification for ${displayName}`
                : `Request information from ${displayName}`
        }
        description={
          modal === "approve"
            ? "Verifies this profile and grants full role access."
            : modal === "reject"
              ? "Mandatory reason is shown to the user so they can fix issues and resubmit."
              : isCurrentlyVerified
                ? "Temporarily pauses verified access and asks the user to update details or re-upload documents for re-approval."
                : "Ask the user to correct missing fields or re-upload documents."
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setModal(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant={
                modal === "approve"
                  ? "success"
                  : modal === "reject"
                    ? "danger"
                    : "primary"
              }
              loading={busy}
              onClick={() => void submitAction()}
            >
              {modal === "approve"
                ? "Approve & verify"
                : modal === "reject"
                  ? "Reject application"
                  : isCurrentlyVerified
                    ? "Request re-verification"
                    : "Send request"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field
            label={
              modal === "approve"
                ? "Approval note (optional)"
                : modal === "reject"
                  ? "Rejection reason (required)"
                  : "Message to user (required)"
            }
          >
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                modal === "approve"
                  ? "Optional verification note"
                  : modal === "reject"
                    ? "e.g. Uploaded ID image is unreadable or does not match name"
                    : "e.g. Please upload a clearer ID document and fill your city."
              }
            />
          </Field>

          {modal === "approve" && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
              <input
                type="checkbox"
                checked={manualConfirm}
                onChange={(e) => setManualConfirm(e.target.checked)}
                className="mt-0.5 shrink-0"
              />
              <span>
                I have manually reviewed all required details,
                residential/business address, and uploaded government-issued ID
                documents for this account.
              </span>
            </label>
          )}

          {modal === "info" && (
            <>
              <div>
                <div className="mb-1.5 text-xs font-medium text-slate-700">
                  Flag missing / invalid items
                </div>
                <div className="flex flex-wrap gap-2">
                  {verification.completeness.checks.map((c) => {
                    const checked = missingFields.includes(c.label);
                    return (
                      <label
                        key={c.key}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setMissingFields((prev) =>
                              e.target.checked
                                ? [...prev, c.label]
                                : prev.filter((x) => x !== c.label),
                            )
                          }
                        />
                        {c.label}
                      </label>
                    );
                  })}
                </div>
              </div>

              {verification.documents.length > 0 && (
                <div>
                  <div className="mb-1.5 text-xs font-medium text-slate-700">
                    Request re-upload of documents
                  </div>
                  <div className="space-y-1.5">
                    {verification.documents.map((doc) => (
                      <label
                        key={doc.id}
                        className="flex cursor-pointer items-center gap-2 text-xs text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={reuploadDocIds.includes(doc.id)}
                          onChange={(e) =>
                            setReuploadDocIds((prev) =>
                              e.target.checked
                                ? [...prev, doc.id]
                                : prev.filter((x) => x !== doc.id),
                            )
                          }
                        />
                        {doc.title} ({doc.filename})
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>

      {/* Document Viewer Modal */}
      <Modal
        open={previewDoc !== null}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || "Verification document"}
      >
        {previewDoc && (
          <div className="max-h-[70vh] overflow-auto rounded-lg bg-slate-100 p-2 text-center">
            {previewDoc.contentType === "application/pdf" ? (
              <iframe
                src={previewDoc.url}
                title={previewDoc.title}
                className="h-[62vh] w-full border-0 bg-white"
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                loading="lazy"
                decoding="async"
                src={previewDoc.url}
                alt={previewDoc.title}
                className="mx-auto max-h-[62vh] rounded object-contain"
              />
            )}
          </div>
        )}
      </Modal>
    </SectionCard>
  );
}
