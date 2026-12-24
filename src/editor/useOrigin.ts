import { useCallback, useRef } from 'react';
import type { View } from 'react-native';

/**
 * Where a view is on the screen, so touches can be found on it: a touch's own
 * place is in whichever view is under the finger. Measured when it's laid out
 * and at each touch, as a keyboard or a scroll can move it in between.
 */
export function useOrigin() {
  const ref = useRef<View>(null);
  const origin = useRef({ x: 0, y: 0 });
  const measure = useCallback(() => {
    ref.current?.measure((_x, _y, _w, _h, x, y) => {
      if (Number.isFinite(x) && Number.isFinite(y)) origin.current = { x, y };
    });
  }, []);
  /** A touch's place on the view, in px. */
  const at = useCallback((e: { nativeEvent: { pageX: number; pageY: number } }) => ({ x: e.nativeEvent.pageX - origin.current.x, y: e.nativeEvent.pageY - origin.current.y }), []);
  return { ref, measure, at };
}
