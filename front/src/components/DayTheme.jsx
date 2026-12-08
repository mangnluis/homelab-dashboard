import { dayTheme } from "../theme";

/** Rappel discret de la couleur du jour (« Lundi lac ») : pastille + nom. */
export default function DayTheme() {
  const { name } = dayTheme();
  return (
    <span className="day-theme" title="Couleur d'interface du jour">
      <span className="day-dot" aria-hidden="true" />{name}
    </span>
  );
}
