import { memo, useEffect, useRef, useState, type ComponentType } from "react";

/** A dialog whose code comes when it is first opened, or when `get` is called to have it ready. A closed one is never drawn again. */
export function late<P extends { open: boolean }>(load: () => Promise<ComponentType<P>>) {
  let Dialog: ComponentType<P> | undefined;
  const get = async () => { Dialog = await load(); };
  function Late(props: P) {
    const [failed, setFailed] = useState<Error | null>(null);
    const [, arrived] = useState(false);
    const wanted = useRef(false);
    wanted.current ||= props.open;
    useEffect(() => { if (props.open && !Dialog) get().then(() => arrived(true), setFailed); }, [props.open]);
    if (failed) throw failed;
    return wanted.current && Dialog ? <Dialog {...props} /> : null;
  }
  return Object.assign(memo(Late, closedStill) as unknown as ComponentType<P>, { get });
}
export const closedStill = (a: { open: boolean }, b: { open: boolean }) => !a.open && !b.open;
