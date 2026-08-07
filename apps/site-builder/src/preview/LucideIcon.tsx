import type { LucideIconName } from "@fe-site-builder/schema";
import {
  Accessibility, Airplay, ArrowRight, Award, BadgeCheck, BookOpen,
  BriefcaseBusiness, CalendarDays, Camera, ChartNoAxesColumnIncreasing,
  CircleCheck, Clock3, Coffee, Compass, CreditCard, Flower2, Gift, Globe2,
  Heart, House, Leaf, Lightbulb, MapPin, MessageCircle, Package, Rocket,
  ShieldCheck, ShoppingBag, Sparkles, Star, Users, WandSparkles, Zap,
  type LucideIcon as LucideIconComponent,
} from "lucide-react";

const ICONS: Record<LucideIconName, LucideIconComponent> = {
  Accessibility, Airplay, ArrowRight, Award, BadgeCheck, BookOpen,
  BriefcaseBusiness, CalendarDays, Camera, ChartNoAxesColumnIncreasing,
  CircleCheck, Clock3, Coffee, Compass, CreditCard, Flower2, Gift, Globe2,
  Heart, House, Leaf, Lightbulb, MapPin, MessageCircle, Package, Rocket,
  ShieldCheck, ShoppingBag, Sparkles, Star, Users, WandSparkles, Zap,
};

export function LucideIcon({ name, className }: { name?: LucideIconName; className?: string }) {
  const Icon = name ? ICONS[name] : undefined;
  return Icon ? <Icon aria-hidden="true" className={className} strokeWidth={1.8} /> : null;
}
