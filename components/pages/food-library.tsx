"use client";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Camera, FolderPlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { Entry, Food, State } from "@/lib/types";
import type { BatchOp, SettingsOp } from "@/lib/journal-ops";
import type { RejectedTake } from "@/lib/client/journal-store";
import { PantryManager } from "./pantry-manager";
import { LibraryEvidence, LibraryPhotoEditor, PendingLibraryJobs, useLibraryJobs } from "./library-photos";
import { today } from "@/lib/model";
import { batchStatus, movements, nutritionOnly, r1, withStar } from "@/lib/kitchen";
import { FoodThumb, foodPicture } from "@/components/ui-kit/food-thumb";
import { Dots, Modal, StarButton } from "@/components/ui-kit/primitives";
import { undoToast } from "@/components/ui-kit/dialogs";
import { FoodGroups, groupNames } from "@/components/ui-kit/food-groups";
import { LibraryFoodForm } from "@/components/editors/library-food-form";
import { GroupEditor } from "@/components/editors/group-editor";
import { CookPanel } from "@/components/editors/kitchen/cook-panel";
import type { KitchenActions } from "@/components/editors/kitchen/types";
import "@/components/editors/kitchen/kitchen.css";

type Filter = "all" | "ingredient" | "dish" | "recipe";
const FILTERS: [Filter, string][] = [
  ["all", "全部"],
  ["ingredient", "食材"],
  ["dish", "食物"],
  ["recipe", "食谱"],
];

export function FoodLibrary({
  state,
  change,
  batchOp,
  rejected,
  dismissRejected,
  resolveRejected,
  reload,
}: {
  reload: () => void;
  state: State;
  change: (op: SettingsOp) => void;
  batchOp: (op: BatchOp) => void;
  rejected: RejectedTake[];
  dismissRejected: (id: string) => void;
  resolveRejected: (r: RejectedTake) => void;
}) {
  const [tab, setTab] = useState<"foods" | "pantry">(rejected.length ? "pantry" : "foods");
  const library = useLibraryJobs(reload);
  const [modal, setModal] = useState<{ title: string; body: (close: () => void) => ReactNode } | null>(null);
  const close = () => setModal(null);
  // Same rule as the pantry list: a batch counts until it is eaten up.
  const stocked = useMemo(() => {
    const moves = movements(state);
    return (state.batches ?? []).filter((b) => batchStatus(b, moves.get(b.id)).remaining > 1e-6).length;
  }, [state]);

  function editFood(food?: Food, kind: "ingredient" | "dish" = "ingredient") {
    setModal({
      title: food ? food.name : kind === "ingredient" ? "新建食材" : "新建食物",
      body: (done) => (
        <LibraryFoodForm
          // Re-read the live version so edits made elsewhere are the CAS base.
          food={food}
          kind={kind}
          groups={groupNames(state.foods)}
          onEditRecipe={food?.recipe ? () => editRecipe(food) : undefined}
          onEditLines={food?.components?.length ? () => editLines(food) : undefined}
          evidence={food && (food.sourcePhotos || food.evidence) ? <LibraryEvidence jobId={food.sourcePhotos} evidence={food.evidence} /> : undefined}
          onSave={(after) => {
            change({ type: "food.put", before: food ?? null, after });
            toast.success(food ? "已保存" : `已加入食品库「${after.name}」`);
            done();
          }}
        />
      ),
    });
  }
  /** A dish's lines are edited like a recognized journal entry's: label totals stay, estimates follow the lines. */
  function editLines(food: Food) {
    const entry: Entry = {
      id: food.id,
      name: food.name,
      quantity: food.quantity,
      unit: food.unit,
      basis: food.basis,
      source: food.source,
      ...nutritionOnly(food),
      ...(food.origin ? { origin: food.origin } : {}),
      meal: "lunch",
      components: food.components,
      recognition: { method: food.method ?? "estimate" },
    };
    const actions: KitchenActions = {
      record: (draft) => {
        const before = state.foods.find((f) => f.id === food.id) ?? food;
        const { extra: _extra, incomplete: _incomplete, ...rest } = before;
        void _extra;
        void _incomplete;
        change({
          type: "food.put",
          before,
          after: { ...rest, ...nutritionOnly(draft), name: draft.name, ...(draft.origin ? { origin: draft.origin } : {}), components: draft.components },
        });
      },
      putBatch: () => {},
      putFood: (before, after) => change({ type: "food.put", before, after }),
      done: () => {
        close();
        toast.success("已保存食材明细");
      },
    };
    setModal({
      title: `编辑食材 · ${food.name}`,
      body: () => <CookPanel state={state} date={today()} meal="lunch" entry={entry} libraryDish actions={actions} />,
    });
  }
  function editGroup(group?: string) {
    setModal({
      title: group ? "编辑分组" : "新建分组",
      body: (done) => (
        <GroupEditor
          foods={state.foods}
          group={group}
          groups={groupNames(state.foods)}
          onSave={(c) => {
            change({ type: "food.group", ...c });
            done();
            if (c.to) toast.success(`已保存分组「${c.to}」`);
            else {
              // Undo puts the same foods back in the group.
              const ids = state.foods.filter((f) => f.group === group).map((f) => f.id);
              undoToast(`已解散分组「${group}」`, () =>
                change({ type: "food.group", from: null, to: group!, add: ids, remove: [] }),
              );
            }
          }}
        />
      ),
    });
  }
  function editRecipe(food?: Food) {
    const recipe: Food = food ?? {
      id: crypto.randomUUID(),
      name: "",
      quantity: 1,
      unit: "份",
      basis: "按食谱 · 每份",
      source: "自制计算",
      kcal: 0,
      protein: null,
      fat: null,
      carbs: null,
      kind: "dish",
      origin: "自制",
      recipe: { components: [], portions: 1, weight: null },
    };
    const actions: KitchenActions = {
      record: () => {},
      putBatch: () => {},
      putFood: (before, after) => change({ type: "food.put", before, after }),
      done: (message) => {
        close();
        if (message) toast.success(message);
      },
    };
    setModal({
      title: food ? "编辑食谱" : "新建食谱",
      body: () => (
        <CookPanel state={state} date={today()} meal="lunch" editRecipe={recipe} actions={actions} />
      ),
    });
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FOOD LIBRARY</p>
          <h1>食品库</h1>
          <p>保存想要反复使用的食材、食物和食谱，管理做好后分次食用的储备。修改食品库不会改变过去的饮食记录和已制作的储备。</p>
        </div>
      </div>
      <div className="tabs k-page-tabs">
        <button className={tab === "foods" ? "selected" : ""} onClick={() => setTab("foods")}>
          食品 · {state.foods.length}
        </button>
        <button className={tab === "pantry" ? "selected" : ""} onClick={() => setTab("pantry")}>
          储备 · {stocked}{rejected.length ? ` · ${rejected.length} 项待处理` : ""}
        </button>
      </div>
      {tab === "foods" ? (
        <FoodList
          state={state}
          change={change}
          onEdit={editFood}
          onRecipe={editRecipe}
          onGroup={editGroup}
          onPhoto={() =>
            setModal({
              title: "拍照建档",
              body: (done) => (
                <LibraryPhotoEditor
                  onSaved={() => {
                    done();
                    void library.reload();
                  }}
                />
              ),
            })
          }
          pending={<PendingLibraryJobs jobs={library.jobs} reload={() => void library.reload()} />}
        />
      ) : (
        <PantryManager
          state={state}
          batchOp={batchOp}
          change={change}
          rejected={rejected}
          dismissRejected={dismissRejected}
          resolveRejected={resolveRejected}
          open={(title, body) => setModal({ title, body })}
        />
      )}
      {modal && (
        <Modal title={modal.title} onClose={close}>
          <div className="modal-body food-editor">
            <h2>{modal.title}</h2>
            {modal.body(close)}
          </div>
        </Modal>
      )}
    </>
  );
}

function FoodList({
  state,
  change,
  onEdit,
  onRecipe,
  onGroup,
  onPhoto,
  pending,
}: {
  state: State;
  change: (op: SettingsOp) => void;
  onEdit: (food?: Food, kind?: "ingredient" | "dish") => void;
  onRecipe: (food?: Food) => void;
  /** Opens the group editor; without a group it creates one. */
  onGroup: (group?: string) => void;
  onPhoto: () => void;
  pending: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // On wide screens, editing a group arranges the library: food cards are dragged between groups.
  const [arranging, setArranging] = useState(false);
  const groups = groupNames(state.foods);
  function move(id: string, to: string | null) {
    const food = state.foods.find((f) => f.id === id);
    if (food && (food.group ?? null) !== to) change({ type: "food.group", from: null, to, add: [id], remove: [] });
  }
  const kindOf = (f: Food): Filter => (f.recipe ? "recipe" : f.kind === "dish" ? "dish" : "ingredient");
  const q = query.trim().toLowerCase();
  const list = state.foods
    .filter((f) => filter === "all" || kindOf(f) === filter)
    .filter((f) => !q || f.name.toLowerCase().includes(q) || f.brand?.toLowerCase().includes(q))
    .slice()
    .reverse()
    // Starred first, newest first within each group.
    .sort((a, b) => Number(!!b.starred) - Number(!!a.starred));
  const count = (k: Filter) => (k === "all" ? state.foods.length : state.foods.filter((f) => kindOf(f) === k).length);
  const row = (f: Food) => {
      const kind = kindOf(f);
      return (
        <div
          className="k-lib-row"
          key={f.id}
          draggable={arranging}
          onDragStart={(e) => {
            e.dataTransfer.setData("text/plain", f.id);
            e.dataTransfer.effectAllowed = "move";
          }}
        >
          <FoodThumb
            name={f.name}
            picture={foodPicture(f)}
            onUpload={(cover) => change({ type: "food.put", before: f, after: { ...f, cover } })}
          />
          <button type="button" className="k-lib-main" onClick={() => onEdit(f)}>
            <Dots className="k-lib-name" items={[f.name, f.brand]} />
            <span className="k-lib-tags">
              <span className="k-tag soft">{{ ingredient: "食材", dish: "食物", recipe: "食谱", all: "" }[kind]}</span>
              {f.rawState && <span className="k-tag plain">{f.rawState}</span>}
              {f.rawMaterials && <span className="k-tag plain">有配料表</span>}
              {!!f.components?.length && <span className="k-tag plain">{f.components.length} 种食材</span>}
              {!!f.units?.length && <span className="k-tag plain">{f.units.length} 种单位</span>}
            </span>
            <small className="k-lib-basis">
              <Dots items={[`每 ${f.quantity} ${f.unit}`, <><b>{Math.round(f.kcal)}</b> kcal</>]} />
              <Dots
                items={[
                  `蛋白质 ${f.protein === null ? "—" : r1(f.protein)}`,
                  `脂肪 ${f.fat === null ? "—" : r1(f.fat)}`,
                  `碳水 ${f.carbs === null ? "—" : r1(f.carbs)}`,
                ]}
              />
            </small>
          </button>
          {f.recipe && (
            <button type="button" className="k-link green" onClick={() => onRecipe(f)}>
              编辑食谱
            </button>
          )}
          <StarButton
            name={f.name}
            on={!!f.starred}
            onToggle={() => change({ type: "food.put", before: f, after: withStar(f, !f.starred) })}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={`删除 ${f.name}`}
            onClick={() => {
              change({ type: "food.delete", before: f });
              undoToast(`已从食品库移除「${f.name}」`, () => change({ type: "food.put", before: null, after: f }));
            }}
          >
            <Trash2 size={16} />
          </button>
        </div>
      );
  };
  return (
    <section className="card k-lib">
      <div className="k-lib-tools">
        <div className="search">
          <Search size={16} />
          <input placeholder="搜索名称或品牌" aria-label="搜索食品库" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="k-chips">
          {FILTERS.map(([k, label]) => (
            <button key={k} type="button" className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {label} {count(k)}
            </button>
          ))}
        </div>
        <div className="k-lib-new">
          <button className="button" onClick={() => onEdit(undefined, "ingredient")}>
            <Plus size={15} /> 新建食材
          </button>
          <button className="button" onClick={() => onEdit(undefined, "dish")}>
            <Plus size={15} /> 新建食物
          </button>
          <button className="button" onClick={() => onRecipe()}>
            <Plus size={15} /> 新建食谱
          </button>
          <button className="button" onClick={onPhoto}>
            <Camera size={15} /> 拍照建档
          </button>
          <button className="button" onClick={() => onGroup()}>
            <FolderPlus size={15} /> 新建分组
          </button>
        </div>
      </div>
      {pending}
      {!list.length && (
        <p className="k-empty">
          {state.foods.length ? "没有符合条件的食品。" : "食品库还是空的。可以在这里新建，或在记录饮食时勾选「另存为常用食品」。"}
        </p>
      )}
      {arranging && groups.length > 0 && (
        <div className="k-arrange-bar">
          <span>拖动食物卡片到其他分组。点组名旁的 <Pencil size={13} /> 可以改名或解散分组。</span>
          <button type="button" className="primary" onClick={() => setArranging(false)}>
            完成
          </button>
        </div>
      )}
      {groups.length ? (
        <FoodGroups
          foods={list}
          groups={groups}
          row={row}
          storageKey="daily-balance:library-groups"
          defaultOpen
          expanded={!!q}
          listClass="k-lib-list"
          onDrop={arranging ? move : undefined}
          action={(group) => (
            <button
              type="button"
              className="icon-button"
              aria-label={`编辑分组「${group}」`}
              onClick={(e) => {
                e.preventDefault();
                if (arranging || !window.matchMedia("(min-width: 701px)").matches) onGroup(group);
                else setArranging(true);
              }}
            >
              <Pencil size={14} />
            </button>
          )}
        />
      ) : (
        <div className="k-lib-list">{list.map(row)}</div>
      )}
    </section>
  );
}
