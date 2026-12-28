import { formatQuantity } from "@/lib/format";
import { t } from "@/lib/i18n";
import type { StageMaterialItem } from "../queries";

/**
 * What one stage used: material, LOT and quantity with its unit. Entries the owner took
 * back are left out here; the owner's card lists them, marked.
 */
export function StageMaterialsList({ items }: { items: StageMaterialItem[] }) {
  const counted = items.filter((item) => !item.reversed);
  if (counted.length === 0) return null;

  return (
    <div className="mt-2">
      <p className="text-sm font-medium text-slate-700">{t("materials.job.usedOnStage")}</p>
      <ul className="mt-1 flex flex-col gap-1 text-slate-800">
        {counted.map((item) => (
          <li key={item.id} className="break-words">
            {t("materials.job.entry", {
              material: item.materialName,
              lot: item.lotNumber,
              quantity: formatQuantity(item.quantity, item.unit),
            })}
          </li>
        ))}
      </ul>
    </div>
  );
}
