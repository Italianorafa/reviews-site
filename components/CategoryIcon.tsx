import {
  Camera,
  Cpu,
  Gamepad2,
  Headphones,
  Keyboard,
  Laptop,
  Monitor,
  Mouse,
  Smartphone,
  Speaker,
  Tablet,
  Tv,
  Watch,
  type LucideIcon,
} from "lucide-react";
import { slugify } from "@/lib/utils";

export interface CategoryTheme {
  icon: LucideIcon;
  gradient: string;
  iconBg: string;
  iconColor: string;
  badgeBg: string;
  badgeText: string;
  ringColor: string;
}

const CATEGORY_THEMES: Record<string, CategoryTheme> = {
  smartphones: {
    icon: Smartphone,
    gradient: "from-indigo-50 via-blue-50 to-sky-100/70",
    iconBg: "bg-indigo-100/80",
    iconColor: "text-indigo-600",
    badgeBg: "bg-indigo-50",
    badgeText: "text-indigo-700",
    ringColor: "ring-indigo-200/70",
  },
  notebooks: {
    icon: Laptop,
    gradient: "from-slate-100 via-indigo-50/70 to-violet-100/60",
    iconBg: "bg-violet-100/80",
    iconColor: "text-violet-600",
    badgeBg: "bg-violet-50",
    badgeText: "text-violet-700",
    ringColor: "ring-violet-200/70",
  },
  "fones-de-ouvido": {
    icon: Headphones,
    gradient: "from-fuchsia-50 via-purple-50 to-indigo-100/60",
    iconBg: "bg-purple-100/80",
    iconColor: "text-purple-600",
    badgeBg: "bg-purple-50",
    badgeText: "text-purple-700",
    ringColor: "ring-purple-200/70",
  },
  smartwatches: {
    icon: Watch,
    gradient: "from-emerald-50 via-teal-50 to-cyan-100/60",
    iconBg: "bg-teal-100/80",
    iconColor: "text-teal-600",
    badgeBg: "bg-teal-50",
    badgeText: "text-teal-700",
    ringColor: "ring-teal-200/70",
  },
  tablets: {
    icon: Tablet,
    gradient: "from-sky-50 via-cyan-50 to-blue-100/60",
    iconBg: "bg-sky-100/80",
    iconColor: "text-sky-600",
    badgeBg: "bg-sky-50",
    badgeText: "text-sky-700",
    ringColor: "ring-sky-200/70",
  },
  monitores: {
    icon: Monitor,
    gradient: "from-cyan-50 via-sky-50 to-indigo-100/60",
    iconBg: "bg-cyan-100/80",
    iconColor: "text-cyan-700",
    badgeBg: "bg-cyan-50",
    badgeText: "text-cyan-700",
    ringColor: "ring-cyan-200/70",
  },
  "smart-tvs": {
    icon: Tv,
    gradient: "from-blue-50 via-indigo-50 to-slate-100",
    iconBg: "bg-blue-100/80",
    iconColor: "text-blue-700",
    badgeBg: "bg-blue-50",
    badgeText: "text-blue-700",
    ringColor: "ring-blue-200/70",
  },
  "caixas-de-som": {
    icon: Speaker,
    gradient: "from-orange-50 via-amber-50 to-rose-100/60",
    iconBg: "bg-orange-100/80",
    iconColor: "text-orange-600",
    badgeBg: "bg-orange-50",
    badgeText: "text-orange-700",
    ringColor: "ring-orange-200/70",
  },
  teclados: {
    icon: Keyboard,
    gradient: "from-zinc-100 via-slate-100 to-indigo-100/50",
    iconBg: "bg-slate-200/80",
    iconColor: "text-slate-700",
    badgeBg: "bg-slate-100",
    badgeText: "text-slate-700",
    ringColor: "ring-slate-200",
  },
  mouses: {
    icon: Mouse,
    gradient: "from-emerald-50 via-slate-50 to-indigo-100/50",
    iconBg: "bg-emerald-100/80",
    iconColor: "text-emerald-700",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-700",
    ringColor: "ring-emerald-200/70",
  },
  consoles: {
    icon: Gamepad2,
    gradient: "from-rose-50 via-pink-50 to-indigo-100/70",
    iconBg: "bg-rose-100/80",
    iconColor: "text-rose-600",
    badgeBg: "bg-rose-50",
    badgeText: "text-rose-700",
    ringColor: "ring-rose-200/70",
  },
  "controles-e-acessorios": {
    icon: Gamepad2,
    gradient: "from-fuchsia-50 via-rose-50 to-purple-100/70",
    iconBg: "bg-fuchsia-100/80",
    iconColor: "text-fuchsia-600",
    badgeBg: "bg-fuchsia-50",
    badgeText: "text-fuchsia-700",
    ringColor: "ring-fuchsia-200/70",
  },
  cameras: {
    icon: Camera,
    gradient: "from-amber-50 via-yellow-50 to-orange-100/60",
    iconBg: "bg-amber-100/80",
    iconColor: "text-amber-700",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-700",
    ringColor: "ring-amber-200/70",
  },
};

const DEFAULT_THEME: CategoryTheme = {
  icon: Cpu,
  gradient: "from-slate-50 via-brand-50 to-indigo-100/60",
  iconBg: "bg-brand-100/80",
  iconColor: "text-brand-600",
  badgeBg: "bg-brand-50",
  badgeText: "text-brand-700",
  ringColor: "ring-brand-200/70",
};

export function getCategoryTheme(categorySlug: string): CategoryTheme {
  const normalized = slugify(categorySlug);
  return CATEGORY_THEMES[normalized] ?? DEFAULT_THEME;
}

export function CategoryIcon({
  category,
  className = "h-5 w-5",
}: {
  category: string;
  className?: string;
}) {
  const { icon: Icon } = getCategoryTheme(category);
  return <Icon className={className} aria-hidden="true" />;
}
