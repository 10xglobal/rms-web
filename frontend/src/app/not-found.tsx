import Link from "next/link";
import { ErrorView } from "@/components/common/error-view";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <ErrorView
      code="404"
      title="Page not found"
      description="The page you are looking for does not exist or has moved."
    >
      <Button asChild className="min-h-11">
        <Link href="/dashboard">Back to dashboard</Link>
      </Button>
    </ErrorView>
  );
}
