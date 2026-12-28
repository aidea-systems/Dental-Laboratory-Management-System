import type { ReactNode } from "react";

/**
 * A page that needs the width of a wide screen: a table, a board, a calendar. Pages are
 * laid out in a column of 56rem, which is right for text and forms and too narrow for nine
 * columns. This lets its content grow sideways, evenly, up to 76rem or as far as the
 * window allows (22rem are the side navigation, the page's padding and a scrollbar).
 * Below the widest breakpoint it changes nothing.
 */
export function Wide({ children }: { children: ReactNode }) {
  return (
    <div className="xl:mx-[min(0px,calc((56rem_-_min(76rem,100vw_-_22rem))/2))]">{children}</div>
  );
}
