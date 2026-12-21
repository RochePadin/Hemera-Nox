import { Orders, type ListProps } from "@/features/commerce/orders";

export const metadata = { title: "Orders" };
export default function Page(props: ListProps) {
  return <Orders {...props} managed />;
}
