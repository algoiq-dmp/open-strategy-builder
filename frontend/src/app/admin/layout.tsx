import type { Metadata } from "next";
import { AdminGuard } from "./admin-guard";

export const metadata: Metadata = {
  title: "Admin — Strategy Factory",
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminGuard>{children}</AdminGuard>;
}
