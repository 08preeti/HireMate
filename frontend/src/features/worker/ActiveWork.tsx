"use client";

import { useMemo, useState } from "react";
import {
  EmptyPanel,
  ErrorPanel,
  LoadingCards,
  PageContainer,
  PageHeader,
} from "@/components/worker/WorkerUi";
import { useL } from "@/hooks/useL";
import { byLatest, isActiveWork } from "@/lib/workerApplications";
import ApplicationDetailsModal from "./applications/ApplicationDetailsModal";
import { useWorkerApplications } from "./useApplicationActions";
import EmployerDetailsDialog from "./work/EmployerDetailsDialog";
import { useWorkActions } from "./work/useWorkActions";
import WorkCard from "./work/WorkCard";
import type { Application } from "@/types";

export default function ActiveWork() {
  const { L } = useL();
  const state = useWorkerApplications();
  const actions = useWorkActions(state.reload);
  const [open, setOpen] = useState<Application | null>(null);
  const [employer, setEmployer] = useState<Application | null>(null);
  const active = useMemo(
    () => state.apps.filter(isActiveWork).sort(byLatest),
    [state.apps],
  );
  const openApp = open
    ? (state.apps.find((a) => a._id === open._id) ?? open)
    : null;

  return (
    <PageContainer>
      <PageHeader
        title={L("Active Work", "सक्रिय काम", "सक्रिय कामे")}
        subtitle={L(
          "Jobs you have confirmed and are currently doing.",
          "वे काम जो आपने पक्के किए हैं और कर रहे हैं।",
          "तुम्ही निश्चित केलेली आणि करत असलेली कामे.",
        )}
      />
      {state.loading ? (
        <LoadingCards count={2} />
      ) : state.error ? (
        <ErrorPanel
          message={L(
            "Could not load your active work.",
            "सक्रिय काम लोड नहीं हो सका।",
            "सक्रिय कामे लोड करता आली नाहीत.",
          )}
          onRetry={state.reload}
        />
      ) : active.length === 0 ? (
        <EmptyPanel
          message={L(
            "You have no active work right now.",
            "अभी आपका कोई सक्रिय काम नहीं है।",
            "सध्या तुमचे कोणतेही सक्रिय काम नाही.",
          )}
          hint={L(
            "Confirm a job offer to start working.",
            "काम शुरू करने के लिए ऑफर पक्का करें।",
            "काम सुरू करण्यासाठी ऑफर निश्चित करा.",
          )}
          actionHref="/job-offers"
          actionLabel={L("View job offers", "जॉब ऑफर देखें", "जॉब ऑफर पहा")}
        />
      ) : (
        <div className="space-y-4">
          {active.map((a) => (
            <WorkCard
              key={a._id}
              app={a}
              actions={actions}
              onOpen={setOpen}
              onEmployer={setEmployer}
            />
          ))}
        </div>
      )}
      <ApplicationDetailsModal app={openApp} onClose={() => setOpen(null)} />
      <EmployerDetailsDialog app={employer} onClose={() => setEmployer(null)} />
      {actions.dialog}
      {state.dialog}
    </PageContainer>
  );
}
