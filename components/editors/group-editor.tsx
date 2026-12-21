"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import type { Food } from "@/lib/types";
import { Button, Field } from "@/components/ui-kit/primitives";
import { FoodThumb, foodPicture } from "@/components/ui-kit/food-thumb";

/** The foods the user put in or took out; the group's other members follow it as they are now. */
export type GroupChange = { from: string | null; to: string | null; add: string[]; remove: string[] };

/** Names a library group and picks its foods; a food can be in one group, so picking one moves it here. */
export function GroupEditor({
  foods,
  group,
  groups,
  onSave,
}: {
  foods: Food[];
  /** The group being edited; absent for a new one. */
  group?: string;
  groups: string[];
  onSave: (change: GroupChange) => void;
}) {
  const [name, setName] = useState(group ?? "");
  const [members] = useState(() => foods.filter((f) => group && f.group === group).map((f) => f.id));
  const [chosen, setChosen] = useState(members);
  const [query, setQuery] = useState("");
  const to = name.trim();
  const merge = to !== group && groups.includes(to);
  const q = query.trim().toLowerCase();
  // Members first, then the rest, newest first as in the library.
  const list = foods
    .slice()
    .reverse()
    .sort((a, b) => Number(!!group && b.group === group) - Number(!!group && a.group === group))
    .filter((f) => !q || f.name.toLowerCase().includes(q) || f.brand?.toLowerCase().includes(q));
  return (
    <div className="k-group-editor">
      <Field label="分组名称">
        <input maxLength={30} placeholder="例如：早餐常吃" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {merge && <p className="k-note">已有分组「{to}」，保存后两组合并。</p>}
      <div className="k-line">
        <h3>组内食品</h3>
        <small>已选 {chosen.length} 个</small>
      </div>
      <div className="search">
        <Search size={16} />
        <input placeholder="搜索名称或品牌" aria-label="搜索要加入分组的食品" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="k-group-picks">
        {list.map((f) => (
          <label key={f.id} className="k-group-pick">
            <input
              type="checkbox"
              checked={chosen.includes(f.id)}
              onChange={(e) => setChosen(e.target.checked ? [...chosen, f.id] : chosen.filter((id) => id !== f.id))}
            />
            <FoodThumb name={f.name} picture={foodPicture(f)} zoom={false} />
            <span>
              {f.name}
              {f.group && f.group !== group && <small>现在在「{f.group}」</small>}
            </span>
          </label>
        ))}
        {!list.length && <p className="k-empty">没有符合条件的食品。</p>}
      </div>
      <div className="food-save">
        <Button primary disabled={!to || !chosen.length} onClick={() =>
            onSave({
              from: group ?? null,
              to,
              add: chosen.filter((id) => !members.includes(id)),
              remove: members.filter((id) => !chosen.includes(id)),
            })
          }>
          {group ? "保存分组" : "创建分组"}
        </Button>
        {to && !chosen.length && <p className="k-note">至少选择一个食品{group ? "；要删除这个分组，请点「解散分组」" : ""}。</p>}
        {group && (
          <button type="button" className="k-link danger" onClick={() => onSave({ from: group, to: null, add: [], remove: [] })}>
            解散分组（组内食品改为未分组）
          </button>
        )}
      </div>
    </div>
  );
}
