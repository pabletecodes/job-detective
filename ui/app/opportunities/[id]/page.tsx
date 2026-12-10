import { OpportunityDetail } from "@/components/opportunity-detail";

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  return <OpportunityDetail id={(await params).id} />;
}
