import { EstimateForm } from "@/components/estimates/estimate-form";
import { PageHeader } from "@/components/page-header";

export default function NewEstimatePage() {
  return <main className="space-y-8 p-5 lg:p-8"><PageHeader title="New Estimate" description="Build a complete landscape estimate with automatic pricing." /><EstimateForm /></main>;
}
