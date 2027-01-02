/**
 * A sentence with its amount on a line of its own, in bold: the catalog keeps the whole sentence,
 * so each language places the amount where it reads well to a screen reader.
 */
export function PaymentText({ text, amount }: { text: string; amount: string }) {
  const [before = '', after = ''] = text.split(amount, 2);
  if (!text.includes(amount))
    return <span className="min-w-0 flex-1 basis-32 text-small break-words">{text}</span>;
  return (
    <span className="min-w-0 flex-1 basis-32 text-small break-words">
      {before}
      <strong className="block text-body font-bold tabular-nums">{amount}</strong>
      {after}
    </span>
  );
}
