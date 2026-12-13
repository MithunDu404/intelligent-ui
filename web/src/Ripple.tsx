/** A line with a ripple running along it: the app is waiting for something. */
export function Ripple() {
  return <i className="ripple" aria-hidden="true"><svg viewBox="0 0 84 20" width="84" height="20"><path d="M0 10 H10 C20 10 20 3 28 3 S36 17 42 17 48 3 56 3 64 10 74 10 H84" /></svg></i>;
}
