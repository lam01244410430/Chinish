"use client";

import { ArrowDown, CircleHelp, Ellipsis, LibraryBig, Plus } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster, toast } from "@/components/ui/sonner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const swatches = {
  brand: "bg-brand",
  paper: "bg-ds-paper",
  ink: "bg-ink",
  muted: "bg-ds-muted",
  success: "bg-ds-success",
  warning: "bg-ds-warning",
  destructive: "bg-ds-destructive",
};
const variants = ["primary", "secondary", "outline", "ghost", "destructive", "link"] as const;
const sizes = ["sm", "md", "lg", "icon"] as const;
const badges = ["brand", "muted", "success", "warning", "destructive", "outline"] as const;
const locales = ["vi", "en", "zh"] as const;
const sides = ["right", "left", "bottom", "top"] as const;

function PreviewCard({ id, section, title, intro, children }: { id?: string; section: string; title: string; intro: string; children: ReactNode }) {
  return (
    <Card id={id} className="min-w-0 scroll-mt-32">
      <CardHeader>
        <p className="text-ds-caption font-bold uppercase tracking-wider text-brand-dark">{section}</p>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{intro}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">{children}</CardContent>
    </Card>
  );
}

export function DesignSystemPreview() {
  const t = useTranslations("designSystem");
  const [pinned, setPinned] = useState(false);

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <div className="space-y-5">
          <div className="relative isolate overflow-hidden rounded-ds-panel border border-ds-line bg-ds-paper p-6 shadow-ds-panel sm:p-10">
            <div aria-hidden className="pointer-events-none absolute -end-16 -top-32 -z-10 size-96 rounded-full bg-brand-soft opacity-80" />
            <div aria-hidden className="pointer-events-none absolute -end-20 -top-24 -z-10 size-96 rounded-full border border-brand/20" />
            <div className="max-w-xl space-y-4">
              <p className="text-ds-caption font-bold uppercase tracking-widest text-brand-dark">{t("eyebrow")}</p>
              <h1 className="text-ds-display font-extrabold tracking-tight text-ink sm:text-5xl">{t("title")}</h1>
              <p className="text-ds-body text-ds-muted">{t("intro")}</p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button asChild>
                  <motion.a href="#primitives" whileTap={{ scale: 0.98 }}><ArrowDown className="size-4" aria-hidden />{t("explore")}</motion.a>
                </Button>
                <Badge variant="outline">{t("preview")}</Badge>
              </div>
            </div>
          </div>

          <PreviewCard section={t("tokens")} title={t("palette")} intro={t("paletteDescription")}>
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-7">
              {(Object.keys(swatches) as Array<keyof typeof swatches>).map((color) => (
                <li key={color} className="min-w-0 text-ds-caption font-semibold text-ds-muted">
                  <div aria-hidden className={`mb-1 h-9 rounded-ds-control border border-ds-line ${swatches[color]}`} />
                  {t(`colors.${color}`)}
                </li>
              ))}
            </ul>
          </PreviewCard>

          <div className="grid items-start gap-5 md:grid-cols-2">
            <PreviewCard id="primitives" section={t("actions")} title={t("buttons")} intro={t("buttonsDescription")}>
              <div className="flex flex-wrap items-center gap-2">
                {variants.map((variant) => <Button key={variant} variant={variant}>{t(`buttonVariants.${variant}`)}</Button>)}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {sizes.map((size) => (
                  <Button key={size} size={size} variant="secondary" aria-label={size === "icon" ? t("buttonSizes.icon") : undefined}>
                    {size === "icon" ? <Plus className="size-5" aria-hidden /> : t(`buttonSizes.${size}`)}
                  </Button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button loading>{t("loading")}</Button>
                <Button variant="outline" disabled>{t("disabled")}</Button>
              </div>
              <Separator />
              <div className="flex flex-wrap gap-2">
                {badges.map((variant) => <Badge key={variant} variant={variant}>{t(`badgeVariants.${variant}`)}</Badge>)}
              </div>
            </PreviewCard>

            <PreviewCard section={t("forms")} title={t("fields")} intro={t("fieldsDescription")}>
              <label className="grid gap-1 text-sm font-semibold">
                {t("email")}<Input type="email" placeholder={t("emailPlaceholder")} />
              </label>
              <label className="grid gap-1 text-sm font-semibold">
                {t("notes")}<Textarea placeholder={t("notesPlaceholder")} />
              </label>
              <div className="grid gap-1">
                <label htmlFor="preview-language" className="text-sm font-semibold">{t("language")}</label>
                <Select>
                  <SelectTrigger id="preview-language"><SelectValue placeholder={t("languagePlaceholder")} /></SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>{t("languages")}</SelectLabel>
                      {locales.map((locale) => <SelectItem key={locale} value={locale}>{t(`languageOptions.${locale}`)}</SelectItem>)}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="preview-reminders" className="text-sm font-semibold">{t("reminders")}</label>
                <Switch id="preview-reminders" defaultChecked />
              </div>
              <Input aria-label={t("invalid")} aria-invalid defaultValue={t("invalid")} />
              <Input aria-label={t("disabled")} disabled placeholder={t("disabled")} />
            </PreviewCard>

            <PreviewCard section={t("navigation")} title={t("menuTabs")} intro={t("menuTabsDescription")}>
              <Tabs defaultValue="overview">
                <TabsList aria-label={t("menuTabs")}>
                  <TabsTrigger value="overview">{t("overview")}</TabsTrigger>
                  <TabsTrigger value="details">{t("details")}</TabsTrigger>
                  <TabsTrigger value="disabled" disabled>{t("disabled")}</TabsTrigger>
                </TabsList>
                <TabsContent value="overview" className="text-sm text-ds-muted">{t("overviewBody")}</TabsContent>
                <TabsContent value="details" className="text-sm text-ds-muted">{t("detailsBody")}</TabsContent>
              </Tabs>
              <Separator />
              <div className="flex flex-wrap gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline"><Ellipsis className="size-4" aria-hidden />{t("menu")}</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuLabel>{t("menuLabel")}</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={() => toast(t("defaultToast"))}>{t("copy")}</DropdownMenuItem>
                    <DropdownMenuCheckboxItem checked={pinned} onCheckedChange={setPinned}>{t("pin")}</DropdownMenuCheckboxItem>
                    <DropdownMenuItem disabled>{t("disabled")}</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => toast.warning(t("warningToast"))}>{t("remove")}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label={t("info")}><CircleHelp className="size-5" aria-hidden /></Button>
                  </TooltipTrigger>
                  <TooltipContent>{t("tooltip")}</TooltipContent>
                </Tooltip>
              </div>
            </PreviewCard>

            <PreviewCard section={t("overlays")} title={t("dialogSheet")} intro={t("dialogSheetDescription")}>
              <div className="flex flex-wrap gap-2">
                <Dialog>
                  <DialogTrigger asChild><Button>{t("openDialog")}</Button></DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>{t("dialogTitle")}</DialogTitle>
                      <DialogDescription>{t("dialogBody")}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter>
                      <DialogClose asChild><Button variant="secondary">{t("close")}</Button></DialogClose>
                      <DialogClose asChild><Button onClick={() => toast.success(t("successToast"))}>{t("confirm")}</Button></DialogClose>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                {sides.map((side) => (
                  <Sheet key={side}>
                    <SheetTrigger asChild><Button variant="outline" aria-label={`${t("openSheet")} · ${t(`sides.${side}`)}`}>{t(`sides.${side}`)}</Button></SheetTrigger>
                    <SheetContent side={side}>
                      <SheetHeader>
                        <SheetTitle>{t("sheetTitle")}</SheetTitle>
                        <SheetDescription>{t("sheetBody")}</SheetDescription>
                      </SheetHeader>
                      <SheetFooter><SheetClose asChild><Button variant="secondary">{t("close")}</Button></SheetClose></SheetFooter>
                    </SheetContent>
                  </Sheet>
                ))}
              </div>
            </PreviewCard>

            <PreviewCard section={t("feedback")} title={t("status")} intro={t("statusDescription")}>
              <div className="grid gap-2">
                <span id="preview-progress" className="text-sm font-semibold">{t("progress")}</span>
                <Progress value={68} aria-labelledby="preview-progress" />
                <Progress aria-label={t("indeterminate")} />
              </div>
              <Separator />
              <div className="grid gap-2" role="status" aria-label={t("skeleton")}>
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-1/2" />
              </div>
              <Separator />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => toast(t("defaultToast"), { closeButton: true })}>{t("toast")}</Button>
                <Button variant="outline" onClick={() => toast.info(t("toastDescription"))}>{t("infoToast")}</Button>
                <Button variant="secondary" onClick={() => toast.success(t("successToast"), { description: t("toastDescription") })}>{t("badgeVariants.success")}</Button>
                <Button variant="secondary" onClick={() => toast.warning(t("warningToast"))}>{t("badgeVariants.warning")}</Button>
                <Button variant="destructive" onClick={() => toast.error(t("errorToast"))}>{t("badgeVariants.destructive")}</Button>
              </div>
            </PreviewCard>

            <PreviewCard section={t("composition")} title={t("cardEmpty")} intro={t("cardEmptyDescription")}>
              <Card>
                <CardHeader>
                  <CardTitle>{t("reading")}</CardTitle>
                  <CardDescription>{t("readingBody")}</CardDescription>
                </CardHeader>
                <CardContent>
                  <EmptyState title={t("emptyTitle")} description={t("emptyBody")} icon={<LibraryBig className="size-6" />} action={<Button onClick={() => toast(t("defaultToast"))}><Plus className="size-4" aria-hidden />{t("add")}</Button>} />
                </CardContent>
                <CardFooter className="items-center">
                  <span className="me-2 text-sm font-semibold text-ds-muted">{t("avatars")}</span>
                  <Avatar><AvatarImage src="/brand/chinish/avatar-lantern.svg" alt={t("avatarImage")} /></Avatar>
                  <Avatar><AvatarFallback role="img" aria-label={t("avatarFallback")}><LibraryBig className="size-5" aria-hidden /></AvatarFallback></Avatar>
                </CardFooter>
              </Card>
            </PreviewCard>
          </div>
          <Toaster />
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}
