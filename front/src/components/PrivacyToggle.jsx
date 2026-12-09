import { Eye, EyeOff } from "lucide-react";
import { setAmountsHidden, useAmountsHidden } from "../privacy";

/** Bouton œil : affiche / masque les montants (mode discret). */
export default function PrivacyToggle({ withLabel = false }) {
  const hidden = useAmountsHidden();
  const label = hidden ? "Afficher les montants" : "Masquer les montants";
  return (
    <button type="button" className={`ghost privacy-toggle ${hidden ? "on" : ""}`} aria-pressed={hidden}
      aria-label={withLabel ? undefined : label} title={label} onClick={() => setAmountsHidden(!hidden)}>
      {hidden ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      {withLabel && <span>{hidden ? "Montants masqués" : "Masquer"}</span>}
    </button>
  );
}
