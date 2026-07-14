import Link from "next/link";

export function PageHeader({ title, description, actionHref, actionLabel }: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950">{title}</h1>
        <p className="mt-2 text-slate-600">{description}</p>
      </div>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="rounded-lg bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700">
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}
