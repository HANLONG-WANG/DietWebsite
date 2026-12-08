"use client";
import { useState } from "react";
import { type Meal } from "@/lib/types";
import { MEALS } from "@/lib/data";
import { Button, Field } from "@/components/ui-kit/primitives";
export function SavedMealPicker({
  name,
  onSave,
}: {
  name: string;
  onSave: (meal: Meal) => void;
}) {
  const [meal, setMeal] = useState<Meal>("lunch");
  return (
    <div className="modal-body">
      <h2>添加「{name}」</h2>
      <Field label="放入哪一餐？">
        <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
          {Object.entries(MEALS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Button primary onClick={() => onSave(meal)}>
        确认添加
      </Button>
    </div>
  );
}
