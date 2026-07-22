type Props = {
  companyName: string;
  phone?: string | null;
  website?: string | null;
};

export function EstimatePrintFooter({ companyName, phone, website }: Props) {
  return <footer className="print-avoid-break mt-2 border border-[var(--proposal-green)] bg-[var(--proposal-green)] px-4 py-2 text-center text-[10px] text-white">
    <p className="font-semibold tracking-wide">Thank you for the opportunity to serve your property needs.</p>
    <p className="mt-0.5 text-[9px] text-white/90">{companyName}</p>
    {phone || website ? <p className="text-[8px] text-white/80">{[phone || "", website || ""].filter(Boolean).join("  |  ")}</p> : null}
  </footer>;
}
