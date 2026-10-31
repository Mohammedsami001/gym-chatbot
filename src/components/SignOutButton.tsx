"use client";

import { useTransition } from "react";
import { logoutAction } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";

export function SignOutButton({
  className,
  variant = "outline",
  size = "sm",
  showIcon = false,
}: {
  className?: string;
  variant?: "outline" | "ghost" | "default" | "secondary";
  size?: "default" | "sm" | "xs" | "icon" | "lg";
  showIcon?: boolean;
}) {
  const [isPending, startTransition] = useTransition();

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={() => {
        startTransition(async () => {
          await logoutAction();
        });
      }}
      disabled={isPending}
      className={className}
    >
      {showIcon && <LogOut className="h-3.5 w-3.5" />}
      {isPending ? "Signing out..." : "Sign Out"}
    </Button>
  );
}
