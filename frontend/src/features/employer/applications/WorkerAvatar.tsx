import { initialsOf } from "./helpers";

interface WorkerAvatarProps {
  name: string;
  size?: "sm" | "lg";
}

export default function WorkerAvatar({ name, size = "sm" }: WorkerAvatarProps) {
  const cls =
    size === "lg"
      ? "w-14 h-14 rounded-xl text-[18px] bg-brand-light text-brand border border-brand/20"
      : "w-11 h-11 rounded-lg text-[14px] bg-slate-100 text-slate-700 border border-slate-200/70";
  return (
    <span
      aria-hidden
      className={`${cls} shrink-0 font-semibold flex items-center justify-center`}
    >
      {initialsOf(name)}
    </span>
  );
}
