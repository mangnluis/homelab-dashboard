/**
 * Liste réordonnable au doigt (ou à la souris) par une poignée, sans dépendance.
 * L'ordre change en direct pendant le glisser, et n'est enregistré qu'au lâcher.
 * Les boutons ↑/↓ restent disponibles pour le clavier et les lecteurs d'écran.
 *
 * <Sortable items={list} getKey={(x) => x.id} onReorder={(newList) => …}>
 *   {(item, { handle, dragging, move }) => …}
 * </Sortable>
 */
import { useRef, useState } from "react";

const GAP = 8; // doit correspondre au gap CSS de .sortable

export default function Sortable({ items, getKey, onReorder, children, className = "" }) {
  const [order, setOrder] = useState(null); // clés pendant un glisser
  const [drag, setDrag] = useState(null); // { key, dy }
  const nodes = useRef(new Map());
  const state = useRef(null);

  const byKey = new Map(items.map((it) => [getKey(it), it]));
  const keys = order || items.map(getKey);

  const move = (key, dir) => {
    const list = items.map(getKey);
    const i = list.indexOf(key), j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    onReorder(list.map((k) => byKey.get(k)));
  };

  const onPointerDown = (key) => (e) => {
    if (e.button) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    state.current = { key, startY: e.clientY, keys: items.map(getKey) };
    setOrder(state.current.keys);
    setDrag({ key, dy: 0 });
    navigator.vibrate?.(10);
  };

  const onPointerMove = (e) => {
    const s = state.current;
    if (!s) return;
    let dy = e.clientY - s.startY;
    const i = s.keys.indexOf(s.key);
    const next = nodes.current.get(s.keys[i + 1]);
    const prev = nodes.current.get(s.keys[i - 1]);
    if (next && dy > next.offsetHeight / 2) {
      s.keys = [...s.keys]; [s.keys[i], s.keys[i + 1]] = [s.keys[i + 1], s.keys[i]];
      s.startY += next.offsetHeight + GAP; dy = e.clientY - s.startY;
      setOrder(s.keys);
    } else if (prev && dy < -prev.offsetHeight / 2) {
      s.keys = [...s.keys]; [s.keys[i], s.keys[i - 1]] = [s.keys[i - 1], s.keys[i]];
      s.startY -= prev.offsetHeight + GAP; dy = e.clientY - s.startY;
      setOrder(s.keys);
    }
    setDrag({ key: s.key, dy });
  };

  const onPointerUp = () => {
    const s = state.current;
    state.current = null;
    setDrag(null);
    setOrder(null);
    if (s && s.keys.join() !== items.map(getKey).join()) onReorder(s.keys.map((k) => byKey.get(k)));
  };

  return (
    <ul className={`sortable ${className}`}>
      {keys.filter((k) => byKey.has(k)).map((key, index) => {
        const dragging = drag?.key === key;
        const handle = {
          onPointerDown: onPointerDown(key), onPointerMove, onPointerUp, onPointerCancel: onPointerUp,
          style: { touchAction: "none", cursor: dragging ? "grabbing" : "grab" },
          "aria-label": "Glisser pour déplacer",
        };
        return (
          <li
            key={key}
            ref={(el) => (el ? nodes.current.set(key, el) : nodes.current.delete(key))}
            className={dragging ? "dragging" : ""}
            style={dragging ? { transform: `translateY(${drag.dy}px)`, zIndex: 2 } : undefined}
          >
            {children(byKey.get(key), {
              handle, dragging, index,
              moveUp: index > 0 ? () => move(key, -1) : null,
              moveDown: index < keys.length - 1 ? () => move(key, 1) : null,
            })}
          </li>
        );
      })}
    </ul>
  );
}
