import ProductView from '@/components/ProductView';

export default async function ProductDetail({
  params,
}: {
  params: Promise<{ id: string }> | { id: string };
}) {
  const { id } = await params;
  return <ProductView productId={id} />;
}
