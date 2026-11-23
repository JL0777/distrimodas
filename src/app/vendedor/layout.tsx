import { redirect } from "next/navigation";
import Image from "next/image";
import { auth } from "@/auth";
import { logout } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { BookmarkCheck, LogOut, ShoppingCart, Sparkles, HandCoins } from "lucide-react";
import Link from "next/link";

export default async function VendedorLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user || session.user.rol !== "vendedor") redirect("/login");

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-white/90 shadow-[0_4px_20px_-18px_rgba(65,35,52,0.4)] backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Image src="/logo-distrimodas.png" alt="Distrimodas Logo" width={60} height={60} className="size-15 object-contain" />
            <div>
              <h1 className="text-sm font-bold tracking-tight sm:text-base">Distrimodas La Sexta</h1>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="size-3 text-primary" /> Terminal de ventas
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            <nav aria-label="Navegación principal del vendedor" className="flex flex-wrap items-center gap-2">
              <Link
                href="/vendedor"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90"
              >
                <ShoppingCart className="size-4" />
                Terminal de ventas
              </Link>
              <Link
                href="/vendedor/separados"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-rose-50 hover:text-primary"
              >
                <BookmarkCheck className="size-4" />
                Separados
              </Link>
              <Link
                href="/vendedor/creditos"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-amber-50 hover:text-amber-800"
              >
                <HandCoins className="size-4" />
                Créditos
              </Link>
            </nav>
            <form action={logout}>
              <Button type="submit" variant="outline" size="sm" className="gap-2">
                <LogOut className="size-4" />
                Cerrar sesion
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      <AccessibilityControls />
    </div>
  );
}
