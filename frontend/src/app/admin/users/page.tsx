"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { AnimatedPage } from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, useToast } from "@/components/ui";
import { listUsers, createUser, updateUser, deleteUser, AdminUser } from "@/api/admin";
import { PageHeader } from "@/components/layout";
import { formatCompactDateTime } from "@/lib/utils";

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "viewer", desk: "Default" });
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const { addToast } = useToast();

  const emailTrimmed = form.email.trim().toLowerCase();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed);
  const duplicateEmail = Boolean(emailValid && users.some((u) => String(u.email || "").toLowerCase() === emailTrimmed));
  const passwordValid = form.password.length >= 8;
  const nameValid = form.name.trim().length > 0;
  const canCreate = emailValid && !duplicateEmail && passwordValid && nameValid;

  const visibleUsers = useMemo(
    () =>
      users.filter((u) => {
        if (roleFilter !== "all" && u.role !== roleFilter) return false;
        if (statusFilter === "active" && !u.isActive) return false;
        if (statusFilter === "inactive" && u.isActive) return false;
        return true;
      }),
    [users, roleFilter, statusFilter],
  );

  const load = async () => {
    setLoading(true);
    try {
      const data = await listUsers(search || undefined);
      if (data) setUsers(data);
    } catch {
      addToast({ title: "Error", message: "Failed to load users", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [search]);

  const selectedUser = useMemo(
    () => users.find((u) => u.id === selectedId) ?? users[0] ?? null,
    [users, selectedId],
  );

  const handleCreate = async () => {
    if (!canCreate) return;
    try {
      const user = await createUser({ ...form, email: form.email.trim(), name: form.name.trim(), desk: form.desk.trim() || "Default" });
      if (user) {
        setUsers((prev) => [user, ...prev]);
        setSelectedId(user.id);
        setForm({ email: "", name: "", password: "", role: "viewer", desk: "Default" });
        setShowNew(false);
        addToast({ title: "Success", message: "User created", type: "success" });
      }
    } catch (err) {
      addToast({ title: "Error", message: err instanceof Error && err.message ? err.message : "Failed to create user", type: "error" });
    }
  };

  const handleToggleActive = async (u: AdminUser) => {
    try {
      const updated = await updateUser(u.id, { isActive: !u.isActive });
      if (updated) setUsers((prev) => prev.map((x) => x.id === u.id ? { ...x, isActive: !x.isActive } : x));
    } catch { addToast({ title: "Error", message: "Failed to update user", type: "error" }); }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      if (selectedId === id) setSelectedId(null);
      addToast({ title: "Deleted", message: "User removed", type: "success" });
    } catch { addToast({ title: "Error", message: "Failed to delete user", type: "error" }); }
    setDeleteTarget(null);
  };

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="w-full space-y-4" data-testid="admin-users-layout">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <PageHeader
                  helpTopic="user-management"
                  title="User Management"
                  subtitle="Create accounts, assign roles and desks, and deactivate or delete users. Role changes take effect from the server-side account record; passwords are never displayed. Deactivate a user when you may need to restore access later; deletion is permanent."
                  meta={
                    <span>
                      {loading
                        ? "Loading users…"
                        : `${visibleUsers.length} of ${users.length} user${users.length === 1 ? "" : "s"} shown · ${users.filter((u) => u.isActive).length} active · ${users.filter((u) => !u.isActive).length} inactive`}
                    </span>
                  }
                  className="pb-0"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search users..."
                  aria-label="Search users"
                  className="h-8 w-48 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50"
                />
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  aria-label="Filter users by role"
                  className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus:border-primary/50"
                >
                  <option value="all">All roles</option>
                  {["admin", "risk_approver", "trader", "analyst", "viewer"].map((role) => (
                    <option key={role} value={role}>{role.replace("_", " ")}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter users by status"
                  className="h-8 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus:border-primary/50"
                >
                  <option value="all">All status</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
                {(roleFilter !== "all" || statusFilter !== "all" || search.trim()) && (
                  <button
                    type="button"
                    onClick={() => { setRoleFilter("all"); setStatusFilter("all"); setSearch(""); }}
                    className="text-meta text-primary hover:underline"
                  >
                    Clear filters
                  </button>
                )}
                <Button size="sm" onClick={() => setShowNew(!showNew)}>+ Add User</Button>
              </div>
            </div>

            {showNew && (
              <SlideUp className="space-y-2 rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3">
                <p className="text-sm font-semibold text-foreground">Create user</p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-4">
                  <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Name" aria-label="New user name" aria-invalid={!nameValid} autoComplete="off" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <input value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="Email" type="email" aria-label="New user email" aria-invalid={!emailValid || duplicateEmail} autoComplete="off" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <input value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} type="password" placeholder="Password (min 8 characters)" aria-label="New user password" aria-invalid={!passwordValid} autoComplete="new-password" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <div className="flex gap-2">
                    <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))} aria-label="Role" className="h-8 flex-1 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none">
                      <option value="viewer">Viewer</option><option value="analyst">Analyst</option><option value="trader">Trader</option><option value="risk_approver">Risk Approver</option><option value="admin">Admin</option>
                    </select>
                    <input value={form.desk} onChange={(e) => setForm((p) => ({ ...p, desk: e.target.value }))} placeholder="Desk" aria-label="Desk" className="h-8 flex-1 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  </div>
                </div>
                <div className="space-y-1 text-meta">
                  {!nameValid ? <p className="text-destructive">Name is required.</p> : null}
                  {!emailValid ? <p className="text-destructive">Enter a valid email address.</p> : null}
                  {duplicateEmail ? <p className="text-destructive">A user with this email already exists.</p> : null}
                  {!passwordValid ? <p className="text-destructive">Password must be at least 8 characters.</p> : null}
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
                  <Button
                    size="sm"
                    onClick={handleCreate}
                    disabled={!canCreate}
                    title={!canCreate ? "Fix the highlighted fields before creating the user" : "Create the user account"}
                  >
                    Create
                  </Button>
                </div>
              </SlideUp>
            )}

            <div className="management-split" data-testid="admin-users-split">
              <Card className="overflow-hidden p-0" data-zone="table">
                <DataTable
                  tableId="admin-users"
                  rows={visibleUsers}
                  loading={loading}
                  rowKey={(u) => u.id}
                  caption="Platform users"
                  fillViewport
                  stickyFirstColumn
                  onRowClick={(u) => setSelectedId(u.id)}
                  rowClassName={(u) => (selectedUser?.id === u.id ? "bg-muted/30" : "")}
                  empty={
                    <EmptyState
                      title="No users found"
                      description="Try a different search, or add the first user."
                    />
                  }
                  columns={[
                    {
                      key: "name",
                      header: "Name",
                      sortable: true,
                      sortValue: (u) => u.name,
                      render: (u) => (
                        <div className="min-w-0">
                          <div className="font-medium text-foreground">{u.name}</div>
                          <div className="text-muted-foreground">{u.email}</div>
                        </div>
                      ),
                    },
                    {
                      key: "role",
                      header: "Role",
                      sortable: true,
                      sortValue: (u) => u.role,
                      render: (u) => (
                        <Badge variant={u.role === "admin" ? "accent" : u.role === "trader" ? "info" : "neutral"} size="sm">
                          {u.role}
                        </Badge>
                      ),
                    },
                    {
                      key: "desk",
                      header: "Desk",
                      sortable: true,
                      sortValue: (u) => u.desk,
                      render: (u) => <span className="text-muted-foreground">{u.desk}</span>,
                    },
                    {
                      key: "active",
                      header: "Status",
                      sortable: true,
                      sortValue: (u) => (u.isActive ? 1 : 0),
                      render: (u) => (
                        <Badge variant={u.isActive ? "success" : "neutral"} size="sm">
                          {u.isActive ? "Active" : "Inactive"}
                        </Badge>
                      ),
                    },
                    {
                      key: "created",
                      header: "Created",
                      sortable: true,
                      sortValue: (u) => u.createdAt ?? "",
                      render: (u) => (
                        <span className="text-muted-foreground">
                          {u.createdAt ? formatCompactDateTime(u.createdAt) : "—"}
                        </span>
                      ),
                    },
                    {
                      key: "actions",
                      header: "",
                      render: (u) => (
                        <div className="flex justify-end">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(u.id);
                            }}
                            aria-label={`Delete user ${u.name}`}
                            title="Delete user"
                          >
                            Delete
                          </Button>
                        </div>
                      ),
                    },
                  ]}
                />
              </Card>

              <Card
                className="management-rail p-4"
                data-zone="detail"
                data-testid="admin-user-detail"
                aria-label="User details"
              >
                {selectedUser ? (
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                        Selected user
                      </p>
                      <h2 className="mt-1 text-base font-semibold text-foreground">{selectedUser.name}</h2>
                      <p className="text-xs text-muted-foreground">{selectedUser.email}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant={selectedUser.role === "admin" ? "accent" : selectedUser.role === "trader" ? "info" : "neutral"} size="sm">
                          {selectedUser.role}
                        </Badge>
                        <Badge variant={selectedUser.isActive ? "success" : "neutral"} size="sm">
                          {selectedUser.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>

                    <dl className="space-y-2 text-sm">
                      <div>
                        <dt className="text-muted-foreground">Desk</dt>
                        <dd className="mt-0.5 text-foreground">{selectedUser.desk || "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">User ID</dt>
                        <dd className="mt-0.5 break-all font-mono text-foreground">{selectedUser.id}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Created</dt>
                        <dd className="mt-0.5 text-foreground">
                          {selectedUser.createdAt ? formatCompactDateTime(selectedUser.createdAt) : "—"}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggleActive(selectedUser)}
                        title={selectedUser.isActive ? "Block sign-in without deleting history" : "Restore sign-in access"}
                      >
                        {selectedUser.isActive ? "Deactivate user" : "Activate user"}
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => setDeleteTarget(selectedUser.id)}
                        title="Permanent — prefer Deactivate user if you may need to restore access"
                      >
                        Delete user
                      </Button>
                    </div>
                    <p className="text-meta text-muted-foreground">
                      Prefer deactivation when the account may be needed again. Deletion is permanent; role changes take effect on the user&apos;s next authenticated request.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Select a user from the table to view account details and available actions.
                  </p>
                )}
              </Card>
            </div>
          </div>
        </AnimatedPage>
      </AppShell>
      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => { if (deleteTarget) handleDelete(deleteTarget); }}
        title="Delete User"
        message="Delete this user account permanently? This cannot be undone and removes the account from future sign-ins. Consider deactivating instead if you may need the account later."
      />
    </>
  );
}
