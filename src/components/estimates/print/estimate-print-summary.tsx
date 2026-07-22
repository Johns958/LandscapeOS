const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function formatCurrency(value: number | null | undefined) {
  return currencyFormatter.format(Number(value || 0));
}

type Props = {
  subtotal: number;
  overheadAmount?: number;
  profitAmount?: number;
  discountAmount: number;
  taxAmount: number;
  alternateTotal?: number | null;
  total: number;
  companyName: string;
  includeAcceptance?: boolean;
};

export function EstimatePrintSummary({ subtotal, overheadAmount = 0, profitAmount = 0, discountAmount, taxAmount, alternateTotal, total, companyName, includeAcceptance = true }: Props) {
  const hasAlternates = alternateTotal !== null && alternateTotal !== undefined;

  return <section className="print-avoid-break border border-slate-300 text-[10.5px] leading-[1.3]">
    <div className="border-b border-slate-300 bg-slate-50 px-3 py-2">
      <h2 className="text-[10px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Estimate Summary</h2>
    </div>

    <dl className="space-y-1.5 px-3 py-2.5 text-slate-800">
      <div className="flex justify-between gap-4"><dt>Subtotal</dt><dd className="font-semibold tabular-nums">{formatCurrency(subtotal)}</dd></div>
      <div className="flex justify-between gap-4"><dt>Overhead</dt><dd className="font-semibold tabular-nums">{formatCurrency(overheadAmount)}</dd></div>
      <div className="flex justify-between gap-4"><dt>Markup / Profit</dt><dd className="font-semibold tabular-nums">{formatCurrency(profitAmount)}</dd></div>
      <div className="flex justify-between gap-4"><dt>Discount</dt><dd className="font-semibold tabular-nums">-{formatCurrency(discountAmount)}</dd></div>
      {hasAlternates ? <div className="flex justify-between gap-4"><dt>Alternates</dt><dd className="font-semibold tabular-nums">{formatCurrency(alternateTotal)}</dd></div> : null}
      <div className="flex justify-between gap-4"><dt>Tax</dt><dd className="font-semibold tabular-nums">{formatCurrency(taxAmount)}</dd></div>
    </dl>

    <div className="flex items-center justify-between gap-4 bg-[var(--proposal-green)] px-3 py-2 text-white">
      <span className="text-[11px] font-bold uppercase tracking-wide">Total</span>
      <span className="text-[17px] font-bold tabular-nums">{formatCurrency(total)}</span>
    </div>

    {includeAcceptance ? <div className="border-t border-slate-300 px-3 py-2.5">
      <h3 className="text-[10px] font-bold uppercase tracking-wide text-[var(--proposal-green)]">Acceptance</h3>
      <p className="mt-1.5 text-[9.75px] leading-[1.35] text-slate-700">I authorize {companyName} to perform the work described in this proposal according to the stated scope, pricing, and terms.</p>
      <div className="mt-2.5 grid gap-2.5 text-[9.5px] text-slate-700 sm:grid-cols-[1fr_108px]">
        <div className="space-y-2">
          <div>
            <div className="border-b border-slate-400 pb-3" />
            <div className="pt-1 font-semibold uppercase tracking-wide text-slate-500">Signature</div>
          </div>
          <div>
            <div className="border-b border-slate-400 pb-3" />
            <div className="pt-1 font-semibold uppercase tracking-wide text-slate-500">Printed Name</div>
          </div>
          <div>
            <div className="border-b border-slate-400 pb-3" />
            <div className="pt-1 font-semibold uppercase tracking-wide text-slate-500">Title / Company (Optional)</div>
          </div>
        </div>
        <div>
          <div className="border-b border-slate-400 pb-3" />
          <div className="pt-1 font-semibold uppercase tracking-wide text-slate-500">Date</div>
        </div>
      </div>
    </div> : null}
  </section>;
}
