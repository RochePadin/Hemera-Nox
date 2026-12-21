import { Reviews } from "@/features/commerce/reviews";
import type { ListProps } from "@/features/commerce/orders";

export const metadata = { title: "Reviews" };
export default function Page(props: ListProps) {
  return <Reviews {...props} managed />;
}
