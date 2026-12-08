"use client";
import { today } from "@/lib/model";
import {
  Sun,
  Sunset,
  Moon,
  Coffee,
  Bike,
  TrainFront,
  Briefcase,
  Armchair,
} from "lucide-react";
export const icons = {
  cycle: Bike,
  double: Bike,
  transit: TrainFront,
  yamato: Briefcase,
  rest: Armchair,
};
export const mealIcons = {
  breakfast: Sun,
  lunch: Sunset,
  dinner: Moon,
  snack: Coffee,
};
export const fmt = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Tokyo",
  });

export function dayLabel(date: string) {
  return date === today()
    ? "今日"
    : `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;
}
