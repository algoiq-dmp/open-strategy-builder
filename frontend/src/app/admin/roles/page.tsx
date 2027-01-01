"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { Badge, Button, Card, ConfirmDialog, useToast } from "@/components/ui";
import { AnimatedPage } from "@/components/ui/animated-page";
import { SlideUp } from "@/components/ui/css-animations";
import { listRoles, createRole, updateRole, deleteRole, AdminRole } from "@/api/admin";
import { PageHeader } from "@/components/layout";

const ALL_PERMISSIONS = [
  "strategies:read", "strategies:write", "strategies:delete",
  "strategies:deploy",
  "templates:read", "templates:write",
  "library:read", "library:write",
  "adjustments:read", "adjustments:write",
  "compiler:read", "compiler:write",
  "knowledge:read", "knowledge:write",
  "users:read", "users:write",
  "roles:read", "roles:write",
  "settings:read", "settings:write",
  "audit:read",
];

export default function AdminRolesPage() {
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", displayName: "", description: "", level: 0, permissions: [] as string[] });
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const { addToast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const data = await listRoles();
      if (data) setRoles(data);
    } catch {
      addToast({ title: "Error", message: "Failed to load roles", type: "error" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedId) ?? roles[0] ?? null,
    [roles, selectedId],
  );

  const handleCreate = async () => {
    if (!form.name || !form.displayName) return;
    try {
      const role = await createRole(form);
      if (role) {
        setRoles((prev) => [...prev, role]);
        setSelectedId(role.id);
        resetForm();
        setShowNew(false);
        addToast({ title: "Success", message: "Role created", type: "success" });
      }
    } catch { addToast({ title: "Error", message: "Failed to create role", type: "error" }); }
  };

  const handleUpdate = async (id: string) => {
    try {
      const updated = await updateRole(id, { displayName: form.displayName, description: form.description, level: form.level, permissions: form.permissions });
      if (updated) {
        setRoles((prev) => prev.map((r) => r.id === id ? updated : r));
        resetForm();
        setEditId(null);
        addToast({ title: "Success", message: "Role updated", type: "success" });
      }
    } catch { addToast({ title: "Error", message: "Failed to update role", type: "error" }); }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteRole(id);
      setRoles((prev) => prev.filter((r) => r.id !== id));
      if (selectedId === id) setSelectedId(null);
      addToast({ title: "Deleted", message: "Role removed", type: "success" });
    } catch { addToast({ title: "Error", message: "Failed to delete role", type: "error" }); }
    setDeleteTarget(null);
  };

  const resetForm = () => setForm({ name: "", displayName: "", description: "", level: 0, permissions: [] });

  const startEdit = (role: AdminRole) => {
    setEditId(role.id);
    setSelectedId(role.id);
    setForm({ name: role.name, displayName: role.displayName, description: role.description || "", level: role.level, permissions: role.permissions });
    setShowNew(false);
  };

  const closeForm = () => {
    setShowNew(false);
    setEditId(null);
  };

  const togglePermission = (perm: string) => {
    setForm((p) => ({ ...p, permissions: p.permissions.includes(perm) ? p.permissions.filter((x) => x !== perm) : [...p.permissions, perm] }));
  };

  const formOpen = showNew || Boolean(editId);

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="w-full space-y-4" data-testid="admin-roles-layout">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <PageHeader helpTopic="role-management" title="Role Management" className="pb-0" />
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {loading ? "Loading roles…" : `${roles.length} role${roles.length === 1 ? "" : "s"}`}
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  resetForm();
                  setShowNew(!showNew);
                  setEditId(null);
                }}
              >
                + Add Role
              </Button>
            </div>

            <div className="management-split" data-testid="admin-roles-split">
              <div className="min-w-0" data-zone="list">
                {loading ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-muted/50" />)}
                  </div>
                ) : roles.length === 0 ? (
                  <Card className="border-dashed p-10 text-center">
                    <p className="text-xs text-muted-foreground">No roles defined.</p>
                  </Card>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-2">
                    {roles.map((role) => (
                      <Card
                        key={role.id}
                        onClick={() => setSelectedId(role.id)}
                        className={`cursor-pointer p-4 transition-colors hover:border-primary/50 ${
                          selectedRole?.id === role.id ? "border-primary/60 bg-primary/5" : ""
                        }`}
                        data-testid="admin-role-card"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-foreground">{role.displayName}</h3>
                              <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{role.name}</span>
                              {role.isSystem && <Badge variant="accent" size="sm">System</Badge>}
                            </div>
                            {role.description && <p className="mt-1 text-xs text-muted-foreground">{role.description}</p>}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={(e) => { e.stopPropagation(); startEdit(role); }}
                              aria-label={`Edit role ${role.displayName}`}
                            >
                              Edit
                            </Button>
                            {!role.isSystem && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => { e.stopPropagation(); setDeleteTarget(role.id); }}
                                aria-label={`Delete role ${role.displayName}`}
                              >
                                Delete
                              </Button>
                            )}
                          </div>
                        </div>
                        <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span>Level {role.level}</span>
                          <span className="h-1 w-1 rounded-full bg-border" />
                          <span>{role.permissions.length} permissions</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-0.5">
                          {role.permissions.slice(0, 8).map((perm) => (
                            <span key={perm} className="rounded-full bg-muted/50 px-1.5 py-0.5 text-xs text-muted-foreground">{perm}</span>
                          ))}
                          {role.permissions.length > 8 && (
                            <span className="px-1.5 py-0.5 text-xs text-muted-foreground">+{role.permissions.length - 8} more</span>
                          )}
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>

              <Card
                className="management-rail p-4"
                data-zone="detail"
                data-testid="admin-role-detail"
                aria-label="Role details"
              >
                {formOpen ? (
                  <SlideUp className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {editId ? "Edit role" : "Create role"}
                      </p>
                      <Button size="sm" variant="ghost" onClick={closeForm}>Close</Button>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {!editId && (
                        <input
                          value={form.name}
                          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                          placeholder="Role name (snake_case)"
                          className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-xs outline-none focus:border-primary/50"
                        />
                      )}
                      <input
                        value={form.displayName}
                        onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                        placeholder="Display name"
                        className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-xs outline-none focus:border-primary/50"
                      />
                      <input
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        placeholder="Description"
                        className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-xs outline-none focus:border-primary/50 sm:col-span-2"
                      />
                      <div className="flex items-center gap-1.5">
                        <label className="text-xs text-muted-foreground" htmlFor="role-level">Level:</label>
                        <input
                          id="role-level"
                          type="number"
                          value={form.level}
                          onChange={(e) => setForm((p) => ({ ...p, level: parseInt(e.target.value) || 0 }))}
                          min={0}
                          max={100}
                          className="h-8 w-20 rounded-md border border-border/50 bg-background px-2.5 text-xs outline-none focus:border-primary/50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-muted-foreground">Permissions:</label>
                      <div className="flex flex-wrap gap-1">
                        {ALL_PERMISSIONS.map((perm) => (
                          <button
                            key={perm}
                            type="button"
                            onClick={() => togglePermission(perm)}
                            className={`rounded-full px-1.5 py-0.5 text-xs font-medium transition-colors ${
                              form.permissions.includes(perm)
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {perm}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" onClick={closeForm}>Cancel</Button>
                      <Button
                        size="sm"
                        onClick={() => (editId ? void handleUpdate(editId) : void handleCreate())}
                        disabled={!form.displayName || (!editId && !form.name)}
                      >
                        {editId ? "Update" : "Create"}
                      </Button>
                    </div>
                  </SlideUp>
                ) : selectedRole ? (
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Selected role
                      </p>
                      <h2 className="mt-1 text-base font-semibold text-foreground">{selectedRole.displayName}</h2>
                      <p className="font-mono text-xs text-muted-foreground">{selectedRole.name}</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Badge variant="outline" size="sm">Level {selectedRole.level}</Badge>
                        <Badge variant="outline" size="sm">{selectedRole.permissions.length} permissions</Badge>
                        {selectedRole.isSystem && <Badge variant="accent" size="sm">System</Badge>}
                      </div>
                    </div>
                    {selectedRole.description && (
                      <p className="text-xs leading-5 text-muted-foreground">{selectedRole.description}</p>
                    )}
                    <div>
                      <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Permissions
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {selectedRole.permissions.map((perm) => (
                          <span key={perm} className="rounded-full bg-muted/50 px-1.5 py-0.5 text-xs text-muted-foreground">
                            {perm}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => startEdit(selectedRole)}>
                        Edit role
                      </Button>
                      {!selectedRole.isSystem && (
                        <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(selectedRole.id)}>
                          Delete role
                        </Button>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Select a role to inspect its permissions, or use + Add Role to create one.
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
        title="Delete Role"
        message="Are you sure you want to delete this role? This action cannot be undone."
      />
    </>
  );
}
