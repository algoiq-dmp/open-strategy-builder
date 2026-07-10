"use client";

import React, { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { PageContainer } from "@/components/layout/page-container";
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
  Label, Switch, Button, Input, Select, Separator,
  AnimatedPage, StaggerContainer, StaggerItem, Breadcrumb, useToast,
} from "@/components/ui";
import { useAuth, RequireRole } from "@/lib/auth-context";

export default function SettingsPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [autoValidate, setAutoValidate] = useState(true);
  const [requireExit, setRequireExit] = useState(true);

  return (
    <>
      <Sidebar /><Topbar />
      <PageContainer>
        <AnimatedPage>
          <div className="space-y-6 max-w-2xl">
            <StaggerContainer>
              <StaggerItem>
                <Breadcrumb items={[{ label: "Settings" }]} />
                <div>
                  <h1 className="text-2xl font-bold">Settings</h1>
                  <p className="text-sm text-muted-foreground mt-1">
                    Logged in as <span className="font-medium text-foreground">{user?.name}</span> ({user?.role})
                  </p>
                </div>
              </StaggerItem>

              <StaggerItem>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">Appearance</CardTitle>
                    <CardDescription>Theme and display preferences</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm">Dark Mode</Label>
                        <p className="text-xs text-muted-foreground">Use dark theme by default</p>
                      </div>
                      <Switch defaultChecked />
                    </div>
                    <Separator />
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm">Compact Mode</Label>
                        <p className="text-xs text-muted-foreground">Reduce spacing for density</p>
                      </div>
                      <Switch />
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>

              <StaggerItem>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-medium">Validation Defaults</CardTitle>
                    <CardDescription>Default validation behavior</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm">Auto-validate on save</Label>
                        <p className="text-xs text-muted-foreground">Run validation when saving strategy</p>
                      </div>
                      <Switch checked={autoValidate} onCheckedChange={setAutoValidate} />
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm">Require exit rules</Label>
                        <p className="text-xs text-muted-foreground">Exit rules must be configured</p>
                      </div>
                      <Switch checked={requireExit} onCheckedChange={setRequireExit} />
                    </div>
                    <div className="pt-2">
                      <Button size="sm" onClick={() => addToast({ type: "success", title: "Settings saved" })}>
                        Save Preferences
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </StaggerItem>

              <RequireRole role="admin">
                <StaggerItem>
                  <Card className="border-yellow-500/20">
                    <CardHeader>
                      <CardTitle className="text-sm font-medium flex items-center gap-2">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-yellow-400"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
                        Admin Settings
                        <span className="text-[10px] text-muted-foreground font-normal">(Admins only)</span>
                      </CardTitle>
                      <CardDescription>Global platform configuration</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm">Allow public templates</Label>
                          <p className="text-xs text-muted-foreground">Share templates across all users</p>
                        </div>
                        <Switch defaultChecked />
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <Label className="text-sm">Audit logging</Label>
                          <p className="text-xs text-muted-foreground">Log all strategy changes</p>
                        </div>
                        <Switch defaultChecked />
                      </div>
                    </CardContent>
                  </Card>
                </StaggerItem>
              </RequireRole>
            </StaggerContainer>
          </div>
        </AnimatedPage>
      </PageContainer>
    </>
  );
}
