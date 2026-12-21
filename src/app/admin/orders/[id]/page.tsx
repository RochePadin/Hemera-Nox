import { Receipt, type DetailProps } from "@/features/commerce/orders";

export const metadata = { title: "Order details" };
export default function Page(props: DetailProps) {
  return <Receipt {...props} managed />;
}
