import { Fragment } from "react";
import type { PrintableEstimateLineItem } from "@/lib/estimate-print-data";

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

const quantityFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 3,
});

function formatCurrency(value: number | null | undefined) {
  const amount = Number(value || 0);
  return currencyFormatter.format(amount);
}

function formatQuantity(value: number | null | undefined) {
  const quantity = Number(value || 0);
  return quantityFormatter.format(quantity);
}

function getItemLabel(item: PrintableEstimateLineItem) {
  return item.service_snapshot?.trim() || item.service?.trim() || item.category?.trim() || "";
}

function getDescriptionLabel(item: PrintableEstimateLineItem) {
  return item.description?.trim() || "";
}

function getSizeLabel(item: PrintableEstimateLineItem) {
  return item.specification_snapshot?.trim() || item.specification?.trim() || "";
}

type Props = {
  items: PrintableEstimateLineItem[];
};

export function EstimatePrintItems({ items }: Props) {
  const rows = items.map((item) => ({
    item,
  }));

  return <section className="print-items-section">
    <table className="print-table w-full border-collapse border border-slate-300 text-[9.5px] leading-[1.3]">
      <colgroup>
        <col className="w-[15%]" />
        <col className="w-[39%]" />
        <col className="w-[12%]" />
        <col className="w-[8%]" />
        <col className="w-[7%]" />
        <col className="w-[9%]" />
        <col className="w-[10%]" />
      </colgroup>
      <thead>
        <tr className="bg-[var(--proposal-green)] text-[8.8px] uppercase tracking-wide text-white">
          <th className="border-b border-slate-300 px-2 py-1.5 text-left">ITEM</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-left">DESCRIPTION</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-center">SIZE</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-center">QTY</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-center">UNIT</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-right">UNIT PRICE</th>
          <th className="border-b border-slate-300 px-2 py-1.5 text-right">TOTAL</th>
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No line items were found for this estimate.</td></tr> : null}
        {rows.map(({ item }, index) => {
          const showUnitPrice = item.customer_unit_price_visible !== false;
          const lineTotal = Number(item.line_revenue ?? (Number(item.quantity || 0) * Number(item.unit_price || 0)));
          const itemLabel = getItemLabel(item);
          const descriptionLabel = getDescriptionLabel(item);
          const sizeLabel = getSizeLabel(item);

          return <Fragment key={item.id}>
            <tr key={item.id} className={`print-avoid-break border-b border-slate-200 align-top ${index % 2 ? "bg-slate-50" : "bg-white"}`}>
              <td className="px-2 py-1.5 align-top font-medium text-slate-900">{itemLabel}</td>
              <td className="px-2 py-1.5 align-top text-slate-800">{descriptionLabel}</td>
              <td className="px-2 py-1.5 align-top text-center text-slate-800">{sizeLabel}</td>
              <td className="px-2 py-1.5 align-top text-center tabular-nums text-slate-800">{formatQuantity(item.quantity)}</td>
              <td className="px-2 py-1.5 align-top text-center text-slate-800">{item.unit?.trim() || ""}</td>
              <td className="px-2 py-1.5 align-top text-right tabular-nums text-slate-800">{showUnitPrice ? formatCurrency(item.unit_price) : ""}</td>
              <td className="px-2 py-1.5 align-top text-right tabular-nums font-semibold text-slate-950">{formatCurrency(lineTotal)}</td>
            </tr>
          </Fragment>;
        })}
      </tbody>
    </table>
  </section>;
}
