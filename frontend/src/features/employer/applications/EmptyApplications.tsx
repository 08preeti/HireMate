import PostJobLink from "@/components/employer/PostJobLink";
import { FiInbox, FiPlus } from "react-icons/fi";
import { useEmployerT } from "@/i18n/employerText";

interface EmptyApplicationsProps {
  variant: "none" | "tab" | "filtered";
  tabLabel?: string;
  onClearFilters?: () => void;
}

export default function EmptyApplications({
  variant,
  tabLabel = "",
  onClearFilters,
}: EmptyApplicationsProps) {
  const { tr } = useEmployerT();
  const message =
    variant === "none"
      ? tr("emptyNone")
      : variant === "tab"
        ? tr("emptyTab", { tab: tabLabel })
        : tr("emptyFilter");

  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center flex flex-col items-center gap-4">
      <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-[22px]">
        <FiInbox />
      </span>
      <p className="m-0 max-w-[420px] text-[14.5px] text-slate-500">
        {message}
      </p>
      {variant === "none" && (
        <PostJobLink
          className="h-9 px-4 rounded-lg bg-brand hover:bg-brand-dark text-white text-[13px] font-medium no-underline flex items-center gap-2 transition-colors"
        >
          <FiPlus /> {tr("nav_postJob")}
        </PostJobLink>
      )}
      {variant === "filtered" && onClearFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[13px] font-medium cursor-pointer transition-colors"
        >
          {tr("clearFilters")}
        </button>
      )}
    </div>
  );
}
