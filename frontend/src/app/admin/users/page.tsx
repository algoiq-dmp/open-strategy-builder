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
  const { addToast } = useToast();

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
    if (!form.email || !form.name || !form.password) return;
    try {
      const user = await createUser(form);
      if (user) {
        setUsers((prev) => [user, ...prev]);
        setSelectedId(user.id);
        setForm({ email: "", name: "", password: "", role: "viewer", desk: "Default" });
        setShowNew(false);
        addToast({ title: "Success", message: "User created", type: "success" });
      }
    } catch { addToast({ title: "Error", message: "Failed to create user", type: "error" }); }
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
                <PageHeader helpTopic="user-management" title="User Management" className="pb-0" />
                <p className="mt-0.5 text-meta text-muted-foreground">
                  {loading ? "Loading users…" : `${users.length} user${users.length === 1 ? "" : "s"}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search users..."
                  aria-label="Search users"
                  className="h-8 w-48 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50"
                />
                <Button size="sm" onClick={() => setShowNew(!showNew)}>+ Add User</Button>
              </div>
            </div>

            {showNew && (
              <SlideUp className="rounded-lg border border-border/50 bg-[hsl(var(--surface))] p-3 space-y-2">
                <p className="text-sm font-semibold text-foreground">Create user</p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2 2xl:grid-cols-4">
                  <input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Name" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <input value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} placeholder="Email" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <input value={form.password} onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} type="password" placeholder="Password" className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  <div className="flex gap-2">
                    <select value={form.role} onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))} aria-label="Role" className="h-8 flex-1 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none">
                      <option value="viewer">Viewer</option><option value="analyst">Analyst</option><option value="trader">Trader</option><option value="risk_approver">Risk Approver</option><option value="admin">Admin</option>
                    </select>
                    <input value={form.desk} onChange={(e) => setForm((p) => ({ ...p, desk: e.target.value }))} placeholder="Desk" className="h-8 flex-1 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50" />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setShowNew(false)}>Cancel</Button>
                  <Button size="sm" onClick={handleCreate} disabled={!form.email || !form.name || !form.password}>Create</Button>
                </div>
              </SlideUp>
            )}

            <div className="management-split" data-testid="admin-users-split">
              <Card className="overflow-hidden p-0" data-zone="table">
                <DataTable
                  tableId="admin-users"
                  rows={users}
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
                      <Button size="sm" variant="outline" onClick={() => void handleToggleActive(selectedUser)}>
                        {selectedUser.isActive ? "Deactivate user" : "Activate user"}
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(selectedUser.id)}>
                        Delete user
                      </Button>
                    </div>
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
        message="Are you sure you want to delete this user? This action cannot be undone."
      />
    </>
  );
}
