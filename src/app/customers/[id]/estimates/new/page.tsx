"use client";

import { useParams } from "next/navigation";
import { EstimateForm } from "@/components/estimates/estimate-form";
import { PageHeader } from "@/components/page-header";

export default function NewCustomerEstimatePage() {
  const { id: customerId } = useParams<{ id: string }>();
  return (
    <main className="space-y-8 p-5 lg:p-8">
      <PageHeader title="New Estimate" description="Create an estimate for this customer with automatic pricing." />
      <EstimateForm defaultCustomerId={customerId} />
    </main>
  );
}
