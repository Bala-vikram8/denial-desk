import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import DocumentReview from "@/components/documents/DocumentReview";
import { documentAction } from "@/lib/document-fns";
export const Route = createFileRoute("/_authed/documents")({ component: Documents });
function Documents() {
  const invoke = useServerFn(documentAction);
  return <DocumentReview send={(data) => invoke({ data })} />;
}
