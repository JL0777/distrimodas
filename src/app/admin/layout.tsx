import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { logout } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { AccessibilityControls } from "@/components/AccessibilityControls";
import { BarChart3, Boxes, ClipboardList, LogOut, Users, Wallet, BookmarkCheck, HandCoins } from "lucide-react";

const NAV_LINKS = [
  { href: "/admin", label: "Dashboard", icon: BarChart3 },
  { href: "/admin/vendedores", label: "Vendedores", icon: Users },
  { href: "/admin/productos", label: "Productos", icon: Boxes },
  { href: "/admin/ventas", label: "Registros", icon: ClipboardList },
  { href: "/admin/nomina", label: "Nómina", icon: Wallet },
  { href: "/admin/separados", label: "Separados", icon: BookmarkCheck },
  { href: "/admin/creditos", label: "Créditos", icon: HandCoins },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user || session.user.rol !== "admin") redirect("/login");

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-white/90 shadow-[0_4px_20px_-18px_rgba(65,35,52,0.4)] backdrop-blur-xl">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-3 px-4 py-3 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:px-8">
          <div className="flex items-center justify-start gap-3">
            <Link href="/admin" className="flex w-fit items-center gap-3 rounded-xl outline-none focus-visible:ring-4 focus-visible:ring-primary/15">
                <Image src="/logo-distrimodas.png" alt="Distrimodas Logo" width={80} height={80} className="size-20 object-contain" />
              <span>
                <span className="block text-sm font-bold tracking-tight">Distrimodas</span>
                <span className="block text-[11px] font-medium tracking-wide text-muted-foreground">LA SEXTA · ADMIN</span>
              </span>
            </Link>
          </div>
          <nav aria-label="Navegación principal" className="flex flex-wrap justify-center gap-2 sm:gap-1 lg:flex-nowrap lg:justify-center lg:gap-1">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="group relative inline-flex h-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-muted-foreground transition-[background-color,color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-accent hover:text-primary lg:h-11 lg:w-11 lg:px-0 lg:transition-transform lg:duration-500 lg:ease-[cubic-bezier(0.22,1,0.36,1)] lg:hover:-translate-y-0.5 lg:hover:scale-110"
                title={link.label}
              >
                <link.icon className="size-4 shrink-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105" />
                <span className="whitespace-nowrap lg:absolute lg:left-1/2 lg:top-[calc(100%+0.75rem)] lg:-translate-x-1/2 lg:translate-y-1 lg:scale-95 lg:rounded-lg lg:border lg:border-border/70 lg:bg-white lg:px-2.5 lg:py-1.5 lg:text-xs lg:font-semibold lg:text-slate-700 lg:opacity-0 lg:shadow-lg lg:pointer-events-none lg:transition-[opacity,transform] lg:delay-150 lg:duration-300 lg:ease-[cubic-bezier(0.22,1,0.36,1)] lg:group-hover:translate-y-0 lg:group-hover:scale-100 lg:group-hover:opacity-100 lg:group-hover:delay-200">
                  {link.label}
                </span>
              </Link>
            ))}
          </nav>
          <form action={logout} className="flex justify-end">
            <Button type="submit" variant="outline" size="sm" className="gap-2">
              <LogOut className="size-4" />
              Cerrar sesion
            </Button>
          </form>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</main>
      <AccessibilityControls />
    </div>
  );
}
