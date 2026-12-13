"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  BookOpen, ClipboardList, CloudDownload, FileCheck2, Gamepad2, Languages,
  LayoutDashboard, ListChecks, LogOut, MessageSquareText, Moon, Settings2, Shield,
  ShoppingBag, Smartphone, Sun, Trophy, UserRound, UsersRound, X,
} from "lucide-react";
import { adminModules, adminSections, type AdminModule } from "@/lib/admin-modules";
import { hasPermission, type AdminRole } from "@/lib/admin-permissions";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/locales";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "./ui/breadcrumb";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarInset, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "./ui/sidebar";

const icons = {
  overview: LayoutDashboard, users: UsersRound, community: MessageSquareText, dictionary: BookOpen,
  imports: CloudDownload, learning: ListChecks, games: Gamepad2, exams: FileCheck2,
  android: Smartphone, leaderboard: Trophy, audit: ClipboardList, settings: Settings2, paid: ShoppingBag,
};

function AdminSidebar({ modules, current, home }: { modules: AdminModule[]; current: AdminModule; home: string }) {
  const t = useTranslations("admin");
  const { setOpenMobile, isMobile } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-0 border-b p-2">
        <SidebarMenu>
          <SidebarMenuItem className="flex items-center">
            <SidebarMenuButton size="lg" asChild tooltip={t("workspace")}>
              <Link href={home} prefetch={false} onClick={() => setOpenMobile(false)}>
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Shield className="size-4" /></span>
                <span className="grid min-w-0 leading-tight"><strong>{t("brand")}</strong><span className="truncate text-xs text-muted-foreground">{t("workspace")}</span></span>
              </Link>
            </SidebarMenuButton>
            {isMobile && <Button variant="ghost" size="icon" aria-label={t("close")} onClick={() => setOpenMobile(false)}><X /></Button>}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label={t("navigation")}>
          {adminSections.map((section) => {
            const items = modules.filter((module) => module.section === section);
            if (!items.length) return null;
            return (
              <SidebarGroup key={section}>
                {section !== "overview" && <SidebarGroupLabel>{t(`sections.${section}`)}</SidebarGroupLabel>}
                <SidebarMenu>
                  {items.map((module) => {
                    const Icon = icons[module.id];
                    return (
                      <SidebarMenuItem key={module.id}>
                        <SidebarMenuButton asChild tooltip={t(`modules.${module.id}`)} isActive={module.id === current.id}>
                          <Link href={module.path} prefetch={false} onClick={() => setOpenMobile(false)} aria-current={module.id === current.id ? "page" : undefined}>
                            <Icon aria-hidden />
                            <span>{t(`modules.${module.id}`)}</span>
                            {module.id === "paid" && <Badge variant="secondary" aria-disabled className="ml-auto">{t("soon")}</Badge>}
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}

function AdminLocale() {
  const t = useTranslations("admin");
  const locale = useLocale();
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={t("language")}><Languages /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={locale} onValueChange={(value) => {
          document.cookie = `${LOCALE_COOKIE}=${value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}>
          {LOCALES.map((value) => <DropdownMenuRadioItem key={value} value={value}>{t(`localeNames.${value}`)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AdminShell({ actor, defaultOpen, defaultDark, logout, children }: {
  actor: { name: string | null; email: string; role: AdminRole };
  defaultOpen: boolean;
  defaultDark: boolean;
  logout: () => Promise<void>;
  children: React.ReactNode;
}) {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const [dark, setDark] = useState(defaultDark);
  const modules = adminModules.filter((module) => hasPermission(actor.role, module.id));
  const current = modules.find((module) => module.path === pathname || (module.id !== "overview" && pathname.startsWith(module.path + "/"))) ?? modules[0]!;
  const home = modules[0]!.path;
  const setTheme = () => {
    document.cookie = `chinish-admin-theme=${dark ? "light" : "dark"}; path=/admin; max-age=31536000; samesite=lax`;
    setDark(!dark);
  };

  return (
    <div data-admin data-theme={dark ? "dark" : "light"}>
      <SidebarProvider defaultOpen={defaultOpen}>
        <AdminSidebar modules={modules} current={current} home={home} />
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-20 flex min-h-15 items-center gap-2 border-b bg-card px-3 sm:px-6">
            <SidebarTrigger className="size-10 shrink-0" />
            <Breadcrumb aria-label={t("breadcrumb")} className="min-w-0">
              <BreadcrumbList className="flex-nowrap">
                <BreadcrumbItem className="hidden sm:inline-flex"><BreadcrumbLink asChild><Link href={home}>{t("workspace")}</Link></BreadcrumbLink></BreadcrumbItem>
                <BreadcrumbSeparator className="hidden sm:block" />
                <BreadcrumbItem className="min-w-0"><BreadcrumbPage className="truncate">{t(`modules.${current.id}`)}</BreadcrumbPage></BreadcrumbItem>
              </BreadcrumbList>
            </Breadcrumb>
            <div className="ml-auto flex shrink-0 items-center">
              <AdminLocale />
              <Button size="icon" variant="ghost" onClick={setTheme} aria-label={t(dark ? "lightTheme" : "darkTheme")} aria-pressed={dark}>
                {dark ? <Sun /> : <Moon />}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={t("accountMenu")}><UserRound /></Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel className="max-w-60 truncate">{actor.name || actor.email}</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild><Link href="/">{t("backToSite")}</Link></DropdownMenuItem>
                  <DropdownMenuItem asChild><Link href="/profile">{t("profile")}</Link></DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <form action={logout}><DropdownMenuItem asChild><button type="submit" className="w-full"><LogOut />{t("signOut")}</button></DropdownMenuItem></form>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
