"use client";

import type { ComponentProps, MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEmployerData } from "@/context/EmployerDataContext";
import { toast } from "@/components/ui/Toast";

type PostJobLinkProps = Omit<ComponentProps<typeof Link>, "href">;

/**
 * Drop-in replacement for `<Link href="/post-job">` inside EmployerLayout.
 * Immediately checks cached subscription state before opening the Post Job form.
 */
export default function PostJobLink({
  onClick,
  children,
  ...rest
}: PostJobLinkProps) {
  const router = useRouter();
  const {
    subscriptionSummary,
    subscriptionError,
    refreshSubscription,
  } = useEmployerData();

  const handleClick = async (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented) return;

    // If subscription already loaded, check immediately without even navigating to /post-job.
    if (subscriptionSummary) {
      const sub = subscriptionSummary.subscription;
      const hasExpiredNotice = subscriptionSummary.notifications.some(
        (n) => n.type === "expired",
      );

      if (sub.status === "expired") {
        e.preventDefault();
        toast(
          "Your subscription has expired. Please renew or upgrade your plan to post jobs.",
          "error",
        );
        router.push("/employer-pricing?reason=expired");
        return;
      }

      if (sub.remainingJobAllowance <= 0 || sub.status === "suspended") {
        e.preventDefault();
        const reason = hasExpiredNotice ? "expired" : "limit_reached";
        toast(
          hasExpiredNotice
            ? "Your previous paid plan expired and you are now on the Free Plan limit. Renew or upgrade to post more jobs."
            : "You've reached your active job posting limit on your current plan. Upgrade your subscription to post more jobs.",
          "error",
        );
        router.push(`/employer-pricing?reason=${reason}`);
        return;
      }
      return;
    }

    // If the subscription API failed, do NOT incorrectly redirect to pricing — retry first.
    if (subscriptionError) {
      e.preventDefault();
      toast("Checking your subscription status…", "info");
      const fresh = await refreshSubscription({ force: true });
      if (!fresh) {
        toast(
          "Could not verify your subscription status. Please try again.",
          "error",
        );
        return;
      }
      if (fresh.subscription.status === "expired") {
        router.push("/employer-pricing?reason=expired");
        return;
      }
      if (
        fresh.subscription.remainingJobAllowance <= 0 ||
        fresh.subscription.status === "suspended"
      ) {
        toast(
          "You've reached your active job posting limit on your current plan. Upgrade your subscription to post more jobs.",
          "error",
        );
        router.push("/employer-pricing?reason=limit_reached");
        return;
      }
      router.push("/post-job");
    }
  };

  return (
    <Link href="/post-job" onClick={handleClick} {...rest}>
      {children}
    </Link>
  );
}
