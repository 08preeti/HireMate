import PostJobLink from "@/components/employer/PostJobLink";
import { FiDownload, FiPlus, FiRefreshCw } from "react-icons/fi";
import { useEmployerT } from "@/i18n/employerText";

interface ApplicationsHeaderProps {
  title?: string;
  total: number;
  activeNow: number;
  refreshing: boolean;
  onRefresh: () => void;
  onExport: () => void;
}

export default function ApplicationsHeader({
  title,
  total,
  activeNow,
  refreshing,
  onRefresh,
  onExport,
}: ApplicationsHeaderProps) {
  const { tr, trp } = useEmployerT();
  const secondary =
    "h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-[13px] font-medium text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors";

  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-[720px]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <h1 className="m-0 text-[20px] sm:text-[22px] font-semibold tracking-tight text-slate-900">
            {title ?? tr("pageTitle")}
          </h1>
          <span className="rounded-md bg-slate-100 text-slate-600 text-[12px] font-medium px-2 py-0.5 tabular-nums">
            {tr("totalN", { n: total })}
          </span>
          {activeNow > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-[12px] font-medium px-2.5 py-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              {trp("livePill", activeNow)}
            </span>
          )}
        </div>
        <p className="m-0 mt-1 text-[13.5px] leading-relaxed text-slate-500">
          {tr("pageSub")}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className={secondary}
        >
          <FiRefreshCw className={refreshing ? "animate-spin" : ""} />{" "}
          {tr("refresh")}
        </button>
        <button
          type="button"
          onClick={onExport}
          disabled={total === 0}
          className={secondary}
        >
          <FiDownload /> {tr("exportLog")}
        </button>
        <PostJobLink
          className="h-9 px-3.5 rounded-lg bg-brand hover:bg-brand-dark text-white text-[13px] font-medium no-underline flex items-center justify-center gap-2 transition-colors"
        >
          <FiPlus /> {tr("postReplacement")}
        </PostJobLink>
      </div>
    </div>
  );
}
