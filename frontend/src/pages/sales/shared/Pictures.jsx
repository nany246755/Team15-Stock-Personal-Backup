import ProductArt from '../../../components/ui/ProductArt.jsx';

export default function Pictures({ items }) {
  const shown = items.slice(0, items.length > 3 ? 2 : 3);
  return (
    <span className="flex gap-1">
      {shown.map((item) => (
        <ProductArt key={item.id} name={item.name} category={item.category} className="size-11" />
      ))}
      {items.length > 3 && (
        <span className="grid size-11 place-items-center rounded-xl bg-midnight text-sm font-bold text-white">+{items.length - shown.length}</span>
      )}
    </span>
  );
}
