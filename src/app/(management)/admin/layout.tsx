import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { requireAdminPage } from "@/lib/admin-page";
import { AdminShell } from "@/components/admin/admin-shell";
import { signOut } from "@/server/auth";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const [actor, cookieStore] = await Promise.all([requireAdminPage("workspace", "/admin"), cookies()]);

  async function logout() {
    "use server";
    await signOut({ redirectTo: "/" });
  }

  return (
    <NextIntlClientProvider>
      <AdminShell
        actor={actor}
        defaultOpen={cookieStore.get("sidebar_state")?.value !== "false"}
        defaultDark={cookieStore.get("chinish-admin-theme")?.value === "dark"}
        logout={logout}
      >
        {children}
      </AdminShell>
    </NextIntlClientProvider>
  );
}
