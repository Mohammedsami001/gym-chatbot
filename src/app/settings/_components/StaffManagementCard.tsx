"use client";

import { useState, useTransition } from "react";
import { inviteStaffAction } from "../actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Users, UserPlus } from "lucide-react";

export interface GymAccountItem {
  id: string;
  email: string;
  name: string | null;
  role: string;
  status: string;
  lastLoginAt: Date | null;
  createdAt: Date;
}

interface StaffManagementCardProps {
  gymName: string;
  accounts: GymAccountItem[];
  currentAccountRole?: string;
}

export function StaffManagementCard({
  gymName,
  accounts,
  currentAccountRole = "OWNER",
}: StaffManagementCardProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isOwnerOrAdmin = currentAccountRole === "OWNER" || currentAccountRole === "SUPERADMIN";

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await inviteStaffAction(null, formData);
      if (res.success) {
        setOpen(false);
      } else {
        setError(res.error || "Failed to invite staff member.");
      }
    });
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-zinc-950 flex items-center gap-2">
            <Users className="h-4 w-4" />
            Staff & Team Management
          </h2>
          <p className="text-xs text-zinc-500">
            Manage operators and staff members who access and review customer WhatsApp leads.
          </p>
        </div>

        {isOwnerOrAdmin && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="h-8 text-xs bg-zinc-950 text-white hover:bg-zinc-800">
                <UserPlus className="h-3.5 w-3.5 mr-1.5" />
                Invite Staff Member
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-md bg-white border-zinc-200">
              <form onSubmit={handleSubmit}>
                <DialogHeader>
                  <DialogTitle className="text-sm font-bold text-zinc-950">
                    Invite New Team Member
                  </DialogTitle>
                  <DialogDescription className="text-xs text-zinc-500">
                    Create a login for a trainer or front-desk staff member to manage leads for {gymName}.
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-4">
                  {error && (
                    <div
                      role="alert"
                      className="rounded-md border border-red-200 bg-red-50 p-2.5 text-xs text-red-900"
                    >
                      <p className="font-semibold">Error</p>
                      <p className="mt-0.5 text-red-700">{error}</p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="staffName" className="text-xs font-medium text-zinc-700">
                      Full Name
                    </Label>
                    <Input
                      id="staffName"
                      name="name"
                      required
                      placeholder="e.g. Priya Sharma"
                      className="h-8 text-xs border-zinc-200"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="staffEmail" className="text-xs font-medium text-zinc-700">
                      Email Address
                    </Label>
                    <Input
                      id="staffEmail"
                      name="email"
                      type="email"
                      required
                      placeholder="priya@yourgym.com"
                      className="h-8 text-xs border-zinc-200"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="staffPassword" className="text-xs font-medium text-zinc-700">
                      Temporary Password (min 8 characters)
                    </Label>
                    <Input
                      id="staffPassword"
                      name="password"
                      type="password"
                      required
                      minLength={8}
                      placeholder="••••••••••••"
                      className="h-8 text-xs border-zinc-200"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="staffRole" className="text-xs font-medium text-zinc-700">
                      Role & Permissions
                    </Label>
                    <Select name="role" defaultValue="STAFF">
                      <SelectTrigger className="h-8 text-xs border-zinc-200">
                        <SelectValue placeholder="Select role" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="STAFF" className="text-xs">
                          Staff (Manage Leads, Trials, Clients)
                        </SelectItem>
                        <SelectItem value="OWNER" className="text-xs">
                          Owner (Full Access & Workspace Settings)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <DialogFooter className="gap-2 sm:gap-0">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setOpen(false)}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="h-8 bg-zinc-950 text-xs text-white hover:bg-zinc-800"
                  >
                    {isPending ? "Creating Account..." : "Create Account"}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

      <Card className="border-zinc-200 shadow-xs bg-white">
        <CardHeader className="p-4 pb-2 border-b border-zinc-100">
          <CardTitle className="text-xs font-semibold text-zinc-700 uppercase tracking-wider">
            Active Team Members ({accounts.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 divide-y divide-zinc-100">
          {accounts.map((acc) => (
            <div
              key={acc.id}
              className="flex items-center justify-between p-4 hover:bg-zinc-50/50 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white text-xs font-bold">
                  {(acc.name || acc.email).slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-950">
                      {acc.name || "Team Member"}
                    </span>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-mono ${
                        acc.role === "OWNER"
                          ? "border-zinc-300 bg-zinc-100 text-zinc-800"
                          : "border-blue-200 bg-blue-50 text-blue-700"
                      }`}
                    >
                      {acc.role}
                    </Badge>
                  </div>
                  <span className="text-xs text-zinc-500 font-mono">{acc.email}</span>
                </div>
              </div>

              <div className="flex items-center gap-4 text-xs text-zinc-500">
                <div className="text-right hidden sm:block">
                  <span className="text-[10px] text-zinc-400 block font-mono">Status</span>
                  <span className="font-medium text-zinc-800">{acc.status}</span>
                </div>
                <Badge
                  variant="outline"
                  className={`text-[10px] ${
                    acc.status === "ACTIVE"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-zinc-100 text-zinc-600 border-zinc-200"
                  }`}
                >
                  {acc.status}
                </Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </section>
  );
}
