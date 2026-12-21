"use client";
import { useState, type DragEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Food } from "@/lib/types";

export const UNGROUPED = "未分组";

/** The library's group names, in name order. */
export function groupNames(foods: Food[]): string[] {
  return [...new Set(foods.flatMap((f) => (f.group ? [f.group] : [])))].sort((a, b) => a.localeCompare(b, "zh"));
}

/**
 * Foods in collapsible sections, one per group in name order and the ungrouped last; empty groups are left out.
 * Named groups start as `defaultOpen` says and the ungrouped one starts open; what the user changes is
 * remembered per browser under `storageKey`. While `expanded`, all are open.
 * With `onDrop`, every section is open and shown even when empty, and takes foods dragged onto it (rows set the
 * dragged food's id as text/plain); null is the ungrouped section.
 */
export function FoodGroups({
  foods,
  groups,
  row,
  storageKey,
  defaultOpen,
  expanded,
  action,
  listClass,
  onDrop,
}: {
  foods: Food[];
  groups: string[];
  row: (food: Food) => ReactNode;
  storageKey: string;
  defaultOpen: boolean;
  expanded: boolean;
  /** Something placed after a group's name, such as renaming it. */
  action?: (group: string) => ReactNode;
  /** Class of the element holding a section's rows. */
  listClass?: string;
  onDrop?: (foodId: string, group: string | null) => void;
}) {
  const [over, setOver] = useState<string | null>(null);
  const open = expanded || !!onDrop;
  // Only sections toggled away from the default are stored.
  const [toggled, setToggled] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    } catch {
      return {};
    }
  });
  const initial = (group: string) => group === UNGROUPED || defaultOpen;
  const isOpen = (group: string) => toggled[group] ?? initial(group);
  function toggle(group: string, open: boolean) {
    if (expanded || onDrop || open === isOpen(group)) return;
    const next = { ...toggled, [group]: open };
    if (open === initial(group)) delete next[group];
    setToggled(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  }
  return (
    <>
      {[...groups, UNGROUPED].map((group) => {
        const items = foods.filter((f) => (f.group ?? UNGROUPED) === group);
        if (!items.length && !onDrop) return null;
        const target = group === UNGROUPED ? null : group;
        const drop = onDrop && {
          onDragOver: (e: DragEvent) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            setOver(group);
          },
          onDragLeave: (e: DragEvent) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
          },
          onDrop: (e: DragEvent) => {
            e.preventDefault();
            setOver(null);
            const id = e.dataTransfer.getData("text/plain");
            if (id) onDrop(id, target);
          },
        };
        return (
          <details
            key={group}
            className={"library-folder" + (onDrop ? " arranging" : "") + (over === group ? " over" : "")}
            open={open || isOpen(group)}
            onToggle={(e) => toggle(group, e.currentTarget.open)}
            {...drop}
          >
            {/* Sections forced open stay open. */}
            <summary onClick={(e) => open && e.preventDefault()}>
              <ChevronDown size={15} />
              <b>{group}</b>
              <span>{items.length}</span>
              {action && group !== UNGROUPED && action(group)}
            </summary>
            <div className={listClass}>
              {items.map(row)}
              {onDrop && !items.length && <p className="library-folder-empty">拖到这里</p>}
            </div>
          </details>
        );
      })}
    </>
  );
}
