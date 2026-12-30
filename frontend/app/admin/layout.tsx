import type { Metadata } from "next";

import { AdminAuthProvider } from "@/components/admin/AdminAuthProvider";

export const metadata: Metadata = {
  title: {
    default: "Mission Control · NewsForge AI",
    template: "%s · NewsForge Mission Control",
  },
  description: "Private editorial operations and agent control for NewsForge AI.",
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
