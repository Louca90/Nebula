import { type PageId, usePageBackdrop } from '../couple/backdrop';
import { Backdrop } from './nebula';

// Le fond d'une page, tel que réglé dans Réglages → Apparence → Fond des pages (ou son fond d'origine).
export function PageBackdrop({ page }: { page: PageId }) {
  const kind = usePageBackdrop(page);
  return kind ? <Backdrop kind={kind} /> : null;
}
