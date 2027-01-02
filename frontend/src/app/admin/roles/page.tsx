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

const PERMISSION_MODULES: Array<{ key: string; label: string; description: string }> = [
  { key: "strategies", label: "Strategies", description: "Read, create/update, deploy or delete saved strategies." },
  { key: "templates", label: "Templates", description: "Read or configure reusable risk/rule templates." },
  { key: "library", label: "Library", description: "Read or write the strategy library catalogue." },
  { key: "adjustments", label: "Adjustments", description: "Read or author adjustment templates." },
  { key: "compiler", label: "Compiler", description: "Use compiler sessions and knowledge tooling." },
  { key: "knowledge", label: "Knowledge base", description: "Read or write knowledge base entries." },
  { key: "users", label: "Users", description: "View or manage user accounts." },
  { key: "roles", label: "Roles", description: "View or modify role permissions." },
  { key: "settings", label: "Settings", description: "Read or change platform settings." },
  { key: "audit", label: "Audit", description: "Read audit history." },
];

const EMPTY_FORM = { name: "", displayName: "", description: "", level: 0, permissions: [] as string[] };

export default function AdminRolesPage() {
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [originalForm, setOriginalForm] = useState(EMPTY_FORM);
  const [permQuery, setPermQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const { addToast } = useToast();

  const formDirty = showNew
    ? Boolean(form.name || form.displayName || form.description || form.permissions.length)
    : editId
      ? JSON.stringify(form) !== JSON.stringify(originalForm)
      : false;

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
    const target = roles.find((r) => r.id === id);
    if (target?.isSystem) {
      addToast({ title: "Protected system role", message: "System roles cannot be deleted.", type: "error" });
      setDeleteTarget(null);
      return;
    }
    try {
      await deleteRole(id);
      setRoles((prev) => prev.filter((r) => r.id !== id));
      if (selectedId === id) setSelectedId(null);
      addToast({ title: "Deleted", message: "Role removed", type: "success" });
    } catch { addToast({ title: "Error", message: "Failed to delete role", type: "error" }); }
    setDeleteTarget(null);
  };

  const resetForm = () => setForm(EMPTY_FORM);
  const closeForm = () => { setShowNew(false); setEditId(null); };

  const startEdit = (role: AdminRole) => {
    const next = { name: role.name, displayName: role.displayName, description: role.description || "", level: role.level, permissions: [...role.permissions] };
    setEditId(role.id);
    setSelectedId(role.id);
    setForm(next);
    setOriginalForm(next);
    setPermQuery("");
    setShowNew(false);
  };

  const togglePermission = (perm: string) => {
    setForm((p) => ({ ...p, permissions: p.permissions.includes(perm) ? p.permissions.filter((x) => x !== perm) : [...p.permissions, perm] }));
  };

  const setGroupPermissions = (moduleKey: string, checked: boolean) => {
    const groupPerms = ALL_PERMISSIONS.filter((perm) => perm.startsWith(`${moduleKey}:`));
    setForm((p) => {
      const rest = p.permissions.filter((perm) => !groupPerms.includes(perm));
      return { ...p, permissions: checked ? [...rest, ...groupPerms] : rest };
    });
  };

  const filteredPermissions = useMemo(
    () =>
      ALL_PERMISSIONS.filter((perm) =>
        !permQuery.trim() || perm.toLowerCase().includes(permQuery.trim().toLowerCase()),
      ),
    [permQuery],
  );

  const formOpen = showNew || Boolean(editId);

  return (
    <>
      <AppShell>
        <AnimatedPage>
          <div className="w-full space-y-4" data-testid="admin-roles-layout">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <PageHeader
                  helpTopic="role-management"
                  title="Role Management"
                  subtitle="Roles group permission flags that are bound to user accounts on the server. System roles are protected from deletion; edit them carefully and review the permission diff before saving. Changes take effect for affected users on their next authenticated request."
                  meta={
                    <span>
                      {loading ? "Loading roles…" : `${roles.length} role${roles.length === 1 ? "" : "s"} · ${roles.filter((r) => r.isSystem).length} system protected`}
                    </span>
                  }
                  className="pb-0"
                />
              </div>
              <Button
                size="sm"
                onClick={() => {
                  resetForm();
                  setOriginalForm(EMPTY_FORM);
                  setShowNew(!showNew);
                  setEditId(null);
                  setPermQuery("");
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
                      <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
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
                          className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50"
                        />
                      )}
                      <input
                        value={form.displayName}
                        onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                        placeholder="Display name"
                        className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50"
                      />
                      <input
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        placeholder="Description"
                        className="h-8 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50 sm:col-span-2"
                      />
                      <div className="flex items-center gap-1.5">
                        <label className="text-sm text-muted-foreground" htmlFor="role-level">Level:</label>
                        <input
                          id="role-level"
                          type="number"
                          value={form.level}
                          onChange={(e) => setForm((p) => ({ ...p, level: parseInt(e.target.value) || 0 }))}
                          min={0}
                          max={100}
                          className="h-8 w-20 rounded-md border border-border/50 bg-background px-2.5 text-sm outline-none focus:border-primary/50"
                        />
                      </div>
                    </div>
                    {editId && roles.find((r) => r.id === editId)?.isSystem ? (
                      <p className="rounded-md border border-accent/30 bg-accent/5 px-2 py-1.5 text-meta text-muted-foreground">
                        System role: deletion is disabled. Review permission changes carefully before saving.
                      </p>
                    ) : null}
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-sm text-muted-foreground" htmlFor="role-perm-search">
                          Permissions ({form.permissions.length} selected):
                        </label>
                        <input
                          id="role-perm-search"
                          value={permQuery}
                          onChange={(e) => setPermQuery(e.target.value)}
                          placeholder="Filter permissions…"
                          className="h-7 w-40 rounded-md border border-border/50 bg-background px-2 text-sm outline-none focus:border-primary/50"
                        />
                      </div>
                      <div className="space-y-2">
                        {PERMISSION_MODULES.map((module) => {
                          const groupPerms = ALL_PERMISSIONS.filter((perm) => perm.startsWith(`${module.key}:`));
                          const visibleGroupPerms = groupPerms.filter((perm) => filteredPermissions.includes(perm));
                          if (visibleGroupPerms.length === 0) return null;
                          const selectedCount = groupPerms.filter((perm) => form.permissions.includes(perm)).length;
                          const allSelected = selectedCount === groupPerms.length;
                          return (
                            <div key={module.key} className="rounded-md border border-border/50 p-2" title={module.description}>
                              <div className="mb-1 flex flex-wrap items-center gap-2">
                                <span className="text-meta font-semibold uppercase tracking-wide text-foreground">
                                  {module.label}
                                </span>
                                <span className="font-mono text-meta text-muted-foreground">
                                  {selectedCount}/{groupPerms.length}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setGroupPermissions(module.key, true)}
                                  className="text-meta text-primary hover:underline"
                                >
                                  All
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setGroupPermissions(module.key, false)}
                                  className="text-meta text-muted-foreground hover:text-foreground hover:underline"
                                >
                                  None
                                </button>
                                {allSelected ? <Badge variant="success" size="sm">All on</Badge> : null}
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {visibleGroupPerms.map((perm) => (
                                  <button
                                    key={perm}
                                    type="button"
                                    onClick={() => togglePermission(perm)}
                                    title={module.description}
                                    aria-pressed={form.permissions.includes(perm)}
                                    className={`rounded-full px-1.5 py-0.5 text-sm font-medium transition-colors ${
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
                          );
                        })}
                        {filteredPermissions.length === 0 ? (
                          <p className="text-meta text-muted-foreground">No permissions match “{permQuery}”.</p>
                        ) : null}
                      </div>
                    </div>
                    <div className="sticky bottom-0 z-[1] -mx-1 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 bg-card/95 px-1 py-2 backdrop-blur">
                      <span className="text-meta text-muted-foreground">
                        {formDirty ? "Unsaved changes" : "No changes yet"}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => { setForm(originalForm); setPermQuery(""); }}
                          disabled={!formDirty || showNew}
                          title={showNew ? "Reset fields manually while creating a role" : "Revert unsaved changes"}
                        >
                          Reset
                        </Button>
                        <Button size="sm" variant="outline" onClick={closeForm}>Cancel</Button>
                        <Button
                          size="sm"
                          onClick={() => (editId ? void handleUpdate(editId) : void handleCreate())}
                          disabled={!form.displayName || (!editId && !form.name) || (Boolean(editId) && !formDirty)}
                          title={editId && !formDirty ? "No unsaved changes" : "Save role changes"}
                        >
                          {editId ? "Update" : "Create"}
                        </Button>
                      </div>
                    </div>
                  </SlideUp>
                ) : selectedRole ? (
                  <div className="space-y-4">
                    <div>
                      <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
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
                      <p className="text-sm leading-6 text-muted-foreground">{selectedRole.description}</p>
                    )}
                    <div>
                      <p className="mb-1 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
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
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => startEdit(selectedRole)}>
                        Edit role
                      </Button>
                      {!selectedRole.isSystem ? (
                        <Button size="sm" variant="destructive" onClick={() => setDeleteTarget(selectedRole.id)}>
                          Delete role
                        </Button>
                      ) : (
                        <span className="text-meta text-muted-foreground" title="System roles are protected from deletion">
                          Protected system role — deletion disabled
                        </span>
                      )}
                    </div>
                    <p className="text-meta text-muted-foreground">
                      {selectedRole.isSystem
                        ? "System role: saved with the platform. Edit permissions only with a clear diff and admin awareness."
                        : "Role changes are audited server-side and apply to assigned accounts on their next request."}
                    </p>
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
