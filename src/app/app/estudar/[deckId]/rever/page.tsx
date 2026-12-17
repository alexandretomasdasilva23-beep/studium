import { ReviewPage } from "@/components/reviewPage";
export const metadata = { title: "Rever" };
export default async function Page({ params }: { params: Promise<{ deckId: string }> }) { return <ReviewPage deckId={(await params).deckId} />; }
